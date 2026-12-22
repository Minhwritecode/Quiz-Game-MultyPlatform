const { expo } = require('./app.json');
const { version } = require('./package.json');
const { resolveVariant } = require('./config/release');

module.exports = () => {
  const variant = resolveVariant(process.env.APP_VARIANT);
  const galaxy = process.env.PAPYRUS_GALAXY_MODE;
  if (galaxy && !['test','registration','production'].includes(galaxy)) throw Error('Invalid Galaxy mode');
  if (galaxy && variant.name !== 'production') throw Error('Galaxy requires APP_VARIANT=production');
  const projectId = process.env.EAS_PROJECT_ID || expo.extra?.eas?.projectId;
  const sentry = process.env.SENTRY_ORG && process.env.SENTRY_PROJECT;
  const webBaseUrl = process.env.EXPO_WEB_BASE_URL || '';
  return {
    ...expo,
    version,
    // Existing game timers are not compiler-ready yet; keep their runtime behavior.
    experiments: {
      ...expo.experiments,
      reactCompiler: false,
      ...(webBaseUrl ? { baseUrl: webBaseUrl } : {}),
    },
    name: `Papyrus${variant.suffix}`,
    scheme: galaxy ? 'papyrus-galaxy' : variant.scheme,
    android: {
      ...expo.android,
      package: galaxy ? 'com.papyrus.quizclash.galaxy' : variant.id,
      blockedPermissions: ['android.permission.RECORD_AUDIO', ...(galaxy ? ['android.permission.SYSTEM_ALERT_WINDOW'] : [])],
      ...(galaxy ? {
        allowBackup: false,
        versionCode: expo.android.versionCode + ({registration: 1, test: 2, production: 3})[galaxy],
        permissions: ['com.samsung.android.iap.permission.BILLING','android.permission.INTERNET'],
      } : {}),
    },
    ios: { ...expo.ios, bundleIdentifier: variant.id, supportsTablet: true },
    runtimeVersion: { policy: 'fingerprint' },
    updates: !galaxy && projectId ? { url: `https://u.expo.dev/${projectId}`, fallbackToCacheTimeout: 0 } : { enabled: false },
    extra: { ...expo.extra, appVariant: variant.name, ...(projectId ? { eas: { projectId } } : {}) },
    plugins: [
      ...expo.plugins,
      ...(galaxy ? [['./scripts/galaxy/plugin.cjs', {mode: galaxy}]] : []),
      'expo-notifications',
      ['expo-build-properties', { android: {
        enableMinifyInReleaseBuilds: true,
        enableShrinkResourcesInReleaseBuilds: true,
        // Extract the selected ARM ABI at install time, including on translated Android runtimes.
        ...(galaxy ? { useLegacyPackaging: true } : {}),
      } }],
      ...(sentry ? [['@sentry/react-native/expo', { organization: process.env.SENTRY_ORG, project: process.env.SENTRY_PROJECT, url: 'https://sentry.io/' }]] : []),
    ],
  };
};
