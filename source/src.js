(function () {
"use strict";

var V = vendetta;
var VERSION = "1.0.0";
var NATIVE_ID = "system-emoji.native";
var NATIVE_JAR = "__NATIVE_JAR__";
var NATIVE_DIR = "revenge/plugins/dist/" + NATIVE_ID;

var React = V.metro.common.React;
var RN = V.metro.common.ReactNative;
var storage = V.plugin.storage;
var h = function () { return React.createElement.apply(React, arguments); };

/* Status shown on the settings page: starting, full, restart, failed, basic */
var state = "starting";
var problem = null;
var watchers = [];
var unpatches = [];
var loaded = false;

function setState(next, why) {
    state = next;
    problem = why || null;
    watchers.slice().forEach(function (w) { w(); });
}

/* ---------- talking to the Revenge loader ---------- */

function nativeModule() {
    var g = globalThis;
    for (var i = 0; i < arguments.length; i++) {
        var name = arguments[i];
        try {
            var turbo = g.__turboModuleProxy && g.__turboModuleProxy(name);
            if (turbo) return turbo;
        } catch (e) {}
        try {
            var mod = (g.nativeModuleProxy && g.nativeModuleProxy[name]) || RN.NativeModules[name];
            if (mod) return mod;
        } catch (e) {}
    }
    return null;
}

/* Loaders before 1.7.0 have no native plugins, and calling the bridge there could crash Discord. */
function loaderSupported() {
    var loader = globalThis.__PYON_LOADER__;
    if (!loader || loader.loaderName !== "RevengeXposed") return false;
    var v = String(loader.loaderVersion).split(".").map(Number);
    return v[0] > 1 || (v[0] === 1 && v[1] >= 7);
}

function unwrap(reply) {
    if (!reply || typeof reply !== "object") throw new Error("The Revenge loader did not answer");
    if (reply.error) {
        var e = reply.error;
        throw new Error(typeof e === "string" ? e.split("\n")[0] : e.message || "Unknown loader error");
    }
    return reply.result;
}

function call(method, args) {
    var answer = Promise.resolve().then(function () {
        var reader = nativeModule("FileReaderModule");
        if (!reader) throw new Error("No bridge to the Revenge loader");
        return reader.readAsDataURL({
            revenge: { method: method, args: args || [] },
            blobId: "", offset: 0, size: 0
        });
    }).then(unwrap);
    var tooLong = new Promise(function (_, reject) {
        setTimeout(function () { reject(new Error("The Revenge loader did not answer")); }, 8000);
    });
    return Promise.race([answer, tooLong]);
}

/* Plugin system methods wrap their answer a second time. */
function callSystem(method, args) {
    return call("revenge.plugins." + method, args).then(unwrap);
}

function fileModule() {
    return nativeModule("NativeFileModule", "RTNFileManager", "DCDFileManager");
}

/* Turning the plugin off and quickly on again must not let the removal overtake the install. */
function queue(job) {
    var next = (globalThis.__systemEmojiQueue || Promise.resolve()).then(job);
    globalThis.__systemEmojiQueue = next.catch(function () {});
    return next;
}

function nativeInstalled() {
    return call("revenge.fs.getConstants").then(function (dirs) {
        return call("revenge.fs.exists", [dirs.files + "/" + NATIVE_DIR + "/manifest.json"]);
    });
}

/* Why the loader refused to run the native part, if it says so. */
function nativeError() {
    return callSystem("list").then(function (list) {
        var own = list.filter(function (p) { return p.manifest && p.manifest.id === NATIVE_ID; })[0];
        var error = own && own.errors && own.errors[0];
        return error ? error.message : null;
    }).catch(function () { return null; });
}

function removeNative() {
    return call("revenge.fs.getConstants").then(function (dirs) {
        return call("revenge.fs.delete", [dirs.files + "/" + NATIVE_DIR]);
    });
}

function installNative() {
    var files = fileModule();
    var jar = "system-emoji-" + VERSION + ".jar";
    var manifest = {
        format: 1,
        id: NATIVE_ID,
        name: "System Emoji",
        description: "Draws Discord's default emoji with the phone's own emoji font.",
        author: "jevciscool",
        version: VERSION,
        dependencies: { "revenge.api": {}, "discord": {} },
        dist: { android: { path: jar, "class": "systememoji.SystemEmoji" } }
    };
    return removeNative()
        .then(function () { return files.writeFile("documents", NATIVE_DIR + "/" + jar, NATIVE_JAR, "base64"); })
        .then(function () { return files.writeFile("documents", NATIVE_DIR + "/manifest.json", JSON.stringify(manifest), "utf8"); })
        .then(function () { return callSystem("states.getSlots"); })
        .then(function (slots) {
            return callSystem("states.update", [slots.active, NATIVE_ID, { enabled: true, requiredByUser: true }]);
        });
}

function restart() {
    call("revenge.app.reload").catch(function (e) { V.ui.toasts.showToast("Close Discord from recents and open it again"); });
}

/* ---------- basic mode: menus and messages only ---------- */

var ASSET = /^asset:\/+emoji-([0-9a-f]+(?:-[0-9a-f]+)*)\.png$/;

function emojiOf(source) {
    if (Array.isArray(source)) source = source[0];
    var m = source && typeof source.uri === "string" && ASSET.exec(source.uri);
    return m ? String.fromCodePoint.apply(String, m[1].split("-").map(function (x) { return parseInt(x, 16); })) : null;
}

/* First Android version whose font has these, as [from, to, api]. */
var NEWER = [
    [0x1F972, 0x1F972, 30], [0x1F977, 0x1F978, 30], [0x1F90C, 0x1F90C, 30], [0x1F9A3, 0x1F9A4, 30],
    [0x1F9AB, 0x1F9AD, 30], [0x1F9CB, 0x1F9CB, 30], [0x1F6D6, 0x1F6D7, 30], [0x1F6FB, 0x1F6FC, 30],
    [0x1FA74, 0x1FA74, 30], [0x1FA83, 0x1FA86, 30], [0x1FA96, 0x1FAA8, 30], [0x1FAB0, 0x1FAB6, 30],
    [0x1FAC0, 0x1FAC2, 30], [0x1FAD0, 0x1FAD6, 30],
    [0x1F979, 0x1F979, 33], [0x1F9CC, 0x1F9CC, 33], [0x1F6DD, 0x1F6DF, 33], [0x1F7F0, 0x1F7F0, 33],
    [0x1FA7B, 0x1FA7C, 33], [0x1FAA9, 0x1FAAC, 33], [0x1FAB7, 0x1FABA, 33], [0x1FAC3, 0x1FAC5, 33],
    [0x1FAD7, 0x1FAD9, 33], [0x1FAE0, 0x1FAE7, 33], [0x1FAF0, 0x1FAF6, 33],
    [0x1F6DC, 0x1F6DC, 34], [0x1FA75, 0x1FA77, 34], [0x1FA87, 0x1FA88, 34], [0x1FAAD, 0x1FAAF, 34],
    [0x1FABB, 0x1FABD, 34], [0x1FABF, 0x1FABF, 34], [0x1FACE, 0x1FACF, 34], [0x1FADA, 0x1FADB, 34],
    [0x1FAE8, 0x1FAE8, 34], [0x1FAF7, 0x1FAF8, 34],
    [0x1F6D8, 0x1F6D8, 36], [0x1FA89, 0x1FA8F, 36], [0x1FABE, 0x1FABE, 36], [0x1FAC6, 0x1FACD, 36],
    [0x1FADC, 0x1FADF, 36], [0x1FAE9, 0x1FAEF, 36]
];
var tooNew = {};

function phoneHas(text) {
    if (tooNew[text]) return false;
    var api = Number(RN.Platform.Version) || 0;
    for (var i = 0; i < text.length; i++) {
        var cp = text.codePointAt(i);
        if (cp > 0xFFFF) i++;
        for (var j = 0; j < NEWER.length; j++) {
            if (cp >= NEWER[j][0] && cp <= NEWER[j][1] && api < NEWER[j][2]) return false;
        }
    }
    return true;
}

var IMAGE_ONLY = ["resizeMode", "tintColor", "overlayColor", "objectFit"];

function SystemEmoji(props) {
    var style = RN.StyleSheet.flatten(props.style) || {};
    var known = Math.min(
        typeof style.width === "number" ? style.width : Infinity,
        typeof style.height === "number" ? style.height : Infinity
    );
    var measured = React.useState(0);
    var failed = React.useState(false);
    var size = known !== Infinity ? known : measured[0];

    if (failed[0]) return React.createElement(props.original[0], props.original[1]);

    var box = {};
    Object.keys(style).forEach(function (k) { if (IMAGE_ONLY.indexOf(k) < 0) box[k] = style[k]; });
    box.alignItems = "center";
    box.justifyContent = "center";

    return h(RN.View, {
        style: box,
        accessibilityLabel: props.original[1].accessibilityLabel || props.text,
        onLayout: known !== Infinity ? undefined : function (e) {
            var l = e.nativeEvent.layout;
            measured[1](Math.min(l.width || Infinity, l.height || Infinity) || 0);
        }
    }, size > 0 && size !== Infinity ? h(RN.Text, {
        allowFontScaling: false,
        numberOfLines: 1,
        style: {
            fontSize: size * 0.8, lineHeight: size * 1.1, minWidth: size * 1.3,
            marginHorizontal: -size * 0.15, textAlign: "center", includeFontPadding: false, color: "#000"
        },
        /* One emoji is about as wide as it is tall. Anything else means the font fell apart into pieces or a blank box. */
        onTextLayout: function (e) {
            var line = e.nativeEvent.lines && e.nativeEvent.lines[0];
            var ratio = line ? line.width / (size * 0.8) : 1.2;
            if (ratio < 0.9 || ratio > 1.7) { tooNew[props.text] = true; failed[1](true); }
        }
    }, props.text) : null);
}

function swapElement(args) {
    var props = args[1];
    if (!props || !props.source || args[0] === SystemEmoji || props.onPress || props.children) return;
    var text = emojiOf(props.source);
    if (!text || !phoneHas(text)) return;
    var next = Array.prototype.slice.call(args);
    next[0] = SystemEmoji;
    next[1] = { text: text, style: props.style, original: [args[0], props] };
    return next;
}

function swapNodes(value) {
    if (Array.isArray(value)) return value.map(swapNodes);
    if (!value || typeof value !== "object") return value;
    if (value.type === "emoji" && typeof value.surrogate === "string") {
        return phoneHas(value.surrogate) ? { type: "text", content: value.surrogate } : value;
    }
    var out = {};
    Object.keys(value).forEach(function (k) { out[k] = swapNodes(value[k]); });
    return out;
}

/* Messages made only of emoji are drawn large. Text can't be jumbo, so those become a heading. */
function isJumbo(content) {
    return Array.isArray(content)
        && content.some(function (n) { return n && n.type === "emoji" && n.jumboable; })
        && content.every(function (n) {
            return n && (n.type === "emoji" || n.type === "customEmoji" || (n.type === "text" && !String(n.content).trim()));
        });
}

function swapRows(json) {
    if (typeof json !== "string" || json.indexOf('"surrogate"') < 0) return json;
    return JSON.stringify(JSON.parse(json).map(function (row) {
        if (!row || !row.message) return row;
        var jumbo = isJumbo(row.message.content);
        var next = Object.assign({}, row, { message: swapNodes(row.message) });
        if (jumbo) next.message.content = [{ type: "heading", level: 1, content: next.message.content }];
        return next;
    }));
}

function startBasic() {
    if (!loaded || unpatches.length) return;
    var jsx = V.metro.findByProps("jsx", "jsxs");
    if (jsx) {
        ["jsx", "jsxs"].forEach(function (name) { unpatches.push(V.patcher.before(name, jsx, swapElement)); });
    }
    var chat = nativeModule("NativeChatModule", "DCDChatManager");
    if (chat && chat.updateRows) {
        unpatches.push(V.patcher.before("updateRows", chat, function (args) {
            try {
                var next = Array.prototype.slice.call(args);
                next[1] = swapRows(next[1]);
                return next;
            } catch (e) {
                V.logger.error("System Emoji: could not read a chat row", e);
            }
        }));
    }
}

function stopBasic() {
    unpatches.splice(0).forEach(function (u) { u(); });
}

/* ---------- start and stop ---------- */

function askRestart() {
    try {
        V.ui.alerts.showConfirmationAlert({
            title: "System Emoji is installed",
            content: "Restart Discord once to switch every emoji to your phone's own.",
            confirmText: "Restart now",
            cancelText: "Later",
            onConfirm: restart
        });
    } catch (e) {
        V.ui.toasts.showToast("System Emoji is installed. Restart Discord once.");
    }
}

function settle(next, why) {
    if (!loaded) return;
    setState(next, why);
    if (next !== "full") startBasic();
}

function beginNative() {
    return call("systememoji.status", [true]).catch(function () { return null; }).then(function (status) {
        if (!loaded) return;
        var running = status && status.version === VERSION;

        if (running && status.active) {
            storage.waiting = false;
            settle("full");
            /* Switched off and on in one session: the files are gone, but this session still runs them. */
            return nativeInstalled().then(function (there) { return there ? null : installNative(); });
        }

        if (running) return settle("failed", status.problem);

        var again = storage.waiting === VERSION;
        return (again ? nativeError() : Promise.resolve(null)).then(function (error) {
            if (error) return settle("failed", error);
            return installNative().then(function () {
                storage.waiting = VERSION;
                settle("restart");
                if (!again && loaded) askRestart();
            });
        });
    }).catch(function (e) {
        V.logger.error("System Emoji: native part failed", e);
        settle("failed", e.message);
    });
}

/* ---------- settings page ---------- */

var TEXT = {
    starting: ["Starting", "One moment."],
    full: ["On everywhere", "Messages, reactions, the emoji picker and every menu use your phone's emoji. An emoji your phone's font doesn't have keeps Discord's picture."],
    failed: ["Menus and messages only", "The part that covers reactions and the emoji picker could not start on this version of Discord."],
    restart: ["Restart needed", "Restart Discord once to cover reactions and the emoji picker too. Menus and messages are already switched."],
    basic: ["Menus and messages only", "Reactions and the emoji picker need a newer Revenge. Open Revenge Manager, update Discord there, then turn this plugin off and on."]
};

function Settings() {
    var redraw = React.useReducer(function (n) { return n + 1; }, 0)[1];
    React.useEffect(function () {
        watchers.push(redraw);
        return function () { watchers.splice(watchers.indexOf(redraw), 1); };
    }, []);

    var light = false;
    try { light = V.metro.findByStoreName("ThemeStore").theme === "light"; } catch (e) {}
    var theme = light ? "#1c1c1e" : "#ffffff";
    var faded = { color: theme, opacity: 0.7, fontSize: 15, lineHeight: 21 };

    return h(RN.ScrollView, { contentContainerStyle: { padding: 20, gap: 12 } },
        h(RN.Text, { style: { fontSize: 44, lineHeight: 56, color: theme } }, "\uD83D\uDE00\u2764\uFE0F\uD83D\uDD25\uD83D\uDC4D"),
        h(RN.Text, { style: { color: theme, fontSize: 22, fontWeight: "700" } }, TEXT[state][0]),
        h(RN.Text, { style: faded }, TEXT[state][1]),
        problem ? h(RN.Text, { style: Object.assign({}, faded, { fontSize: 13 }), selectable: true }, "Details: " + problem) : null,
        state === "restart" ? h(RN.Pressable, {
            onPress: restart,
            accessibilityRole: "button",
            style: { backgroundColor: "#5865F2", borderRadius: 24, paddingVertical: 13, alignItems: "center", marginTop: 8 }
        }, h(RN.Text, { style: { color: "#ffffff", fontSize: 16, fontWeight: "600" } }, "Restart Discord")) : null
    );
}

return {
    onLoad: function () {
        loaded = true;
        if (RN.Platform.OS !== "android") return;
        if (loaderSupported()) queue(beginNative);
        else settle("basic");
    },
    onUnload: function () {
        loaded = false;
        stopBasic();
        storage.waiting = false;
        if (loaderSupported()) queue(function () {
            return call("systememoji.status", [false]).catch(function () {}).then(removeNative);
        }).catch(function () {});
    },
    settings: Settings
};
})()
