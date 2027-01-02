(function () {
"use strict";

var V = vendetta;
var React = V.metro.common.React;
var RN = V.metro.common.ReactNative;
var storage = V.plugin.storage;
var h = function () { return React.createElement.apply(React, arguments); };

var NATIVE_VERSION = "1.0.0";
var NATIVE_ID = "discord-boost.native";
var NATIVE_JAR = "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";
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