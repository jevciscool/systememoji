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

/* Finds the module that really defines what `index[name]` passes on. It may call it something else, such as "default". */
function behind(key, index, name, cb, as) {
    var wanted = index[name];
    var own = as || name;
    if (!wanted) return;
    if (owns(index, name)) return cb(index);
    waitFor(key, bunny.metro.lazy.createLazyModule(bunny.metro.factories.createSimpleFilter(function (mod) {
        try { return owns(mod, own) && mod[own] === wanted; } catch (e) { return false; }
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

/* Discord asks "is this an iPhone?" or "is this Android?" all over the place. This wraps a function so that one of the
   two gets another answer, but only for the moment it runs. Everything else in Discord still sees Android. */
function pretend(key, question, answer) {
    var platforms = [];
    var wrapped = new WeakMap();
    function other() { return answer; }
    ["utils", "lib"].forEach(function (folder) {
        atPath(key, "../discord_common/js/shared/" + folder + "/PlatformUtils.tsx", function (platform) {
            if (owns(platform, question)) platforms.push(platform);
        });
    });
    return function (fn) {
        if (typeof fn !== "function") return fn;
        if (!wrapped.has(fn)) wrapped.set(fn, function () {
            var real = platforms.map(function (p) { return p[question]; });
            platforms.forEach(function (p) { p[question] = other; });
            try { return fn.apply(this, arguments); }
            finally { platforms.forEach(function (p, i) { p[question] = real[i]; }); }
        });
        return wrapped.get(fn);
    };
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

    /* Discord's own shrink-and-spring effect. Its press handlers stop unless this is an iPhone. */
    atPath(key, "modules/main_tabs_v2/native/shared_components/util/useIOSPressEffects.tsx", function (effects) {
        var asPhone = pretend(key, "isIOS", true);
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

/* The iPhone's loading wheel: 8 round spokes that fade out behind the brightest one, which jumps on 8 times a second. */
var SPOKES = [0, 1, 2, 3, 4, 5, 6, 7];

function eighths(t) { return Math.floor(t * 8) / 8; }

function Spinner(props) {
    var turn = React.useRef(null);
    if (!turn.current) turn.current = new RN.Animated.Value(0);
    var going = props.animating !== false;
    var box = props.size === "large" ? 36 : typeof props.size === "number" ? props.size : 20;
    /* React Native's iPhone side leaves the wheel at 20 when a screen asks for a size in numbers. */
    var size = props.size === "large" ? 36 : Math.min(20, box);

    React.useEffect(function () {
        if (!going) return;
        turn.current.setValue(0);
        var loop = RN.Animated.loop(RN.Animated.timing(turn.current, {
            toValue: 1, duration: 1000, easing: eighths, useNativeDriver: true, isInteraction: false
        }), { iterations: -1 });
        loop.start();
        return function () { loop.stop(); };
    }, [going]);

    var width = size * 0.116;
    var length = size / 3;
    var rest = Object.assign({}, props);
    ["animating", "color", "hidesWhenStopped", "size", "style", "outer"].forEach(function (name) { delete rest[name]; });
    return h(RN.View, Object.assign({ accessibilityRole: "progressbar" }, rest, {
        ref: props.outer,
        style: [{ alignItems: "center", justifyContent: "center" }, props.style]
    }),
        h(RN.View, { style: { width: box, height: box, alignItems: "center", justifyContent: "center" } },
            going || props.hidesWhenStopped === false ? h(RN.Animated.View, {
                style: { width: size, height: size, transform: [{ rotate: turn.current.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }
            }, SPOKES.map(function (i) {
                return h(RN.View, { key: i, style: {
                    position: "absolute", left: (size - width) / 2, top: (size - length) / 2, width: width, height: length,
                    borderRadius: width / 2, backgroundColor: props.color || "#999999", opacity: 0.27 + 0.58 * i / 7,
                    transform: [{ rotate: i * 45 + "deg" }, { translateY: (length - size) / 2 }]
                } });
            })) : null
        )
    );
}

function spinner(key) {
    function swap(holder, name) {
        var d = drawer(holder, name);
        if (d) hook(key, "instead", d[0], d[1], function (args) {
            var props = args[0] || {};
            return h(Spinner, Object.assign({}, props, { ref: undefined, outer: args[1] || props.ref }));
        });
    }
    /* Newer React Native versions make it a plain function, which can only be replaced where it is defined. */
    if (typeof RN.ActivityIndicator === "function") behind(key, RN, "ActivityIndicator", function (mod) { swap(mod, "default"); }, "default");
    else swap({ it: RN.ActivityIndicator }, "it");
}

/* On Android every vibration is the same light tick. On iPhone Discord uses a stronger one for holding and picking up, and
   a double one for dropping. Taps stay as they are: their iPhone vibration doesn't exist on Android. */
function haptics(key) {
    atPath(key, "modules/haptics/HapticUtils.native.tsx", function (utils) {
        var types = utils.HapticFeedbackTypes;
        if (!types) return;
        var asPhone = pretend(key, "isAndroid", false);
        hook(key, "instead", utils, "triggerHapticFeedback", function (args, original) {
            return (args[0] === types.IMPACT_LIGHT ? original : asPhone(original)).apply(this, args);
        });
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
var NATIVE_VERSION = "1.3.1";
var NATIVE_ID = "ios-look.native";
var NATIVE_JAR = "__NATIVE_JAR__";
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
        description: "Bouncy scrolling and a thin scroll bar, and the status bar space, keyboard fix and home bar for full screen mode.",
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
            content: "Restart Discord once to turn on scrolling and full screen features.",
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
        amount("space"), isOn(part("barHidden")) ? -100 : amount("position"), amount("gap"), isDark(), !off && isOn(part("bounce")),
        !off && isOn(part("top")) ? amount("above") : -1, !off && isOn(part("tapTop")), !off && isOn(part("thin"))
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

/* ---------- open photos ---------- */

/* On an iPhone a photo covers the whole screen. Here the chat's header and bottom could stay on top of it, so the Android
   side hides the screens under a photo once it has opened, and brings them back when it is dragged or closed. */
var PHOTO_NAME = "ios-look-photo";
var PHOTO_OPENS = 450;

function tellPhoto(args) {
    if (android.state !== "on") return Promise.resolve(null);
    return call("ioslook.photo", args).catch(function (e) { V.logger.error("iOS Look: photo", e); return null; });
}

function PhotoFrame(props) {
    React.useEffect(function () {
        var opened = setTimeout(function () { tellPhoto([true]); }, PHOTO_OPENS);
        var looked = setTimeout(function () {
            tellPhoto([]).then(function (report) { if (report && running) storage.photo = String(report); });
        }, PHOTO_OPENS + 800);
        return function () {
            clearTimeout(opened);
            clearTimeout(looked);
            tellPhoto([false]);
        };
    }, []);
    return h(RN.View, {
        testID: PHOTO_NAME, collapsable: false, pointerEvents: "box-none",
        style: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }
    }, props.children);
}

function photos(key) {
    atPath(key, "modules/media_viewer/native/components/MediaViewer.tsx", function (mod) {
        var d = drawer(mod, "default");
        if (d) hook(key, "after", d[0], d[1], function (_, viewer) { if (viewer) return h(PhotoFrame, null, viewer); });
    });
    /* The close button and the back button fade the photo out, which should show the chat again. */
    var closers = new WeakMap();
    atPath(key, "modules/media_viewer/native/useMediaViewerPanGesture.tsx", function (mod) {
        hook(key, "after", mod, "useMediaViewerPanGestureConfig", function (_, config) {
            var close = config && config.dismiss;
            if (typeof close !== "function") return;
            if (!closers.has(close)) closers.set(close, function () {
                tellPhoto([false]);
                return close.apply(this, arguments);
            });
            return Object.assign({}, config, { dismiss: closers.get(close) });
        });
    });
}

/* ---------- switches ---------- */

var PARTS = [
    { group: "iPhone look", key: "taps", on: true, title: "iPhone taps", sub: "Rows turn gray and buttons spring back, with no ripple", run: taps },
    { group: "iPhone look", key: "headers", on: true, title: "iPhone headers", sub: "Centered titles and Discord's own back arrow", run: headers },
    { group: "iPhone look", key: "slide", on: true, title: "iPhone screen slide", sub: "A new screen pushes the old one aside", run: slide },
    { group: "iPhone look", key: "bounce", android: true, on: true, title: "Bouncy scrolling", sub: "Lists stretch and spring back at the end, with no glow" },
    { group: "iPhone look", key: "thin", android: true, on: true, title: "iPhone scroll bar", sub: "Thin and round. Shows once you move a list" },
    { group: "iPhone look", key: "spinner", on: true, title: "iPhone loading wheel", sub: "Spokes in place of Android's circle", run: spinner },
    { group: "iPhone look", key: "haptics", on: true, title: "iPhone vibrations", sub: "Stronger when you hold or pick something up, double when you drop it", run: haptics },
    { group: "iPhone look", key: "fade", on: false, title: "Top fade", sub: "Messages fade out under the header. Not from Discord's iPhone app", run: fade },
    { group: "iPhone look", key: "blur", on: false, title: "Blur", sub: "Blurs behind bars and sheets. Can lag on older phones" },
    { group: "Full screen mode", key: "top", android: true, on: true, title: "Space for the status bar", sub: "Keeps Discord's header below it, as on an iPhone" },
    { group: "Full screen mode", key: "tapTop", android: true, on: true, title: "Tap the top to scroll up", sub: "Tap where the status bar is and the list goes to its top" },
    { group: "Full screen mode", key: "keyboard", android: true, on: true, title: "Keyboard fix", sub: "The header and message box stay in place while you type" },
    { group: "Full screen mode", key: "bar", android: true, on: true, title: "Home bar", sub: "Shows while your phone's own bar is hidden" },
    { group: "Full screen mode", key: "barHidden", android: true, of: "bar", on: false, title: "Hide the bar, keep the space", sub: "Only the empty space at the bottom stays" },
    { group: "Speed", key: "still", on: true, title: "Still pictures", sub: "Avatars, server icons, emoji and stickers don't move", run: still },
    { group: "Speed", key: "gifs", on: true, title: "Paused GIFs", sub: "GIFs in chat don't play by themselves", run: gifs },
    { group: "Speed", key: "extras", on: true, title: "Hide extras", sub: "Nameplates, profile effects, name effects, the quest bar and Super Reaction animations", run: extras }
];

/* In dp, which match an iPhone's points. 47, 34 and 8 are the iPhone's own. */
var AMOUNTS = [
    { key: "above", of: "top", title: "Space at the top", from: 0, to: 70, normal: 47 },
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

/* Kinds and sizes of what was on screen behind the last photo, for when a photo still looks wrong. */
function PhotoReport() {
    if (android.state !== "on" || !storage.photo) return null;
    var color = isDark() ? "#ffffff" : "#1c1c1e";
    return h(RN.Pressable, {
        onPress: function () {
            V.metro.common.clipboard.setString(storage.photo);
            V.ui.toasts.showToast("Copied");
        },
        accessibilityRole: "button",
        style: { alignSelf: "center", paddingVertical: 12, paddingHorizontal: 20 }
    }, h(RN.Text, { style: { color: color, opacity: 0.7, fontSize: 14, textAlign: "center" } }, "Photos still look wrong? Copy a report"));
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
            subLabel: isNative(part) && !last.extras && android.state !== "on" ? "Needs the restart or update described under Full screen mode"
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
                g.extras ? h(FullScreenExtras, { round: round[0], reset: round[1] }) : null,
                g.extras ? h(PhotoReport) : null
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
        active.photos = [];
        photos("photos");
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
        undo("photos");
        if (!FULL_SCREEN || !loaderSupported()) return;
        storage.waiting = false;
        settle("off");
        queue(function () { return send(true).catch(function () {}).then(removeNative); }).catch(function () {});
    },
    settings: Settings
};
})()
