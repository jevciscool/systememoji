(function () {
"use strict";

var V = vendetta;
var React = V.metro.common.React;
var RN = V.metro.common.ReactNative;
var storage = V.plugin.storage;
var h = function () { return React.createElement.apply(React, arguments); };
var LAZY = Symbol.for("bunny.metro.lazyContext");

var running = false;
var active = {};   /* feature key -> functions that undo it */
var found = {};    /* feature key -> how many of its hooks landed */

/* ---------- helpers ---------- */

/* Runs cb once Discord loads the module. Revenge remembers where modules are, so nothing is loaded early after the first run. */
function waitFor(key, lazy, cb) {
    try {
        var stop = lazy[LAZY].getExports(function (mod) {
            try {
                if (!active[key] || !mod) return;
                cb(mod);
            } catch (e) { V.logger.error("iOS Look: " + key, e); }
        });
        if (typeof stop === "function") active[key].push(stop);
    } catch (e) { /* This Discord version does not have it. */ }
}

function atPath(key, path, cb) {
    waitFor(key, bunny.metro.findByFilePathLazy(path), cb);
}

/* A property that is only a getter passes on another module's export, and can't be patched. */
function owns(mod, name) {
    var d = mod && Object.getOwnPropertyDescriptor(mod, name);
    return !!d && !d.get;
}

/* Finds the module that really defines what `index[name]` passes on. */
function behind(key, index, name, cb) {
    var wanted = index[name];
    if (!wanted) return;
    if (owns(index, name)) return cb(index);
    waitFor(key, bunny.metro.lazy.createLazyModule(bunny.metro.factories.createSimpleFilter(function (mod) {
        try { return owns(mod, name) && mod[name] === wanted; } catch (e) { return false; }
    }, "ios-look:" + name)), cb);
}

function hook(key, kind, holder, name, cb) {
    if (!holder || typeof holder[name] !== "function") return;
    var d = Object.getOwnPropertyDescriptor(holder, name);
    if (d && d.get) return;
    active[key].push(V.patcher[kind](name, holder, cb));
    found[key] = (found[key] || 0) + 1;
}

/* Finds the function React calls to draw a component, through memo and forwardRef. */
function drawer(holder, name) {
    var c = holder && holder[name];
    if (!c) return null;
    if (typeof c === "function") return [holder, name];
    if (typeof c.type === "function") return [c, "type"];
    if (c.type && typeof c.type.render === "function") return [c.type, "render"];
    if (typeof c.render === "function") return [c, "render"];
    return null;
}

function changeProps(key, holder, name, change) {
    var d = drawer(holder, name);
    if (d) hook(key, "before", d[0], d[1], function (args) {
        var next = args[0] && change(args[0]);
        if (!next) return;
        var out = Array.prototype.slice.call(args);
        out[0] = Object.assign({}, args[0], next);
        return out;
    });
}

/* The original still runs, so React's hook order never changes, but its answer is replaced.
   This can't be an "after" patch, because those treat null as "leave it alone". */
function answer(key, holder, name, value) {
    hook(key, "instead", holder, name, function (args, original) {
        original.apply(this, args);
        return value;
    });
}

function drawNothing(key, holder, name) {
    var d = drawer(holder, name);
    if (d) answer(key, d[0], d[1], null);
}

/* ---------- iPhone look ---------- */

function pressedColor() {
    try {
        var tokens = V.metro.findByProps("unsafe_rawColors", "colors");
        var theme = V.metro.findByStoreName("ThemeStore").theme;
        return tokens.internal.resolveSemanticColor(theme, tokens.colors.BG_MOD_STRONG) || "#8080902e";
    } catch (e) { return "#8080902e"; }
}

function taps(key) {
    /* Rows and buttons: a gray highlight while held, in place of Android's ripple. */
    changeProps(key, RN, "Pressable", function (props) {
        var ripple = props.android_ripple;
        if (!ripple) return null;
        var own = props.style;
        var held = ripple.borderless ? { opacity: 0.5 } : ripple.foreground ? { opacity: 0.7 } : null;
        return {
            android_ripple: null,
            style: function (state) {
                var base = typeof own === "function" ? own(state) : own;
                if (!state.pressed) return base;
                if (held) return [base, held];
                var flat = RN.StyleSheet.flatten(base) || {};
                var round = flat.borderRadius == null && typeof ripple.cornerRadius === "number";
                return [base, round ? { backgroundColor: pressedColor(), borderRadius: ripple.cornerRadius }
                                    : { backgroundColor: pressedColor() }];
            }
        };
    });

    /* Discord's own shrink-and-spring effect. Its press handlers ask "is this an iPhone?" and stop if not,
       so the answer is yes, but only for the moment they run. Everything else in Discord still sees Android. */
    var platforms = [];
    var wrapped = new WeakMap();
    function yes() { return true; }
    function asPhone(fn) {
        if (typeof fn !== "function") return fn;
        if (!wrapped.has(fn)) wrapped.set(fn, function () {
            var real = platforms.map(function (p) { return p.isIOS; });
            platforms.forEach(function (p) { p.isIOS = yes; });
            try { return fn.apply(this, arguments); }
            finally { platforms.forEach(function (p, i) { p.isIOS = real[i]; }); }
        });
        return wrapped.get(fn);
    }
    atPath(key, "modules/main_tabs_v2/native/shared_components/util/useIOSPressEffects.tsx", function (effects) {
        ["utils", "lib"].forEach(function (folder) {
            atPath(key, "../discord_common/js/shared/" + folder + "/PlatformUtils.tsx", function (platform) {
                if (owns(platform, "isIOS")) platforms.push(platform);
            });
        });
        hook(key, "after", effects, "useIOSPressEffects", function (_, result) {
            if (result && result.onPressIn) return Object.assign({}, result, {
                onPressIn: asPhone(result.onPressIn), onPressOut: asPhone(result.onPressOut)
            });
        });
    });
}

function headers(key) {
    var centered = function (props) { return props.headerTitleAlign == null ? { headerTitleAlign: "center" } : null; };

    /* React Navigation centers titles on iPhone and puts them on the left on Android, unless a screen says otherwise. */
    waitFor(key, bunny.metro.findByPropsLazy("Header", "HeaderBackButton", "HeaderTitle"), function (elements) {
        behind(key, elements, "Header", function (mod) { changeProps(key, mod, "Header", centered); });

        atPath(key, "design/components/Navigator/native/NavigatorHeader.native.tsx", function (design) {
            if (!design.HeaderBackImage) return;
            behind(key, elements, "HeaderBackButton", function (mod) {
                changeProps(key, mod, "HeaderBackButton", function (props) {
                    return props.backImage ? null : { backImage: function () { return h(design.HeaderBackImage, {}); } };
                });
            });
        });
    });
    /* The same choice for screens that use the phone's own header bar. */
    waitFor(key, bunny.metro.findByNameLazy("HeaderConfig", false), function (mod) { changeProps(key, mod, "default", centered); });
    waitFor(key, bunny.metro.findByPropsLazy("useHeaderConfigProps"), function (mod) { changeProps(key, mod, "useHeaderConfigProps", centered); });
}

/* ---------- blur ---------- */

function blurTo(key, off) {
    atPath(key, "modules/visual_effect_view/native/VisualEffectView.tsx", function (mod) {
        var change = function () { return { android_softwareBlurDisabled: off }; };
        changeProps(key, mod, "default", change);
        if (mod.isBlurDisabled) changeProps(key, mod, "isBlurDisabled", change);
    });
}

/* ---------- speed ---------- */

var STILL = [
    ["getUserAvatarURL", 1], ["getUserAvatarSource", 1], ["getGuildMemberAvatarURL", 1],
    ["getAnimatableSourceWithFallback", 0], ["getGuildBannerURL", 1], ["getGuildBannerSource", 1],
    ["getGuildMemberAvatarURLSimple", 0, "canAnimate"], ["getUserBannerURL", 0, "canAnimate"],
    ["getGuildMemberBannerURL", 0, "canAnimate"], ["getAvatarDecorationURL", 0, "canAnimate"],
    ["getGuildIconURL", 0, "canAnimate"], ["getGuildIconSource", 0, "canAnimate"]
];

function holdersOf(mod) {
    return mod.default && typeof mod.default === "object" && mod.default !== mod ? [mod, mod.default] : [mod];
}

/* Reads as this value on this phone only. Discord's synced account settings stay as they are. */
function setting(key, mod, name, value) {
    if (!mod[name]) return;
    answer(key, mod[name], "getSetting", value);
    answer(key, mod[name], "useSetting", value);
}

var USER_SETTINGS = "modules/user_settings/UserSettings.tsx";

function still(key) {
    atPath(key, "utils/AvatarUtils.tsx", function (mod) {
        holdersOf(mod).forEach(function (holder) {
            STILL.forEach(function (rule) {
                hook(key, "before", holder, rule[0], function (args) {
                    var out = Array.prototype.slice.call(args);
                    if (!rule[2]) { while (out.length <= rule[1]) out.push(undefined); out[rule[1]] = false; }
                    else if (out[0] && typeof out[0] === "object" && out[0][rule[2]]) {
                        out[0] = Object.assign(Object.create(Object.getPrototypeOf(out[0])), out[0], { canAnimate: false });
                    }
                    return out;
                });
            });
        });
    });
    atPath(key, USER_SETTINGS, function (mod) {
        setting(key, mod, "AnimateEmoji", false);
        setting(key, mod, "AnimateStickers", 1); /* 1 = only when tapped */
    });
}

function gifs(key) {
    atPath(key, USER_SETTINGS, function (mod) { setting(key, mod, "GifAutoPlay", false); });
}

function extras(key) {
    ["modules/collectibles/nameplates/native/Nameplate.tsx",
     "modules/collectibles/profile_effects/native/ProfileEffect.tsx",
     "modules/quests/native/QuestDock/QuestDock.tsx"].forEach(function (path) {
        atPath(key, path, function (mod) { drawNothing(key, mod, "default"); });
    });
    waitFor(key, bunny.metro.findByNameLazy("useDisplayNameStyles", false), function (mod) { answer(key, mod, "default", null); });
    var stop = bunny.api.flux.intercept(function (action) {
        if (action.type === "BURST_REACTION_EFFECT_PLAY") return false;
    });
    active[key].push(stop);
    found[key] = (found[key] || 0) + 1;
}

/* ---------- full screen mode ---------- */

/* Android 10 lays fullscreen windows out as if there were no keyboard, and React can't change that, so this part
   runs on Android's side through Revenge's loader. It was written for Android 10, the last version with this setting. */
var NATIVE_VERSION = "1.1.0";
var NATIVE_ID = "ios-look.native";
var NATIVE_JAR = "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";
var NATIVE_DIR = "revenge/plugins/dist/" + NATIVE_ID;
var FULL_SCREEN = RN.Platform.OS === "android" && Number(RN.Platform.Version) === 29;

/* off, starting, on, restart, old (loader) or failed */
var android = { state: "off", why: null };
var watchers = [];

function settle(state, why) {
    android = { state: state, why: why || null };
    watchers.slice().forEach(function (w) { w(); });
}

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
        return reader.readAsDataURL({ revenge: { method: method, args: args || [] }, blobId: "", offset: 0, size: 0 });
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

/* System Emoji waits in the same line, so the two never change the loader's plugin list at the same moment. */
function queue(job) {
    var next = (globalThis.__systemEmojiQueue || Promise.resolve()).then(job);
    globalThis.__systemEmojiQueue = next.catch(function () {});
    return next;
}

function nativeError() {
    return callSystem("list").then(function (list) {
        var own = list.filter(function (p) { return p.manifest && p.manifest.id === NATIVE_ID; })[0];
        var error = own && own.errors && own.errors[0];
        return error ? error.message : null;
    }).catch(function () { return null; });
}

function nativeInstalled() {
    return call("revenge.fs.getConstants").then(function (dirs) {
        return call("revenge.fs.exists", [dirs.files + "/" + NATIVE_DIR + "/manifest.json"]);
    });
}

function removeNative() {
    return call("revenge.fs.getConstants").then(function (dirs) {
        return call("revenge.fs.delete", [dirs.files + "/" + NATIVE_DIR]);
    });
}

function installNative() {
    var files = nativeModule("NativeFileModule", "RTNFileManager", "DCDFileManager");
    var jar = "ios-look-" + NATIVE_VERSION + ".jar";
    var manifest = {
        format: 1,
        id: NATIVE_ID,
        name: "iOS Look",
        description: "Keyboard fix and home bar for full screen mode.",
        author: "jevciscool",
        version: NATIVE_VERSION,
        dependencies: { "revenge.api": {}, "discord": {} },
        dist: { android: { path: jar, "class": "ioslook.FullScreen" } }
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
    call("revenge.app.reload").catch(function () { V.ui.toasts.showToast("Close Discord from recents and open it again"); });
}

function askRestart() {
    try {
        V.ui.alerts.showConfirmationAlert({
            title: "iOS Look is almost ready",
            content: "Restart Discord once to turn on the keyboard fix and the home bar.",
            confirmText: "Restart now",
            cancelText: "Later",
            onConfirm: restart
        });
    } catch (e) { V.ui.toasts.showToast("iOS Look: restart Discord once."); }
}

function themeStore() {
    try { return V.metro.findByStoreName("ThemeStore"); } catch (e) { return null; }
}

function isDark() {
    var store = themeStore();
    return !store || store.theme !== "light";
}

/* Tells the Android side what the switches and sliders say. */
function send(off) {
    return call("ioslook.set", [
        !off && isOn(part("keyboard")), !off && isOn(part("bar")),
        /* Hidden means parked below the screen's edge. The space is reserved either way. */
        amount("space"), isOn(part("barHidden")) ? -100 : amount("position"), amount("gap"), isDark()
    ]);
}

function resend() {
    if (android.state === "on") send().catch(function (e) { V.logger.error("iOS Look: full screen", e); });
}

function startNative() {
    settle("starting");
    return send().catch(function () { return null; }).then(function (status) {
        if (!running) return;
        var current = status && status.version === NATIVE_VERSION;
        if (current && status.active) {
            storage.waiting = false;
            settle("on");
            /* Switched off and on in one session: the files are gone, but this session still runs them. */
            return nativeInstalled().then(function (there) { return there ? null : installNative(); });
        }
        if (current) return settle("failed", status.problem);

        var again = storage.waiting === NATIVE_VERSION;
        return (again ? nativeError() : Promise.resolve(null)).then(function (error) {
            if (error) return settle("failed", error);
            return installNative().then(function () {
                storage.waiting = NATIVE_VERSION;
                settle("restart");
                if (!again && running) askRestart();
            });
        });
    }).catch(function (e) {
        V.logger.error("iOS Look: full screen", e);
        settle("failed", e.message);
    });
}

/* ---------- switches ---------- */

var PARTS = [
    { group: "iPhone look", key: "taps", on: true, title: "iPhone taps", sub: "Rows turn gray and buttons spring back, with no ripple", run: taps },
    { group: "iPhone look", key: "headers", on: true, title: "iPhone headers", sub: "Centered titles and Discord's own back arrow", run: headers },
    { group: "iPhone look", key: "blur", on: false, title: "Blur", sub: "Blurs behind bars and sheets. Can lag on older phones" },
    { group: "Full screen mode", key: "keyboard", on: true, title: "Keyboard fix", sub: "The header and message box stay in place while you type" },
    { group: "Full screen mode", key: "bar", on: true, title: "Home bar", sub: "Shows while your phone's own bar is hidden" },
    { group: "Full screen mode", key: "barHidden", of: "bar", on: false, title: "Hide the bar, keep the space", sub: "Only the empty space at the bottom stays" },
    { group: "Speed", key: "still", on: true, title: "Still pictures", sub: "Avatars, server icons, emoji and stickers don't move", run: still },
    { group: "Speed", key: "gifs", on: true, title: "Paused GIFs", sub: "GIFs in chat don't play by themselves", run: gifs },
    { group: "Speed", key: "extras", on: true, title: "Hide extras", sub: "Nameplates, profile effects, name effects, the quest bar and Super Reaction animations", run: extras }
];

/* In dp, which match an iPhone's points. 34 and 8 are the iPhone's own. */
var AMOUNTS = [
    { key: "space", of: "bar", title: "Space at the bottom", from: 0, to: 60, normal: 34 },
    { key: "position", of: "bar", title: "Home bar height from the edge", from: 0, to: 40, normal: 8 },
    { key: "gap", of: "keyboard", title: "Extra gap above the keyboard", from: -20, to: 40, normal: 0 }
];

function part(key) {
    return PARTS.filter(function (p) { return p.key === key; })[0];
}

function amount(key) {
    var a = AMOUNTS.filter(function (x) { return x.key === key; })[0];
    return typeof storage[key] === "number" ? Math.max(a.from, Math.min(a.to, storage[key])) : a.normal;
}

function isNative(part) {
    return part.key === "keyboard" || part.key === "bar" || part.key === "barHidden";
}

function isOn(part) {
    return storage[part.key] === undefined ? part.on : !!storage[part.key];
}

function undo(key) {
    (active[key] || []).splice(0).reverse().forEach(function (u) { try { u(); } catch (e) {} });
    delete active[key];
    delete found[key];
}

function apply(part) {
    if (isNative(part)) return resend();
    undo(part.key);
    if (!running) return;
    /* Blur is always decided: real blur when on, a flat and much cheaper color when off. */
    if (part.key === "blur") { active.blur = []; blurTo("blur", !isOn(part)); return; }
    if (!isOn(part)) return;
    active[part.key] = [];
    try { part.run(part.key); } catch (e) { V.logger.error("iOS Look: " + part.key, e); }
}

/* ---------- settings page ---------- */

function Slider(props) {
    var a = props.amount;
    var size = React.useRef(1);
    var start = React.useRef(0);
    var state = React.useState(amount(a.key));
    var value = state[0];
    var share = (value - a.from) / (a.to - a.from);

    function pick(x) {
        var next = Math.round(a.from + Math.max(0, Math.min(1, x / size.current)) * (a.to - a.from));
        if (next === amount(a.key)) return;
        storage[a.key] = next;
        state[1](next);
        resend();
    }

    function nudge(by) {
        pick((amount(a.key) + by - a.from) / (a.to - a.from) * size.current);
    }

    var text = { color: props.color, fontSize: 15 };
    return h(RN.View, { style: { paddingHorizontal: 16, paddingVertical: 10 } },
        h(RN.View, { style: { flexDirection: "row", justifyContent: "space-between" } },
            h(RN.Text, { style: text }, a.title),
            h(RN.Text, { style: Object.assign({ opacity: 0.6 }, text) }, String(value))
        ),
        h(RN.View, {
            accessible: true,
            accessibilityRole: "adjustable",
            accessibilityLabel: a.title,
            accessibilityValue: { min: a.from, max: a.to, now: value },
            accessibilityActions: [{ name: "increment" }, { name: "decrement" }],
            onAccessibilityAction: function (e) { nudge(e.nativeEvent.actionName === "increment" ? 1 : -1); },
            onLayout: function (e) { size.current = Math.max(1, e.nativeEvent.layout.width - 28); },
            onStartShouldSetResponder: function () { return true; },
            onMoveShouldSetResponder: function () { return true; },
            onResponderTerminationRequest: function () { return false; },
            onResponderGrant: function (e) {
                start.current = e.nativeEvent.locationX - 14 - e.nativeEvent.pageX;
                pick(e.nativeEvent.locationX - 14);
            },
            onResponderMove: function (e) { pick(e.nativeEvent.pageX + start.current); },
            style: { height: 44, justifyContent: "center" }
        },
            /* Touches land on the row above, never on these, so locationX always counts from its left edge. */
            h(RN.View, { pointerEvents: "none", style: { height: 4, borderRadius: 2, marginHorizontal: 14, backgroundColor: "#80809040" } },
                h(RN.View, { style: { height: 4, borderRadius: 2, width: share * 100 + "%", backgroundColor: "#5865f2" } }),
                h(RN.View, { style: {
                    position: "absolute", left: share * 100 + "%", top: -12, marginLeft: -14, width: 28, height: 28,
                    borderRadius: 14, backgroundColor: "#ffffff", elevation: 3
                } })
            )
        )
    );
}

var NATIVE_TEXT = {
    starting: "Starting.",
    restart: "Restart Discord once to turn these on.",
    old: "These need a newer Revenge. Open Revenge Manager, update Discord there, then turn this plugin off and on.",
    failed: "These could not start on this version of Discord."
};

function FullScreenExtras(props) {
    var color = isDark() ? "#ffffff" : "#1c1c1e";
    var small = { color: color, opacity: 0.7, fontSize: 13, lineHeight: 18, paddingHorizontal: 4 };
    if (android.state !== "on") {
        return h(RN.View, { style: { gap: 10 } },
            h(RN.Text, { style: small }, NATIVE_TEXT[android.state] || ""),
            android.why ? h(RN.Text, { style: small, selectable: true }, "Details: " + android.why) : null,
            android.state === "restart" ? h(RN.Pressable, {
                onPress: restart,
                accessibilityRole: "button",
                style: { backgroundColor: "#5865f2", borderRadius: 24, paddingVertical: 13, alignItems: "center" }
            }, h(RN.Text, { style: { color: "#ffffff", fontSize: 16, fontWeight: "600" } }, "Restart Discord")) : null
        );
    }
    var shown = AMOUNTS.filter(function (a) {
        return isOn(part(a.of)) && !(a.key === "position" && isOn(part("barHidden")));
    });
    if (!shown.length) return null;
    return h(RN.View, { style: { borderRadius: 16, backgroundColor: "#80809024", paddingVertical: 6 } },
        shown.map(function (a) { return h(Slider, { key: a.key + props.round, amount: a, color: color }); }),
        h(RN.Pressable, {
            onPress: function () {
                AMOUNTS.forEach(function (a) { storage[a.key] = a.normal; });
                resend();
                props.reset();
            },
            accessibilityRole: "button",
            style: { alignSelf: "center", paddingVertical: 12, paddingHorizontal: 20 }
        }, h(RN.Text, { style: { color: color, opacity: 0.7, fontSize: 14 } }, "Reset to iPhone sizes"))
    );
}

function Settings() {
    var redraw = React.useReducer(function (n) { return n + 1; }, 0)[1];
    var round = React.useReducer(function (n) { return n + 1; }, 0);
    React.useEffect(function () {
        watchers.push(redraw);
        return function () { watchers.splice(watchers.indexOf(redraw), 1); };
    }, []);
    var ui = {};
    try { var c = bunny.metro.common.components; ui = { Group: c.TableRowGroup, Row: c.TableSwitchRow }; } catch (e) {}

    var groups = [];
    PARTS.forEach(function (part) {
        if (isNative(part) && !FULL_SCREEN) return;
        if (part.of && !isOn(PARTS.filter(function (p) { return p.key === part.of; })[0])) return;
        var last = groups[groups.length - 1];
        if (!last || last.title !== part.group) groups.push(last = { title: part.group, rows: [], native: isNative(part) });
        var missing = active[part.key] && !found[part.key];
        last.rows.push(h(ui.Row, {
            key: part.key,
            label: part.title,
            subLabel: missing ? "Not used yet, or this Discord version doesn't have it" : part.sub,
            value: isOn(part),
            onValueChange: function (value) {
                storage[part.key] = value;
                apply(part);
                redraw();
            }
        }));
    });

    return h(RN.ScrollView, { contentContainerStyle: { padding: 16, paddingBottom: 48, gap: 24 } },
        groups.map(function (g) {
            return h(RN.View, { key: g.title, style: { gap: 12 } },
                h(ui.Group, { title: g.title }, g.rows),
                g.native ? h(FullScreenExtras, { round: round[0], reset: round[1] }) : null
            );
        }),
        h(RN.Text, { style: { color: "#8e8e93", fontSize: 13, lineHeight: 18, paddingHorizontal: 4 } },
            "Screens that are already open change after you leave them and come back. Restart Discord to change everything at once.")
    );
}

return {
    onLoad: function () {
        running = true;
        if (RN.Platform.OS !== "android") return;
        PARTS.forEach(function (part) { if (!isNative(part)) apply(part); });
        if (!FULL_SCREEN) return;
        if (!loaderSupported()) return settle("old");
        queue(startNative);
        var store = themeStore();
        if (store && store.addChangeListener) {
            store.addChangeListener(resend);
            active.theme = [function () { store.removeChangeListener(resend); }];
        }
    },
    onUnload: function () {
        running = false;
        PARTS.forEach(function (part) { if (!isNative(part)) undo(part.key); });
        undo("theme");
        if (!FULL_SCREEN || !loaderSupported()) return;
        storage.waiting = false;
        settle("off");
        queue(function () { return send(true).catch(function () {}).then(removeNative); }).catch(function () {});
    },
    settings: Settings
};
})()