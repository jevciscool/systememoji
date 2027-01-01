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

/* On iPhone a new screen pushes the old one aside. Android's slide covers it while it stands still. */
var PUSHES = { "default": 1, slide_from_right: 1, simple_push: 1 };

function slide(key) {
    /* Screens drawn by Android. An animation name the library doesn't know would crash Discord, and every version that
       runs on React Native 0.78 or newer knows this one. */
    var version = (RN.Platform.constants || {}).reactNativeVersion || {};
    if (version.major > 0 || version.minor >= 78) waitFor(key, bunny.metro.findByPropsLazy("InnerScreen", "ScreenContext"), function (screens) {
        changeProps(key, screens, "InnerScreen", function (props) {
            var push = props.stackPresentation == null || props.stackPresentation === "push";
            var animation = props.stackAnimation == null && props.isNativeStack ? "default" : props.stackAnimation;
            return push && PUSHES[animation] ? { stackAnimation: "ios_from_right" } : null;
        });
    });
    /* Screens drawn by React. They all read one shared preset, so it takes the iPhone's values for a while. */
    waitFor(key, bunny.metro.findByPropsLazy("SlideFromRightIOS", "DefaultTransition"), function (presets) {
        var shared = presets.DefaultTransition;
        if (!shared || !presets.SlideFromRightIOS || shared === presets.SlideFromRightIOS) return;
        var own = Object.assign({}, shared);
        Object.assign(shared, presets.SlideFromRightIOS);
        active[key].push(function () { Object.assign(shared, own); });
        found[key] = (found[key] || 0) + 1;
    });
}

/* A short fade where messages meet the header. This one is not from Discord's iPhone app. */
var FADE_STEPS = 16;

function chatColor() {
    try {
        var tokens = V.metro.findByProps("unsafe_rawColors", "colors");
        var theme = V.metro.findByStoreName("ThemeStore").theme;
        var color = tokens.colors.CHANNEL_BACKGROUND_DEFAULT || tokens.colors.BACKGROUND_PRIMARY;
        return tokens.internal.resolveSemanticColor(theme, color) || null;
    } catch (e) { return null; }
}

function Fade() {
    var color = chatColor();
    if (!color) return null;
    var steps = [];
    for (var i = 0; i < FADE_STEPS; i++) {
        var left = 1 - (i + 0.5) / FADE_STEPS;
        steps.push(h(RN.View, { key: i, style: { height: 2, backgroundColor: color, opacity: left * left * (3 - 2 * left) } }));
    }
    return h(RN.View, { pointerEvents: "none", style: { position: "absolute", top: 0, left: 0, right: 0 } }, steps);
}

function fade(key) {
    atPath(key, "modules/chat/native/ChatView.tsx", function (mod) {
        var d = drawer(mod, "default");
        if (d) hook(key, "after", d[0], d[1], function (_, chat) {
            if (chat) return h(RN.View, { style: { flex: 1 } }, chat, h(Fade));
        });
    });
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
var NATIVE_VERSION = "1.2.0";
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
        description: "Bouncy scrolling, and the keyboard fix and home bar for full screen mode.",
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
            content: "Restart Discord once to turn on bouncy scrolling, the keyboard fix and the home bar.",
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
        amount("space"), isOn(part("barHidden")) ? -100 : amount("position"), amount("gap"), isDark(), !off && isOn(part("bounce"))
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
    { group: "iPhone look", key: "slide", on: true, title: "iPhone screen slide", sub: "A new screen pushes the old one aside", run: slide },
    { group: "iPhone look", key: "bounce", android: true, on: true, title: "Bouncy scrolling", sub: "Lists stretch and spring back at the end, with no glow" },
    { group: "iPhone look", key: "fade", on: false, title: "Top fade", sub: "Messages fade out under the header. Not from Discord's iPhone app", run: fade },
    { group: "iPhone look", key: "blur", on: false, title: "Blur", sub: "Blurs behind bars and sheets. Can lag on older phones" },
    { group: "Full screen mode", key: "keyboard", android: true, on: true, title: "Keyboard fix", sub: "The header and message box stay in place while you type" },
    { group: "Full screen mode", key: "bar", android: true, on: true, title: "Home bar", sub: "Shows while your phone's own bar is hidden" },
    { group: "Full screen mode", key: "barHidden", android: true, of: "bar", on: false, title: "Hide the bar, keep the space", sub: "Only the empty space at the bottom stays" },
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
    return !!part.android;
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
        if (!last || last.title !== part.group) groups.push(last = { title: part.group, rows: [], extras: part.group === "Full screen mode" });
        var missing = active[part.key] && !found[part.key];
        last.rows.push(h(ui.Row, {
            key: part.key,
            label: part.title,
            subLabel: part.key === "bounce" && android.state !== "on" ? "Needs the restart or update described under Full screen mode"
                : missing ? "Not used yet, or this Discord version doesn't have it" : part.sub,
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
                g.extras ? h(FullScreenExtras, { round: round[0], reset: round[1] }) : null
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