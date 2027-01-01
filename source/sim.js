// Fake phone + Revenge loader. Runs in node and in Hermes.
var print_ = typeof print === "function" ? print : console.log;
var realTimeout = globalThis.setTimeout; globalThis.setTimeout = function (f, ms) { if (!(ms >= 1000) && realTimeout) return realTimeout.apply(null, arguments); };
function makeWorld(opts) {
  var w = { files: {}, slots: { active: "primary", primary: {} }, running: null, alerts: [], log: [], store: {}, patches: 0, rows: null, loader: opts.loader, brokenNative: opts.brokenNative };
  w.boot = function () { // what the loader does at process start
    w.running = null; globalThis.__systemEmojiQueue = undefined;
    var mf = w.files["revenge/plugins/dist/system-emoji.native/manifest.json"];
    if (!mf) return;
    var m = JSON.parse(mf);
    if (!("revenge.api" in m.dependencies) || !("discord" in m.dependencies) || m.format !== 1 || !/^[a-zA-Z0-9.-]+$/.test(m.id)) throw new Error("manifest invalid");
    if (!w.files["revenge/plugins/dist/" + m.id + "/" + m.dist.android.path]) throw new Error("jar missing");
    var f = w.slots.primary[m.id];
    if (f && f.enabled && !w.brokenNative) w.running = { version: m.version, enabled: true };
    w.listed = [{ manifest: { id: m.id }, errors: w.brokenNative ? [{ message: "boom" }] : [] }];
  };
  var fs = {
    "revenge.fs.getConstants": function () { return { result: { files: "/data/files" } }; },
    "revenge.fs.exists": function (a) { return { result: (a[0].replace("/data/files/", "")) in w.files }; },
    "revenge.fs.delete": function (a) { var p = a[0].replace("/data/files/", ""); Object.keys(w.files).forEach(function (k) { if (k.indexOf(p + "/") === 0) delete w.files[k]; }); return { result: true }; },
    "revenge.plugins.states.getSlots": function () { return { result: { result: { active: "primary" } } }; },
    "revenge.plugins.states.update": function (a) { w.slots[a[0]][a[1]] = a[2]; return { result: { result: a[2] } }; },
    "revenge.plugins.list": function () { return { result: { result: w.listed || [] } }; },
    "revenge.app.reload": function () { w.restarted = true; return { result: null }; }
  };
  var modules = {
    FileReaderModule: { readAsDataURL: function (d) {
      var c = d.revenge; w.log.push(c.method);
      if (c.method === "systememoji.status") {
        if (!w.running) return Promise.resolve({ error: "java.lang.Error: Native bridge method not registered: systememoji.status\n at x" });
        if (typeof c.args[0] === "boolean") w.running.enabled = c.args[0];
        return Promise.resolve({ result: { version: w.running.version, active: true, swapped: 3, kept: 0, problem: null } });
      }
      return Promise.resolve(fs[c.method](c.args));
    } },
    NativeFileModule: { writeFile: function (dir, p, data, enc) { if (dir !== "documents") throw 1; w.files[p] = data; return Promise.resolve(p); } },
    NativeChatModule: { updateRows: function (id, json) { w.rows = JSON.parse(json); } }
  };
  var jsx = { jsx: function (t, p, k) { return { type: t, props: p, key: k }; } }; jsx.jsxs = jsx.jsx; w.jsx = jsx; w.modules = modules;
  globalThis.nativeModuleProxy = modules; globalThis.__PYON_LOADER__ = w.loader;
  w.vendetta = {
    metro: { common: { React: { createElement: function (t, p) { return { type: t, props: p }; }, useState: function (x) { return [x, function () {}]; } }, ReactNative: { Platform: { OS: "android", Version: opts.api || 29 }, NativeModules: modules, StyleSheet: { flatten: function (x) { return Array.isArray(x) ? Object.assign.apply(Object, [{}].concat(x)) : x; } }, View: "View", Text: "Text" } },
      findByProps: function () { return jsx; }, findByStoreName: function () { return { theme: "dark" }; } },
    patcher: { before: function (name, obj, cb) { var o = obj[name]; w.patches++; obj[name] = function () { var a = Array.prototype.slice.call(arguments); var r = cb(a); return o.apply(this, Array.isArray(r) ? r : a); }; return function () { obj[name] = o; w.patches--; }; } },
    plugin: { storage: w.store }, ui: { alerts: { showConfirmationAlert: function (o) { w.alerts.push(o); } }, toasts: { showToast: function () {} } },
    logger: { error: function (m, e) { w.log.push("ERR " + m + " " + (e && e.message)); } }
  };
  w.start = function () { var raw = (0, eval)("vendetta=>{return " + PLUGIN + "}\n//# sourceURL=x")(w.vendetta); w.plugin = raw; raw.onLoad(); };
  return w;
}
var checks = 0;
function ok(c, m) { if (!c) throw new Error("FAILED: " + m); checks++; }
function settle() { var p = Promise.resolve(); for (var i = 0; i < 200; i++) p = p.then(function () {}); return p; }
var NEW = { loaderName: "RevengeXposed", loaderVersion: "1.9.4" };

function run() {
  var w = makeWorld({ loader: NEW }); w.boot(); w.start();
  return settle().then(function () {
    ok(w.alerts.length === 1, "asks to restart once"); ok(w.patches === 3, "menus+messages covered before the restart");
    ok(w.files["revenge/plugins/dist/system-emoji.native/system-emoji-1.0.0.jar"].length > 5000, "jar written");
    w.alerts[0].onConfirm(); return settle();
  }).then(function () {
    ok(w.restarted, "restart button"); w.boot(); ok(w.running, "loader runs native part"); w.unload0 = w.plugin; w.before = w.patches; w.start(); return settle();
  }).then(function () {
    ok(w.alerts.length === 1, "no second prompt"); ok(w.patches === w.before, "full mode needs no menu patches");
    // off then on quickly, same session
    w.plugin.onUnload(); w.start(); return settle();
  }).then(function () {
    ok(w.running.enabled, "on again"); ok("revenge/plugins/dist/system-emoji.native/manifest.json" in w.files, "files restored after quick off/on");
    w.plugin.onUnload(); return settle();
  }).then(function () {
    ok(!w.running.enabled, "off now"); ok(Object.keys(w.files).length === 0, "files removed"); w.boot(); ok(!w.running, "gone after restart");

    // native part refuses to run
    w = makeWorld({ loader: NEW, brokenNative: true }); w.boot(); w.start(); return settle();
  }).then(function () { w.boot(); w.start(); return settle(); }).then(function () {
    ok(w.alerts.length === 1, "no restart loop"); ok(w.patches >= 3, "falls back to menus+messages");

    // old loader: never touch the bridge
    w = makeWorld({ loader: { loaderName: "RevengeXposed", loaderVersion: "1.6.2" } }); w.start(); return settle();
  }).then(function () {
    ok(w.log.length === 0, "old loader bridge untouched"); ok(w.patches === 3, "basic mode");
    var img = { source: { uri: "asset:/emoji-1f468-200d-1f4bb.png" }, style: { width: 24, height: 24 } };
    var el = w.jsx.jsx("FastImage", img, "k"); ok(el.type !== "FastImage" && el.props.text === "\uD83D\uDC68\u200D\uD83D\uDCBB" && el.key === "k", "image swapped");
    var out = el.type(el.props); ok(out.type === "View" && out.props.style.width === 24, "keeps its box");
    ok(w.jsx.jsx("FastImage", { source: { uri: "https://cdn.discordapp.com/emojis/1.webp" } }).type === "FastImage", "custom emoji untouched");
    ok(w.jsx.jsx("FastImage", { source: { uri: "asset:/emoji-1fae0.png" } }).type === "FastImage", "too new for Android 10 stays");
    ok(w.jsx.jsx("View", null).type === "View", "null props");
    w.modules.NativeChatModule.updateRows("1", JSON.stringify([{ type: 1, message: { id: "1", content: [{ type: "text", content: "hi " }, { type: "strong", content: [{ type: "emoji", content: ":x:", surrogate: "\u2764\uFE0F" }] }], reactions: [{ count: 1, emoji: { name: "\u2764\uFE0F" } }] } }, { type: 1, message: { id: "2", content: [{ type: "emoji", content: ":a:", surrogate: "\uD83D\uDE00", jumboable: true }] } }, { type: 2 }]));
    var r = w.rows; ok(r[0].message.content[1].content[0].type === "text" && r[0].message.content[1].content[0].content === "\u2764\uFE0F", "nested emoji");
    ok(r[0].message.reactions[0].emoji.name === "\u2764\uFE0F", "reactions intact"); ok(r[1].message.content[0].type === "heading", "big emoji stay big"); ok(r[2].type === 2, "other rows");
    var R = w.vendetta.metro.common.React; R.useReducer = function (f, x) { return [x, function () {}]; }; R.useEffect = function (f) { f()(); };
    R.createElement = function (t, p) { return { type: t, props: p, kids: Array.prototype.slice.call(arguments, 2) }; };
    w.vendetta.metro.common.ReactNative.ScrollView = "ScrollView"; w.vendetta.metro.common.ReactNative.Pressable = "Pressable";
    var page = w.plugin.settings(); ok(page.type === "ScrollView" && page.kids[1].kids[0] === "Menus and messages only", "settings page");
    w.plugin.onUnload(); ok(w.patches === 0, "everything undone");
    print_("all " + checks + " checks passed");
  });
}
run().catch(function (e) { print_(String(e && e.stack || e)); });
