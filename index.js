(function () {
"use strict";

var V = vendetta;
var VERSION = "1.0.0";
var NATIVE_ID = "system-emoji.native";
var NATIVE_JAR = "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";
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