import base64,hashlib,json,pathlib,subprocess
root=pathlib.Path(__file__).parent; dist=root/'dist'; dist.mkdir(exist_ok=True)
jar=base64.b64encode(pathlib.Path('/home/claude/work/native/out/plugin.jar').read_bytes()).decode()
js=(root/'src.js').read_text().strip().replace('__NATIVE_JAR__',jar)
assert js.startswith('(function')
(dist/'index.js').write_text(js)
m={"name":"System Emoji","description":"Uses your phone's own emoji instead of Discord's Twemoji, in messages, reactions, the emoji picker and every menu.","authors":[{"name":"jevciscool"}],"main":"index.js","vendetta":{"icon":"ReactionIcon"},"hash":hashlib.sha256(js.encode()).hexdigest()}
(dist/'manifest.json').write_text(json.dumps(m,indent=2,ensure_ascii=False))
print(len(js))
