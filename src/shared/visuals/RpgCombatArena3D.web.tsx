import { ArenaFallback } from './ArenaFallback';
import { SPELLS, type RpgCombatState } from './CombatHud';
import { ArenaSky } from './ArenaSky';
import { Canvas, useFrame } from '@react-three/fiber';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { CombatHud, GOLEM_IMPACT, HERO_IMPACT, type RpgCombatArena3DProps, type RpgSpellElement } from './CombatHud';
export type { RpgCombatArena3DProps, RpgSpellElement, RpgCombatState } from './CombatHud';
// @ts-expect-error -- three ships ESM without bundled @types/three
import * as THREE from 'three';
// @ts-expect-error -- three examples loader is untyped JS
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadModelBuffer } from '@/composition/modelAssets';
import { Model3DErrorBoundary } from '@/shared/Model3DErrorBoundary';
import { radii } from '@/core/theme/tokens';

function disposeObj(root: any) {
  root?.traverse?.((child: any) => {
    child.geometry?.dispose?.();
    const mats = Array.isArray(child.material) ? child.material : child.material ? [child.material] : [];
    for (const m of mats) {
      for (const texture of Object.values(m ?? {}) as any[]) {
        if (texture?.isTexture) texture.dispose();
      }
      m?.dispose?.();
    }
  });
}

// Bolt geometry is built once per cast type. The two branches share the main strike's joints.
function LightningBolt() {
  const paths = useMemo(() => [
    [[0, 0], [0.46, 0.23], [0.87, -0.04], [1.36, 0.35], [1.29, 0.09], [1.91, 0.19], [2.18, -0.07], [2.6, 0.2]],
    [[0.87, -0.04], [0.82, -0.31], [1.22, -0.24], [1.51, -0.52]],
    [[1.91, 0.19], [1.8, 0.59], [2.18, 0.48], [2.46, 0.8]],
  ].map(points => new THREE.CatmullRomCurve3(points.map(([x, y]) =>
    new THREE.Vector3(x, y, -x! * 1.15 / 2.6)), false, 'catmullrom', 0.01)), []);
  return <>{paths.map((path, index) => (
    <group key={index}>
      <mesh>
        <tubeGeometry args={[path, 28, index ? 0.013 : 0.034, 5, false]} />
        <meshBasicMaterial color="#FAF7FF" />
      </mesh>
      <mesh>
        <tubeGeometry args={[path, 28, index ? 0.046 : 0.105, 5, false]} />
        <meshBasicMaterial color="#AD75FF" transparent opacity={0.52} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
    </group>
  ))}</>;
}

function ArenaBattleScene({
  bossPct,
  combatState,
  triggerKey = 0,
  spell,
  combo = 0,
  arenaTheme = 'colosseum',
  orbitYawRef,
  critical,
}: {
  critical: boolean;
  combatState: RpgCombatState;
  triggerKey: number;
  spell: RpgSpellElement;
  combo: number;
  arenaTheme: 'colosseum' | 'sanctuary' | 'library';
  bossPct: number;
  orbitYawRef: React.MutableRefObject<number>;
}) {
  const worldRef = useRef<any>(null);
  const heroGroupRef = useRef<any>(null);
  const bossGroupRef = useRef<any>(null);
  const arrowGroupRef = useRef<any>(null);
  const shockRingRef = useRef<any>(null);
  const bouldersGroupRef = useRef<any>(null);
  const sparksGroupRef = useRef<any>(null);
  const impactLightRef = useRef<any>(null);

  const heroMixerRef = useRef<any>(null);
  const heroActionsRef = useRef<Map<string, any>>(new Map());
  const bossMixerRef = useRef<any>(null);
  const bossActionsRef = useRef<Map<string, any>>(new Map());

  const [loadFailed, setLoadFailed] = useState(false);
  const [heroScene, setHeroScene] = useState<any>(null);
  const [bossScene, setBossScene] = useState<any>(null);

  const heat = bossPct <= 25 ? 2 : bossPct <= 55 ? 1 : 0;
  useEffect(() => {
    bossScene?.traverse((node: { material?: { name: string; emissive: { set(color: string): void }; emissiveIntensity: number } }) => {
      const material = node.material;
      if (material?.name !== 'M_Molten_Lava') return;
      material.emissive.set(heat === 2 ? '#FFF098' : heat === 1 ? '#FF660A' : '#EF2608');
      material.emissiveIntensity = 0.8 + heat * 0.65;
    });
  }, [bossScene, heat]);

  // Timeline 0 -> 1.35s per combat trigger
  const animProgressRef = useRef(99);
  const activeModeRef = useRef<RpgCombatState>('idle');

  const spellCfg = SPELLS.find((s) => s.id === spell) ?? SPELLS[0]!;

  // Load both Hero Archmage GLB & Boss Golem GLB onto the SAME 3D Arena Floor
  useEffect(() => {
    let mounted = true;
    let hRoot: any = null;
    let bRoot: any = null;
    const loader = new GLTFLoader();
    const fail = () => { if (mounted) setLoadFailed(true); };

    Promise.all([loadModelBuffer('character'), loadModelBuffer('bossGolem')])
      .then(([heroBuffer, bossBuffer]) => {
        if (!mounted) return;
        loader.parse(heroBuffer, '', (gltf: any) => {
          if (!mounted) {
            disposeObj(gltf.scene);
            return;
          }
          const root = gltf.scene;
          const box = new THREE.Box3().setFromObject(root);
          const sz = new THREE.Vector3();
          box.getSize(sz);
          const s = 1.85 / Math.max(sz.x, sz.y, sz.z, 0.01);
          root.scale.setScalar(s);
          // Face toward the Boss on the right (+X, -Z)
          root.rotation.y = Math.PI * 0.36;
          if (Array.isArray(gltf.animations) && gltf.animations.length > 0) {
            const mixer = new THREE.AnimationMixer(root);
            heroMixerRef.current = mixer;
            heroActionsRef.current.clear();
            for (const clip of gltf.animations) {
              heroActionsRef.current.set(clip.name, mixer.clipAction(clip));
            }
            heroActionsRef.current.get('Idle')?.play();
          }
          hRoot = root;
          setHeroScene(root);
        }, fail);

        loader.parse(bossBuffer, '', (gltf: any) => {
          if (!mounted) {
            disposeObj(gltf.scene);
            return;
          }
          const root = gltf.scene;
          const box = new THREE.Box3().setFromObject(root);
          const sz = new THREE.Vector3();
          box.getSize(sz);
          const s = 2.35 / Math.max(sz.x, sz.y, sz.z, 0.01);
          root.scale.setScalar(s);
          // Angle toward the hero while leaving the molten core visible to the camera.
          root.rotation.y = -Math.PI * 0.39;
          if (Array.isArray(gltf.animations) && gltf.animations.length > 0) {
            const mixer = new THREE.AnimationMixer(root);
            bossMixerRef.current = mixer;
            bossActionsRef.current.clear();
            for (const clip of gltf.animations) {
              bossActionsRef.current.set(clip.name, mixer.clipAction(clip));
            }
            bossActionsRef.current.get('Idle')?.play();
          }
          bRoot = root;
          setBossScene(root);
        }, fail);
      })
      .catch(fail);

    return () => {
      mounted = false;
      heroMixerRef.current?.stopAllAction?.();
      bossMixerRef.current?.stopAllAction?.();
      disposeObj(hRoot);
      disposeObj(bRoot);
    };
  }, []);

  // Clip changes and impacts share the clamped simulation clock.
  function playClip(map: Map<string, any>, name: string) {
    const act = map.get(name) ?? map.get('Idle');
    if (!act) return;
    map.forEach(a => {
      if (a !== act && a.isRunning()) a.fadeOut(0.25);
    });
    act.reset().fadeIn(0.25).play();
  }

  useEffect(() => {
    activeModeRef.current = combatState;
    animProgressRef.current = combatState === 'idle' ? 99 : 0;
    playClip(heroActionsRef.current, combatState === 'victory' ? 'Victory_Dance'
      : combatState === 'player_attack' ? 'Cast_Spell' : 'Idle');
    playClip(bossActionsRef.current, combatState === 'victory' ? 'Hit_Reaction'
      : combatState === 'enemy_attack' ? 'Cast_Spell' : 'Idle');
  }, [combatState, triggerKey]);

  const boulderOffsets = useMemo(
    () => [
      { dx: -0.28, dz: 0.16, delay: 0.0, scale: 0.34, rotSpeed: 5.5 },
      { dx: 0.24, dz: -0.18, delay: 0.07, scale: 0.29, rotSpeed: -6.2 },
      { dx: 0.0, dz: 0.26, delay: 0.12, scale: 0.38, rotSpeed: 4.8 },
      { dx: -0.34, dz: -0.22, delay: 0.16, scale: 0.26, rotSpeed: -7.1 },
      { dx: 0.32, dz: 0.12, delay: 0.20, scale: 0.31, rotSpeed: 6.4 },
    ],
    []
  );

  const sparkDirs = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => {
        const a = (i / 14) * Math.PI * 2;
        return {
          vx: Math.cos(a) * (0.9 + (i % 3) * 0.4),
          vy: 0.45 + (i % 4) * 0.35,
          vz: Math.sin(a) * (0.9 + (i % 2) * 0.4),
        };
      }),
    []
  );

  useFrame((state, rawDelta) => {
    // Leave enough room for both silhouettes on narrow portrait screens.
    const aspect = state.size.width / Math.max(1, state.size.height);
    state.camera.position.z = Math.max(5.28, 0.72 + 6.35 / Math.max(1, aspect));
    const dt = Math.min(rawDelta, 0.08);
    const elapsed = state.clock.elapsedTime;
    heroMixerRef.current?.update(dt);
    bossMixerRef.current?.update(dt);

    const previous = animProgressRef.current;
    if (animProgressRef.current < 2.0) {
      animProgressRef.current += dt;
    }
    const p = animProgressRef.current;
    const mode = activeModeRef.current;

    const attacking = mode === 'player_attack';
    // First rock launches at 120 ms and flies for 340 ms.
    const impact = (attacking ? HERO_IMPACT : GOLEM_IMPACT) / 1000;
    const sinceHit = p - impact;
    if (attacking || mode === 'enemy_attack') {
      if (previous < impact && p >= impact) {
        playClip(attacking ? bossActionsRef.current : heroActionsRef.current, 'Hit_Reaction');
      }
      if (previous < 1.15 && p >= 1.15) {
        playClip(heroActionsRef.current, 'Idle');
        playClip(bossActionsRef.current, 'Idle');
      }
    }

    // Gentle orbit + camera impact shake
    let shakeX = 0;
    let shakeY = 0;
    if (mode === 'player_attack' && sinceHit > 0 && p < 0.62) {
      const k = 1 - sinceHit / 0.30;
      shakeX = Math.sin(elapsed * 65) * 0.042 * k;
      shakeY = Math.cos(elapsed * 55) * 0.03 * k;
    } else if (mode === 'enemy_attack' && sinceHit > 0 && p < 0.85) {
      const k = (1 - sinceHit / 0.39) * (critical ? 1.55 : 1);
      shakeX = Math.sin(elapsed * 72) * 0.064 * k;
      shakeY = Math.cos(elapsed * 62) * 0.045 * k;
    }

    if (worldRef.current) {
      worldRef.current.rotation.y += (orbitYawRef.current - worldRef.current.rotation.y) * (1 - Math.exp(-8 * dt));
      worldRef.current.position.set(shakeX, -0.82 + shakeY, 0);
    }

    // Hero & Boss base positions on the 3D Arena Floor (over-the-shoulder perspective)
    const heroBase: [number, number, number] = [-1.55, 0.04, 0.72];
    const bossBase: [number, number, number] = [1.55, 0.04, -0.68];

    if (heroGroupRef.current) {
      heroGroupRef.current.rotation.z = 0;
      let hx = heroBase[0];
      let hy = heroBase[1] + Math.sin(elapsed * 2.4) * 0.03;
      let hz = heroBase[2];
      if (mode === 'player_attack' && p < 0.45) {
        const lunge = Math.sin((p / 0.45) * Math.PI);
        hx += lunge * 0.32;
        hz -= lunge * 0.16;
        hy += lunge * 0.12;
      } else if (mode === 'enemy_attack' && sinceHit > 0 && p < 0.95) {
        const crush = Math.sin((sinceHit / 0.49) * Math.PI);
        hy = heroBase[1];
        heroGroupRef.current.rotation.z = crush * 0.18;
        hx -= crush * 0.18;
      }
      heroGroupRef.current.position.set(hx, hy, hz);
    }

    if (bossGroupRef.current) {
      let bx = bossBase[0];
      let by = bossBase[1] + Math.sin(elapsed * 1.9 + 1) * 0.04;
      let bz = bossBase[2];
      if (mode === 'player_attack' && sinceHit > 0 && p < 0.82) {
        const hit = Math.sin((sinceHit / 0.50) * Math.PI);
        bx += hit * 0.38;
        bz -= hit * 0.22;
      } else if (mode === 'enemy_attack' && p < 0.45) {
        const slam = Math.sin((p / 0.45) * Math.PI);
        by += slam * 0.26;
        bx -= slam * 0.25;
      }
      bossGroupRef.current.position.set(bx, by, bz);
    }

    const frost = spell === 'frost_meteor';
    const lightning = spell === 'lightning_spear';
    const projectile = arrowGroupRef.current;
    if (projectile) {
      const u = THREE.MathUtils.clamp((p - 0.08) / (impact - 0.08), 0, 1);
      projectile.visible = attacking && p >= 0.08 && sinceHit <= 0;
      if (lightning) {
        const flash = sinceHit >= -0.055 && (sinceHit <= 0.055 || (sinceHit > 0.09 && sinceHit < 0.17));
        projectile.visible = attacking && flash;
        projectile.position.set(-1.2, 1.05, 0.57);
        projectile.rotation.set(0, 0, 0);
        projectile.scale.set(1, sinceHit > 0.09 ? 1.45 : 1, 1);
      } else if (projectile.visible && frost) {
        projectile.position.set(0.68 + 0.72 * u, 3.15 - 1.9 * u * u, -0.58);
        projectile.rotation.set(0, p * 6, 0.28);
        projectile.scale.setScalar(0.55 + u * 0.55);
      } else if (projectile.visible) {
        projectile.scale.setScalar(1);
        projectile.position.set(-1.2 + 2.6 * u, 1.05 + 0.2 * u + Math.sin(u * Math.PI) * 0.42, 0.57 - 1.15 * u);
        const slope = 0.2 + Math.cos(u * Math.PI) * Math.PI * 0.42;
        projectile.rotation.set(-Math.atan2(slope, Math.hypot(2.6, 1.15)), Math.atan2(2.6, -1.15), 0, 'YXZ');
      }
    }

    const ring = shockRingRef.current;
    if (ring) {
      ring.visible = attacking && !lightning && sinceHit >= 0 && sinceHit < 0.5;
      if (ring.visible) {
        const u = sinceHit / 0.5;
        ring.position.set(1.45, frost ? 0.1 : 1.15, -0.58);
        ring.rotation.x = frost ? Math.PI / 2 : Math.PI / 3;
        ring.material.opacity = (1 - u) ** 2;
        ring.scale.setScalar(0.35 + u * 2.4);
      }
    }

    const sparks = sparksGroupRef.current;
    if (sparks) {
      const u = sinceHit / (lightning ? 0.3 : 0.58);
      sparks.visible = attacking && u >= 0 && u < 1;
      if (sparks.visible) sparks.children.forEach((child: any, idx: number) => {
        const dir = sparkDirs[idx]!;
        if (frost) {
          const growth = Math.min(1, u * 4) * Math.min(1, (1 - u) * 2.5);
          child.position.set(1.55 + dir.vx * 0.57, growth * dir.vy * 0.46, -0.68 + dir.vz * 0.62);
          child.rotation.set(dir.vz * 0.48, idx, -dir.vx * 0.35);
          child.scale.set(0.14 * growth, dir.vy * 0.7 * growth, 0.15 * growth);
        } else if (lightning) {
          const angle = idx * Math.PI / 7;
          const radius = 0.42 + u * 0.66;
          child.position.set(1.55 + radius * Math.cos(angle), 1.2 + radius * Math.sin(angle), -0.06);
          child.rotation.set(0, 0, angle + Math.PI / 2);
          child.scale.set(0.036, (1 - u) * (idx % 2 ? 0.32 : 0.56), 0.036);
        } else {
          child.position.set(1.55 + dir.vx * u, 1.15 + dir.vy * u - 1.4 * u * u, -0.68 + dir.vz * u);
          child.rotation.set(u * 5, u * 6, idx);
          child.scale.setScalar((1 - u) * 0.14);
        }
      });
    }

    // 2. 3D CRUSHING ROCK AVALANCHE / BOULDER BURIAL (Boss -> Hero!)
    if (bouldersGroupRef.current) {
      if (mode === 'enemy_attack' && p >= 0.12 && p <= 1.18) {
        bouldersGroupRef.current.visible = true;
        bouldersGroupRef.current.children.forEach((rock: any, idx: number) => {
          const cfg = boulderOffsets[idx % boulderOffsets.length]!;
          const localP = Math.max(0, p - 0.12 - cfg.delay);
          if (localP <= 0) {
            rock.visible = false;
            return;
          }
          rock.visible = true;
          const flightDur = 0.34;
          if (localP < flightDur) {
            const u = localP / flightDur;
            const rx = THREE.MathUtils.lerp(bossBase[0] - 0.3, heroBase[0] + cfg.dx, u);
            const ry = THREE.MathUtils.lerp(1.55, 0.28, u) + Math.sin(u * Math.PI) * 1.35;
            const rz = THREE.MathUtils.lerp(bossBase[2] + 0.2, heroBase[2] + cfg.dz, u);
            rock.position.set(rx, ry, rz);
            rock.rotation.x += dt * cfg.rotSpeed;
            rock.rotation.z += dt * cfg.rotSpeed;
            rock.scale.setScalar(cfg.scale * (critical ? 1.3 : 1));
          } else {
            // Boulders pile & settle around the buried Hero, then crumble away
            const settleU = Math.min(1, (localP - flightDur) / 0.55);
            const bounce = Math.abs(Math.sin(settleU * Math.PI * 2)) * (1 - settleU) * 0.28;
            rock.position.set(heroBase[0] + cfg.dx * 1.15, 0.22 + bounce, heroBase[2] + cfg.dz * 1.15);
            rock.scale.setScalar(cfg.scale * (critical ? 1.3 : 1) * Math.max(0.05, 1 - settleU * 0.85));
          }
        });
      } else {
        bouldersGroupRef.current.visible = false;
      }
    }

    if (impactLightRef.current) {
      if (attacking && p < impact) {
        if (projectile) impactLightRef.current.position.copy(projectile.position);
        if (p < 0.08) impactLightRef.current.position.set(-1.2, 1.1, 0.6);
        impactLightRef.current.color.set(spellCfg.color);
        impactLightRef.current.intensity = 1.8 + p * 5;
      } else if (attacking && p <= 0.72) {
        impactLightRef.current.intensity = 5.5 * (1 - sinceHit / 0.4);
        impactLightRef.current.color.set(spellCfg.color);
        impactLightRef.current.position.set(bossBase[0], 1.4, bossBase[2] + 0.4);
      } else if (mode === 'enemy_attack' && sinceHit >= 0 && p <= 0.88) {
        impactLightRef.current.intensity = 5.0 * (1 - sinceHit / 0.42);
        impactLightRef.current.color.set('#EF4444');
        impactLightRef.current.position.set(heroBase[0], 1.2, heroBase[2] + 0.4);
      } else {
        impactLightRef.current.position.set(0, 1.75, 1.1);
        impactLightRef.current.intensity = combo >= 3 ? 2.2 : 0.9;
        impactLightRef.current.color.set('#F59E0B');
      }
    }
  });

  if (loadFailed) throw new Error('Arena model unavailable');
  const floorColor =
    arenaTheme === 'sanctuary' ? '#0D3B38' : arenaTheme === 'library' ? '#2A1842' : '#16143A';
  const ringColor =
    arenaTheme === 'sanctuary' ? '#10B981' : arenaTheme === 'library' ? '#F59E0B' : '#6366F1';

  return (
    <>
      <hemisphereLight args={['#CFDFFF', '#49384C', 0.9]} />
      <directionalLight position={[-3, 5, 5]} intensity={2.15} color="#FFEDD2" />
      <directionalLight position={[2.8, 2.4, -3.5]} intensity={2.6} color={arenaTheme === 'sanctuary' ? '#72FFED' : arenaTheme === 'library' ? '#DDAAFF' : '#FF9863'} />
      <group ref={worldRef} position={[0, -0.82, 0]}>
        <pointLight ref={impactLightRef} position={[0, 2, 1.5]} intensity={1.0} color="#F59E0B" />

        {/* 3D Stylized RPG Colosseum Stone Floor + Glowing Rune Rings + Torch Pillars */}
        <mesh position={[0, -0.14, 0]}>
          <cylinderGeometry args={[3.45, 3.7, 0.28, 36]} />
          <meshStandardMaterial color={floorColor} roughness={0.78} metalness={0.12} />
        </mesh>
        <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[2.85, 3.02, 40]} />
          <meshStandardMaterial color={ringColor} emissive={ringColor} emissiveIntensity={0.55} />
        </mesh>
        <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.35, 1.44, 32]} />
          <meshStandardMaterial color="#C88B43" emissive="#C88B43" emissiveIntensity={0.5} />
        </mesh>

        {[-1.55, 1.55].map(x => (
          <mesh key={x} position={[x, 0.025, x < 0 ? 0.72 : -0.68]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[x < 0 ? 0.64 : 0.83, 32]} />
            <meshBasicMaterial color="#030416" transparent opacity={0.68} depthWrite={false} />
          </mesh>
        ))}

        {/* 4 Background Colosseum Torch Pillars */}
        {([-2.55, -0.88, 0.88, 2.55] as const).map((px, idx) => (
          <group key={idx} position={[px, 0, -2.35 + Math.abs(px) * 0.18]}>
            <mesh position={[0, 0.85, 0]}>
              <cylinderGeometry args={[0.16, 0.21, 1.7, 12]} />
              <meshStandardMaterial color="#272456" roughness={0.45} metalness={0.3} />
            </mesh>
            <mesh position={[0, 1.64, 0]}>
              <cylinderGeometry args={[0.26, 0.17, 0.16, 8]} />
              <meshStandardMaterial color="#D69654" metalness={0.45} roughness={0.4} />
            </mesh>
            <mesh position={[0, 2, 0]} scale={[0.8, 1.6, 0.8]}>
              <octahedronGeometry args={[0.15, 0]} />
              <meshStandardMaterial
                color={arenaTheme === 'sanctuary' ? '#22D3EE' : '#F97316'}
                emissive={arenaTheme === 'sanctuary' ? '#22D3EE' : '#F97316'}
                emissiveIntensity={2.5}
              />
            </mesh>
          </group>
        ))}

        {/* Player 3D Archmage Scholar */}
        <group ref={heroGroupRef} position={[-1.55, 0.04, 0.72]}>
          {heroScene ? <primitive object={heroScene} /> : null}
          {combo >= 2 ? (
            <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.68, 0.82, 24]} />
              <meshStandardMaterial color="#FBBF24" emissive="#F59E0B" emissiveIntensity={2.8} />
            </mesh>
          ) : null}
        </group>

        {/* Enemy 3D Obsidian Magma Boss Golem */}
        <group ref={bossGroupRef} position={[1.55, 0.04, -0.68]}>
          {bossScene ? <primitive object={bossScene} /> : null}
        </group>

        {/* Local +Z points along the arrow shaft. */}
        <group ref={arrowGroupRef} visible={false}>
          {spell === 'lightning_spear' ? <LightningBolt /> : spell === 'frost_meteor' ? (
            <>
              <mesh scale={[0.35, 0.6, 0.35]}>
                <octahedronGeometry />
                <meshStandardMaterial color="#A6F5FF" emissive="#2075DD" flatShading />
              </mesh>
              {[-1, 1].map(side => (
                <mesh key={side} position={[side * 0.22, 0.33, 0]} scale={[0.11, 0.46, 0.12]}>
                  <octahedronGeometry />
                  <meshBasicMaterial color="#C7FFFF" transparent opacity={0.78} />
                </mesh>
              ))}
            </>
          ) : (
            <>
            <mesh position={[0, 0, -0.68]} rotation={[-Math.PI / 2, 0, 0]}>
              <coneGeometry args={[0.14, 1.1, 7]} />
              <meshBasicMaterial color="#FF630B" transparent opacity={0.78} depthWrite={false} blending={THREE.AdditiveBlending} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.045, 0.045, 1.05, 10]} />
              <meshStandardMaterial color={spellCfg.glow} emissive={spellCfg.color} emissiveIntensity={3.2} />
            </mesh>
            {[0, 1, 2].map(i => (
              <group key={i} rotation={[0, 0, i * Math.PI * 2 / 3]}>
                <mesh position={[0.065, 0, -0.41]} scale={[0.095, 0.022, 0.19]} rotation={[0, -0.32, 0]}>
                  <octahedronGeometry args={[1]} />
                  <meshStandardMaterial color="#FFBF49" emissive="#F45716" />
                </mesh>
              </group>
            ))}
            <mesh position={[0, 0, 0.62]} rotation={[Math.PI / 2, 0, 0]}>
              <coneGeometry args={[0.16, 0.42, 10]} />
              <meshStandardMaterial color={spellCfg.color} emissive={spellCfg.color} emissiveIntensity={4.2} />
            </mesh>
            </>
          )}
        </group>

        {/* 3D Expanding Impact Shockwave */}
        <mesh ref={shockRingRef} visible={false} rotation={[Math.PI / 3, 0.3, 0]}>
          <torusGeometry args={[0.48, 0.05, 10, 28]} />
          <meshStandardMaterial color={spellCfg.glow} emissive={spellCfg.color} transparent depthWrite={false} emissiveIntensity={3.8} />
        </mesh>

        {/* 14 Exploding 3D Fire/Arcane Sparks */}
        <group ref={sparksGroupRef} visible={false}>
          {sparkDirs.map((_, i) => (
            <mesh key={i}>
              <octahedronGeometry args={[1, 0]} />
              <meshStandardMaterial
                color={i % 2 === 0 ? spellCfg.color : spellCfg.glow}
                emissive={i % 2 === 0 ? spellCfg.color : spellCfg.glow}
                emissiveIntensity={spell === 'frost_meteor' ? 0.55 : 1.8}
              />
            </mesh>
          ))}
        </group>

        {/* 5 Crushing 3D Magma Boulders (Boss -> Hero Rock Burial!) */}
        <group ref={bouldersGroupRef} visible={false}>
          {boulderOffsets.map((_, i) => (
            <mesh key={i}>
              <dodecahedronGeometry args={[1, 0]} />
              <meshStandardMaterial
                color={i % 2 === 0 ? '#451A03' : '#312E81'}
                emissive="#EA580C"
                emissiveIntensity={critical ? 0.85 : 0.36}
                flatShading
                roughness={0.55}
              />
            </mesh>
          ))}
        </group>
      </group>
    </>
  );
}

export const RpgCombatArena3D = memo(function RpgCombatArena3D(props: RpgCombatArena3DProps) {
  const { combatState, triggerKey = 0, bossHp = 100, bossMaxHp = 100, arenaTheme = 'colosseum',
    height = 228, reduceMotion = false } = props;
  const combo = props.combo ?? 0;
  const [spell, setSpell] = useState<RpgSpellElement>('fire_arrow');
  const orbitYawRef = useRef(0);
  const draggingRef = useRef(false);
  const lastXRef = useRef(0);

  const bossPct = Math.max(0, Math.min(100, Math.round((bossHp / Math.max(1, bossMaxHp)) * 100)));
  return (
    <View style={[styles.container, { height }]}>
      <ArenaSky theme={arenaTheme} />
      {!reduceMotion ? (
        <Model3DErrorBoundary fallback={<ArenaFallback />}>
          <div
            style={{ width: '100%', height: '100%', cursor: 'grab', touchAction: 'pan-y' }}
            onPointerDown={(e) => {
              draggingRef.current = true;
              lastXRef.current = e.clientX;
            }}
            onPointerMove={(e) => {
              if (!draggingRef.current) return;
              const dx = e.clientX - lastXRef.current;
              lastXRef.current = e.clientX;
              orbitYawRef.current = Math.max(-0.65, Math.min(0.65, orbitYawRef.current + dx * 0.008));
            }}
            onPointerUp={() => {
              draggingRef.current = false;
            }}
            onPointerCancel={() => {
              draggingRef.current = false;
            }}
          >
            <Canvas
              dpr={[1, 1.5]}
              camera={{ position: [0, 0.95, 4.35], fov: 44 }}
              gl={{ antialias: false, alpha: true, powerPreference: 'low-power' }}
              style={{ width: '100%', height: '100%', background: 'transparent' }}
            >
              <ArenaBattleScene
                bossPct={bossPct}
                combatState={combatState}
                triggerKey={triggerKey}
                spell={spell}
                combo={combo}
                arenaTheme={arenaTheme}
                orbitYawRef={orbitYawRef}
                critical={Boolean(props.critical)}
              />
            </Canvas>
          </div>
        </Model3DErrorBoundary>
      ) : <ArenaFallback />}

      <CombatHud {...props} spell={spell} onSpell={setSpell} />
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    width: '100%',
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: '#0B0F2E',
    borderWidth: 1.5,
    borderColor: 'rgba(129, 140, 248, 0.38)',
    position: 'relative',
    marginBottom: 12,
  },
});
