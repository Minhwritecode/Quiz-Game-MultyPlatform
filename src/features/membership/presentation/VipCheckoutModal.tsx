import { GalaxyTokens } from './GalaxyTokens';
import { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppIcon, type IconName } from '@/shared/AppIcon';
import { Badge, Button, Card, usePalette } from '@/shared/ui';
import { radii, spacing, typography } from '@/core/theme/tokens';
import {
  BILLING_PLANS,
  type BillingPlanId,
  type BillingProvider,
  type BillingSubscriptionRecord,
} from '../domain/billing';
import {
  isGalaxy,
  fetchBillingHistory,
  processBillingCheckout,
} from '@/composition/platform';
import { useMembershipStore } from '../state/useMembershipStore';
import { useAiQuizStore } from '@/features/ai-quiz/state/useAiQuizStore';

const PROVIDERS: { id: BillingProvider; label: string; icon: IconName }[] = [
  { id: 'stripe', label: 'Stripe Card', icon: 'card-outline' },
  { id: 'payos', label: 'VietQR / PayOS', icon: 'qr-code-outline' },
  { id: 'iap_apple', label: 'Apple Pay / IAP', icon: 'logo-apple' },
  { id: 'iap_google', label: 'Google Pay', icon: 'logo-google' },
];

export function VipCheckoutModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const palette = usePalette();
  const tier = useMembershipStore((s) => s.tier);
  const [selectedPlan, setSelectedPlan] = useState<BillingPlanId>('archmage_monthly');
  const [provider, setProvider] = useState<BillingProvider>('stripe');
  const [processing, setProcessing] = useState(false);
  const [history, setHistory] = useState<BillingSubscriptionRecord[]>([]);

  useEffect(() => {
    if (visible) {
      void fetchBillingHistory().then(setHistory);
    }
  }, [visible]);

  const handleCheckout = async () => {
    if (!__DEV__ || processing) return;
    setProcessing(true);
    try {
      const result = await processBillingCheckout(selectedPlan, provider, {
        tier: useMembershipStore.getState().tier,
        tokenBalance: useAiQuizStore.getState().tokenBalance,
      });
      if (result.ok) {
        if (result.membershipTier === 'archmage') {
          useMembershipStore.getState().upgradeToVip();
        }
        useAiQuizStore.setState({ tokenBalance: result.tokenBalance });
        const refreshed = await fetchBillingHistory();
        setHistory(refreshed);
        Alert.alert(
          'Đã mô phỏng · Không thu tiền',
          `Đã kích hoạt quyền lợi (${result.membershipTier === 'archmage' ? 'Đại Pháp Sư VIP' : 'Học giả'}) · Số dư AI Token: ${result.tokenBalance}⚡`,
          [{ text: 'Tuyệt vời', onPress: onClose }]
        );
      }
    } catch {
      Alert.alert('Lỗi thanh toán', 'Không thể hoàn tất giao dịch lúc này. Vui lòng thử lại.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Card style={[styles.sheet, { backgroundColor: palette.paper }]}>
          <View style={styles.header}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[typography.label, { color: palette.gold }]}>GÓI THÀNH VIÊN PAPYRUS PRO</Text>
              <Text style={[typography.title, { color: palette.ink, fontSize: 19 }]}>
                {__DEV__ ? 'Mô phỏng nâng cấp' : 'Thành viên & AI Token'}
              </Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel="Đóng">
              <AppIcon name="close" size={22} color={palette.ink} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 440 }}>
            {/* Current Status Banner */}
            <View style={[styles.statusBanner, { backgroundColor: palette.indigoTint, borderColor: palette.indigo }]}>
              <Text style={[typography.caption, { color: palette.indigo, fontWeight: '800' }]}>
                Hạng hiện tại: {tier === 'archmage' ? '👑 Đại Pháp Sư (Archmage VIP)' : '🌱 Học Giả Tập Sự (Free)'}
              </Text>
            </View>

            {isGalaxy ? <GalaxyTokens /> : __DEV__ ? (
              <>
                {/* Plan Selection */}
                <Text style={[typography.caption, { color: palette.inkMuted, fontWeight: '800', marginBottom: 6 }]}>
                  1. CHỌN GÓI NÂNG CẤP HOẶC NẠP AI TOKEN
                </Text>
                <View style={{ gap: spacing.xs, marginBottom: spacing.md }}>
                  {BILLING_PLANS.map((plan) => {
                    const active = selectedPlan === plan.id;
                    return (
                      <Pressable
                        key={plan.id}
                        onPress={() => setSelectedPlan(plan.id)}
                        style={[
                          styles.planCard,
                          {
                            borderColor: active ? palette.indigo : palette.paperMuted,
                            backgroundColor: active ? palette.paperRaised : palette.paper,
                          },
                        ]}
                      >
                        <View style={styles.planTop}>
                          <Text style={[typography.body, { color: palette.ink, fontWeight: '800', flex: 1 }]}>
                            {plan.title}
                          </Text>
                          {plan.badge ? <Badge tone="reward">{plan.badge}</Badge> : null}
                        </View>
                        <Text style={[typography.caption, { color: palette.inkMuted, marginTop: 2 }]}>
                          {plan.subtitle}
                        </Text>
                        <View style={[styles.planTop, { marginTop: 6 }]}>
                          <Text style={[typography.title, { color: palette.indigo, fontSize: 16 }]}>
                            {plan.priceLabel}
                          </Text>
                          <Badge tone="primary">+{plan.bonusTokens} AI Tokens</Badge>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>

                {/* Payment Provider Selector */}
                <Text style={[typography.caption, { color: palette.inkMuted, fontWeight: '800', marginBottom: 6 }]}>
                  2. PHƯƠNG THỨC THANH TOÁN
                </Text>
                <View style={styles.providerGrid}>
                  {PROVIDERS.map((p) => {
                    const active = provider === p.id;
                    return (
                      <Pressable
                        key={p.id}
                        onPress={() => setProvider(p.id)}
                        style={[
                          styles.providerChip,
                          {
                            borderColor: active ? palette.indigo : palette.paperMuted,
                            backgroundColor: active ? palette.indigo : palette.paperRaised,
                          },
                        ]}
                      >
                        <AppIcon name={p.icon} size={16} color={active ? '#FFFFFF' : palette.ink} />
                        <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#FFFFFF' : palette.ink }}>
                          {p.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

              </>
            ) : (
              <Text style={[typography.body, { color: palette.inkMuted, flexShrink: 1 }]}>
                Phiên bản này chưa mở bán gói VIP hoặc AI Token. Bạn vẫn có thể dùng quyền lợi hiện có và nhận quà tặng.
              </Text>
            )}

            {/* Recent Billing Transactions */}
            {history.length > 0 && (
              <View style={{ marginTop: spacing.md }}>
                <Text style={[typography.caption, { color: palette.inkMuted, fontWeight: '800', marginBottom: 6 }]}>
                  LỊCH SỬ GIAO DỊCH ({history.length})
                </Text>
                {history.slice(0, 3).map((item) => (
                  <View
                    key={item.id}
                    style={[styles.historyRow, { borderColor: palette.paperMuted }]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.caption, { color: palette.ink, fontWeight: '700' }]}>
                        {item.planId} · {item.provider.toUpperCase()}
                      </Text>
                      <Text style={{ fontSize: 11, color: palette.inkMuted }}>
                        {new Date(item.createdAt).toLocaleDateString('vi-VN')} · +{item.bonusTokens}⚡
                      </Text>
                    </View>
                    <Badge tone={item.status === 'active' ? 'success' : 'neutral'}>
                      {item.amountVnd.toLocaleString('vi-VN')}đ
                    </Badge>
                  </View>
                ))}
              </View>
            )}
          </ScrollView>

          <View style={styles.footer}>
            {!isGalaxy && __DEV__ && (
              <Button
                variant="reward"
                icon="lock-closed-outline"
                disabled={processing}
                onPress={() => void handleCheckout()}
                fullWidth
              >
                {processing ? 'Đang mô phỏng...' : 'Mô phỏng trên thiết bị'}
              </Button>
            )}
            <Button variant="ghost" onPress={onClose} fullWidth>
              Đóng
            </Button>
          </View>
        </Card>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.md,
  },
  sheet: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '90%',
    padding: spacing.lg,
    borderRadius: radii.lg,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  closeBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  statusBanner: {
    padding: spacing.sm,
    borderRadius: radii.sm,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  planCard: {
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1.5,
  },
  planTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  providerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  providerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.sm,
    borderWidth: 1,
    minWidth: '47%',
    flex: 1,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
  },
  footer: {
    gap: spacing.xs,
    marginTop: spacing.md,
  },
});
