import { Text, View } from 'react-native';
import { useI18n } from '@/core/i18n';
import { typography } from '@/core/theme/tokens';
import { usePalette } from './ui';

export function QuizSteps({ step }: { step: 1 | 2 | 3 }) {
  const { language } = useI18n();
  const palette = usePalette();
  const labels = language === 'vi' ? ['Tài liệu', 'Thiết lập', 'Xem lại'] : ['Source', 'Settings', 'Review'];
  return (
    <View style={{ flexDirection: 'row', gap: 6, marginVertical: 12 }}>
      {labels.map((label, index) => (
        <View key={label} style={{ flex: 1, minWidth: 0, gap: 6 }}>
          <View style={{ height: 3, borderRadius: 2, backgroundColor: index < step ? palette.indigo : palette.paperMuted }} />
          <Text accessibilityState={{ selected: step === index + 1 }}
            style={[typography.caption, { color: step === index + 1 ? palette.indigo : palette.inkMuted,
              fontWeight: step === index + 1 ? '800' : '500' }]}>
            {index + 1}. {label}
          </Text>
        </View>
      ))}
    </View>
  );
}
