import { lazy, memo, Suspense, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Model3DErrorBoundary } from '@/shared/Model3DErrorBoundary';
import { radii } from '@/core/theme/tokens';
import { ArenaFallback } from './ArenaFallback';
import { CombatHud, type RpgCombatArena3DProps, type RpgSpellElement } from './CombatHud';
import { ArenaSky } from './ArenaSky';
export type { RpgCombatArena3DProps, RpgSpellElement, RpgCombatState } from './CombatHud';

const RpgCombatCanvas = lazy(async () => ({ default: (await import('@/composition/webScenes.web')).RpgCombatCanvas }));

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
            <Suspense fallback={<ArenaFallback />}>
              <RpgCombatCanvas
                bossPct={bossPct}
                combatState={combatState}
                triggerKey={triggerKey}
                spell={spell}
                combo={combo}
                arenaTheme={arenaTheme}
                orbitYawRef={orbitYawRef}
                critical={Boolean(props.critical)}
              />
            </Suspense>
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
