// Metro expects a binary asset so the offline worker can read the decoder as text.
// Prepare it before linting a fresh checkout and at bundler startup for installs
// that explicitly skipped lifecycle scripts.
const fs = require('node:fs');
const path = require('node:path');
const target = path.resolve(__dirname, '../assets/models/forge-decoder.bin');
const source = require.resolve('three/examples/jsm/libs/draco/gltf/draco_decoder.js');
const bytes = fs.readFileSync(source);
if (!fs.existsSync(target) || !fs.readFileSync(target).equals(bytes)) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, bytes);
}
