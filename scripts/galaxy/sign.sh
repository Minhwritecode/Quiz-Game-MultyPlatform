#!/usr/bin/env bash
# Keep the permanent key outside both the Gradle workspace and release assets.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
mode=${1:?Specify test, registration or production}
input=${2:?Provide full path to Gradle release APK}
tools="${ANDROID_HOME:-$HOME/Library/Android/sdk}/build-tools/${BUILD_TOOLS_VERSION:-36.0.0}"
out="$PWD/artifacts/galaxy"
mkdir -p "$out"
work=$(mktemp -d "$out/.sign.XXXXXX")
key="$PWD/.local-signing/papyrus-release.jks"
[[ -f "$key" && -s "$input" ]]
case "$mode" in
  test|registration|production) ;;
  *) exit 2;;
esac
version=$(node -p 'require("./package.json").version')
expected=$(PAPYRUS_GALAXY_MODE="$mode" APP_VARIANT=production node -p 'require("./app.config.js")().android.versionCode')
name="Papyrus-$version-galaxy-$mode"
"$tools/zipalign" -P 16 -f 4 "$input" "$work/aligned.apk"
# Read just the two expected fields. Do not evaluate a secrets file as shell commands.
export KS_PASS="$(sed -n 's/^ANDROID_KEYSTORE_PASSWORD=//p' .local-signing/release-secrets.txt)"
export KEY_PASS="$(sed -n 's/^ANDROID_KEY_PASSWORD=//p' .local-signing/release-secrets.txt)"
test -n "$KS_PASS" && test -n "$KEY_PASS"
"$tools/apksigner" sign --ks "$key" --ks-key-alias papyrus-release --ks-pass env:KS_PASS --key-pass env:KEY_PASS --out "$work/$name.apk" "$work/aligned.apk"
unset KS_PASS KEY_PASS
cd "$work"
"$tools/apksigner" verify --verbose --print-certs "$name.apk" >"$name-signature.txt"
"$tools/zipalign" -c -P 16 4 "$name.apk"
"$tools/aapt" dump badging "$name.apk" >"$name-manifest.txt"
grep -F "package: name='com.papyrus.quizclash.galaxy' versionCode='$expected' versionName='$version'" "$name-manifest.txt"
grep -F 'com.samsung.android.iap.permission.BILLING' "$name-manifest.txt"
grep -E '^native-code:.*arm64-v8a' "$name-manifest.txt"
if grep -E 'application-debuggable|android.permission.(SYSTEM_ALERT_WINDOW|RECORD_AUDIO)' "$name-manifest.txt"; then exit 1; fi
shasum -a 256 "$name.apk" >"$name.sha256"
mv "$name.apk" "$name.sha256" "$name-manifest.txt" "$name-signature.txt" "$out/"
# Only discard the temporary aligned intermediate and signing index, never the key.
unlink aligned.apk
if [[ -f "$name.apk.idsig" ]]; then unlink "$name.apk.idsig"; fi
cd "$out"
rmdir "$work"
shasum -a 256 -c "$name.sha256"
