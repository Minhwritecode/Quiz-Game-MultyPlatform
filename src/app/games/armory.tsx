import { useCallback, useRef, useState } from 'react';
import { AppState, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '@/core/i18n';
import { usePapyrusStore } from '@/core/state/usePapyrusStore';
import { useAuthStore } from '@/core/state/useAuthStore';
import { AppIcon } from '@/shared/AppIcon';
import { ForgeStage } from '@/features/forge/ForgeStage';
import { initialForge, qualities } from '@/features/forge/forge';
import { guardPercent, rankOf, type Sword } from '@/features/forge/armory';
import { useArmory } from '@/features/forge/useArmory';

const gold = '#FFC46E';
const mint = '#81E4D3';

export default function ArmoryScreen() {
  const owner = useAuthStore(s => s.user?.id ?? 'guest');
  return <Collection key={owner} />;
}

function Collection() {
  const { language } = useI18n();
  const vi = language === 'vi';
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reduced = usePapyrusStore(s => s.reduceMotion);
  const { id } = useLocalSearchParams<{ id?: string }>();
  const list = useRef<FlatList<Sword>>(null);
  const [selectedId, select] = useState(id);
  const [turn, rotate] = useState(0);
  const [paused, setPaused] = useState(false);
  const armory = useArmory();
  const { swords, equipped, sword, saving, saveFailed, ready, syncing, offline } = armory;
  const selected = swords.find(s => s.id === selectedId) ?? sword ?? swords[0];
  const quality = selected && qualities[rankOf(selected)]!;
  const wearing = selected?.id === equipped;
  const guest = armory.owner === 'guest';

  useFocusEffect(useCallback(() => {
    setPaused(false);
    const sub = AppState.addEventListener('change', state => setPaused(state !== 'active'));
    return () => { setPaused(true); sub.remove(); };
  }, []));

  const status = saveFailed ? (vi ? 'Lỗi lưu trên máy · Thử lại' : 'Storage error · Retry')
    : !ready || saving ? (vi ? 'Đang lưu…' : 'Saving…')
    : guest ? (vi ? 'Kho khách trên thiết bị này' : 'Guest collection on this device')
    : syncing ? (vi ? 'Đang đồng bộ…' : 'Syncing…')
    : offline || armory.pending.length || armory.changed ? (vi ? 'Đã lưu trên máy · Thử đồng bộ' : 'Saved locally · Retry sync')
    : (vi ? 'Đã đồng bộ' : 'Synced');

  function focus(item: Sword) {
    select(item.id);
    rotate(0);
    list.current?.scrollToOffset({ offset: 0, animated: !reduced });
  }

  return <View style={[s.screen, { paddingTop: insets.top + 8 }]}>
    <View style={s.wrap}>
      <View style={s.nav}>
        <Pressable accessibilityRole="button" accessibilityLabel={vi ? 'Quay lại' : 'Back'} style={s.icon}
          onPress={() => router.canGoBack() ? router.back() : router.replace('/games/forge')}>
          <AppIcon name="arrow-back" color="#FFF4E2" size={21} />
        </Pressable>
        <Text style={s.title}>{vi ? 'Kho vũ khí' : 'Armory'}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={vi ? 'Đến lò rèn' : 'Open forge'} style={s.icon}
          onPress={() => router.navigate('/games/forge')}>
          <AppIcon name="hammer" color={gold} size={20} />
        </Pressable>
      </View>
      <FlatList ref={list} data={swords} keyExtractor={item => item.id} extraData={[selected?.id, equipped]}
        contentContainerStyle={{ paddingBottom: insets.bottom + 88 }} showsVerticalScrollIndicator={false}
        ListHeaderComponent={<>
          <Pressable style={s.sync} accessibilityRole="button" disabled={syncing || (guest && !saveFailed)}
            onPress={() => void armory.retry()}>
            <AppIcon name={guest ? 'lock-closed' : offline ? 'cloud-offline' : 'sync'} color={saveFailed ? '#FF897B' : mint} size={14} />
            <Text style={s.caption} accessibilityLiveRegion="polite">{status}</Text>
          </Pressable>
          {selected && quality ? <>
            <View style={[s.card, { borderColor: quality.color + '75' }]}>
              <ForgeStage game={{ ...initialForge, phase: 'done', marks: selected.marks }}
                reduced={reduced} paused={paused} turn={turn} />
              <View style={s.info}>
                <View style={s.line}>
                  <Text style={[s.tag, { color: quality.color }]}>
                    {vi ? quality.vi : quality.en}  ·  {rankOf(selected)}/3 ◆
                  </Text>
                  <Pressable accessibilityRole="button" style={s.spin} onPress={() => rotate(value => (value + 1) % 8)}>
                    <AppIcon name="refresh" size={15} color={gold} />
                    <Text style={s.link}>{vi ? 'Xoay 3D' : 'Rotate 3D'}</Text>
                  </Pressable>
                </View>
                <Text style={s.title}>{vi ? 'Kiếm Bình Minh' : 'Dawnblade'}</Text>
                <Text style={s.caption}>#{selected.id.slice(0,8).toUpperCase()}  ·  {new Date(selected.forged_at).toLocaleString(vi ? 'vi-VN' : 'en-US')}</Text>
                <View style={s.buff}>
                  <AppIcon name="shield-checkmark" size={18} color={mint} />
                  <Text style={s.buffText}>{vi ? 'Đỡ ' + guardPercent(selected) + '% sát thương' : 'Block ' + guardPercent(selected) + '% damage'}</Text>
                </View>
                <Pressable accessibilityRole="button" disabled={saving} style={({pressed}) => [s.action, wearing && s.remove, (pressed || saving) && s.dim]}
                  onPress={() => {
                    select(selected.id);
                    void armory.equip(wearing ? null : selected.id);
                  }}>
                  <Text style={[s.buttonText, wearing && { color: mint }]}>{wearing
                    ? (vi ? 'Tháo trang bị' : 'Unequip') : (vi ? 'Trang bị' : 'Equip')}</Text>
                </Pressable>
              </View>
            </View>
            <Text style={s.note}>{vi
              ? 'Kiếm tự đỡ đòn trong Sinh tồn, Cung thủ, Giả kim và Lật thẻ. Đòn hạ gục tức thì và trận online giữ nguyên luật.'
              : 'Guard activates in Survival, Archer, Alchemy and Match. Instant knockouts and online matches are unchanged.'}</Text>
            <View style={s.line}>
              <Text style={s.heading}>{vi ? 'Bộ sưu tập' : 'Collection'}  ·  {swords.length}</Text>
              {sword && <Pressable accessibilityRole="button" onPress={() => focus(sword)} style={s.spin}>
                <AppIcon name="sword" size={16} color={mint} />
                <Text style={s.buffText}>{vi ? 'Đang dùng' : 'Equipped'}</Text>
              </Pressable>}
            </View>
          </> : ready && !syncing && <View style={[s.card, s.info, { paddingVertical: 30, alignItems: 'center' }]}>
            <AppIcon name="sword" size={44} color={gold} />
            <Text style={s.heading}>{vi ? 'Chưa có kiếm trên thiết bị' : 'No blades on this device yet'}</Text>
            <Text style={s.note}>{vi ? 'Hoàn thành bước tôi kiếm để lưu thanh kiếm đầu tiên.' : 'Quench your first blade to add it here.'}</Text>
            <Pressable accessibilityRole="button" style={s.action} onPress={() => router.navigate('/games/forge')}>
              <Text style={s.buttonText}>{vi ? 'Đến lò rèn' : 'Open forge'}</Text>
            </Pressable>
          </View>}
        </>}
        renderItem={({ item }) => {
          const rank = qualities[rankOf(item)]!;
          const active = selected?.id === item.id;
          return <Pressable accessibilityRole="button" accessibilityState={{ selected: active }}
            style={({ pressed }) => [s.row, active && { borderColor: rank.color, backgroundColor: rank.color + '12' }, pressed && s.dim]}
            onPress={() => focus(item)}>
            <View style={[s.icon, { backgroundColor: rank.color + '1B' }]}><AppIcon name="sword" color={rank.color} size={23} /></View>
            <View style={s.details}>
              <Text style={[s.label, { color: rank.color }]}>{vi ? rank.vi : rank.en}  ·  {guardPercent(item)}%</Text>
              <Text style={s.caption} numberOfLines={1}>#{item.id.slice(0,8).toUpperCase()}  ·  {new Date(item.forged_at).toLocaleDateString(vi ? 'vi-VN' : 'en-US')}</Text>
            </View>
            {equipped === item.id ? <AppIcon name="checkmark-circle" color={mint} size={21} />
              : <AppIcon name="chevron-forward" color="#928AA6" size={17} />}
          </Pressable>;
        }} />
    </View>
  </View>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#100F1A' },
  wrap: { width: '100%', maxWidth: 596, alignSelf: 'center', flex: 1, paddingHorizontal: 14 },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' },
  icon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#242131' },
  title: { fontSize: 23, fontWeight: '900', flexShrink: 1, color: '#FFF4E2', letterSpacing: -.6 },
  sync: { flexDirection: 'row', minHeight: 44, justifyContent: 'center', alignItems: 'center', gap: 7 },
  caption: { color: '#BAB2C7', fontSize: 12, flexShrink: 1 },
  card: { borderRadius: 22, borderWidth: 1, borderColor: '#474056', backgroundColor: '#211E30', overflow: 'hidden' },
  info: { padding: 17, paddingTop: 3, gap: 8 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 5 },
  tag: { fontSize: 13, textTransform: 'uppercase', letterSpacing: 1, fontWeight: '800', flexShrink: 1 },
  spin: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 6 },
  link: { color: gold, fontWeight: '700', flexShrink: 1 },
  buff: { flexDirection: 'row', alignItems: 'center', gap: 6, marginVertical: 6 },
  buffText: { color: mint, fontWeight: '700', flexShrink: 1, fontSize: 14 },
  action: { borderRadius: 13, backgroundColor: gold, padding: 14, alignItems: 'center', minWidth: 140 },
  remove: { backgroundColor: '#213737', borderColor: '#376A62', borderWidth: 1 },
  buttonText: { color: '#2D1822', fontWeight: '900', fontSize: 16, flexShrink: 1 },
  dim: { opacity: .6 },
  note: { marginVertical: 13, lineHeight: 19, fontSize: 13, color: '#C1B8D0', flexShrink: 1 },
  heading: { color: '#FFF4E2', fontWeight: '800', fontSize: 17, flexShrink: 1, marginVertical: 12 },
  row: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 12, backgroundColor: '#201D2D', marginBottom: 9, borderRadius: 16, borderWidth: 1, borderColor: '#39354B' },
  details: { flex: 1, gap: 5 },
  label: { fontSize: 15, fontWeight: '800', flexShrink: 1 },
});
