const { getSentryExpoConfig } = require('@sentry/react-native/metro');

require('./scripts/prepare-forge-decoder.cjs');

const config = getSentryExpoConfig(__dirname);
if (process.env.PAPYRUS_GALAXY_MODE) {
  const resolveGalaxyStorage = require('./scripts/galaxy/metro-storage.cjs');
  const previous = config.resolver.resolveRequest;
  config.resolver.resolveRequest = (context, name, platform) => {
    const replacement = resolveGalaxyStorage(context.originModulePath, name, platform);
    if (replacement) return { type: 'sourceFile', filePath: replacement };
    return previous ? previous(context, name, platform) : context.resolveRequest(context, name, platform);
  };
}
for (const ext of ['bin', 'glb', 'gltf', 'mp4', 'webm', 'webp']) {
  if (!config.resolver.assetExts.includes(ext)) {
    config.resolver.assetExts.push(ext);
  }
}

module.exports = config;
