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