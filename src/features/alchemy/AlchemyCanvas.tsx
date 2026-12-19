'use dom';

import type { DOMProps } from 'expo/dom';
import { useEffect, useRef } from 'react';
// @ts-expect-error The game uses the bundled Three runtime without declaration files.
import * as T from 'three';
import { metals } from './recipe';

type Props = {
  levels: number[];
  hit: number;
  correct: boolean;
  reduced: boolean;
  failed: () => Promise<void>;
  dom?: DOMProps;
};

export default function AlchemyCanvas(props: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const current = useRef(props);
  useEffect(() => {
    current.current = props;
  }, [props]);
  useEffect(() => {
    const canvas = ref.current!;
    let renderer: any;
    try {
      renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'low-power' });
    } catch {
      void current.current.failed();
      return;
    }
    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-4.8, 4.8, 2.2, -2.2, 0.1, 60);
    camera.position.set(0, 6, 11);
    camera.lookAt(0, 1.1, 0);
    scene.add(new T.HemisphereLight(0xbadfff, 0x9b5781, 2.0));
    const key = new T.DirectionalLight(0xffead1, 3.8);
    key.position.set(-4, 7, 4);
    scene.add(key);
    const rim = new T.DirectionalLight(0xaa91ff, 5);
    rim.position.set(3, 4, -4);
    scene.add(rim);
    const brass = new T.MeshStandardMaterial({ color: 0xe8a257, metalness: 0.48, roughness: 0.31 });
    const iron = new T.MeshStandardMaterial({
      color: 0x303053,
      roughness: 0.38,
      metalness: 0.35,
      flatShading: true,
    });
    function add(parent: any, geo: any, mat: any, x: number, y: number, z: number) {
      const mesh = new T.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    }
    const vessels = metals.map((color, i) => {
      const root = new T.Group();
      root.position.x = (i - 1) * 3.2;
      scene.add(root);
      const glow = new T.MeshBasicMaterial({ color });
      const jewel = new T.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.45,
        flatShading: true,
      });
      const hoop = (r: number, t: number, h: number, mat: any) => {
        add(root, new T.TorusGeometry(r, t, 6, 32), mat, 0, h, 0).rotation.x = Math.PI / 2;
      };
      add(root, new T.CylinderGeometry(1.24, 1.38, 0.18, 12), iron, 0, 0, 0);
      hoop(1.21, 0.024, 0.1, glow);
      hoop(1.33, 0.02, -0.04, brass);
      const profile = [
        [0, 0.2],
        [0.67, 0.22],
        [0.96, 0.52],
        [1, 0.91],
        [0.86, 1.3],
        [0.91, 1.46],
        [0.8, 1.48],
        [0.75, 1.1],
        [0, 1.06],
      ];
      add(
        root,
        new T.LatheGeometry(
          profile.map(([x, y]) => new T.Vector2(x, y)),
          20,
        ),
        iron,
        0,
        0,
        0,
      );
      hoop(0.92, 0.083, 1.45, brass);
      hoop(0.89, 0.025, 1.24, glow);
      hoop(0.96, 0.034, 0.56, brass);
      for (const side of [-1, 1]) {
        add(root, new T.TorusGeometry(0.26, 0.065, 6, 14), brass, side, 1.06, 0);
        for (const z of [-0.48, 0.48])
          add(root, new T.DodecahedronGeometry(0.21), brass, side * 0.5, 0.24, z);
      }
      for (let n = 0; n <= i; n++) {
        const x = (n - i / 2) * 0.36;
        const z = Math.sqrt(1 - x * x);
        add(root, new T.OctahedronGeometry(0.21), brass, x, 0.92, z).scale.set(0.88, 1.42, 0.7);
        add(root, new T.OctahedronGeometry(0.15), jewel, x, 0.92, z + 0.09).scale.y = 1.45;
      }
      const liquid = add(root, new T.CylinderGeometry(0.801, 0.74, 0.08, 32), glow, 0, 1.17, 0);
      const fizz = Array.from({ length: 10 }, (_, k) =>
        add(
          root,
          new T.IcosahedronGeometry(0.03 + (k % 3) * 0.018),
          jewel,
          Math.cos(k * 2.4) * 0.56,
          1.5,
          Math.sin(k * 2.4) * 0.5,
        ),
      );
      const gem = add(root, new T.OctahedronGeometry(0.21), jewel, 0, 2.42, 0);
      gem.scale.y = 1.65;
      const mixer = new T.AnimationMixer(gem);
      const drop = mixer
        .clipAction(
          new T.AnimationClip('Drop', 0.65, [
            new T.NumberKeyframeTrack('.position[y]', [0, 0.12, 0.39, 0.65], [2.42, 2.62, 1.31, 2.42]),
          ]),
        )
        .setLoop(T.LoopOnce, 1);
      return { root, liquid, fizz, gem, mixer, drop, color };
    });
    let dirty = true;
    const resize = () => {
      const w = canvas.clientWidth || 320,
        h = canvas.clientHeight || 160;
      renderer.setPixelRatio(Math.min(1.5, Math.max(1, window.devicePixelRatio)));
      renderer.setSize(w, h, false);
      camera.top = (4.8 * h) / w;
      camera.bottom = -camera.top;
      camera.updateProjectionMatrix();
      dirty = true;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    let frame = 0,
      last = 0,
      t = 0,
      start = -1,
      previous: Props | null = null;
    let dragX = 0,
      angle = 0;
    const down = (e: PointerEvent) => {
      dragX = e.clientX;
      canvas.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!canvas.hasPointerCapture(e.pointerId)) return;
      angle += (e.clientX - dragX) * 0.017;
      dragX = e.clientX;
      dirty = true;
    };
    const lost = (e: Event) => {
      e.preventDefault();
      void current.current.failed();
    };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('webglcontextlost', lost);
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const state = current.current;
      if (document.hidden || (state.reduced && !dirty && state === previous) || (now - last < 32 && !dirty))
        return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      t += dt;
      if (state.hit >= 0 && previous?.hit !== state.hit) {
        start = t;
        if (!state.reduced) vessels[state.hit]!.drop.reset().play();
      }
      previous = state;
      dirty = false;
      vessels.forEach(({ root, liquid, gem, mixer, fizz, color }, i) => {
        const selected = state.hit === i,
          bad = selected && !state.correct;
        const age = t - start;
        const splash = selected && !state.reduced ? Math.max(0, 1 - Math.abs(age - 0.39) * 4) : 0;
        const height = 1.22 + 0.25 * (state.levels[i] ?? 0);
        liquid.position.y = T.MathUtils.lerp(
          liquid.position.y,
          height,
          state.reduced ? 1 : Math.min(1, dt * 6),
        );
        liquid.material.color.set(bad ? '#ff6078' : color);
        root.rotation.y = angle;
        root.rotation.z = bad ? splash * 0.12 * Math.sin(age * 42) : 0;
        gem.rotation.y = state.reduced ? 0 : t * 1.65;
        mixer.update(state.reduced ? 0 : dt);
        fizz.forEach((bubble, k) => {
          const p = ((state.reduced ? 0 : t * 0.58) + k * 0.33) % 1;
          bubble.position.y = liquid.position.y + p * (0.78 + splash * 0.82);
          bubble.scale.setScalar((1 - p) * (1 + splash * 2));
        });
      });
      renderer.render(scene, camera);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('webglcontextlost', lost);
      vessels.forEach(({ mixer, gem }) => {
        mixer.stopAllAction();
        mixer.uncacheRoot(gem);
      });
      const resources = new Set<{ dispose(): void }>();
      scene.traverse((o: any) => {
        if (o.geometry) resources.add(o.geometry);
        if (o.material) resources.add(o.material);
      });
      resources.forEach((r) => r.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    };
  }, []);
  return (
    <canvas
      ref={ref}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        display: 'block',
        width: '100%',
        height: '100%',
        touchAction: 'pan-y',
        cursor: 'grab',
      }}
    />
  );
}
