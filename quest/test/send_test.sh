#!/bin/bash
# send-to-quest.sh against a pretend adb: a folder on this computer plays the headset. No device is touched.
# It works in a new temporary folder of about 100 KB, which it leaves to the system to clear.
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
W="$(mktemp -d)"
mkdir -p "$W/bin" "$W/quest/sdcard/Movies" "$W/mac/Holiday 360" "$W/empty" "$W/later"
checks=0
ok() { checks=$((checks + 1)); }
fail() { echo "FAILED: $1"; cat "$W/out" "$W/log" 2>/dev/null; exit 1; }

cat > "$W/bin/adb" <<'ADB'
#!/bin/bash
echo "$*" >> "$W/log"
if [ "$1" = devices ]; then printf 'List of devices attached\n'; cat "$W/devices"; exit; fi
[ "$1" = -s ] || exit 9
serial="$2"; shift 2
case "$serial" in QUEST*) ;; PHONE) [ "$*" = "shell getprop ro.product.manufacturer" ] && { echo Xiaomi; exit; }; exit 9 ;; *) exit 9 ;; esac
case "$1" in
  shell)
    shift
    case "$*" in
      "getprop ro.product.manufacturer") printf 'Oculus\r\n' ;;
      df*) printf '/dev/fuse 100 1 %s 1%% /storage\n' "$(cat "$W/free")" ;;
      *) stat() { [ -f "$3" ] && wc -c < "$3" | tr -d ' '; }
         eval "$(printf '%s' "$*" | sed "s#'/sdcard#'$W/quest/sdcard#g")" ;;
    esac ;;
  push) case "$(cat "$W/cable")" in
          out) exit 1 ;;
          short) head -c 10 "$2" > "$W/quest$3" ;;
          *) cp "$2" "$W/quest$3" ;;
        esac ;;
  *) exit 9 ;;
esac
ADB
cat > "$W/bin/ffprobe" <<'PROBE'
#!/bin/bash
for last in "$@"; do :; done
case "$last" in *8K*) echo "7680 3840" ;; *) echo "1920 1080" ;; esac
PROBE
chmod +x "$W/bin/"*
export W PATH="$W/bin:$PATH" ADB="$W/bin/adb"
send() { "$HERE/vr-media/send-to-quest.sh" "$@" > "$W/out" 2>&1; }
there="$W/quest/sdcard/Movies/Cue VR"
echo 99999999 > "$W/free"; echo in > "$W/cable"

head -c 5000 /dev/zero > "$W/mac/Reef_180_LR_8K.mp4"
head -c 6000 /dev/zero > "$W/mac/It's a \$HOME of \"mine\" & more.mkv"
head -c 7000 /dev/zero > "$W/mac/Holiday 360/beach.mp4"
head -c 8000 /dev/zero > "$W/mac/Voyage HSBS.mkv"
head -c 9000 /dev/zero > "$W/later/New.mp4"
echo no > "$W/mac/notes.txt"; echo no > "$W/mac/._Reef_180_LR_8K.mp4"

# A television on the network and a phone on a cable are not a Quest.
printf 'TV:5555 device product:tv model:TV\nPHONE device usb:1-2 product:redmi model:Redmi\n' > "$W/devices"; : > "$W/log"
send "$W/mac" && fail "sent without a Quest"; ok
grep -q "TV:5555" "$W/log" && fail "the television was asked"; ok
[ "$(grep -c PHONE "$W/log")" = 1 ] || fail "the phone was asked for more than its maker"; ok
printf 'QUEST1 unauthorized usb:1-1\n' > "$W/devices"; send "$W/mac" && fail "sent to one that has not agreed"; ok

printf 'TV:5555 device product:tv\nQUEST1 device usb:1-1 product:eureka model:Quest_3\n' > "$W/devices"
send "$W/empty" && fail "nothing to send is not a success"; ok
send --dry-run "$W/mac" || fail "a dry run"; [ -e "$there" ] && fail "a dry run wrote"; ok
echo 1000 > "$W/free"; send "$W/mac" && fail "no room"; [ -e "$there" ] && fail "sent without room"; ok
echo 99999999 > "$W/free"

echo short > "$W/cable"; send "$W/mac/Reef_180_LR_8K.mp4" && fail "half a film passed"
[ -e "$there/180 3D/Reef_180_LR_8K.mp4" ] && fail "half a film looks like a film"; ok
echo out > "$W/cable"; send "$W/mac" && fail "unplugged"; grep -q "Run the same command again" "$W/out" || fail "says how to go on"; ok
echo in > "$W/cable"

send "$W/mac" || fail "sending"
cmp "$W/mac/Reef_180_LR_8K.mp4" "$there/180 3D/Reef_180_LR_8K.mp4" || fail "180 3D"; ok
cmp "$W/mac/Holiday 360/beach.mp4" "$there/360/beach.mp4" || fail "its folder says 360"; ok
cmp "$W/mac/Voyage HSBS.mkv" "$there/3D Films/Voyage HSBS.mkv" || fail "3D film"; ok
cmp "$W/mac/It's a \$HOME of \"mine\" & more.mkv" "$there/Films/It's a \$HOME of \"mine\" & more.mkv" || fail "a name with every kind of mark"; ok
[ "$(find "$there" -type f | wc -l | tr -d ' ')" = 4 ] || fail "only the films, and nothing half done"; ok

: > "$W/log"; send "$W/mac" || fail "a second time"
grep -q push "$W/log" && fail "sent again what was there"; ok
echo other > "$there/360/beach.mp4"
send "$W/mac" && fail "a film with the same name and another size"
[ "$(cat "$there/360/beach.mp4")" = other ] || fail "overwritten"; ok

printf 'QUEST1 device usb:1-1\nQUEST2 device usb:1-3\n' > "$W/devices"
send "$W/later" && fail "two headsets and no choice"; ok
send --serial QUEST2 "$W/later" || fail "the chosen one"
cmp "$W/later/New.mp4" "$there/Films/New.mp4" || fail "sent to the chosen one"; ok
grep -Ewq 'rm|install|uninstall|root|connect|kill-server' "$W/log" && fail "did more than copy"; ok
echo "Sending to a Quest: $checks checks passed"
