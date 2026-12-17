import { useI18n } from '@/core/i18n';
import { useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AppIcon } from '@/shared/AppIcon';
import { Button, Card, Screen, TopBar, usePalette } from '@/shared/ui';
import { radii, spacing, typography } from '@/core/theme/tokens';
import { roomApi } from '@/composition/platform';
import { useMultiplayerStore } from '@/features/multiplayer/state/useMultiplayerStore';

export default function JoinRoomScreen() {
  const router = useRouter();
  const palette = usePalette(true);
  const vi = useI18n().language === 'vi';
  const params = useLocalSearchParams<{ room?: string }>();
  const setPlayerInfo = useMultiplayerStore((state) => state.setPlayerInfo);
  const setCurrentRoom = useMultiplayerStore((state) => state.setCurrentRoom);

  const [roomCode, setRoomCode] = useState((params.room || '').toUpperCase());
  const [nickname, setNickname] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const joining = useRef(false);
  const handleJoin = async () => {
    const cleanCode = roomCode.trim().toUpperCase();
    const cleanNick = nickname.trim();

    if (!cleanCode) {
      Alert.alert('Chưa nhập mã', 'Vui lòng nhập mã phòng 6 ký tự.');
      return;
    }
    if (!cleanNick) {
      Alert.alert('Chưa nhập tên', 'Vui lòng nhập biệt danh để người khác nhận ra bạn.');
      return;
    }

    if (joining.current) return;
    joining.current = true;
    setIsLoading(true);
    try {
      const result = await roomApi.join(cleanCode, cleanNick);
      setPlayerInfo(cleanCode, cleanNick);
      setCurrentRoom(result.room);

      router.push({
        pathname: '/multiplayer/lobby/[roomCode]',
        params: { roomCode: cleanCode, nickname: cleanNick },
      });
    } catch (error) {
      Alert.alert(vi ? 'Lỗi' : 'Unable to join', !vi ? 'Check your room code, nickname and connection.' : error instanceof Error && /^(Trận|Phòng|Biệt danh)/.test(error.message) ? error.message : 'Không tìm thấy phòng hoặc không thể tham gia lúc này.');
    } finally {
      joining.current = false;
      setIsLoading(false);
    }
  };

  return (
    <Screen notebook maxWidth={520}>
      <TopBar title={vi ? 'Vào phòng' : 'Join room'} />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardWrap}
      >
        <View style={styles.headerBox}>
          <View style={[styles.iconWrap, { backgroundColor: palette.indigo }]}>
            <AppIcon name="game-controller-outline" size={32} color={palette.onPrimary} />
          </View>
          <Text style={[typography.heading, { color: palette.ink, marginTop: spacing.sm }]}>
            {vi ? 'Tham gia thi đấu' : 'Join a game'}
          </Text>
          <Text style={[typography.body, { color: palette.inkMuted, textAlign: 'center', marginTop: 4 }]}>
            {vi ? 'Nhập mã 6 ký tự do chủ phòng chia sẻ.' : 'Enter the 6-character code from your host.'}
          </Text>
        </View>

        <Card style={styles.card}>
          <View style={styles.inputWrap}>
            <Text style={[typography.caption, { color: palette.inkMuted, fontWeight: '700' }]}>
              {vi ? 'Mã phòng' : 'Room code'}
            </Text>
            <TextInput
              value={roomCode}
              onChangeText={(text) => setRoomCode(text.toUpperCase())}
              accessibilityLabel={vi ? 'Mã phòng' : 'Room code'}
              editable={!isLoading}
              autoCorrect={false}
              placeholder="8A2F9B"
              placeholderTextColor={palette.inkMuted}
              autoCapitalize="characters"
              maxLength={6}
              style={[
                styles.codeInput,
                { color: palette.indigo, borderColor: palette.paperMuted, backgroundColor: palette.paperRaised },
              ]}
            />
          </View>

          <View style={styles.inputWrap}>
            <Text style={[typography.caption, { color: palette.inkMuted, fontWeight: '700' }]}>
              {vi ? 'Biệt danh' : 'Nickname'}
            </Text>
            <TextInput
              value={nickname}
              onChangeText={setNickname}
              accessibilityLabel={vi ? 'Biệt danh' : 'Nickname'}
              editable={!isLoading}
              placeholder={vi ? 'Tên hiển thị trong phòng' : 'Name shown in the room'}
              placeholderTextColor={palette.inkMuted}
              maxLength={20}
              style={[
                styles.nickInput,
                { color: palette.ink, borderColor: palette.paperMuted, backgroundColor: palette.paperRaised },
              ]}
            />
          </View>

          <View style={styles.joinBtn}>
            <Button
              variant="primary"
              icon="enter-outline"
              onPress={handleJoin}
              disabled={isLoading || !/^[A-Z0-9]{6}$/.test(roomCode.trim()) || !nickname.trim()}
            >
              {isLoading ? (vi ? 'Đang kết nối…' : 'Connecting…') : (vi ? 'Vào phòng' : 'Join room')}
            </Button>
          </View>

          <View style={styles.infoBox}>
            <AppIcon name="information-circle-outline" size={18} color={palette.indigo} />
            <Text style={[typography.caption, { color: palette.inkMuted, flex: 1 }]}>
              {vi ? 'Bạn có thể tham gia với tư cách khách.' : 'You can join as a guest.'}
            </Text>
          </View>
        </Card>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  keyboardWrap: {
    flex: 1,
    justifyContent: 'center',
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    paddingBottom: 40,
  },
  headerBox: {
    alignItems: 'center',
    marginBottom: spacing.xl,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    padding: spacing.xl,
    borderRadius: radii.lg,
  },
  inputWrap: {
    marginBottom: spacing.lg,
  },
  codeInput: {
    minHeight: 54,
    borderWidth: 1.5,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 4,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  nickInput: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    fontSize: 16,
    marginTop: spacing.xs,
  },
  joinBtn: {
    marginTop: spacing.sm,
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
});
