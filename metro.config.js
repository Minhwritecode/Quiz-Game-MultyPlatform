const { getSentryExpoConfig } = require('@sentry/react-native/metro');

require('./scripts/prepare-forge-decoder.cjs');

const config = getSentryExpoConfig(__dirname);
for (const ext of ['bin', 'glb', 'gltf', 'mp4', 'webm', 'webp']) {
  if (!config.resolver.assetExts.includes(ext)) {
    config.resolver.assetExts.push(ext);
  }
}

module.exports = config;
