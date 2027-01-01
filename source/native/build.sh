set -e
cd "$(dirname "$0")"; unset JAVA_TOOL_OPTIONS
T=/home/claude/work/tc; K=/opt/gradle/lib/kotlin-stdlib-2.0.21.jar; A=$T/ap/android-29/android.jar
rm -rf out; mkdir -p out/stubs out/classes
javac -nowarn --release 8 -cp $K -d out/stubs $(find stubs -name '*.java') 2>&1 | grep -v "^warning\|^Note\|warnings$" || true
javac -Xlint:-options -source 8 -target 8 -bootclasspath $A -cp $K:out/stubs -d out/classes $(find src -name '*.java')
# JDK 21 writes nameless MethodParameters that this D8 can't read; an unknown attribute name is skipped.
python3 -c "import pathlib; [p.write_bytes(p.read_bytes().replace(b'MethodParameters', b'XethodParameters')) for p in pathlib.Path('out/classes').rglob('*.class')]"
(cd out/classes && jar cf ../classes.jar .)
java -cp $T/r8/r8-master.jar com.android.tools.r8.D8 --release --min-api 24 --lib $A  --output out/plugin.jar out/classes.jar
ls -la out/plugin.jar; unzip -l out/plugin.jar
