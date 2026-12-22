import { Canvas, useFrame } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
// @ts-expect-error -- three ships ESM without bundled @types/three in this repo
import * as THREE from 'three';
// @ts-expect-error -- three examples loader is untyped JS
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
// @ts-expect-error -- three examples loader is untyped JS
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import type { Character3DAnimation, Model3DActionEffect, Model3DType } from './Model3DView';
import { loadModelBuffer } from '@/composition/modelAssets';

interface Model3DCanvasWebProps {
  model: Model3DType;
  autoRotate: boolean;
  interactive: boolean;
  animationName?: Character3DAnimation | string;
  actionEffect?: Model3DActionEffect;
  pulseTrigger?: number;
  autoplay: boolean;
  showcase: boolean;
  onError: () => void;
}

function disposeThreeScene(root: any) {
  if (!root) return;
  root.traverse?.((child: any) => {
    if (child.geometry) {
      child.geometry.dispose?.();
    }
    if (child.material) {
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const mat of mats) {
        if (!mat) continue;
        for (const key of Object.keys(mat)) {
          const val = mat[key];
          if (val && typeof val === 'object' && typeof val.dispose === 'function') {
            val.dispose();
          }
        }
        mat.dispose?.();
      }
    }
  });
}

function LoadedGlbStage({
  model,
  autoRotate,
  interactive,
  animationName,
  actionEffect = 'idle',
  pulseTrigger = 0,
  autoplay,
  showcase,
  dragRotationYRef,
  dragRotationXRef,
  tapImpulseRef,
  onError,
}: Model3DCanvasWebProps & {
  dragRotationYRef: React.MutableRefObject<number>;
  dragRotationXRef: React.MutableRefObject<number>;
  tapImpulseRef: React.MutableRefObject<number>;
}) {
  const containerRef = useRef<any>(null);
  const spellLightRef = useRef<any>(null);
  const mixerRef = useRef<any>(null);
  const actionsRef = useRef<Map<string, any>>(new Map());
  const activeActionRef = useRef<any>(null);
  const effectClockRef = useRef(0);
  const [sceneObj, setSceneObj] = useState<any>(null);

  useEffect(() => {
    effectClockRef.current = 1.0;
  }, [actionEffect, pulseTrigger]);

  useEffect(() => {
    let active = true;
    let loadedRoot: any = null;
    const actions = actionsRef.current;
    let dracoLoader: any = null;

    loadModelBuffer(model)
      .then((buffer) => {
        if (!active) return;
        const loader = new GLTFLoader();
        if (model === 'questEmblem' || model === 'splashMorph') {
          dracoLoader = new DRACOLoader();
          dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
          loader.setDRACOLoader(dracoLoader);
        }

        loader.parse(
          buffer,
          '',
          (gltf: any) => {
            if (!active) {
              disposeThreeScene(gltf.scene);
              dracoLoader?.dispose?.();
              return;
            }
            const root = gltf.scene;
            const box = new THREE.Box3().setFromObject(root);
            const size = new THREE.Vector3();
            const center = new THREE.Vector3();
            box.getSize(size);
            box.getCenter(center);
            const maxDim = Math.max(size.x, size.y, size.z, 0.001);
            const targetSize =
              showcase
                ? 2.35
                : model === 'character'
                ? 2.35
                : model === 'splashMorph' || model === 'questEmblem'
                ? 2.45
                : 2.85;
            const targetScale = targetSize / maxDim;
            root.scale.setScalar(targetScale);
            root.position.set(
              -center.x * targetScale,
              -center.y * targetScale - (showcase ? 0 : model === 'character' ? 0.06 : 0.05),
              -center.z * targetScale
            );

            // Keep the authored brass and stone distinct from the glowing accents in the showcase.
            if (!showcase && model !== 'alchemyCauldrons') root.traverse?.((child: any) => {
              if (child.isMesh && child.material) {
                const mats = Array.isArray(child.material) ? child.material : [child.material];
                for (const m of mats) {
                  if (m && m.emissive && (m.emissive.r > 0 || m.emissive.g > 0 || m.emissive.b > 0)) {
                    m.emissiveIntensity = Math.max(m.emissiveIntensity ?? 1, 1.35);
                  }
                }
              }
            });

            actions.clear();
            activeActionRef.current = null;
            if (Array.isArray(gltf.animations) && gltf.animations.length > 0) {
              const mixer = new THREE.AnimationMixer(root);
              mixerRef.current = mixer;
              for (const clip of gltf.animations) {
                actions.set(clip.name, mixer.clipAction(clip));
              }
              if (autoplay) {
                const preferred =
                  (animationName && actions.get(animationName)) ||
                  actions.get('Idle') ||
                  actions.values().next().value;
                if (preferred) {
                  preferred.reset().fadeIn(0.25).play();
                  activeActionRef.current = preferred;
                }
              }
            }

            loadedRoot = root;
            setSceneObj(root);
          },
          () => {
            if (active) onError();
          }
        );
      })
      .catch(() => {
        if (active) onError();
      });

    return () => {
      active = false;
      if (mixerRef.current) {
        mixerRef.current.stopAllAction?.();
        if (loadedRoot) mixerRef.current.uncacheRoot(loadedRoot);
        mixerRef.current = null;
      }
      actions.clear();
      activeActionRef.current = null;
      disposeThreeScene(loadedRoot);
      dracoLoader?.dispose?.();
      setSceneObj(null);
    };
  }, [model, autoplay, onError, showcase]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!animationName || !autoplay || actionsRef.current.size === 0) return;
    const next = actionsRef.current.get(animationName);
    if (!next || next === activeActionRef.current) return;
    activeActionRef.current?.fadeOut(0.25);
    next.reset().fadeIn(0.25).play();
    activeActionRef.current = next;
  }, [animationName, autoplay]);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1);
    const t = state.clock.elapsedTime;

    if (mixerRef.current) {
      mixerRef.current.update(delta);
    }

    if (effectClockRef.current > 0) {
      effectClockRef.current = Math.max(0, effectClockRef.current - delta * 1.45);
    }
    if (tapImpulseRef.current > 0) {
      tapImpulseRef.current = Math.max(0, tapImpulseRef.current - delta * 2.2);
    }

    const impulse = Math.max(effectClockRef.current, tapImpulseRef.current);

    // Reactive gameplay spell light
    if (spellLightRef.current) {
      if (actionEffect === 'attack' && impulse > 0.05) {
        spellLightRef.current.color.set('#22D3EE');
        spellLightRef.current.intensity = 1.6 + impulse * 4.5;
      } else if (actionEffect === 'hurt' && impulse > 0.05) {
        spellLightRef.current.color.set('#EF4444');
        spellLightRef.current.intensity = 1.6 + impulse * 4.5;
      } else if (actionEffect === 'victory') {
        spellLightRef.current.color.set('#FBBF24');
        spellLightRef.current.intensity = 2.6 + Math.sin(t * 7) * 0.9;
      } else {
        spellLightRef.current.color.set('#F59E0B');
        spellLightRef.current.intensity = 1.25 + tapImpulseRef.current * 3.0 + Math.sin(t * 2.2) * 0.25;
      }
    }

    if (containerRef.current) {
      // Keep the display facing the viewer until they drag, with just enough motion to reveal depth.
      const spinSpeed =
        showcase
          ? 0
          : actionEffect === 'victory'
          ? 1.5
          : actionEffect === 'attack' && impulse > 0.1
          ? 1.8 * impulse
          : autoRotate
          ? 0.42
          : 0;

      if (spinSpeed > 0) {
        dragRotationYRef.current += delta * spinSpeed;
      }
      if (!showcase && tapImpulseRef.current > 0.05) {
        dragRotationYRef.current += delta * 2.4 * tapImpulseRef.current;
      }

      const idleYaw = showcase && autoRotate ? Math.sin(t * 0.62) * 0.19 : 0;
      const reactionYaw = showcase && actionEffect === 'attack' ? Math.sin(impulse * Math.PI) * 0.28 : 0;
      containerRef.current.rotation.y += (dragRotationYRef.current + idleYaw + reactionYaw - containerRef.current.rotation.y) * 0.14;
      const displayPitch = model === 'archerBow' ? (showcase ? 0.84 : 1.14) : 0;
      containerRef.current.rotation.x += (dragRotationXRef.current + displayPitch - containerRef.current.rotation.x) * 0.14;

      // Gameplay-driven lively transform feedback (float, attack lunge, hurt shake, victory hop)
      let posY = showcase ? -0.11 + Math.sin(t * 2.0) * 0.035 : Math.sin(t * 2.0) * 0.06;
      let posX = 0;
      let posZ = 0;
      let scaleBoost = 1 + tapImpulseRef.current * 0.08;

      if (actionEffect === 'attack' && impulse > 0.02) {
        posZ = Math.sin(impulse * Math.PI) * 0.36;
        posY += Math.sin(impulse * Math.PI) * 0.16;
        scaleBoost += Math.sin(impulse * Math.PI) * 0.1;
      } else if (actionEffect === 'hurt' && impulse > 0.02) {
        posX = Math.sin(t * 48) * 0.14 * impulse;
        posZ = -0.15 * impulse;
      } else if (actionEffect === 'victory') {
        posY += Math.abs(Math.sin(t * 5.2)) * 0.22;
        scaleBoost += 0.06;
      }

      containerRef.current.position.set(posX, posY, posZ);
      containerRef.current.scale.setScalar(scaleBoost);
    }
  });

  if (!sceneObj) return null;

  return (
    <>
      <pointLight ref={spellLightRef} position={[0, 1.8, 2.2]} intensity={1.3} color="#F59E0B" />
      {showcase && (
        <group position={[0, -1.29, 0]} rotation={[-0.12, 0, 0]}>
          <mesh>
            <cylinderGeometry args={[1.03, 1.12, 0.105, 48]} />
            <meshStandardMaterial color="#192B46" metalness={0.32} roughness={0.5} />
          </mesh>
          {[0.81, 1.015].map(radius => (
            <mesh key={radius} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.057, 0]}>
              <torusGeometry args={[radius, 0.014, 5, 48]} />
              <meshStandardMaterial color="#F7C96B" emissive="#75410C" metalness={0.45} />
            </mesh>
          ))}
        </group>
      )}
      <group ref={containerRef}>
        <primitive object={sceneObj} />
      </group>
    </>
  );
}

export default function Model3DCanvasWeb(props: Model3DCanvasWebProps) {
  const alchemy = props.model === 'alchemyCauldrons';
  const isCharacter = props.model === 'character' || props.model === 'bossGolem';
  const isProp =
    props.model === 'questEmblem' ||
    props.model === 'splashMorph' ||
    props.model === 'royalScroll' ||
    props.model === 'archerBow' ||
    props.model === 'alchemyCauldrons';
  const defaultTiltX = alchemy ? 0.34 : isCharacter ? 0.03 : isProp ? 0.06 : 0.22;

  const dragRotationYRef = useRef(alchemy ? 0 : props.showcase ? -0.22 : isCharacter ? 0.12 : 0.28);
  const dragRotationXRef = useRef(defaultTiltX);
  const tapImpulseRef = useRef(0);
  const draggingRef = useRef(false);
  const movedRef = useRef(false);
  const lastPosRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (!props.showcase) return;
    dragRotationYRef.current = -0.22;
    dragRotationXRef.current = defaultTiltX;
    tapImpulseRef.current = 0;
  }, [props.model, props.showcase, defaultTiltX]);

  const cameraPos: [number, number, number] = props.model === 'archerBow' && !props.showcase ? [0, 0, 4.6] : alchemy ? [0, 0, 3.25] : props.showcase
    ? [0, 0, 4.55]
    : isCharacter
    ? [0, 0.18, 3.25]
    : isProp
    ? [0, 0.12, 3.45]
    : [0, 0.95, 3.65];

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        cursor: props.interactive ? 'grab' : 'default',
        touchAction: 'pan-y',
        background: props.showcase
          ? 'radial-gradient(ellipse at 50% 55%, #47626c 0%, #253746 40%, #131b2a 76%)'
          : undefined,
      }}
      onPointerDown={(e) => {
        if (!props.interactive) return;
        draggingRef.current = true;
        movedRef.current = false;
        lastPosRef.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerMove={(e) => {
        if (!props.interactive || !draggingRef.current) return;
        const dx = e.clientX - lastPosRef.current.x;
        const dy = e.clientY - lastPosRef.current.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) movedRef.current = true;
        lastPosRef.current = { x: e.clientX, y: e.clientY };
        dragRotationYRef.current += dx * 0.013;
        dragRotationXRef.current = Math.max(-0.35, Math.min(0.65, dragRotationXRef.current + dy * 0.008));
      }}
      onPointerUp={() => {
        if (props.interactive && !movedRef.current) {
          // Tap-to-cast burst impulse on the 3D asset!
          tapImpulseRef.current = 1.0;
        }
        draggingRef.current = false;
      }}
      onPointerLeave={() => {
        draggingRef.current = false;
      }}
    >
      <Canvas
        dpr={[1, 1.5]}
        camera={{ position: cameraPos, fov: 40 }}
        gl={{ antialias: false, alpha: true, powerPreference: 'low-power' }}
        style={{ width: '100%', height: '100%', background: 'transparent' }}
      >
        <ambientLight intensity={alchemy || props.showcase ? 0.55 : 1.15} color="#EEF2FF" />
        <hemisphereLight args={props.showcase ? ['#C4DFEA', '#443447', 0.85] : ['#C7D2FE', '#1E1B4B', 0.95]} />
        <directionalLight position={props.showcase ? [-3, 4, 5] : [4, 6, 5]} intensity={props.showcase ? 2.18 : 1.85} color={props.showcase ? '#FFF0D9' : '#FFF7ED'} />
        <directionalLight position={props.showcase ? [3, 1, -4] : [-4, 2, -4]} intensity={props.showcase ? 2.0 : 1.2} color={props.showcase ? '#8EDDDD' : '#818CF8'} />
        {(props.showcase || alchemy) && (
          <directionalLight position={[2, 3, -2]} intensity={alchemy ? 0.55 : 1.6} color="#FFE2A8" />
        )}
        <LoadedGlbStage
          {...props}
          dragRotationYRef={dragRotationYRef}
          dragRotationXRef={dragRotationXRef}
          tapImpulseRef={tapImpulseRef}
        />
      </Canvas>
    </div>
  );
}
