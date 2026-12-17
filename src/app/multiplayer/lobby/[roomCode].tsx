import { useI18n } from '@/core/i18n';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AppIcon } from '@/shared/AppIcon';
import { Badge, Button, Card, Screen, TopBar, usePalette } from '@/shared/ui';
import { radii, spacing, typography } from '@/core/theme/tokens';
import { socket, SOCKET_EVENTS } from '@/features/multiplayer/services/socket';
import { useMultiplayerStore } from '@/features/multiplayer/state/useMultiplayerStore';
import { Alert } from 'react-native';
import { gameApi, roomApi } from '@/composition/platform';
import type { RoomData } from '@/features/multiplayer/domain/models';

export default function LobbyRoomScreen() {
  const [online,setOnline] = useState(socket.connected);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    socket.on(SOCKET_EVENTS.CONNECT, up).on(SOCKET_EVENTS.DISCONNECT, down);
    return () => { socket.off(SOCKET_EVENTS.CONNECT, up).off(SOCKET_EVENTS.DISCONNECT, down); };
  }, []);
  const router = useRouter();
  const palette = usePalette(true);
  const vi = useI18n().language === 'vi';
  const { roomCode, nickname } = useLocalSearchParams<{ roomCode: string; nickname?: string }>();

  const [room, setRoom] = useState<RoomData | null>(null);

  useEffect(() => {
    if (!roomCode) return;

    if (!socket.connected) {
      socket.connect();
    }
    socket.emit(SOCKET_EVENTS.JOIN_ROOM, roomCode);

    let active = true;
    const onQuizStarted = () => {
      if (!active) return;
      active = false;
      router.replace({ pathname: '/multiplayer/question/[roomCode]', params: { roomCode } });
    };
    const onParticipantsUpdated = () => {
      void roomApi.get(roomCode).then(data => {
        if (!active) return;
        const id = useMultiplayerStore.getState().playerId;
        if (!data.players.some(p => p.playerId === id) || data.status === 'ended') {
          active = false;
          gameApi.resetSession();
          Alert.alert('Phòng không còn khả dụng');
          router.replace('/multiplayer/join');
          return;
        }
        setRoom(data);
        if (data.status !== 'waiting') onQuizStarted();
      }).catch(() => { if (active) setRoom(null); });
    };
    onParticipantsUpdated();

    socket.on(SOCKET_EVENTS.PARTICIPANTS_UPDATED, onParticipantsUpdated);
    socket.on(SOCKET_EVENTS.QUIZ_STARTED, onQuizStarted);

    return () => {
      if (active) {
        const { playerId } = useMultiplayerStore.getState();
        socket.broadcast(roomCode, SOCKET_EVENTS.PLAYER_LEFT, { playerId }, false);
        gameApi.resetSession();
      }
      active = false;
      socket.off(SOCKET_EVENTS.PARTICIPANTS_UPDATED, onParticipantsUpdated);
      socket.off(SOCKET_EVENTS.QUIZ_STARTED, onQuizStarted);
    };
  }, [roomCode, router]);

  return (
    <Screen notebook maxWidth={680} scroll={false}>
      <TopBar title={vi ? 'Phòng chờ' : 'Lobby'} />

      <View style={styles.container}>
        <FlatList
          data={room?.players ?? []}
          ListEmptyComponent={<Text style={{ color: palette.inkMuted }}>{vi ? 'Chưa nhận được danh sách người chơi.' : 'Waiting for the player list.'}</Text>}
          keyExtractor={(item) => item.playerId}
          contentContainerStyle={{ paddingBottom: 60 }}
          ListHeaderComponent={
            <>
              <Card style={styles.statusCard}>
                {!online && <Button variant="ghost" onPress={() => socket.reconnect()}>{vi ? 'Thử kết nối lại' : 'Reconnect'}</Button>}
                {online && !room && <ActivityIndicator color={palette.indigo} />}
                <Text style={[typography.heading, { color: palette.ink, marginTop: spacing.md, textAlign: 'center' }]}>
                  {!online ? (vi ? 'Chưa kết nối với phòng' : 'Disconnected')
                    : !room ? (vi ? 'Đang tải phòng…' : 'Loading room…')
                    : (vi ? 'Đang chờ chủ phòng bắt đầu…' : 'Waiting for the host…')}
                </Text>
                <Text style={[typography.body, { color: palette.inkMuted, textAlign: 'center', marginTop: 4 }]}>
                  {vi ? 'Mã phòng ' : 'Room code '}<Text style={{ color: palette.indigo, fontWeight: '800' }}>{roomCode}</Text>
                </Text>

                <View style={styles.badgeRow}>
                  {nickname && <Badge tone="reward">{nickname}</Badge>}
                </View>

                {room?.quizId ? (
                  <View
                    style={{
                      marginTop: spacing.md,
                      paddingHorizontal: 14,
                      paddingVertical: 9,
                      borderRadius: radii.md,
                      backgroundColor: palette.indigoTint,
                      borderWidth: 1,
                      borderColor: palette.indigoBorder,
                      width: '100%',
                    }}
                  >
                    <Text
                      style={[typography.body, { color: palette.ink, fontWeight: '800', textAlign: 'center' }]}
                      numberOfLines={2}
                    >
                      {room.quizId.title}
                    </Text>
                    <Text
                      style={{
                        fontSize: 12,
                        color: palette.indigo,
                        fontWeight: '700',
                        textAlign: 'center',
                        marginTop: 2,
                      }}
                    >
                      {room.quizId.questions?.length || 0} {vi ? 'câu hỏi' : 'questions'}{room.timeLimit ? ' · ' + room.timeLimit + (vi ? ' giây/câu' : 's each') : ''}
                    </Text>
                  </View>
                ) : null}
              </Card>

              <View style={styles.sectionHeader}>
                <Text style={[typography.title, { color: palette.ink }]}>
                  {vi ? 'Người chơi' : 'Players'} ({room?.players.length ?? 0})
                </Text>
              </View>
            </>
          }
          renderItem={({ item }) => (
            <Card style={styles.playerCard}>
              <View style={styles.playerLeft}>
                <View style={[styles.avatarWrap, { backgroundColor: palette.indigo }]}>
                  <Text style={styles.avatarText}>{item.nickname.charAt(0).toUpperCase()}</Text>
                </View>
                <Text style={[typography.title, { color: palette.ink, fontSize: 16, flex: 1 }]} numberOfLines={1}>
                  {item.nickname}
                </Text>
              </View>
              {item.isHost && <Badge tone="success">{vi ? 'Chủ phòng' : 'Host'}</Badge>}
            </Card>
          )}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center' },
  statusCard: {
    padding: spacing.xl,
    borderRadius: radii.lg,
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: spacing.md,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  sectionHeader: {
    marginBottom: spacing.xs,
  },
  playerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderRadius: radii.md,
    marginBottom: spacing.xs,
  },
  playerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    minWidth: 0,
    marginRight: spacing.sm,
  },
  avatarWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 16,
  },
});
