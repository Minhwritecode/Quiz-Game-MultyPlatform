import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useI18n } from '@/core/i18n';
import { AppIcon } from '@/shared/AppIcon';
import { qualities } from './forge';
import { guardHit, guardPercent, rankOf, type Sword } from './armory';
import { useArmory } from './useArmory';

export function useSwordGuard() {
  const { sword, store } = useArmory();
  const [parry, setParry] = useState<{ id: string; blocked: number } | null>(null);
  useEffect(() => {
    if (!parry) return;
    const timeout = setTimeout(() => setParry(null), 1450);
    return () => clearTimeout(timeout);
  }, [parry]);
  // A timed attack may have started before the local loadout finished loading.
  const strike = useCallback((hp: number) => {
    const { swords, equipped } = store.getState();
    const blade = swords.find(s => s.id === equipped);
    const result = guardHit(hp, blade);
    setParry(blade && result.blocked ? { id: blade.id, blocked: result.blocked } : null);
    return result;
  }, [store]);
  return { sword, strike, blocked: parry && sword?.id === parry.id ? parry.blocked : 0 };
}

export function SwordGuard({ sword, blocked }: { sword?: Sword; blocked: number }) {
  const { language } = useI18n();
  if (!sword) return null;
  const vi = language === 'vi';
  const rank = qualities[rankOf(sword)]!;
  return <View style={[styles.badge, { borderColor: rank.color + '88' }]}>
    <AppIcon name={blocked ? 'shield-checkmark' : 'sword'} color={rank.color} size={17} />
    <Text style={[styles.name, { color: rank.color }]} numberOfLines={1}>{vi ? 'Kiếm ' + rank.vi : rank.en + ' blade'}</Text>
    <Text accessibilityLiveRegion="polite" style={styles.guard}>
      {blocked ? (vi ? 'Đã đỡ ' : 'Blocked ') + blocked + ' HP' : (vi ? 'Đỡ ' : 'Guard ') + guardPercent(sword) + '%'}
    </Text>
  </View>;
}

const styles = StyleSheet.create({
  badge: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', borderRadius: 18, gap: 7,
    paddingVertical: 6, paddingHorizontal: 12, marginVertical: 4, borderWidth: 1, backgroundColor: '#171425' },
  name: { fontSize: 13, flexShrink: 1, fontWeight: '800' },
  guard: { color: '#A2EDE1', flexShrink: 1, fontWeight: '700', fontSize: 13 },
});
