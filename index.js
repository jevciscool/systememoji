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
var NATIVE_VERSION = "1.3.0";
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