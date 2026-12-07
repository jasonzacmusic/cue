#!/usr/bin/env bash
# Headset checks for Cue on Meta Quest, run from the Mac over the USB-C cable.
#
#   quest/test/device-test.sh info                 which headset, which Horizon OS (refuses an emulator)
#   quest/test/device-test.sh install <apk>        install over the old copy, keeping its data
#   quest/test/device-test.sh launch [package]
#   quest/test/device-test.sh page                 serve the trace page and print a fresh made-up word
#   quest/test/device-test.sh trace <word> [package] [--expect-found]
#                                                  stop the app, then look for the word everywhere the
#                                                  app can write, in the system log and in Recents
#
# The trace check reads the app's private folder with `adb run-as`, which only the audit copy
# (com.nathanielschool.cue.quest.audit, built with CUE_AUDIT=1) allows. Run it twice: once after
# the word was opened in a NORMAL tab with --expect-found (the control: proves the search can
# find it), and once after Vanish with the word opened only there (must find nothing).
# Nothing personal is used: the word is random and the page is served from this Mac.
set -euo pipefail
ADB="${ADB:-${ANDROID_HOME:-$HOME/Library/Android/sdk}/platform-tools/adb}"
HERE="$(cd "$(dirname "$0")" && pwd)"
PKG_DEFAULT=com.nathanielschool.cue.quest.audit
sh_() { "$ADB" shell "$@" | tr -d '\r'; }

need_quest() {
  local n; n="$("$ADB" devices | awk 'NR>1 && $2=="device"' | wc -l | tr -d ' ')"
  [ "$n" = 1 ] || { echo "Need exactly one headset on the cable with USB debugging allowed (found $n)."; exit 1; }
  if [ "$(sh_ getprop ro.kernel.qemu)" = 1 ] || sh_ getprop ro.hardware | grep -qiE 'ranchu|goldfish'; then
    echo "That is an emulator, not a Quest. Headset results only count from the real thing."; exit 1
  fi
  sh_ getprop ro.product.manufacturer | grep -qiE 'oculus|meta' || { echo "That is not a Meta headset."; exit 1; }
}

case "${1:-}" in
  info)
    need_quest
    echo "model:       $(sh_ getprop ro.product.model)"
    echo "Horizon OS:  $(sh_ getprop ro.build.display.id)"
    echo "Android API: $(sh_ getprop ro.build.version.sdk)"
    echo "users:       $(sh_ pm list users | grep -c UserInfo)"
    ;;
  install)
    need_quest
    APK="${2:?apk}"
    shasum -a 256 "$APK"
    "$ADB" install -r "$APK"
    for p in com.nathanielschool.cue.quest com.nathanielschool.cue.quest.audit; do
      v="$(sh_ dumpsys package "$p" | awk -F= '/versionName=/{print $2; exit}')"
      [ -n "$v" ] && echo "$p $v"
    done
    ;;
  launch)
    need_quest
    # Cue is a VR app: its start screen is in com.oculus.intent.category.VR, not the phone LAUNCHER
    # category, so `monkey -c android.intent.category.LAUNCHER` finds nothing to open on a Quest.
    sh_ am start -W -n "${2:-com.nathanielschool.cue.quest}/com.igalia.wolvic.VRBrowserActivity" >/dev/null
    sleep 3; sh_ pidof "${2:-com.nathanielschool.cue.quest}" >/dev/null && echo "running" || { echo "did not start"; exit 1; }
    ;;
  page)
    need_quest
    "$ADB" reverse tcp:8099 tcp:8099 >/dev/null
    WORD="cuetrace$(openssl rand -hex 6)"
    echo "Open on the headset:  http://localhost:8099/?m=$WORD"
    echo "Word:                 $WORD"
    exec node "$HERE/serve.js" 8099
    ;;
  trace)
    need_quest
    WORD="${2:?word}"; PKG="${3:-$PKG_DEFAULT}"; EXPECT="${4:-}"
    [[ "$WORD" =~ ^cuetrace[0-9a-f]{12}$ ]] || { echo "Use a word made by 'page'."; exit 1; }
    sh_ am force-stop "$PKG"; sleep 2
    hits=0
    # Every file the app owns: files, databases, prefs, caches, the engine's profile and storage.
    if sh_ run-as "$PKG" true 2>/dev/null; then
      found="$(sh_ run-as "$PKG" sh -c "grep -rlas '$WORD' . 2>/dev/null; true")"
      [ -n "$found" ] && { echo "IN THE APP'S FILES:"; echo "$found" | sed 's/^/  /'; hits=1; }
      # Names too: a cache entry or folder can carry the word without containing it.
      named="$(sh_ run-as "$PKG" sh -c "find . -iname '*$WORD*' 2>/dev/null; true")"
      [ -n "$named" ] && { echo "IN FILE NAMES:"; echo "$named" | sed 's/^/  /'; hits=1; }
    else
      echo "This copy cannot be read over adb ($PKG). Use the audit copy for this check."; exit 1
    fi
    # Shared storage the app could write to (downloads, screenshots).
    shared="$(sh_ sh -c "grep -rlas '$WORD' /sdcard/Android/data/$PKG /sdcard/Download /sdcard/Pictures /sdcard/Oculus 2>/dev/null; true")"
    [ -n "$shared" ] && { echo "IN SHARED STORAGE:"; echo "$shared" | sed 's/^/  /'; hits=1; }
    sh_ logcat -d 2>/dev/null | grep -q "$WORD" && { echo "IN THE SYSTEM LOG"; hits=1; }
    sh_ dumpsys activity recents 2>/dev/null | grep -q "$WORD" && { echo "IN RECENTS"; hits=1; }
    if [ "$EXPECT" = --expect-found ]; then
      [ "$hits" = 1 ] && echo "CONTROL PASS: the check finds a word a normal tab kept." || { echo "CONTROL FAIL: the word was not found, so a clean Vanish result would prove nothing."; exit 1; }
    else
      [ "$hits" = 0 ] && echo "PASS: no trace of $WORD on the headset where Cue can write." || { echo "FAIL"; exit 1; }
    fi
    ;;
  *) sed -n '2,17p' "$0"; exit 1 ;;
esac
