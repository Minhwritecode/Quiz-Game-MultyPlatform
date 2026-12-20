import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '@/shared/AppIcon';
import { canOpen, timeLeft, type Moment } from './moments';
import { Face, s, useInk } from './MomentUI';
import { Wash } from './MomentArt';

export function InstantGallery({
  rows,
  archive,
  me,
  now,
  busy,
  open,
}: {
  rows: Moment[];
  archive: boolean;
  me: string;
  now: number;
  busy: boolean;
  open: (m: Moment, archived: boolean) => void;
}) {
  const c = useInk();
  if (!rows.length)
    return (
      <View style={{ gap: 12, alignItems: 'center', paddingVertical: 25 }}>
        <AppIcon name={archive ? 'archive' : 'images'} size={36} color={c.muted} />
        <Text style={{ color: c.muted }}>Chưa có Instant nào.</Text>
      </View>
    );
  return (
    <View style={{ width: '100%', flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {rows.map((m) => {
        const allowed = canOpen(m, me, now);
        const single = m.once && m.owner !== me;
        const label = allowed ? (single ? 'Mở một lần' : 'Xem') : 'Đã mở';
        const sender = m.owner === me ? 'Bạn' : m.name;
        return (
          <Pressable
            accessibilityRole="button"
            key={m.id}
            accessibilityLabel={label + ' · ' + sender}
            style={({ pressed }) => ({ width: '48%', gap: 7, opacity: !allowed ? 0.6 : pressed ? 0.78 : 1 })}
            disabled={!allowed || busy}
            onPress={() => open(m, archive)}
          >
            <View
              style={{
                width: '100%',
                aspectRatio: 0.82,
                overflow: 'hidden',
                borderRadius: 19,
                backgroundColor: c.tile,
              }}
            >
              {m.preview && !single ? (
                <Image
                  source={{ uri: 'data:image/jpeg;base64,' + m.preview }}
                  style={StyleSheet.absoluteFill}
                />
              ) : (
                <View
                  style={[
                    StyleSheet.absoluteFill,
                    { justifyContent: 'center', alignItems: 'center', paddingBottom: 25 },
                  ]}
                >
                  <Wash from={allowed ? '#5466E9' : '#656574'} to={allowed ? '#8B2791' : '#292936'} />
                  <Face avatar={m.avatar} name={sender} size={56} />
                </View>
              )}
              <View
                style={{
                  position: 'absolute',
                  bottom: 8,
                  alignSelf: 'center',
                  paddingHorizontal: 11,
                  paddingVertical: 7,
                  borderRadius: 18,
                  backgroundColor: '#06060AC9',
                  flexDirection: 'row',
                  gap: 5,
                  alignItems: 'center',
                  maxWidth: '96%',
                }}
              >
                <AppIcon name={single ? 'lock-closed' : 'image'} size={14} color="#fff" />
                <Text style={[s.small, { color: 'white' }]}>{label}</Text>
              </View>
            </View>
            {!archive && (
              <Text numberOfLines={1} style={{ fontWeight: '700', fontSize: 14, color: c.ink }}>
                {sender}
              </Text>
            )}
            <Text style={{ fontSize: 12, color: c.muted }}>
              {archive
                ? new Date(m.created).toLocaleString('vi-VN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : timeLeft(m.expires, now)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
