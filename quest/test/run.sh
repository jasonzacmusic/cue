#!/bin/bash
# Tests of Cue's own rules on a computer, against the app's real source (Wolvic with Cue's patches).
#   quest/test/run.sh <folder with the patched Wolvic source>
# Needs a JDK (JAVA_HOME, or java on the path), clang++ and python3. No Android, no headset.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
app="$(cd "$1" && pwd)/app/src"
java="$app/common/shared/com/igalia/wolvic"
bin="${JAVA_HOME:+$JAVA_HOME/bin/}"
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
python3 "$here/wording.py" "$app/../.."
clang++ -std=c++17 -Wall -Werror -I "$app/main/cpp" "$here/cue_press_test.cpp" -o "$out/press"
# The address checker is on, so that a function used after it was freed ends the test instead of passing by luck.
clang++ -std=c++17 -g -Wall -Werror -fsanitize=address -pthread -I "$app/main/cpp" "$here/cue_callbacks_test.cpp" -o "$out/callbacks"
"$out/callbacks"
if "$out/callbacks" address > "$out/address" 2>&1 || ! grep -q "use-after-free" "$out/address"; then
  echo "FAILED: the test does not notice a second answer to an address"; exit 1
fi
if grep -nE "new std::function|reinterpret_cast<std::function" "$app"/main/cpp/{VRBrowser,BrowserWorld}.cpp; then
  echo "FAILED: Java is given the address of a function again"; exit 1
fi
"$out/press"
"${bin}javac" -d "$out/java" -sourcepath "$here/stubs" \
  "$java/browser/engine/CueTabRules.java" "$java/input/CueKeyboardDock.java" "$java/input/MotionEventGenerator.java" \
  "$java"/vrlibrary/Vr{Address,Shape,Title,Memory,Film,Shelves,Stated}.java \
  "$java/FinalizerRunnable.java" "$here/FirstDrawTest.java" \
  "$here/CueTabRulesTest.java" "$here/CueKeyboardDockTest.java" "$here/TwoHandTypingTest.java" "$here/VrLibraryTest.java"
"${bin}java" -cp "$out/java" com.igalia.wolvic.FirstDrawTest
"${bin}java" -cp "$out/java" com.igalia.wolvic.browser.engine.CueTabRulesTest
"${bin}java" -cp "$out/java" CueKeyboardDockTest
"${bin}java" -cp "$out/java" TwoHandTypingTest
"${bin}java" -cp "$out/java" VrLibraryTest
python3 "$here/vr_shape_test.py" "${bin}java" "$out/java"
bash "$here/send_test.sh"
