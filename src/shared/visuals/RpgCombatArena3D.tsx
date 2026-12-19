import { SpellBurst } from './SpellBurst';
import { ArenaSky } from './ArenaSky';
import { CombatHud, GOLEM_IMPACT, HERO_IMPACT, type RpgCombatArena3DProps, type RpgSpellElement } from './CombatHud';
export type { RpgCombatArena3DProps, RpgSpellElement, RpgCombatState } from './CombatHud';
import { memo, useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { Model3DView } from '@/shared/Model3DView';
import { Model3DErrorBoundary } from '@/shared/Model3DErrorBoundary';
import { radii } from '@/core/theme/tokens';

export const RpgCombatArena3D = memo(function RpgCombatArena3D(props: RpgCombatArena3DProps) {
  const { combatState, triggerKey = 0, bossHp = 100, bossMaxHp = 100, arenaTheme = 'colosseum',
    height = 228, reduceMotion = false } = props;
  const [width, setWidth] = useState(320);
  const [spell, setSpell] = useState<RpgSpellElement>('fire_arrow');
  const [projAnim] = useState(() => new Animated.Value(0));
  const [rockAnim] = useState(() => new Animated.Value(0));
  const [shakeAnim] = useState(() => new Animated.Value(0));
  const [landed, setLanded] = useState(false);
  const useNative = Platform.OS !== 'web';

  useEffect(() => {
    if (reduceMotion) {
      projAnim.stopAnimation();
      rockAnim.stopAnimation();
      shakeAnim.stopAnimation();
      shakeAnim.setValue(0);
      return;
    }
    setLanded(false);
    const timer = setTimeout(() => setLanded(true), combatState === 'player_attack' ? HERO_IMPACT : GOLEM_IMPACT);
    if (combatState === 'player_attack') {
      projAnim.setValue(0);
      Animated.timing(projAnim, { toValue: 1, duration: HERO_IMPACT + 220, easing: Easing.linear, useNativeDriver: useNative }).start();
    } else if (combatState === 'enemy_attack') {
      rockAnim.setValue(0);
      shakeAnim.setValue(0);
      Animated.parallel([
        Animated.timing(rockAnim, { toValue: 1, duration: GOLEM_IMPACT + 180, easing: Easing.linear, useNativeDriver: useNative }),
        Animated.sequence([
          Animated.delay(GOLEM_IMPACT),
          Animated.timing(shakeAnim, { toValue: -7, duration: 70, useNativeDriver: useNative }),
          Animated.timing(shakeAnim, { toValue: 7, duration: 70, useNativeDriver: useNative }),
          Animated.timing(shakeAnim, { toValue: -5, duration: 70, useNativeDriver: useNative }),
          Animated.timing(shakeAnim, { toValue: 0, duration: 90, useNativeDriver: useNative }),
        ]),
      ]).start();
    }
    return () => {
      clearTimeout(timer);
      projAnim.stopAnimation();
      rockAnim.stopAnimation();
      shakeAnim.stopAnimation();
      shakeAnim.setValue(0);
    };
  }, [combatState, triggerKey, projAnim, rockAnim, shakeAnim, useNative, reduceMotion]);

  const bossPct = Math.max(0, Math.min(100, Math.round((bossHp / Math.max(1, bossMaxHp)) * 100)));
  return (
    <Animated.View style={[styles.container, { height, transform: [{ translateX: shakeAnim }] }]}>
      <ArenaSky theme={arenaTheme} />
      <View style={styles.stageRow} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
        <View style={{ flex: 1 }}>
          <Model3DErrorBoundary>
            <Model3DView
              model="character"
              height={height - 32}
              autoRotate={false}
              autoplay={!reduceMotion}
              animationName={
                reduceMotion ? 'Idle' : combatState === 'player_attack'
                  ? 'Cast_Spell'
                  : combatState === 'enemy_attack' && landed
                  ? 'Hit_Reaction'
                  : combatState === 'victory'
                  ? 'Victory_Dance'
                  : 'Idle'
              }
              style={{ borderWidth: 0, backgroundColor: 'transparent' }}
            />
          </Model3DErrorBoundary>
        </View>
        <View style={{ flex: 1 }}>
          <Model3DErrorBoundary>
            <Model3DView
              model="bossGolem"
              bossHeat={bossPct <= 25 ? 2 : bossPct <= 55 ? 1 : 0}
              height={height - 32}
              autoRotate={false}
              autoplay={!reduceMotion}
              animationName={
                reduceMotion ? 'Idle' : combatState === 'enemy_attack'
                  ? 'Cast_Spell'
                  : combatState === 'player_attack' && landed
                  ? 'Hit_Reaction'
                  : 'Idle'
              }
              style={{ borderWidth: 0, backgroundColor: 'transparent' }}
            />
          </Model3DErrorBoundary>
        </View>
      </View>

      {!reduceMotion && combatState === 'player_attack' && (
        <SpellBurst effect={spell} progress={projAnim} width={width} />
      )}
      {!reduceMotion && combatState === 'enemy_attack' && (
        <SpellBurst effect="rock" progress={rockAnim} width={width} />
      )}

      <CombatHud {...props} spell={spell} onSpell={setSpell} />
    </Animated.View>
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
  stageRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 22,
  },
});
