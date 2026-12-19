const { getSentryExpoConfig } = require('@sentry/react-native/metro');

// Bundle Three's own Draco decoder as an offline worker asset, not as a JS module.
const fs = require('node:fs');
const path = require('node:path');
const draco = path.join(__dirname, 'assets/models/forge-decoder.bin');
const decoder = fs.readFileSync(require.resolve('three/examples/jsm/libs/draco/gltf/draco_decoder.js'));
if (!fs.existsSync(draco) || !fs.readFileSync(draco).equals(decoder)) fs.writeFileSync(draco, decoder);

const config = getSentryExpoConfig(__dirname);
for (const ext of ['bin', 'glb', 'gltf', 'mp4', 'webm', 'webp']) {
  if (!config.resolver.assetExts.includes(ext)) {
    config.resolver.assetExts.push(ext);
  }
}

module.exports = config;
