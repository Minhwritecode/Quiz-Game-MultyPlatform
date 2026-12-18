import { Platform, Text, View } from 'react-native';
import { Card, Screen, TopBar, usePalette } from '@/shared/ui';
import ChatBrowser from '@/features/pdf-chat/presentation/ChatBrowser';

export default function PdfChatScreen() {
  const palette = usePalette();
  const configured = process.env.EXPO_PUBLIC_PDF_CHAT_URL;
  const uri = configured || (__DEV__ ? `http://${Platform.OS === 'android' ? '10.0.2.2' : 'localhost'}:3005` : '');
  let valid = false;
  try { const url = new URL(uri); valid = url.protocol === 'https:' || (__DEV__ && url.protocol === 'http:'); } catch {}
  return <Screen maxWidth={1024} scroll={false} contentStyle={{ flex: 1 }}>
    <TopBar title="Chat với PDF" />
    {valid ? <View style={{ flex: 1, overflow: 'hidden', borderRadius: 16 }}><ChatBrowser uri={uri} /></View>
      : <Card style={{ gap: 8 }}>
          <Text style={{ color: palette.ink, fontWeight: '700' }}>Chat với PDF chưa khả dụng</Text>
          <Text style={{ color: palette.inkMuted }}>Dịch vụ này chưa được cấu hình cho phiên bản hiện tại.</Text>
        </Card>}
  </Screen>;
}
