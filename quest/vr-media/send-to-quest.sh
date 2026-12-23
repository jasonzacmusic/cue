#!/bin/bash
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.
#
# Copies films to a Quest over its USB cable, sorted for Cue's VR Library.
#
#   send-to-quest.sh [--serial <serial>] [--dry-run] <files or folders...>
#
# They go to Movies/Cue VR/ on the headset, into 180 3D, 180, 360 3D, 360, 3D Films or Films, by the
# same rules the library uses (shape.py). Nothing on the headset is deleted or overwritten. A film that is
# there already is skipped, so after an interruption run the same command again.
#
# Only a device on a USB cable that says it is made by Oculus or Meta is used. Anything else adb can see,
# such as a phone or a television on the network, is left alone.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ADB="${ADB:-$(command -v adb || echo "$HOME/Library/Android/sdk/platform-tools/adb")}"
ROOT="/sdcard/Movies/Cue VR"
SPARE_KB=$((1024 * 1024)) # The headset itself needs some room.
SERIAL="" DRY=0
SOURCES=()
while [ $# -gt 0 ]; do
  case "$1" in
    --serial) SERIAL="${2:?--serial needs the serial number}"; shift 2 ;;
    --dry-run) DRY=1; shift ;;
    -h|--help) sed -n '6,17p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) SOURCES+=("$1"); shift ;;
  esac
done
[ ${#SOURCES[@]} -gt 0 ] || { echo "Say which files or folders to send." >&2; exit 2; }
[ -x "$ADB" ] || { echo "adb is not on this Mac (looked at $ADB)." >&2; exit 2; }

# ---- The headset

quests=()
while read -r serial state rest; do
  [ "$state" = device ] || continue
  case " $rest " in *" usb:"*) ;; *) continue ;; esac # By cable only. Others are not even asked who they are.
  [ -z "$SERIAL" ] || [ "$serial" = "$SERIAL" ] || continue
  maker="$("$ADB" -s "$serial" shell getprop ro.product.manufacturer </dev/null | tr -d '\r\n')"
  case "$maker" in Oculus|Meta) quests+=("$serial") ;; esac
done < <("$ADB" devices -l | tail -n +2)
case ${#quests[@]} in
  0) echo "No Quest on a USB cable. Connect it, put it on and allow USB debugging." >&2; exit 3 ;;
  1) QUEST="${quests[0]}" ;;
  *) echo "More than one Quest is connected. Choose with --serial: ${quests[*]}" >&2; exit 3 ;;
esac

quoted() { printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"; }
on_quest() { "$ADB" -s "$QUEST" shell "$1" </dev/null | tr -d '\r'; }
size_there() { on_quest "stat -c %s $(quoted "$1") 2>/dev/null || true"; }

# ---- What to send, and where to

films=()
for source in "${SOURCES[@]}"; do
  [ -e "$source" ] || { echo "Not there: $source" >&2; exit 2; }
  while IFS= read -r -d '' film; do films+=("$film"); done < <(find -L "$source" -type f \
    \( -iname '*.mp4' -o -iname '*.m4v' -o -iname '*.mov' -o -iname '*.mkv' -o -iname '*.webm' -o -iname '*.ts' \) \
    ! -name '.*' -print0)
done
[ ${#films[@]} -gt 0 ] || { echo "No films in there. The library plays MP4, M4V, MOV, MKV, WebM and TS." >&2; exit 2; }

measure() { # width and height, 0 when nothing on this Mac can tell
  local size=""
  if command -v ffprobe >/dev/null; then
    size="$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0:s=' ' "$1" 2>/dev/null </dev/null | head -1)"
  elif command -v mdls >/dev/null; then
    size="$(mdls -name kMDItemPixelWidth "$1" 2>/dev/null | sed 's/.*= *//') $(mdls -name kMDItemPixelHeight "$1" 2>/dev/null | sed 's/.*= *//')"
  fi
  [[ "$size" =~ ^([0-9]+)\ ([0-9]+) ]] && echo "${BASH_REMATCH[1]} ${BASH_REMATCH[2]}" || echo "0 0"
}

send=() places=() sizes=() need=0 failed=0
for film in "${films[@]}"; do
  name="$(basename "$film")"
  read -r width height < <(measure "$film")
  read -r _ _ _ sure place < <(printf '%s\t%s\t%s\t%s\n' "$(printf '%s' "$name" | tr '\t\n' '  ')" \
    "$(basename "$(cd "$(dirname "$film")" && pwd)" | tr '\t\n' '  ')" "$width" "$height" | python3 -I "$HERE/shape.py")
  size="$(stat -f %z "$film" 2>/dev/null || stat -c %s "$film")"
  there="$(size_there "$ROOT/$place/$name")"
  if [ "$there" = "$size" ]; then echo "Already there: $place/$name"; continue; fi
  if [ -n "$there" ]; then
    echo "Left alone: $place/$name is on the headset with another size. Give yours another name to send it." >&2
    failed=$((failed + 1)); continue
  fi
  twice=0
  for ((i = 0; i < ${#places[@]}; i++)); do [ "${places[$i]}" = "$place/$name" ] && twice=1; done
  if [ $twice = 1 ]; then
    echo "Left out: two films are called $name. Rename one of them." >&2
    failed=$((failed + 1)); continue
  fi
  [ "$sure" = same ] || echo "Check the shape of $name in the library: only its folder on this Mac says how its eyes are laid out."
  send+=("$film"); places+=("$place/$name"); sizes+=("$size"); need=$((need + size / 1024 + 1))
done
[ ${#send[@]} -gt 0 ] || { echo "Nothing new to send."; [ $failed = 0 ]; exit; }

free="$(on_quest "df -k /sdcard | tail -n 1" | awk '{print $4}')"
[[ "$free" =~ ^[0-9]+$ ]] || { echo "The headset does not say how much room it has." >&2; exit 4; }
echo "${#send[@]} film(s), $((need / 1024)) MB. The headset has $((free / 1024)) MB free."
if [ $((need + SPARE_KB)) -gt "$free" ]; then
  echo "Not enough room: nothing was sent. Free some, or send fewer at a time." >&2; exit 4
fi
if [ $DRY = 1 ]; then printf 'Would send: %s\n' "${places[@]}"; exit 0; fi

# ---- Sending. Under another name until all of it is there, so that half a film never looks like a film.

for ((i = 0; i < ${#send[@]}; i++)); do
  target="$ROOT/${places[$i]}"
  echo "[$((i + 1))/${#send[@]}] ${places[$i]}"
  on_quest "mkdir -p $(quoted "$(dirname "$target")")"
  if ! "$ADB" -s "$QUEST" push "${send[$i]}" "$target.part" </dev/null >/dev/null; then
    echo "Stopped: the cable or the headset went away. Run the same command again to go on." >&2; exit 5
  fi
  if [ "$(size_there "$target.part")" != "${sizes[$i]}" ]; then
    echo "Not complete on the headset: ${places[$i]}. Run the same command again." >&2; failed=$((failed + 1)); continue
  fi
  on_quest "mv -n $(quoted "$target.part") $(quoted "$target")"
  if [ "$(size_there "$target")" != "${sizes[$i]}" ]; then
    echo "Not in its place on the headset: ${places[$i]}" >&2; failed=$((failed + 1))
  fi
done
echo "In Cue: VR Library, Folders, Add a folder, then Movies / Cue VR."
[ $failed = 0 ] || { echo "$failed film(s) need a look, see above." >&2; exit 6; }
echo "All sent and checked."
