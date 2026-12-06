#!/usr/bin/env bash
# Signs the Quest APK on this Mac with Cue's own Android key.
#
#   quest/sign.sh <unsigned.apk> [out.apk]
#
# The key is ~/.nsm-keys/cue-quest-android.jks (the same place as the other NSM Android keys);
# its password lives in the login keychain, item "Cue Quest Android signing key". Both are made
# the first time. Never commit the key, never copy it to a build machine, and never replace it:
# Android refuses to update an installed app signed with a different key, so a new key would
# mean uninstalling Cue (and its data) from every headset.
set -euo pipefail
IN="${1:?unsigned APK}"
OUT="${2:-${IN%-unsigned.apk}.apk}"
[ "$OUT" != "$IN" ] || OUT="${IN%.apk}-signed.apk"
KEY="$HOME/.nsm-keys/cue-quest-android.jks"
ITEM="Cue Quest Android signing key"
SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
BT="$(ls -d "$SDK"/build-tools/* | sort -V | tail -1)"

if [ ! -f "$KEY" ]; then
  echo "Making Cue's Quest signing key (once)"
  PASS="$(openssl rand -base64 30 | tr -d '/+=' | cut -c1-32)"
  security add-generic-password -a "$USER" -s "$ITEM" -w "$PASS" -U
  mkdir -p "$(dirname "$KEY")" && chmod 700 "$(dirname "$KEY")"
  keytool -genkeypair -keystore "$KEY" -storetype PKCS12 -alias cue-quest -keyalg RSA -keysize 4096 \
    -validity 36500 -storepass "$PASS" -keypass "$PASS" \
    -dname "CN=Cue, O=Nathaniel School of Music, L=Bangalore, C=IN" >/dev/null
  chmod 600 "$KEY"
fi
PASS="$(security find-generic-password -a "$USER" -s "$ITEM" -w)"

TMP="$(mktemp -d)"; ALIGNED="$TMP/aligned.apk"
"$BT/zipalign" -f -p 4 "$IN" "$ALIGNED"
CUE_KS_PASS="$PASS" "$BT/apksigner" sign --ks "$KEY" --ks-key-alias cue-quest --ks-pass env:CUE_KS_PASS --key-pass env:CUE_KS_PASS \
  --out "$OUT" "$ALIGNED" < /dev/null
rm -rf "$TMP" "$OUT.idsig"
"$BT/apksigner" verify --print-certs "$OUT" | sed -n '1,3p'
shasum -a 256 "$OUT" | tee "$OUT.sha256"
