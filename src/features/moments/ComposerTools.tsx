import { useEffect, useState, type ReactNode } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Palette from 'lucide-react-native/icons/palette';
import Smile from 'lucide-react-native/icons/smile';
import Music2 from 'lucide-react-native/icons/music-2';
import UsersRound from 'lucide-react-native/icons/users-round';
import Star from 'lucide-react-native/icons/star';
import CircleDashed from 'lucide-react-native/icons/circle-dashed';
import { AppIcon } from '@/shared/AppIcon';
import { usePapyrusStore } from '@/core/state/usePapyrusStore';
import { s, useInk } from './MomentUI';
import { Wash } from './MomentArt';
import { emojiPacks, themes, type Audience } from './moments';

const labels = {
  theme: 'Chủ đề',
  emoji: 'Biểu cảm',
  music: 'Thư viện nhạc',
  gif: 'GIF',
  audience: 'Chia sẻ với',
};
export type Tool = keyof typeof labels;
export function Tools({
  instant,
  audience,
  once,
  toggle,
  open,
  focus,
  disabled,
}: {
  instant: boolean;
  audience: Audience;
  once: boolean;
  toggle: () => void;
  open: (t: Tool) => void;
  focus: () => void;
  disabled: boolean;
}) {
  const c = useInk();
  function icon(label: string, action: () => void, children: ReactNode) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={disabled}
        onPress={action}
        style={({ pressed }) => [
          styles.icon,
          { opacity: pressed ? 0.53 : 1, backgroundColor: pressed ? '#0000000C' : undefined },
        ]}
      >
        {children}
      </Pressable>
    );
  }
  return (
    <View style={{ alignItems: 'center', gap: 8, paddingVertical: 6 }}>
      <View
        style={{
          borderRadius: 42,
          shadowColor: '#111224',
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 5 },
          shadowOpacity: 0.14,
          elevation: 4,
          backgroundColor: '#fff',
        }}
      >
        <View style={styles.dock}>
          {icon(
            'Nhập chữ',
            focus,
            <Text style={{ fontSize: 23, letterSpacing: -1, color: '#996900', fontWeight: '600' }}>Aa</Text>,
          )}
          {icon('Chủ đề', () => open('theme'), <Palette size={26} strokeWidth={2.2} color="#608100" />)}
          {icon('Biểu cảm', () => open('emoji'), <Smile size={26} strokeWidth={2.2} color="#04866A" />)}
          {instant ? (
            icon(
              once ? 'Xem một lần' : 'Xem lại trong 24h',
              toggle,
              <View style={styles.center}>
                <CircleDashed size={28} color="#1266CC" />
                <Text style={{ position: 'absolute', fontSize: 12, color: '#1266CC', fontWeight: '800' }}>
                  {once ? '1' : '24'}
                </Text>
              </View>,
            )
          ) : (
            <>
              {icon(
                'Thư viện nhạc',
                () => open('music'),
                <Music2 color="#146BDA" strokeWidth={2.5} size={26} />,
              )}
              {icon(
                'GIF',
                () => open('gif'),
                <Text
                  style={{
                    fontWeight: '900',
                    borderRadius: 7,
                    borderWidth: 2.3,
                    paddingHorizontal: 2,
                    paddingVertical: 3,
                    color: '#CE207A',
                    borderColor: '#DC2584',
                    fontSize: 11.5,
                  }}
                >
                  GIF
                </Text>,
              )}
            </>
          )}
        </View>
      </View>
      <Pressable
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel="Chọn người xem"
        onPress={() => open('audience')}
        style={({ pressed }) => [s.row, { minHeight: 46, opacity: pressed ? 0.5 : 1, paddingHorizontal: 15 }]}
      >
        {audience === 'close' ? (
          <Star size={21} color="#14A96F" fill="#14A96F" />
        ) : (
          <UsersRound size={22} color={c.accent} />
        )}
        <Text style={{ color: c.ink, fontWeight: '700', fontSize: 16, flexShrink: 1 }}>
          {audience === 'close' ? 'Bạn thân' : 'Bạn bè'}
        </Text>
        <AppIcon name="chevron-down" size={16} color={c.muted} />
      </Pressable>
    </View>
  );
}
export function ToolSheet({ tool, close, children }: { tool: Tool; close: () => void; children: ReactNode }) {
  const c = useInk(),
    safe = useSafeAreaInsets();
  const reduced = usePapyrusStore((state) => state.reduceMotion);
  const [slide] = useState(() => new Animated.Value(reduced ? 0 : 70));
  useEffect(() => {
    if (reduced) {
      slide.setValue(0);
      return;
    }
    const motion = Animated.spring(slide, {
      toValue: 0,
      stiffness: 265,
      damping: 24,
      useNativeDriver: Platform.OS !== 'web',
    });
    motion.start();
    return () => motion.stop();
  }, [reduced, slide]);
  return (
    <View
      accessibilityViewIsModal
      style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end', backgroundColor: '#00000065' }]}
    >
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Quay lại" />
      <Animated.View
        style={{
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
          maxHeight: '88%',
          backgroundColor: c.dark ? '#1B1B1E' : c.bg,
          paddingBottom: Math.max(12, safe.bottom),
          transform: [{ translateY: slide }],
        }}
      >
        <View
          style={{
            alignSelf: 'center',
            height: 4,
            width: 36,
            borderRadius: 3,
            marginTop: 9,
            backgroundColor: c.muted,
            opacity: 0.42,
          }}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12 }}>
          <View style={{ width: 52 }} />
          <Text style={[s.title, { color: c.ink, flex: 1 }]}>{labels[tool]}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Xong" style={styles.icon} onPress={close}>
            <Text style={{ fontSize: 15, fontWeight: '700', color: c.accent }}>Xong</Text>
          </Pressable>
        </View>
        {tool === 'music' ? (
          children
        ) : (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            style={{ flexShrink: 1 }}
            contentContainerStyle={{ padding: 16, gap: 14, alignItems: 'center' }}
          >
            {children}
          </ScrollView>
        )}
      </Animated.View>
    </View>
  );
}
export function ThemeGrid({
  instant,
  theme,
  onTheme,
}: {
  instant: boolean;
  theme: number;
  onTheme: (i: number) => void;
}) {
  const c = useInk();
  return (
    <View style={[s.row, { gap: 12 }]}>
      {themes.map(([name, top, bottom], i) => {
        const label = instant && i === 0 ? 'Ảnh gốc' : name;
        return (
          <Pressable
            key={name}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ selected: i === theme }}
            onPress={() => onTheme(i)}
            style={{ width: 76, alignItems: 'center', gap: 6 }}
          >
            <View style={[styles.center, { width: 56, height: 56, borderRadius: 30, overflow: 'hidden' }]}>
              <Wash from={instant && !i ? '#999' : top} to={instant && !i ? '#333' : bottom} />
              {i === theme && (
                <View style={{ zIndex: 1 }}>
                  <AppIcon name="checkmark" color="#fff" size={27} />
                </View>
              )}
            </View>
            <Text numberOfLines={1} style={[s.small, { color: i === theme ? c.accent : c.ink }]}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
export function EmojiGrid({ add }: { add: (value: string) => void }) {
  const [index, setIndex] = useState(0);
  const { width, fontScale } = useWindowDimensions();
  const c = useInk();
  return (
    <>
      <View style={[s.row, { width: '100%', gap: 2 }]}>
        {emojiPacks.map((pack, i) => (
          <Pressable
            key={pack.label}
            accessibilityRole="tab"
            accessibilityState={{ selected: i === index }}
            onPress={() => setIndex(i)}
            style={[
              styles.center,
              {
                minHeight: 44,
                width: width / fontScale < 355 ? '48%' : '24%',
                borderRadius: 22,
                backgroundColor: index === i ? c.tile : undefined,
              },
            ]}
          >
            <Text
              style={{
                color: index === i ? c.accent : c.ink,
                fontWeight: '600',
                fontSize: 13,
                textAlign: 'center',
                flexShrink: 1,
              }}
            >
              {pack.label}
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={[s.row, { gap: 3, maxWidth: 306 }]}>
        {emojiPacks[index]!.items.map((e) => (
          <Pressable
            key={e}
            accessibilityRole="button"
            accessibilityLabel={e}
            onPress={() => add(e)}
            style={({ pressed }) => [
              styles.icon,
              { width: width < 340 ? 44 : 48, opacity: pressed ? 0.55 : 1 },
            ]}
          >
            <Text style={{ fontSize: 27 }}>{e}</Text>
          </Pressable>
        ))}
      </View>
    </>
  );
}
export function AudiencePicker({
  audience,
  pick,
  manage,
}: {
  audience: Audience;
  pick: (v: Audience) => void;
  manage: () => void;
}) {
  const c = useInk();
  return (
    <>
      {(['friends', 'close'] as const).map((value) => (
        <Pressable
          key={value}
          accessibilityRole="radio"
          accessibilityState={{ checked: audience === value }}
          onPress={() => pick(value)}
          style={{ flexDirection: 'row', width: '100%', alignItems: 'center', gap: 12, minHeight: 52 }}
        >
          <View
            style={[
              styles.icon,
              { borderRadius: 30, backgroundColor: value === 'friends' ? '#166DE0' : '#078153' },
            ]}
          >
            {value === 'friends' ? (
              <UsersRound size={22} color="white" />
            ) : (
              <Star size={21} color="white" fill="white" />
            )}
          </View>
          <Text style={{ fontSize: 16, fontWeight: '600', color: c.ink, flex: 1 }}>
            {value === 'friends' ? 'Bạn bè' : 'Bạn thân'}
          </Text>
          <View
            style={[
              styles.center,
              {
                width: 24,
                height: 24,
                borderRadius: 16,
                borderWidth: 2,
                borderColor: value === audience ? c.accent : c.muted,
              },
            ]}
          >
            {value === audience && (
              <View style={{ width: 13, height: 13, borderRadius: 8, backgroundColor: c.accent }} />
            )}
          </View>
        </Pressable>
      ))}
      <Pressable accessibilityRole="button" onPress={manage} style={[styles.center, { minHeight: 46 }]}>
        <Text style={{ fontSize: 15, color: c.accent, fontWeight: '700' }}>Chỉnh sửa danh sách bạn thân</Text>
      </Pressable>
    </>
  );
}
const styles = StyleSheet.create({
  icon: { height: 48, width: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24 },
  center: { alignItems: 'center', justifyContent: 'center' },
  dock: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 42,
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderColor: '#12121C12',
    borderWidth: 1,
    gap: 6,
  },
});
