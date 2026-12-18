// Run with node scripts/build-alchemy.mjs. Both renderers load this GLB.
import { writeFile } from 'node:fs/promises';
import * as T from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// GLTFExporter uses the browser FileReader API for its binary chunks.
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};

const scene = new T.Scene();
const batches = new Map();
function finish(name, color, metalness, roughness, glow = 0) {
  return new T.MeshStandardMaterial({ name, color, metalness, roughness, emissive: color, emissiveIntensity: glow });
}
const iron = finish('Midnight enamel', 0x364063, 0.36, 0.35);
const bronze = finish('Burnished brass', 0xce913c, 0.48, 0.4, 0.04);
const ink = finish('Inset grooves', 0x171831, 0.2, 0.62);
function add(geometry, material, x, y, z, tilt = 0) {
  geometry.rotateX(tilt).translate(x, y, z);
  if (!batches.has(material)) batches.set(material, []);
  batches.get(material).push(geometry.index ? geometry : mergeVertices(geometry));
}
const profile = [[0.02,0.11],[0.23,0.11],[0.35,0.19],[0.44,0.33],[0.46,0.45],
  [0.44,0.55],[0.38,0.65],[0.4,0.72],[0.34,0.72],[0.32,0.58]].map(([r,y]) => new T.Vector2(r,y));
for (const [index, color] of [0x25efb0, 0x43bcff, 0xff9033].entries()) {
  const x = (index - 1) * 1.23;
  const gem = finish(['Jade','Azure','Amber'][index], color, 0.12, 0.3, 0.24);
  const ring = (r, thickness, y, mat) =>
    add(new T.TorusGeometry(r, thickness, 6, 32), mat, x, y, 0, Math.PI / 2);
  add(new T.LatheGeometry(profile, 32), iron, x, 0, 0);
  ring(0.375, 0.046, 0.72, bronze);
  ring(0.397, 0.014, 0.625, bronze);
  ring(0.445, 0.016, 0.348, bronze);
  ring(0.44, 0.018, 0.541, ink);
  ring(0.28, 0.04, 0.137, bronze);
  add(new T.CylinderGeometry(0.345, 0.34, 0.04, 32), gem, x, 0.68, 0);
  for (const side of [-1, 1]) {
    add(new T.TorusGeometry(0.091, 0.023, 6, 16), bronze, x + side * 0.468, 0.55, 0);
    add(new T.CylinderGeometry(0.049, 0.074, 0.17, 6), ink, x + side * 0.21, 0.088, 0.16);
  }
  for (let i = 0; i < 12; i++) {
    const angle = Math.PI * i / 6;
    const stone = i % 3 === 0;
    const dx = x + 0.465 * Math.sin(angle);
    const dz = 0.465 * Math.cos(angle);
    add(new T.OctahedronGeometry(stone ? 0.104 : 0.045).scale(1,1.28,1), bronze, dx, 0.45, dz);
    if (stone) add(new T.OctahedronGeometry(0.08).scale(1,1.3,1), gem,
      dx + 0.04 * Math.sin(angle), 0.45, dz + 0.04 * Math.cos(angle));
  }
  // One, two and three floating shards identify the vessels independently of hue.
  for (let i = 0; i <= index; i++) {
    const offset = i - index / 2;
    add(new T.OctahedronGeometry(0.105).scale(0.82,1.7,0.82).rotateZ(-offset * 0.29),
      gem, x + offset * 0.186, 1.064 - Math.abs(offset) * 0.089, 0);
  }
  for (let i = 0; i < 6; i++) {
    add(new T.SphereGeometry(0.022 + (i % 3) * 0.01, 8, 5), gem,
      x + 0.25 * Math.cos(i), 0.735 + (i % 4) * 0.045, 0.22 * Math.sin(i));
  }
}
for (const [material, parts] of batches) {
  const mesh = new T.Mesh(mergeGeometries(parts), material);
  mesh.name = material.name;
  scene.add(mesh);
}
const glb = await new GLTFExporter().parseAsync(scene, {binary: true});
await writeFile(new URL('../assets/models/alchemy_cauldrons.glb', import.meta.url), Buffer.from(glb));
