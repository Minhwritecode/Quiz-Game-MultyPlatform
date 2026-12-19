import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '@/shared/AppIcon';
import { useI18n } from '@/core/i18n';
import { HealthBar } from './HealthBar';

export type RpgCombatState = 'idle' | 'player_attack' | 'enemy_attack' | 'victory';
export const SPELLS = [
  { id: 'fire_arrow', label: 'Tên lửa', en: 'Fire', color: '#FF681F', glow: '#FFD07A', icon: 'bow' },
  { id: 'lightning_spear', label: 'Thương sét', en: 'Lightning', color: '#9D73FF', glow: '#D8C0FF', icon: 'flash' },
  { id: 'frost_meteor', label: 'Băng tinh', en: 'Frost', color: '#22B6EF', glow: '#9DF9FF', icon: 'snow' },
] as const;
export type RpgSpellElement = typeof SPELLS[number]['id'];
export const HERO_IMPACT = 320;
export const GOLEM_IMPACT = 460;

export interface RpgCombatArena3DProps {
  combatState: RpgCombatState;
  combo?: number;
  triggerKey?: number;
  playerHp?: number;
  playerMaxHp?: number;
  bossHp?: number;
  bossMaxHp?: number;
  damageAmount?: number;
  critical?: boolean;
  playerLabel?: string;
  bossLabel?: string;
  arenaTheme?: 'colosseum' | 'sanctuary' | 'library';
  height?: number;
  reduceMotion?: boolean;
}

function DamageText({ enemyAttack, critical, damage, reduceMotion }: {
  enemyAttack: boolean; critical: boolean; damage: number; reduceMotion: boolean;
}) {
  const [progress] = useState(() => new Animated.Value(reduceMotion ? 0.5 : 0));
  const { language } = useI18n();
  useEffect(() => {
    const anim = Animated.timing(progress, {
      toValue: 1, duration: reduceMotion ? 0 : 810, delay: reduceMotion ? 880 : enemyAttack ? GOLEM_IMPACT : HERO_IMPACT,
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [progress, enemyAttack, reduceMotion]);
  return (
    <Animated.View style={[styles.damage, enemyAttack ? { left: '6%' } : { right: '6%' }, {
      opacity: progress.interpolate({ inputRange: [0, 0.04, 0.86, 1], outputRange: [0, 1, 1, 0] }),
      transform: reduceMotion ? [] : [
        { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [18, -5] }) },
        { scale: progress.interpolate({ inputRange: [0, 0.22, 0.44, 1], outputRange: [0.6, critical ? 1.35 : 1.16, 1, 1] }) },
      ],
    }]}>
      <Text numberOfLines={1} style={[styles.hit, { color: critical ? '#FFDB68' : enemyAttack ? '#FFA3A6' : '#E5FFFB' }]}>
        {critical && (language === 'vi' ? 'CHÍ MẠNG  ' : 'CRIT  ')}−{damage} HP
      </Text>
    </Animated.View>
  );
}

export function CombatHud({
  combatState, playerLabel = 'Đại Pháp Sư', bossLabel = 'Golem Hắc Thạch', combo = 0,
  playerHp = 100, bossHp = 100, playerMaxHp, bossMaxHp, triggerKey, damageAmount,
  critical, reduceMotion = false, spell, onSpell,
}: RpgCombatArena3DProps & { spell: RpgSpellElement; onSpell: (id: RpgSpellElement) => void }) {
  const { language } = useI18n();
  const enemyAttack = combatState === 'enemy_attack';
  const casting = combatState === 'player_attack';
  return (
    <>
      <View style={styles.hud} pointerEvents="none">
        <View style={styles.fighter}>
          <Text style={styles.name} numberOfLines={1}>{playerLabel}</Text>
          <HealthBar hp={playerHp} max={playerMaxHp} delay={GOLEM_IMPACT} reduceMotion={reduceMotion} />
        </View>
        <Text style={styles.versus}>{combo >= 2 ? `×${combo}` : 'VS'}</Text>
        <View style={styles.fighter}>
          <Text style={[styles.name, styles.boss]} numberOfLines={1}>{bossLabel}</Text>
          <HealthBar hp={bossHp} max={bossMaxHp} enemy delay={HERO_IMPACT} reduceMotion={reduceMotion} />
        </View>
      </View>
      {(casting || enemyAttack) && damageAmount ? (
        <DamageText key={`${triggerKey}-${combatState}`} damage={damageAmount} enemyAttack={enemyAttack}
          critical={Boolean(critical)} reduceMotion={reduceMotion} />
      ) : null}
      <View style={styles.weapons}>
        {SPELLS.map(item => {
          const selected = item.id === spell;
          return (
            <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected, disabled: casting }}
              disabled={casting} hitSlop={4} onPress={() => onSpell(item.id)}
              style={[styles.chip, selected && { borderColor: item.glow, backgroundColor: '#262547' }]}>
              <AppIcon name={item.icon} size={14} color={item.glow} />
              <Text numberOfLines={1} style={[styles.label, selected && { color: item.glow }]}>
                {language === 'vi' ? item.label : item.en}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  hud: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 10, paddingVertical: 6,
    flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: 'rgba(9,12,34,0.8)' },
  fighter: { flex: 1, minWidth: 0, gap: 3 },
  name: { fontSize: 11, fontWeight: '800', color: '#E3F8FF' },
  boss: { textAlign: 'right', color: '#FFC4BC' },
  versus: { color: '#FFDA8B', fontSize: 13, fontWeight: '900', flexShrink: 1, fontStyle: 'italic' },
  damage: { position: 'absolute', top: 52, backgroundColor: '#110F29ED', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  hit: { fontWeight: '900', fontSize: 13, fontStyle: 'italic' },
  weapons: { position: 'absolute', bottom: 6, left: 6, right: 6, flexDirection: 'row', flexWrap: 'wrap', gap: 4, justifyContent: 'center' },
  chip: { flex: 1, maxWidth: 118, minWidth: 66, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 4, borderRadius: 12, height: 31, borderWidth: 1.5, borderColor: '#606488', backgroundColor: '#121532EF' },
  label: { color: '#F8FAFC', fontSize: 11, fontWeight: '800', flexShrink: 1 },
});
