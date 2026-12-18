import { useI18n } from '@/core/i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AppIcon } from '@/shared/AppIcon';
import { Badge, Button, Card, Screen, TopBar, usePalette } from '@/shared/ui';
import { radii, spacing, typography } from '@/core/theme/tokens';
import { useMultiplayerStore } from '@/features/multiplayer/state/useMultiplayerStore';
import { socket, SOCKET_EVENTS } from '@/features/multiplayer/services/socket';
import type { LeaderboardPlayer, RoomData } from '@/features/multiplayer/domain/models';

export default function MultiplayerLeaderboardScreen() {
  const router = useRouter();
  const palette = usePalette(true);
  const vi = useI18n().language === 'vi';
  const { roomCode } = useLocalSearchParams<{ roomCode: string }>();
  const leaderboard = useMultiplayerStore((state) => state.leaderboard);
  const setFinalResults = useMultiplayerStore((state) => state.setFinalResults);
  const autoAdvance = useMultiplayerStore((state) => state.autoAdvance);
  const autoAdvanceDelaySec = useMultiplayerStore((state) => state.autoAdvanceDelaySec);
  const setAutoAdvance = useMultiplayerStore((state) => state.setAutoAdvance);
  const [countdown, setCountdown] = useState<number>(autoAdvanceDelaySec);

  const [connected, setConnected] = useState(socket.connected);
  const moved = useRef(false);
  const handleNextQuestion = useCallback(() => {
    // Only the host advances a round. A player can request the current snapshot.
    socket.connect();
    socket.emit(SOCKET_EVENTS.JOIN_ROOM, roomCode);
  }, [roomCode]);

  useEffect(() => {
    if (!autoAdvance || !leaderboard.length) return;
    if (countdown <= 0) {
      const tid = setTimeout(() => handleNextQuestion(), 0);
      return () => clearTimeout(tid);
    }
    const timer = setInterval(() => setCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(timer);
  }, [autoAdvance, leaderboard.length, countdown, handleNextQuestion]);

  useEffect(() => {
    if (!roomCode) return;

    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    const onScores = (payload: { leaderboard?: LeaderboardPlayer[] }) => {
      if (payload?.leaderboard) useMultiplayerStore.getState().setLeaderboard(payload.leaderboard);
    };
    const onNextQuestion = () => {
      if (moved.current) return;
      moved.current = true;
      router.replace({
        pathname: '/multiplayer/question/[roomCode]',
        params: { roomCode },
      });
    };

    const onQuizFinished = (payload: { leaderboard: LeaderboardPlayer[] }) => {
      if (moved.current) return;
      moved.current = true;
      if (payload?.leaderboard) setFinalResults(payload.leaderboard);
      router.replace({
        pathname: '/multiplayer/results/[roomCode]',
        params: { roomCode },
      });
    };

    const initialIndex = useMultiplayerStore.getState().currentRoom?.currentQuestionIndex;
    const onSync = ({ room }: { room?: RoomData }) => {
      if (!room || room.roomCode !== roomCode) return;
      const ranking = [...room.players].sort((a,b) => b.score - a.score || a.playerId.localeCompare(b.playerId,'en'));
      if (room.status === 'ended') onQuizFinished({ leaderboard: ranking });
      else if (initialIndex !== undefined && room.currentQuestionIndex > initialIndex) onNextQuestion();
      else onScores({ leaderboard: ranking });
    };
    socket.on(SOCKET_EVENTS.ROOM_SYNC_STATE, onSync);
    socket.on(SOCKET_EVENTS.CONNECT, onConnect);
    socket.on(SOCKET_EVENTS.DISCONNECT, onDisconnect);
    socket.on(SOCKET_EVENTS.LEADERBOARD_UPDATED, onScores);
    socket.on(SOCKET_EVENTS.NEXT_QUESTION, onNextQuestion);
    socket.on(SOCKET_EVENTS.QUIZ_FINISHED, onQuizFinished);

    return () => {
      socket.off(SOCKET_EVENTS.ROOM_SYNC_STATE, onSync);
      socket.off(SOCKET_EVENTS.CONNECT, onConnect);
      socket.off(SOCKET_EVENTS.DISCONNECT, onDisconnect);
      socket.off(SOCKET_EVENTS.LEADERBOARD_UPDATED, onScores);
      socket.off(SOCKET_EVENTS.NEXT_QUESTION, onNextQuestion);
      socket.off(SOCKET_EVENTS.QUIZ_FINISHED, onQuizFinished);
    };
  }, [roomCode, router, setFinalResults]);

  return (
    <Screen notebook maxWidth={680} scroll={false}>
      <TopBar title={vi ? 'Bảng xếp hạng' : 'Leaderboard'} />

      <View style={styles.container}>
        <FlatList
          data={leaderboard}
          ListEmptyComponent={<View>
            <Text accessibilityLiveRegion="polite" style={{color: palette.inkMuted}}>
              {connected ? (vi ? 'Đang chờ bảng điểm từ chủ phòng…' : 'Waiting for scores…') : (vi ? 'Kết nối bị gián đoạn.' : 'Connection lost.')}
            </Text>
            <Button onPress={() => { socket.reconnect(); socket.emit(SOCKET_EVENTS.JOIN_ROOM, roomCode); }}>{vi ? 'Kết nối lại' : 'Reconnect'}</Button>
          </View>}
          keyExtractor={(item) => item.playerId}
          contentContainerStyle={{ paddingBottom: 60 }}
          ListHeaderComponent={
            <View style={styles.header}>
              <Text style={{ fontSize: 44 }}>🏆</Text>
              <Text style={[typography.heading, { color: palette.ink, marginTop: spacing.xs }]}>
                {vi ? 'Điểm vòng này' : 'Round scores'}
              </Text>
              <Text style={[typography.caption, { color: palette.inkMuted }]}>
                {connected ? (vi ? 'Cập nhật sau mỗi câu hỏi' : 'Updated after each question') : (vi ? 'Đang ngoại tuyến' : 'Offline')}
              </Text>
            </View>
          }
          renderItem={({ item, index }) => {
            const isTop1 = index === 0;
            const isTop2 = index === 1;
            const isTop3 = index === 2;

            return (
              <Card
                style={[
                  styles.rankCard,
                  isTop1 && { borderColor: '#F59E0B', borderWidth: 2 },
                ]}
              >
                <View style={styles.rankLeft}>
                  <Text style={styles.medalText}>
                    {isTop1 ? '🥇' : isTop2 ? '🥈' : isTop3 ? '🥉' : `#${index + 1}`}
                  </Text>
                  <Text style={[typography.title, { color: palette.ink, fontSize: 16, flex: 1 }]} numberOfLines={1}>
                    {item.nickname}
                  </Text>
                </View>

                <View style={styles.rankRight}>
                  <Text style={[styles.scoreText, { color: palette.indigo }]}>
                    {item.score}
                  </Text>
                  <Text style={[typography.caption, { color: palette.inkMuted }]}>điểm</Text>
                </View>
              </Card>
            );
          }}
        />

        <View style={styles.footerActions}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.xs }}>
            <Badge tone={autoAdvance ? 'primary' : 'neutral'}>
              {autoAdvance ? `⏩ Đồng bộ sau ${countdown}s` : '⏸ Đồng bộ thủ công'}
            </Badge>
            <Pressable onPress={() => setAutoAdvance(!autoAdvance)}>
              <Text style={[typography.caption, { color: palette.indigo, fontWeight: '700' }]}>
                {autoAdvance ? 'Tạm dừng đếm ngược' : 'Bật tự động'}
              </Text>
            </Pressable>
          </View>
          <Button
            variant="reward"
            icon="arrow-forward-outline"
            disabled={!leaderboard.length} onPress={handleNextQuestion}
          >
            Đồng bộ với chủ phòng
          </Button>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center' },
  header: { alignItems: 'center', marginVertical: spacing.md },
  rankCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderRadius: radii.md,
    marginBottom: spacing.xs,
  },
  rankLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    flex: 1,
    minWidth: 0,
    marginRight: spacing.sm,
  },
  medalText: {
    fontSize: 24,
    fontWeight: '800',
    minWidth: 32,
    textAlign: 'center',
  },
  rankRight: {
    alignItems: 'flex-end',
  },
  scoreText: {
    fontSize: 18,
    fontWeight: '900',
  },
  footerActions: {
    paddingVertical: spacing.md,
  },
});
