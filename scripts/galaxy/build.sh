#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
root=$PWD
export APP_VARIANT=production PAPYRUS_GALAXY_MODE=${1:-test}
export ANDROID_HOME=${ANDROID_HOME:-$HOME/Library/Android/sdk}
export EXPO_PUBLIC_API_ORIGIN=https://papyrus-lyart-five.vercel.app
export NODE_ENV=production CI=1
case "$PAPYRUS_GALAXY_MODE" in
  test|registration) ;;
  production)
    node --env-file=.env.local scripts/check-release.cjs
    for name in EXPO_PUBLIC_PRIVACY_URL EXPO_PUBLIC_ACCOUNT_DELETION_URL EXPO_PUBLIC_SUPPORT_URL EXPO_PUBLIC_SENTRY_DSN SENTRY_ORG SENTRY_PROJECT SENTRY_AUTH_TOKEN; do
      value=$(node --env-file=.env.local -p 'process.env[process.argv[1]] || ""' "$name")
      test -n "$value"
      export "$name=$value"
    done
    unset value
    node -e 'if(require("./src/core/legal.json").draft)throw Error("Approve retention and finalize privacy before submitting")'
    ;;
  *) exit 2;;
esac
test -s .local-signing/papyrus-release.jks
node scripts/galaxy/pages.cjs --check
# Expo inlines these two public values. Do not copy .env files or signing secrets.
export EXPO_PUBLIC_SUPABASE_URL="$(node --env-file=.env.local -p 'process.env.EXPO_PUBLIC_SUPABASE_URL || ""')"
export EXPO_PUBLIC_SUPABASE_ANON_KEY="$(node --env-file=.env.local -p 'process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || ""')"
node -e 'const p=process.env, k=p.EXPO_PUBLIC_SUPABASE_ANON_KEY; if(!p.EXPO_PUBLIC_SUPABASE_URL.startsWith("https://") || !(k.startsWith("sb_publishable_") || JSON.parse(Buffer.from(k.split(".")[1],"base64url")).role==="anon")) process.exit(1)'
work=$(mktemp -d "${TMPDIR:-/tmp}/papyrus-android.XXXXXX")
echo "Android build directory: $work"
cp -R api app.config.js app.json assets config eas.json metro.config.js package-lock.json package.json public scripts src tsconfig.json "$work/"
cd "$work"
npm ci --include=dev --no-audit
npx --no-install expo prebuild --platform android --no-install
cd android
./gradlew :app:assembleRelease --max-workers=3 --no-daemon -PreactNativeArchitectures=arm64-v8a,armeabi-v7a -Dorg.gradle.jvmargs="-Xmx4096m -XX:MaxMetaspaceSize=1024m"
bash "$root/scripts/galaxy/sign.sh" "$PAPYRUS_GALAXY_MODE" "$PWD/app/build/outputs/apk/release/app-release.apk"
