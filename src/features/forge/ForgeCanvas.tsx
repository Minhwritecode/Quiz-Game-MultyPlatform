'use dom';

import type { DOMProps } from 'expo/dom';
import { useEffect, useRef } from 'react';
// @ts-expect-error Three is installed without declaration files.
import * as THREE from 'three';
// @ts-expect-error Three examples are untyped ES modules.
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
// @ts-expect-error Three examples are untyped ES modules.
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { qualities, type Phase } from './forge';
import motion from './motion.json';

type Props = {
  model: string;
  decoder: string;
  phase: Phase;
  marks: boolean[];
  reduced: boolean;
  paused: boolean;
  turn?: number;
  failed: () => Promise<void>;
  dom?: DOMProps;
};

function dispose(root: any) {
  const resources = new Set<{ dispose(): void }>();
  root.traverse((node: any) => {
    if (node.geometry) resources.add(node.geometry);
    for (const mat of Array.isArray(node.material) ? node.material : [node.material]) {
      if (!mat) continue;
      resources.add(mat);
      for (const texture of Object.values(mat) as any[]) if (texture?.isTexture) resources.add(texture);
    }
  });
  resources.forEach(item => item.dispose());
}

const contact = motion.contactFrame / motion.fps;
const rad = Math.PI / 180;
const smooth = (t: number) => THREE.MathUtils.smoothstep(t, 0, 1);

// An orthographic diorama keeps the crossguard, hammer and trough in frame on narrow phones.
function arrange(scene: any, world: any, camera: any) {
  scene.add(world);
  const hammer = world.getObjectByName('Hammer');
  const sword = world.getObjectByName('Sword');
  const marks = [0, 1, 2].map(i => world.getObjectByName('Sigil' + i));
  marks.forEach(mark => sword.attach(mark));
  const materials = new Map<string, any>();
  sword.traverse((node: any) => {
    if (node.material?.name.startsWith('Blade')) materials.set(node.material.name, node.material);
  });
  const face = materials.get('BladeFace');
  const edge = materials.get('BladeEdge');
  // Soft halos with a single small radial map, avoiding a full-screen bloom pass.
  const disc = document.createElement('canvas');
  disc.width = disc.height = 96;
  const ctx = disc.getContext('2d')!;
  const radial = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
  radial.addColorStop(0, '#fff');
  radial.addColorStop(.3, 'rgba(255,255,255,.45)');
  radial.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, 96, 96);
  const map = new THREE.CanvasTexture(disc);
  const halo = (color: number, w: number, h: number) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    sprite.scale.set(w, h, 1);
    scene.add(sprite);
    return sprite;
  };
  const firelight = halo(0xff5416, 5.8, 5.1);
  firelight.position.set(-1.8, 1.67, -.42);
  const contactGlow = halo(0xffad54, 2.34, 2.34);
  contactGlow.position.set(.12, 1.54, .74);
  const bladeGlow = halo(0xff7627, 5.2, 1.4);
  bladeGlow.position.set(.42, .07, .3);
  sword.add(bladeGlow);
  const workshop = world.getObjectByName('Workshop');
  const terrain: { mat: any; color: any; emission: number }[] = [];
  const originals = new Set<any>();
  workshop.traverse((mesh: any) => {
    const mat = mesh.material;
    if (mat) {
      originals.add(mat);
      mesh.material = mat.clone();
      terrain.push({ mat: mesh.material, color: mat.color.clone(), emission: mat.emissiveIntensity });
      // The source can also be shared with the sword or hammer.
    }
  });
  const sun = new THREE.DirectionalLight(0xffe2bc, 2);
  sun.position.set(3, 6, 4);
  const kiln = new THREE.PointLight(0xff7621, 12, 6);
  kiln.position.set(-1.84, 1.75, -.94);
  const flash = new THREE.PointLight(0xffc04c, 0, 4);
  flash.position.set(.12, 1.89, .62);
  const rim = new THREE.DirectionalLight(0x82caff, 2.2);
  rim.position.set(-2, 4, -3);
  scene.add(sun, kiln, flash, rim, new THREE.HemisphereLight(0xfff3e2, 0x8272ab, 1.32));

  const mixer = new THREE.AnimationMixer(hammer);
  const clip = new THREE.AnimationClip('Strike', -1, [new THREE.NumberKeyframeTrack(
    '.rotation[z]', motion.degrees.map((_, i) => i / motion.fps), motion.degrees.map(v => v * rad),
  )]);
  const swing = mixer.clipAction(clip);
  swing.setLoop(THREE.LoopOnce, 1);
  swing.clampWhenFinished = true;
  // One instanced mesh per effect. No object/geometry churn during a strike.
  function pool(geometry: any, count: number, color: number, opacity: number) {
    const obj = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial({
      color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending,
    }), count);
    obj.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    obj.frustumCulled = false;
    scene.add(obj);
    return obj;
  }
  const sparks = pool(new THREE.BoxGeometry(), motion.sparks.length, 0xffa533, 1);
  const embers = pool(new THREE.OctahedronGeometry(), 20, 0xff8c39, .88);
  const steam = pool(new THREE.IcosahedronGeometry(1, 1), 16, 0xb7eaff, .12);
  const ring = pool(new THREE.TorusGeometry(1, .023, 5, 44), 3, 0x72ffff, .75);
  const rays = pool(new THREE.OctahedronGeometry(), 32, 0xffffff, .75);
  const seal = pool(new THREE.TorusGeometry(1, .008, 5, 80), 2, 0xffffff, .6);
  const tmp = new THREE.Object3D();
  const accent = new THREE.Color();
  function put(obj: any, i: number) {
    tmp.updateMatrix();
    obj.setMatrixAt(i, tmp.matrix);
  }
  let last: Phase | undefined;
  let age = 0;
  let time = 0;
  return {
    stop() {
      for (const mat of originals) mat.dispose();
      mixer.stopAllAction();
      mixer.uncacheRoot(hammer);
      for (const mesh of [sparks, embers, steam, ring, seal, rays]) mesh.dispose();
    },
    animate(props: Props, dt: number, orbit: number) {
      const { phase, marks: hits, reduced } = props;
      const striking = phase === 'strike';
      const cooling = phase === 'cooling';
      const done = phase === 'done';
      const perfect = hits[hits.length - 1];
      if (last !== phase) {
        last = phase;
        age = 0;
        if (striking && !reduced) swing.reset().play();
        else swing.stop();
        accent.set(qualities[hits.filter(Boolean).length]!.color);
      } else age += dt;
      time += dt;
      mixer.update(dt);
      const t = age - contact;
      const hitFlash = striking && t >= 0 && !reduced ? Math.exp(-11 * t) : 0;
      const plunge = cooling ? smooth(age / .48) : 0;
      const lift = cooling ? smooth((age - .67) / .63) : Number(done);
      const water = plunge * (1 - lift);
      const heat = phase === 'heat' || done ? 0 : cooling ? 1 - smooth((age - .39) / .14) : 1;
      const glow = heat * (reduced ? 1 : .94 + .06 * Math.cos(time * 6));
      const still = reduced || props.paused;
      const reveal = reduced && cooling ? 1 : lift;
      const gradeLight = reveal * (.28 + hits.filter(Boolean).length * .16);
      if (!striking || still) hammer.rotation.z = -16 * rad;
      hammer.visible = !(cooling || done);
      sword.position.set(0, 1.36 - .89 * (reduced ? 0 : water) + reveal * (.7 + (still ? 0 : Math.sin(time * 2) * .055)),
        reduced ? reveal : 1.57 * water + reveal);
      const inspect = props.turn !== undefined;
      workshop.visible = !inspect;
      sword.rotation.order = inspect ? 'ZXY' : 'XYZ';
      sword.rotation.z = reveal * .34;
      sword.rotation.x = reveal * (-.28 + (still ? 0 : Math.sin(time * 1.6) * .17));
      if (inspect) sword.rotation.x += (props.turn ?? 0) * Math.PI / 4 + orbit;
      face.color.set(heat ? 0xff6214 : reveal ? accent : 0x6da1c1);
      face.emissive.set(glow ? 0xff5205 : accent);
      face.emissiveIntensity = glow * 1.55 + gradeLight;
      edge.emissive.set(0xffac33);
      edge.emissiveIntensity = glow * 2.1;
      marks.forEach((mark, i) => {
        mark.visible = i < hits.length && (!striking || i < hits.length - 1 || t >= 0 || still);
        mark.scale.setScalar(hits[i] ? 1 : .56);
      });
      flash.intensity = glow * 2 + hitFlash * (perfect ? 13 : 6) + gradeLight * 3;
      flash.color.set(gradeLight ? accent : 0xff9034);
      kiln.intensity = still ? 10 : 11 + Math.sin(time * 7) + .6 * Math.sin(time * 11);
      firelight.material.opacity = (.4 + kiln.intensity * .015) * (1 - reveal);
      contactGlow.material.opacity = hitFlash;
      bladeGlow.material.opacity = glow * .4 + gradeLight * .4;
      bladeGlow.material.color.set(reveal ? accent : 0xff622b);
      for (const { mat, color, emission } of terrain) {
        mat.color.copy(color).multiplyScalar(1 - reveal * .94);
        mat.emissiveIntensity = emission * (1 - reveal * .98);
      }
      rays.visible = seal.visible = reveal > 0;
      if (rays.visible) {
        rays.material.color.copy(accent);
        seal.material.color.copy(accent);
        for (let i = 0; i < rays.count; i++) {
          const theta = i * Math.PI / 16 + (still ? 0 : time * .08);
          const r = i % 4 === 0 ? 1.48 : 1.37;
          tmp.position.set(r*Math.cos(theta)*reveal, 1.93 + r*Math.sin(theta)*reveal, .64);
          tmp.rotation.set(0, 0, theta);
          tmp.scale.set(i % 4 === 0 ? .19 : .065, .029, .025);
          put(rays, i);
        }
        for (let i = 0; i < seal.count; i++) {
          tmp.position.set(0, 1.93, .64);
          tmp.rotation.set(0, 0, 0);
          tmp.scale.setScalar((1.19 + .073*i)*reveal);
          put(seal, i);
        }
        rays.instanceMatrix.needsUpdate = seal.instanceMatrix.needsUpdate = true;
      }
      camera.position.x = (1.34 + (still ? 0 : Math.sin(time*.42)*.32)) * (1 - reveal);
      camera.position.y = 4.58 + (perfect ? .06 : .033) * hitFlash * Math.cos(67 * t);
      camera.lookAt(0, 1.75, 0);
      camera.zoom = 1 + reveal * .12;
      camera.updateProjectionMatrix();
      sparks.visible = !still && striking && t >= 0 && t < .62;
      if (sparks.visible) {
        sparks.count = perfect ? motion.sparks.length : 14;
        motion.sparks.forEach(({ x, y, z }, i) => {
          tmp.position.set(.12 + x*t, 1.49 + y*t + .5*motion.gravity*t*t, .24 + z*t);
          const a = 1 - smooth(t / .59);
          tmp.rotation.set(0, 0, Math.atan2(y + motion.gravity*t, x));
          tmp.scale.set(a * (.06 + .032 * Math.abs(x)), .026*a, .026*a);
          put(sparks, i);
        });
        sparks.instanceMatrix.needsUpdate = true;
      }
      embers.visible = !still && !inspect;
      if (embers.visible) {
        for (let i = 0; i < embers.count; i++) {
          const v = (time * (.18 + (i % 4) * .065) + i * .618) % 1;
          tmp.position.set(-1.82 + Math.sin(i*41 + v*3)*1.17, 1 + v*2.9, -1 + .35*Math.cos(i));
          tmp.rotation.set(0, 0, v*5);
          tmp.scale.setScalar(.036 * Math.sin(Math.PI*v));
          put(embers, i);
        }
        embers.instanceMatrix.needsUpdate = true;
      }
      steam.visible = ring.visible = !still && cooling && age > .39;
      if (steam.visible) {
        for (let i = 0; i < steam.count; i++) {
          const v = smooth((age - .39 - (i % 5)*.045) / .85);
          tmp.position.set(Math.sin(i*39)*2 + v*.26, .52 + v*(.86 + (i%3)*.47), 1.63);
          tmp.scale.setScalar(.38 * Math.sin(Math.PI*v));
          put(steam, i);
        }
        for (let i = 0; i < ring.count; i++) {
          const v = smooth((age - .39 - i*.1) / .68);
          tmp.position.set(0,.56,1.57);
          tmp.rotation.set(Math.PI / 2, 0, 0);
          tmp.scale.set(v*2.9, v*.4, 1);
          put(ring, i);
        }
        ring.material.opacity = .9 * (1 - smooth((age - .6)/.55));
        ring.instanceMatrix.needsUpdate = steam.instanceMatrix.needsUpdate = true;
      }
    },
  };
}

// Expo DOM uses this same renderer in a native WebView and the web app.
export default function ForgeCanvas(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<number | null>(null);
  const angle = useRef(0);
  const current = useRef(props);
  const wake = useRef<() => void>(() => {});
  useEffect(() => { current.current = props; wake.current(); }, [props]);
  const { model, decoder } = props;
  useEffect(() => {
    const el = canvas.current!;
    let closed = false;
    let id = 0;
    let last = 0;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x201a2e);
    const camera = new THREE.OrthographicCamera(-3.64, 3.64, 2.1, -2.1, .1, 60);
    camera.position.set(0, 3.91, 9);
    camera.lookAt(0, 1.75, 0);
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((url: string) => url.endsWith('draco_decoder.js') ? decoder : url);
    const draco = new DRACOLoader(manager).setDecoderConfig({ type: 'js' }).setWorkerLimit(1);
    let renderer: any;
    let rig: ReturnType<typeof arrange> | undefined;
    const fail = () => { if (!closed) void current.current.failed(); };
    const draw = (now: number) => {
      id = 0;
      if (!rig || closed || current.current.paused) return;
      const step = ['strike','cooling'].includes(current.current.phase) ? 0 : 32;
      try {
        if (last === 0 || now - last >= step) {
          rig.animate(current.current, last ? Math.min(.1, (now - last) / 1000) : 0, angle.current);
          renderer.render(scene, camera);
          last = now;
        }
        if (!current.current.reduced) id = requestAnimationFrame(draw);
      } catch { fail(); }
    };
    const resize = () => {
      if (!renderer || closed) return;
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      const half = 3.64 * h / w;
      camera.top = half;
      camera.bottom = -half;
      camera.updateProjectionMatrix();
      wake.current();
    };
    wake.current = () => {
      if (!rig || closed) return;
      cancelAnimationFrame(id);
      last = 0;
      id = requestAnimationFrame(draw);
    };
    const observer = new ResizeObserver(resize);
    const timeout = setTimeout(fail, 15000);
    el.addEventListener('webglcontextlost', fail);
    try {
      renderer = new THREE.WebGLRenderer({ canvas: el, antialias: false, alpha: true, powerPreference: 'low-power' });
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.14;
      renderer.setPixelRatio(Math.min(1.5, Math.max(1, window.devicePixelRatio || 1)));
      observer.observe(el);
      resize();
      new GLTFLoader(manager).setDRACOLoader(draco).load(model, (data: any) => {
        if (closed) { dispose(data.scene); return; }
        try {
          clearTimeout(timeout);
          draco.dispose();
          rig = arrange(scene, data.scene, camera);
          wake.current();
        } catch { fail(); }
      }, undefined, fail);
    } catch { fail(); }
    return () => {
      closed = true;
      clearTimeout(timeout);
      cancelAnimationFrame(id);
      observer.disconnect();
      el.removeEventListener('webglcontextlost', fail);
      rig?.stop();
      dispose(scene);
      draco.dispose();
      renderer?.dispose();
    };
  }, [model, decoder]);
  const inspect = props.turn !== undefined;
  return <canvas ref={canvas} aria-hidden
    onPointerDown={e => {
      if (!inspect) return;
      drag.current = e.clientX;
      e.currentTarget.setPointerCapture(e.pointerId);
    }}
    onPointerMove={e => {
      if (drag.current === null) return;
      angle.current += (e.clientX - drag.current) * 2 * Math.PI / Math.max(1, e.currentTarget.clientWidth);
      drag.current = e.clientX;
      wake.current();
    }}
    onLostPointerCapture={() => { drag.current = null; }}
    style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', display: 'block',
      cursor: inspect ? 'grab' : 'default', touchAction: 'pan-y' }} />;

}
