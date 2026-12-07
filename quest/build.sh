#!/usr/bin/env bash
# Builds Cue for Meta Quest from pinned sources, the same way on a Mac or in GitHub Actions.
#
#   quest/build.sh [work-dir]
#
# 1. Fetches Wolvic (Igalia's VR browser, MPL-2.0) at the commit pinned in quest/engine/engine.env.
# 2. Applies Cue's changes from quest/patches (name, Vanish, shield, no telemetry, the flat window).
# 3. Builds Cue's shield (quest/shield) from desktop Cue's own lists and puts it in the app, and
#    Cue's own interface (src/ui, with quest/flat) for the flat window.
# 4. Optional: CUE_GECKO_MAVEN=<folder or .zip> uses the web engine built by the "Quest engine"
#    workflow (Firefox ESR + Igalia's WebXR patches) instead of Mozilla's prebuilt GeckoView.
# 5. Builds the release APK, unsigned. Signing happens on the Mac with the Cue Quest key
#    (quest/sign.sh), never here, so no key ever reaches a build machine.
#
# Output: <work-dir>/out/Cue-quest-unsigned.apk and a .sha256 beside it.
# CUE_AUDIT=1 makes Cue-quest-audit-unsigned.apk instead: see the audit block below.
set -euo pipefail

CUE="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${1:-${CUE_QUEST_WORK:-$CUE/build/quest}}"
mkdir -p "$WORK"
WORK="$(cd "$WORK" && pwd)"
# shellcheck disable=SC1090
source <(grep -v '^#' "$CUE/quest/engine/engine.env" | grep .)

echo "== Wolvic $WOLVIC_COMMIT"
if [ ! -d "$WORK/wolvic/.git" ]; then
  git init -q "$WORK/wolvic"
  git -C "$WORK/wolvic" remote add origin "$WOLVIC_REPO"
fi
git -C "$WORK/wolvic" fetch -q --depth 1 origin "$WOLVIC_COMMIT"
git -C "$WORK/wolvic" checkout -q -f FETCH_HEAD
git -C "$WORK/wolvic" clean -qfdx -e local.properties
git -C "$WORK/wolvic" submodule -q update --init --depth 1 --recursive

echo "== Cue's changes"
cd "$WORK/wolvic"
for p in "$CUE"/quest/patches/*.patch; do
  echo "   $(basename "$p")"
  git -c user.name=cue -c user.email=cue@localhost am -q --3way "$p"
done

echo "== Cue's shield"
npm ci --prefix "$CUE/quest/shield" --ignore-scripts --no-audit --no-fund
npm run build --prefix "$CUE/quest/shield"
rm -rf app/src/main/assets/extensions/cue_shield
cp -R "$CUE/quest/shield/dist" app/src/main/assets/extensions/cue_shield

echo "== Cue's own interface, for the flat window"
# Desktop Cue's src/ui, as it is, with the small shim that stands in for Electron.
node "$CUE/quest/flat/build-ui.js" app/src/main/assets/extensions/cue_ui

if [ -n "${CUE_GECKO_MAVEN:-}" ]; then
  echo "== Web engine from $CUE_GECKO_MAVEN"
  REPO="$WORK/gecko-maven"
  rm -rf "$REPO" && mkdir -p "$REPO"
  if [ -f "$CUE_GECKO_MAVEN" ]; then unzip -q "$CUE_GECKO_MAVEN" -d "$REPO"; else cp -R "$CUE_GECKO_MAVEN"/. "$REPO"; fi
  POM="$(find "$REPO" -name '*.pom' -path '*geckoview*omni*' | head -1)"
  [ -n "$POM" ] || { echo "No GeckoView omni package in $CUE_GECKO_MAVEN"; exit 1; }
  VERSION="$(basename "$(dirname "$POM")")"
  ARTIFACT="$(basename "$(dirname "$(dirname "$POM")")")"
  echo "   org.mozilla.geckoview:$ARTIFACT:$VERSION"
  # Use only this engine: the local Maven folder first, and the one arm64 package in place of
  # Mozilla's nightly pair (the Quest is arm64; the x86_64 flavour is never built for it).
  python3 - "$REPO" "$ARTIFACT" "$VERSION" <<'PY'
import sys, re
repo, artifact, version = sys.argv[1:]
p = 'build.gradle'
s = open(p).read()
s = s.replace("maven { url = 'https://maven.mozilla.org/maven2' }",
              "maven { url = uri('file://%s') }\n        maven { url = 'https://maven.mozilla.org/maven2' }" % repo, 1)
open(p, 'w').write(s)
p = 'app/build.gradle'
s = open(p).read()
old_deps = '    geckoImplementation libs.geckoview."${branch}".x64\n    geckoImplementation libs.geckoview."${branch}".arm64\n'
assert old_deps in s, 'GeckoView dependency lines moved'
s = s.replace(old_deps, '    geckoImplementation "org.mozilla.geckoview:%s:%s"\n' % (artifact, version))
old_sel = 'select(candidates.find { it.id.module.contains(candidate) })'
assert old_sel in s, 'GeckoView capability selection moved'
s = s.replace(old_sel, "select(candidates.find { it.id.module.contains('%s') })" % artifact)
open(p, 'w').write(s)
PY
fi

NAME=Cue-quest
if [ "${CUE_DIAG:-}" = 1 ]; then
  # A diagnostic copy (…quest.diag): like the audit copy, plus the engine's and extensions'
  # console messages in the headset log. Never for daily use or for the trace test.
  echo "== Diagnostic copy"
  NAME=Cue-quest-diag
  python3 - <<'PY'
p = 'app/src/main/AndroidManifest.xml'
s = open(p).read()
old = '        android:allowBackup="false"\n'
assert s.count(old) == 1
s = s.replace(old, old + '        android:debuggable="true"\n        tools:ignore="HardcodedDebugMode"\n')
open(p, 'w').write(s)
p = 'app/build.gradle'
s = open(p).read()
s = s.replace('applicationId = "com.nathanielschool.cue.quest"', 'applicationId = "com.nathanielschool.cue.quest.diag"')
open(p, 'w').write(s)
p = 'app/src/common/shared/com/igalia/wolvic/browser/engine/EngineProvider.kt'
s = open(p).read()
assert s.count('settingsStore.isDebugLoggingEnabled && BuildConfig.DEBUG') == 2
s = s.replace('settingsStore.isDebugLoggingEnabled && BuildConfig.DEBUG', 'true')
open(p, 'w').write(s)
PY
elif [ "${CUE_AUDIT:-}" = 1 ]; then
  # A copy for checking what the headset keeps: a separate app (…quest.audit, so it never
  # replaces the real Cue or its data) that `adb run-as` may read. Only the manifest says
  # debuggable; BuildConfig.DEBUG stays false, so it logs exactly as little as the real app.
  echo "== Audit copy"
  NAME=Cue-quest-audit
  python3 - <<'PY'
p = 'app/src/main/AndroidManifest.xml'
s = open(p).read()
old = '        android:allowBackup="false"\n'
assert s.count(old) == 1
s = s.replace(old, old + '        android:debuggable="true"\n        tools:ignore="HardcodedDebugMode"\n')
open(p, 'w').write(s)
p = 'app/build.gradle'
s = open(p).read()
old = 'applicationId = "com.nathanielschool.cue.quest"'
assert s.count(old) == 1
s = s.replace(old, 'applicationId = "com.nathanielschool.cue.quest.audit"')
open(p, 'w').write(s)
PY
fi

echo "== Build"
TASK=assembleOculusvrArm64GeckoGenericRelease
./gradlew --no-daemon --stacktrace "$TASK"
APK="$(find app/build/outputs/apk -name '*oculusvr*arm64*release*.apk' | head -1)"
[ -n "$APK" ] || { echo "No APK came out of the build"; exit 1; }
mkdir -p "$WORK/out"
cp "$APK" "$WORK/out/$NAME-unsigned.apk"
( cd "$WORK/out" && shasum -a 256 "$NAME-unsigned.apk" | tee "$NAME-unsigned.apk.sha256" )
echo "== Done: $WORK/out/$NAME-unsigned.apk"
