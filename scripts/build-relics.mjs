// Run from the project root with node scripts/build-relics.mjs.
// Append rigid decorations in bind space, preserving the Blender skins and clips.
import { readFile, writeFile } from 'node:fs/promises';
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const tau = Math.PI * 2;
const jewel = (w,h,d) => new T.OctahedronGeometry(1).scale(w,h,d);
const hoop = (radius, wire) => new T.TorusGeometry(radius,wire,6,28);
const rod = (a,b,r) => {
  const start = new T.Vector3(...a);
  const end = new T.Vector3(...b);
  const axis = end.clone().sub(start);
  const mid = start.lerp(end,0.5);
  return new T.CylinderGeometry(r,r,axis.length(),7)
    .applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize()))
    .translate(mid.x,mid.y,mid.z);
};

async function decorate(file, draw) {
  const path = 'assets/models/'+file+'.glb';
  const bytes = await readFile(path);
  const end = 20 + bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.subarray(20,end));
  const mesh = doc.meshes[0];
  const original = mesh.extras?.baseLengths ?? {
    views: doc.bufferViews.length, accessors: doc.accessors.length,
    primitives: mesh.primitives.length, bytes: doc.buffers[0].byteLength,
  };
  mesh.extras = {...mesh.extras, baseLengths: original};
  doc.bufferViews.length = original.views;
  doc.accessors.length = original.accessors;
  mesh.primitives.length = original.primitives;
  const blocks = [bytes.subarray(end+8,end+8+original.bytes)];
  let offset = original.bytes;
  function accessor(array,type,componentType,count,bounds = {}) {
    const pad = (4-offset%4)%4;
    blocks.push(Buffer.alloc(pad),Buffer.from(array.buffer,array.byteOffset,array.byteLength));
    offset += pad;
    const bufferView = doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:array.byteLength})-1;
    offset += array.byteLength;
    return doc.accessors.push({bufferView,type,componentType,count,...bounds})-1;
  }
  const batches = new Map();
  function add(joint, finish, geometry, x=0,y=0,z=0) {
    const index = doc.skins[0].joints.findIndex(id=>doc.nodes[id].name===joint);
    const material = doc.materials.findIndex(m=>m.name===finish);
    if (index<0 || material<0) throw Error(joint+' / '+finish);
    const part = geometry.index ? geometry.toNonIndexed() : geometry;
    part.translate(x,y,z);
    part.deleteAttribute('uv');
    const joints = new Uint16Array(part.attributes.position.count*4);
    const weights = new Float32Array(joints.length);
    for (let i=0;i<joints.length;i+=4) {
      joints[i]=index;
      weights[i]=1;
    }
    part.setAttribute('skinIndex',new T.BufferAttribute(joints,4));
    part.setAttribute('skinWeight',new T.BufferAttribute(weights,4));
    if (!batches.has(material)) batches.set(material,[]);
    batches.get(material).push(part);
  }
  draw(add);
  for (const [material,parts] of batches) {
    const geometry = mergeGeometries(parts);
    geometry.computeBoundingBox();
    const box = geometry.boundingBox;
    const a = geometry.attributes;
    const n = a.position.count;
    const attributes = {
      POSITION:accessor(a.position.array,'VEC3',5126,n,{min:box.min.toArray(),max:box.max.toArray()}),
      NORMAL:accessor(a.normal.array,'VEC3',5126,n),
      JOINTS_0:accessor(a.skinIndex.array,'VEC4',5123,n),
      WEIGHTS_0:accessor(a.skinWeight.array,'VEC4',5126,n),
    };
    mesh.primitives.push({attributes,material,mode:4});
  }
  doc.buffers[0].byteLength=offset;
  const json=Buffer.from(JSON.stringify(doc));
  const padded=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]);
  const bin=Buffer.concat(blocks);
  const header=Buffer.from(bytes.subarray(0,20));
  header.writeUInt32LE(28+padded.length+bin.length,8);
  header.writeUInt32LE(padded.length,12);
  const chunk=Buffer.from(bytes.subarray(end,end+8));
  chunk.writeUInt32LE(bin.length);
  await writeFile(path,Buffer.concat([header,padded,chunk,bin]));
}

await decorate('papyrus_character_animated', add=>{
  const gold='M_Burnished_Gold', azure='M_Cyan_Mana';
  // Star chart brim, reading lenses, cloak clasp and quartered staff halo.
  for (const side of [-1,1]) {
    add('head',gold,hoop(0.096,0.009),side*0.116,1.247,0.312);
    add('head',gold,rod([side*0.21,1.26,0.31],[side*0.29,1.27,0.08],0.009));
    add('spine',gold,rod([0,0.82,0.3],[side*0.26,0.97,0.13],0.019));
    for(let i=0;i<3;i++){
      const feather=jewel(0.056,0.17-i*0.022,0.045).rotateZ(-side*(0.42+i*0.34));
      add('spine',i===1?azure:gold,feather,side*(0.28+0.047*i),1.01-i*0.045,0.08);
    }
  }
  add('head',gold,rod([-0.024,1.25,0.316],[0.024,1.25,0.316],0.01));
  add('spine',gold,jewel(0.108,0.134,0.046),0,0.82,0.296);
  add('spine',azure,jewel(0.067,0.09,0.044),0,0.82,0.316);
  add('head',gold,hoop(0.51,0.014).rotateX(Math.PI/2),0,1.546,0);
  for(let i=0;i<12;i++){
    const angle=i*tau/12;
    add('head',i%3?gold:azure,jewel(0.034,0.042,0.036),0.51*Math.cos(angle),1.55,0.51*Math.sin(angle));
  }
  add('staff',gold,hoop(0.246,0.012).rotateY(0.54),0.6,1.874,0.2);
});

await decorate('obsidian_golem_boss',add=>{
  const gold='M_Boss_Gold_Crown', lava='M_Molten_Lava', stone='M_Basalt_Rock';
  add('spine',gold,hoop(0.252,0.028),0,0.98,0.47);
  add('spine',stone,jewel(0.14,0.196,0.05),0,0.98,0.651);
  add('spine',lava,jewel(0.06,0.131,0.04),0,0.98,0.68);
  for(const side of [-1,1]){
    const arm=side<0?'arm_l':'arm_r';
    add('head',gold,rod([side*0.025,1.62,0.378],[side*0.24,1.707,0.302],0.032));
    add('head',stone,jewel(0.114,0.155,0.08),side*0.177,1.444,0.286);
    add(arm,gold,hoop(0.236,0.028).rotateX(1.27),side*0.836,0.793,0.191);
    for(let i=0;i<3;i++){
      add(arm,stone,jewel(0.18,0.13,0.236).rotateZ(side*0.32),side*(0.632+i*0.056),1.32-i*0.128,0.117);
      add(arm,lava,rod([side*0.61,1.32-i*0.128,0.32],[side*(0.77+i*0.055),1.39-i*0.128,0.218],0.014));
      add(arm,gold,jewel(0.045,0.061,0.045),side*(0.78+i*0.095),0.478,0.496);
    }
  }
});

// The limbs and arrow are authored along +Z, matching the showcase camera.
async function buildBow() {
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
  globalThis.FileReader ??= class {
    async readAsArrayBuffer(blob) {
      this.result = await blob.arrayBuffer();
      this.onloadend?.();
    }
  };
  const scene = new T.Scene();
  const stock = new T.Group();
  const arrow = new T.Group();
  arrow.name = 'Sunbolt';
  scene.add(stock,arrow);
  const gold=new T.MeshStandardMaterial({color:0xefad42,metalness:0.46,roughness:0.34,emissive:0x462100});
  const blue=new T.MeshStandardMaterial({color:0x203975,metalness:0.25});
  const ember=new T.MeshStandardMaterial({color:0xff5923,emissive:0xff3800,emissiveIntensity:0.62});
  const ice=new T.MeshStandardMaterial({color:0x65ffff,emissive:0x00d6ff,emissiveIntensity:0.72});
  const tracks=[];
  const times=[0,0.28,0.36,0.57,0.66,0.94];
  function piece(parent, geometry, material,x=0,y=0,z=0){
    parent.add(new T.Mesh(geometry.translate(x,y,z),material));
  }
  piece(stock,new T.BoxGeometry(0.19,0.16,1.18),blue);
  for(const side of [-1,1]){
    const path=new T.CatmullRomCurve3([[0,0,0.21],[0.36,0,0.39],[0.67,0,0.29],[1,0,-0.09],[1.16,0,-0.04]]
      .map(([x,y,z])=>new T.Vector3(side*x,y,z)));
    piece(stock,new T.TubeGeometry(path,20,0.085,7),gold);
    piece(stock,new T.TubeGeometry(path,20,0.051,7).translate(0,0.058,0),blue);
    for(let i=0;i<4;i++){
      const feather=jewel(0.096,0.047,0.32-i*0.043).rotateY(side*(0.28+i*0.14));
      piece(stock,feather,i===0?ember:gold,side*(0.29+i*0.196),0,0.51-i*0.089);
    }
    piece(stock,jewel(0.109,0.107,0.15),ice,side*1.1,0,-0.055);
    piece(stock,rod([side*0.086,0.071,-0.58],[side*0.086,0.071,0.58],0.018),gold);
    piece(arrow,jewel(0.05,0.025,0.19).rotateY(-side*0.33),ember,side*0.075,0.104,-0.216);
    piece(arrow,jewel(0.072,0.038,0.195).rotateY(-side*0.49),gold,side*0.084,0.104,0.939);
    const string=new T.Mesh(rod([0,0,0],[side*1.08,0,0],0.012),ice);
    string.name=side<0?'LeftCord':'RightCord';
    scene.add(string);
    const pulls=[0.36,0.72,0.06,0.06,0.36,0.36];
    tracks.push(new T.VectorKeyframeTrack(string.name+'.position',times,pulls.flatMap(d=>[0,0.104,-d])));
    tracks.push(new T.VectorKeyframeTrack(string.name+'.scale',times,pulls.flatMap(d=>[Math.hypot(1.08,d-0.06)/1.08,1,1])));
    tracks.push(new T.QuaternionKeyframeTrack(string.name+'.quaternion',times,pulls.flatMap(d=>
      new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),-side*Math.atan2(d-0.06,1.08)).toArray())));
  }
  piece(stock,hoop(0.172,0.026).rotateX(Math.PI/2),gold,0,0.08,0.31);
  piece(stock,jewel(0.095,0.12,0.155),ice,0,0.104,0.31);
  piece(arrow,rod([0,0.104,-0.36],[0,0.104,1.12],0.028),gold);
  piece(arrow,jewel(0.1,0.078,0.266),ember,0,0.104,1.092);
  for(const group of [stock,arrow]){
    for(const material of [blue,gold,ice,ember]){
      const parts=group.children.filter(o=>o.material===material);
      if(!parts.length) continue;
      const merged=mergeGeometries(parts.map(o=>o.geometry.index?o.geometry.toNonIndexed():o.geometry));
      group.remove(...parts);
      piece(group,merged,material);
    }
  }
  tracks.push(new T.VectorKeyframeTrack('Sunbolt.position',times,[0,-0.36,0.3,2,0,0].flatMap(z=>[0,0,z])));
  tracks.push(new T.VectorKeyframeTrack('Sunbolt.scale',[0,0.46,0.54,0.66,0.94],[1,1,0,0,1].flatMap(s=>[s,s,s])));
  const attack=new T.AnimationClip('Cast_Spell',0.94,tracks);
  const idle=new T.AnimationClip('Idle',2,tracks.map(track=>{
    const first=Array.from(track.values.slice(0,track.getValueSize()));
    return new track.constructor(track.name,[0,2],[...first,...first]);
  }));
  new T.AnimationMixer(scene).clipAction(idle).play().getMixer().update(0);
  const glb=await new GLTFExporter().parseAsync(scene,{binary:true,animations:[idle,attack]});
  await writeFile('assets/models/arcane_bow_turret.glb',Buffer.from(glb));
}
await buildBow();
