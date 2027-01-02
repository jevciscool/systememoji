(function () {
"use strict";

var V = vendetta;
var React = V.metro.common.React;
var RN = V.metro.common.ReactNative;
var storage = V.plugin.storage;
var h = function () { return React.createElement.apply(React, arguments); };

var NATIVE_VERSION = "1.0.0";
var NATIVE_ID = "discord-boost.native";
var NATIVE_JAR = "__NATIVE_JAR__";
var NATIVE_DIR = "revenge/plugins/dist/" + NATIVE_ID;
var KEEP = 8;

var running = false;
var loadedAt = 0;
/* off, starting, on, restart, old (loader) or failed */
var state = "off";
var why = null;
/* What the Android side said last. */
var info = null;
var testing = null;
var watchers = [];
var timers = [];

function changed() { watchers.slice().forEach(function (w) { w(); }); }

function settle(next, reason) {
    state = next;
    why = reason || null;
    changed();
}

function toast(text) { try { V.ui.toasts.showToast(text); } catch (e) {} }

function later(ms, job) {
    var id = setTimeout(function () {
        timers.splice(timers.indexOf(id), 1);
        if (running) job();
    }, ms);
    timers.push(id);
}

/* ---------- talking to the Android side ---------- */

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

/* System Emoji and iOS Look wait in the same line, so they never change the loader's plugin list at the same moment. */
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
    var jar = "discord-boost-" + NATIVE_VERSION + ".jar";
    var manifest = {
        format: 1,
        id: NATIVE_ID,
        name: "Discord Boost",
        description: "Compiles Discord and times it.",
        author: "jevciscool",
        version: NATIVE_VERSION,
        dependencies: { "revenge.api": {}, "discord": {} },
        dist: { android: { path: jar, "class": "discordboost.Boost" } }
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
    call("revenge.app.reload").catch(function () { toast("Close Discord from recents and open it again"); });
}

function ask(title, content, confirm, job) {
    try {
        V.ui.alerts.showConfirmationAlert({ title: title, content: content, confirmText: confirm, cancelText: "Later", onConfirm: job });
    } catch (e) { toast(title); }
}

function native(what) {
    return call("discordboost.run", [what || ""]).then(function (answer) {
        if (!answer || answer.version !== NATIVE_VERSION) throw new Error("No answer");
        info = answer;
        changed();
        return answer;
    });
}

/* ---------- compiling ---------- */

function compiled() { return !!info && info.filter === "speed"; }

function inUse() { return compiled() && !!info.runs; }

function compile() {
    storage.wanted = true;
    return native("compile").then(follow).catch(function (e) { toast(e.message); });
}

/* Looks again every two seconds until Android is done. */
function follow() {
    if (!running) return;
    if (info.busy) return later(2000, function () { native().then(follow).catch(follow); });
    if (info.error) return toast("Not compiled: " + info.error);
    if (compiled() && !info.runs) ask("Discord is compiled", "Restart it once to use the faster version.", "Restart now", restart);
}

function undo() {
    storage.wanted = false;
    native("undo").then(function () {
        ask("Compiled version removed", "Restart Discord to go back to how it was.", "Restart now", restart);
    }).catch(function (e) { toast(e.message); });
}

/* ---------- timing ---------- */

function bucket() { return inUse() ? "after" : "before"; }

function remember(kind, value) {
    var all = Object.assign({}, storage[kind]);
    all[bucket()] = (all[bucket()] || []).concat([value]).slice(-KEEP);
    storage[kind] = all;
    changed();
}

function middle(list, pick) {
    var numbers = list.map(pick).filter(function (n) { return typeof n === "number"; }).sort(function (a, b) { return a - b; });
    return numbers.length ? numbers[Math.floor((numbers.length - 1) / 2)] : null;
}

/* Calls back with the moment Discord stopped stuttering: the start of its first calm second and a half. */
function calm(done) {
    var from = Date.now();
    var last = from;
    var since = from;
    function tick() {
        var now = Date.now();
        if (now - last > 90) since = now;
        last = now;
        if (now - since >= 1500) return done(since);
        if (now - from > 60000) return done(null);
        later(30, tick);
    }
    later(30, tick);
}

function timeStart() {
    var born = Date.now() - info.age;
    var load = loadedAt - born;
    /* Skips starts that a notification caused, and the plugin being switched on by hand. */
    if (!info.opened || load > 60000) return;
    calm(function (at) { remember("starts", { load: load, calm: at && at - born }); });
}

/* Times Discord's own event handlers, so the slowest ones show up by name. */
function watchEvents() {
    var spent = {};
    var depth = 0;
    var flux = V.metro.common.FluxDispatcher;
    var from = 0;
    var undos = [
        V.patcher.before("dispatch", flux, function () { if (!depth++) from = Date.now(); }),
        V.patcher.after("dispatch", flux, function (args) {
            if (--depth) return;
            var type = args[0] && args[0].type || "unknown";
            var entry = spent[type] || (spent[type] = { times: 0, ms: 0 });
            entry.times++;
            entry.ms += Date.now() - from;
        })
    ];
    return function () {
        undos.forEach(function (u) { u(); });
        return Object.keys(spent).map(function (k) { return { type: k, times: spent[k].times, ms: spent[k].ms }; })
            .filter(function (e) { return e.ms > 0; })
            .sort(function (a, b) { return b.ms - a.ms; }).slice(0, 8);
    };
}

/* Two counters side by side: frames Android drew late, and time Discord's JavaScript was too busy to answer. */
function scrollTest() {
    if (testing) return;
    testing = "ready";
    changed();
    toast("Open a busy chat. The test starts in 5 seconds");
    later(5000, function () {
        testing = "on";
        changed();
        toast("Scroll up and down now, for 15 seconds");
        var stuck = 0;
        var last = Date.now();
        var began = last;
        var beat = setInterval(function () {
            var now = Date.now();
            if (now - last > 50) stuck += now - last - 16;
            last = now;
        }, 16);
        var events = watchEvents();
        function finish(send) {
            clearInterval(beat);
            var top = events();
            testing = null;
            finishTest = null;
            if (!send) return;
            var spent = Date.now() - began;
            native("result").then(function (r) {
                if (!r.frames) return toast("No frames were measured. Scroll while the test runs");
                remember("scrolls", {
                    slow: r.slow, middle: r.middle, bad: r.bad, worst: r.worst, frozen: r.frozen, frames: r.frames,
                    stuck: Math.round(1000 * stuck / spent) / 10
                });
                storage.events = top;
                toast("Slow frames: " + r.slow + "%. See the plugin's settings");
            }).catch(function (e) { toast(e.message); }).then(changed);
        }
        finishTest = finish;
        native("watch").catch(function () {});
        later(15000, function () { finish(true); });
    });
}

var finishTest = null;

/* ---------- starting ---------- */

function startNative() {
    settle("starting");
    return native().catch(function () { return null; }).then(function (answer) {
        if (!running) return;
        if (answer) {
            storage.waiting = false;
            settle("on");
            timeStart();
            /* A Discord update brings new code, which Android hasn't compiled. */
            if (storage.wanted && !compiled() && !answer.busy && !answer.debuggable) later(25000, compile);
            /* Switched off and on in one session: the files are gone, but this session still runs them. */
            return nativeInstalled().then(function (there) { return there ? null : installNative(); });
        }
        var again = storage.waiting === NATIVE_VERSION;
        return (again ? nativeError() : Promise.resolve(null)).then(function (error) {
            if (error) return settle("failed", error);
            return installNative().then(function () {
                storage.waiting = NATIVE_VERSION;
                settle("restart");
                if (!again && running) ask("Discord Boost is almost ready", "Restart Discord once to switch it on.", "Restart now", restart);
            });
        });
    }).catch(function (e) {
        V.logger.error("Discord Boost", e);
        settle("failed", e.message);
    });
}

/* ---------- settings page ---------- */

var STATE_TEXT = {
    off: "Off.",
    starting: "Starting.",
    restart: "Restart Discord once to switch this on.",
    old: "This needs a newer Revenge. Open Revenge Manager, update Discord there, then turn this plugin off and on.",
    failed: "This could not start on this version of Discord."
};

/* Android's own names for how far it compiled something. */
function howCompiled() {
    if (info.debuggable) return "This Discord was patched with Debuggable on, so Android ignores compiled code. In Revenge Manager, turn Debuggable off in the developer settings and patch Discord again.";
    if (info.busy) return "Compiling, " + info.seconds + " seconds so far. Your phone may get warm. You can keep using Discord.";
    if (inUse()) return "Fully compiled and in use.";
    if (compiled()) return "Fully compiled. Restart Discord to use it.";
    if (info.filter === "speed-profile") return "Only partly compiled. The rest is worked out again every time Discord runs.";
    return "Not compiled. Android works Discord's code out again every time it runs.";
}

function seconds(ms) { return ms == null ? "–" : (ms / 1000).toFixed(1) + " s"; }

function rows() {
    var starts = storage.starts || {};
    var scrolls = storage.scrolls || {};
    function line(title, source, pick, show) {
        var b = middle(source.before || [], pick);
        var a = middle(source.after || [], pick);
        return b == null && a == null ? null : { title: title, before: b == null ? "–" : show(b), after: a == null ? "–" : show(a) };
    }
    var percent = function (n) { return n + "%"; };
    var ms = function (n) { return n + " ms"; };
    return [
        line("Opening Discord", starts, function (s) { return s.load; }, seconds),
        line("Until it stops stuttering", starts, function (s) { return s.calm; }, seconds),
        line("Slow frames while scrolling", scrolls, function (s) { return s.slow; }, percent),
        line("Usual frame", scrolls, function (s) { return s.middle; }, ms),
        line("Bad frame", scrolls, function (s) { return s.bad; }, ms),
        line("JavaScript too busy", scrolls, function (s) { return s.stuck; }, percent)
    ].filter(Boolean);
}

function report() {
    var i = info || {};
    return [
        "Discord Boost " + NATIVE_VERSION + ", " + i.phone + ", Android " + i.android,
        "Code: " + (i.filter || "not compiled") + ", in use: " + !!i.runs + ", copy: " + !!i.copied + ", " + i.megabytes + " MB, debuggable: " + !!i.debuggable,
        i.said ? "Android said: " + i.said : null,
        i.error || i.problem ? "Problem: " + [i.error, i.problem].filter(Boolean).join(", ") : null
    ].concat(rows().map(function (r) { return r.title + ": " + r.before + " -> " + r.after; }),
        ["Starts: " + JSON.stringify(storage.starts || {}), "Scrolls: " + JSON.stringify(storage.scrolls || {}),
         "Slowest events: " + ((storage.events || []).map(function (e) { return e.type + " " + e.ms + " ms/" + e.times; }).join(", ") || "none")]
    ).filter(Boolean).join("\n");
}

function dark() {
    try { return V.metro.findByStoreName("ThemeStore").theme !== "light"; } catch (e) { return true; }
}

function Settings() {
    var redraw = React.useReducer(function (n) { return n + 1; }, 0)[1];
    React.useEffect(function () {
        watchers.push(redraw);
        if (state === "on" && !(info && info.busy)) native().catch(function () {});
        return function () { watchers.splice(watchers.indexOf(redraw), 1); };
    }, []);

    var color = dark() ? "#ffffff" : "#1c1c1e";
    function text(words, more) { return h(RN.Text, { style: Object.assign({ color: color, fontSize: 15, lineHeight: 21 }, more) }, words); }
    function card(title, children) {
        return h.apply(null, [RN.View, { key: title, style: { borderRadius: 16, backgroundColor: "#80809024", padding: 16, gap: 12 } },
            h(RN.Text, { accessibilityRole: "header", style: { color: color, fontSize: 17, fontWeight: "600" } }, title)].concat(children));
    }
    function button(label, job, quiet, off) {
        return h(RN.Pressable, {
            onPress: off ? undefined : job, disabled: !!off, accessibilityRole: "button", accessibilityState: { disabled: !!off },
            style: { backgroundColor: quiet ? "#80809033" : "#5865f2", opacity: off ? 0.5 : 1, borderRadius: 24, paddingVertical: 13, alignItems: "center" }
        }, h(RN.Text, { style: { color: quiet ? color : "#ffffff", fontSize: 16, fontWeight: "600" } }, label));
    }
    function row(a, b, c, head) {
        var style = { color: color, opacity: head ? 0.6 : 1, fontSize: head ? 13 : 15 };
        var side = Object.assign({ width: 72, textAlign: "right", fontVariant: ["tabular-nums"] }, style);
        return h(RN.View, { key: a || "head", style: { flexDirection: "row", alignItems: "center" } },
            h(RN.Text, { style: Object.assign({ flex: 1 }, style) }, a), h(RN.Text, { style: side }, b), h(RN.Text, { style: side }, c));
    }

    var page = [];
    if (state !== "on" || !info) {
        page.push(card("Discord Boost", [text(STATE_TEXT[state] || ""), why ? text("Details: " + why, { opacity: 0.7, fontSize: 13 }) : null,
            state === "restart" ? button("Restart Discord", restart) : null]));
    } else {
        page.push(card("Compile Discord", [
            text(howCompiled()),
            info.error ? text("Last try: " + info.error + (info.said ? " (" + info.said + ")" : ""), { opacity: 0.7, fontSize: 13 }) : null,
            info.debuggable ? null : compiled() && !info.runs ? button("Restart Discord", restart)
                : inUse() ? null : button(info.busy ? "Compiling" : "Compile now", compile, false, info.busy),
            compiled() && info.copied ? button("Undo", undo, true, info.busy) : null,
            text("Can take a few minutes, and needs 700 MB of free storage. After a Discord update it does this again by itself. If Discord ever won't open properly afterwards, clear its cache (not its data) in Android's settings, which also undoes this.", { opacity: 0.7, fontSize: 13 })
        ]));
        var numbers = rows();
        page.push(card("Speed test", [
            numbers.length ? h(RN.View, { key: "table", style: { gap: 10 } }, [row("", "Before", "Compiled", true)].concat(numbers.map(function (r) { return row(r.title, r.before, r.after); })))
                : text("Opening Discord is timed by itself. Run the scroll test before and after compiling to compare."),
            button(testing ? "Testing" : "Test scrolling", scrollTest, numbers.length > 0 && !testing, !!testing),
            button("Copy results", function () { V.metro.common.clipboard.setString(report()); toast("Copied"); }, true)
        ]));
        if (storage.events && storage.events.length) page.push(card("What kept Discord busy", storage.events.slice(0, 5).map(function (e) {
            return h(RN.View, { key: e.type, style: { flexDirection: "row", gap: 12 } },
                text(e.type, { flex: 1, fontSize: 13 }), text(e.ms + " ms", { fontSize: 13, fontVariant: ["tabular-nums"] }));
        })));
    }
    return h(RN.ScrollView, { contentContainerStyle: { padding: 16, paddingBottom: 48, gap: 16 } }, page);
}

return {
    onLoad: function () {
        running = true;
        loadedAt = Date.now();
        if (RN.Platform.OS !== "android") return;
        if (!loaderSupported()) return settle("old");
        queue(startNative);
    },
    onUnload: function () {
        running = false;
        if (finishTest) finishTest(false);
        testing = null;
        timers.splice(0).forEach(clearTimeout);
        if (RN.Platform.OS !== "android" || !loaderSupported()) return;
        storage.waiting = false;
        info = null;
        settle("off");
        queue(removeNative).catch(function () {});
    },
    settings: Settings
};
})()
