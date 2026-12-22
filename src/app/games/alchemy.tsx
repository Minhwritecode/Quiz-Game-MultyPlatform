import { SwordGuard, useSwordGuard } from '@/features/forge/SwordGuard';
import { MAX_HP } from '@/features/study/domain/combatHealth';
import { HealthBar } from '@/shared/visuals/HealthBar';
import { alchemyGroups } from '@/features/study/domain/gameDeck';
import { AppIcon } from '@/shared/AppIcon';
import { useRouter } from 'expo-router';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Badge, Button, Card, Screen, TopBar } from '@/shared/ui';
import { AlchemyCanvas } from '@/composition/gameCanvases';
import { brew, brewScore, mastered, metals, names } from '@/features/alchemy/recipe';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Model3DErrorBoundary } from '@/shared/Model3DErrorBoundary';
import { usePapyrusStore } from '@/core/state/usePapyrusStore';
import { seedQuestionSets } from '@/composition/preferences';
import { useStreakStore } from '@/features/streak/state/useStreakStore';
import { SoundToggle } from '@/shared/SoundToggle';
import { sfx } from '@/core/audio/sfx';
import { radii, spacing, typography } from '@/core/theme/tokens';

export default function AlchemySorterGameScreen() {
  const owner = usePapyrusStore(s => s.activeUserId);
  const storeSets = usePapyrusStore((s) => s.questionSets);

  const groups = useMemo(() => alchemyGroups(storeSets.length ? storeSets : seedQuestionSets), [storeSets]);
  return <AlchemyRound key={owner + ':' + (groups.length >= 3)} groups={groups} />;
}

function AlchemyRound({ groups }: { groups: ReturnType<typeof alchemyGroups> }) {
  const recordGameResult = usePapyrusStore((s) => s.recordGameResult);
  const { width } = useWindowDimensions();
  const guard = useSwordGuard();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [round, setRound] = useState(() => brew(groups, 0));
  const { deck, triad, target } = round;
  const [flat, setFlat] = useState(false);
  const [fills, setFills] = useState([0, 0, 0]);
  const [hint, setHint] = useState(false);
  const [hit, setHit] = useState(-1);
  const [won, setWon] = useState(false);
  const locked = useRef(false);
  const [orbIndex, setOrbIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [hp, setHp] = useState(MAX_HP);
  const reduceMotion = usePapyrusStore((s) => s.reduceMotion);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [finished, setFinished] = useState(false);

  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (pending.current) clearTimeout(pending.current);
    },
    [],
  );

  const currentOrb = deck[orbIndex];

  const advance = () => {
    if (pending.current) clearTimeout(pending.current);
    pending.current = null;
    locked.current = false;
    setHint(false);
    setHit(-1);
    setFeedback(null);
    if (hp <= 0 || orbIndex + 1 >= deck.length) setFinished(true);
    else setOrbIndex((i) => i + 1);
  };

  const throwIntoCauldron = (chosen: number) => {
    if (locked.current || !currentOrb || finished) return;
    locked.current = true;
    setHit(chosen);
    const ok = chosen === currentOrb.bucket;
    const subject = triad[currentOrb.bucket]!.subject;
    const points = ok ? brewScore(combo, hint) : 0;
    const levels = fills.map((n, i) => (ok && i === chosen ? n + 1 : n));
    const damage = ok ? null : guard.strike(hp);
    const remaining = damage?.remaining ?? hp;
    setHp(remaining);
    setFills(levels);
    setScore(score + points);
    setCombo(ok ? combo + 1 : 0);
    if (ok) sfx.playCorrect();
    else sfx.playWrong();
    setFeedback({
      ok,
      text: ok
        ? subject + ' · +' + points + ' điểm'
        : (damage?.critical ? 'Chí mạng' : 'Nổ lò') +
          ' −' +
          damage?.damage +
          ' HP · Chủ đề đúng là ' +
          subject,
    });
    const last = !remaining || orbIndex + 1 === deck.length;
    if (last) {
      const success = mastered(levels, target, remaining);
      setWon(success);
      recordGameResult(score + points, success);
      if (success) {
        sfx.playLevelUp();
        useStreakStore.getState().recordActivity('study_quiz');
      }
    }
    if (ok) pending.current = setTimeout(advance, 950);
  };

  const resetRound = (nextTriad = false) => {
    if (pending.current) clearTimeout(pending.current);
    pending.current = null;
    locked.current = false;
    setRound(brew(groups, round.offset + (nextTriad ? 1 : 0)));
    setFills([0, 0, 0]);
    setHit(-1);
    setWon(false);
    setHint(false);
    setOrbIndex(0);
    setScore(0);
    setCombo(0);
    setHp(MAX_HP);
    setFeedback(null);
    setFinished(false);
  };

  if (!deck.length)
    return (
      <Screen>
        <TopBar title="Lò giả kim" />
        <Button onPress={() => router.replace('/sets')}>
          Mở thư viện để bổ sung đủ 3 chủ đề có câu hỏi riêng
        </Button>
      </Screen>
    );

  const fallback = (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
      {metals.map((color, i) => (
        <View key={color} style={{ flex: 1, alignItems: 'center' }}>
          <View
            style={{
              width: '74%',
              height: 68,
              backgroundColor: '#302C55',
              justifyContent: 'flex-end',
              borderRadius: 30,
              borderWidth: 3,
              borderColor: '#D29D61',
              overflow: 'hidden',
            }}
          >
            <View style={{ backgroundColor: color, height: 10 + (fills[i]! / target) * 54 }} />
          </View>
        </View>
      ))}
    </View>
  );
  return (
    <View style={styles.root}>
      <Screen transparent maxWidth={680}>
        <TopBar
          title="Lò giả kim"
          lightContent
          action={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <SoundToggle />
              <Pressable
                accessibilityLabel="Đổi 3 Lò"
                accessibilityRole="button"
                onPress={() => resetRound(true)}
                style={styles.swapBtn}
              >
                <AppIcon name="shuffle" size={15} color="#6EE7B7" />
                {width >= 355 && <Text style={styles.swapText}>Đổi 3 Lò</Text>}
              </Pressable>
            </View>
          }
        />

        <SwordGuard sword={guard.sword} blocked={guard.blocked} />
        {/* Top Stats */}
        <View style={styles.statsRow}>
          <Badge tone="reward">⚗️ {score} điểm</Badge>
          <Badge tone="primary">
            Tinh thể {Math.min(orbIndex + 1, deck.length)}/{deck.length}
          </Badge>
          {combo >= 2 ? <Badge tone="fire">🔥 x{combo}</Badge> : null}
          <View style={{ flexGrow: 1, minWidth: 95 }}>
            <HealthBar hp={hp} reduceMotion={reduceMotion} />
          </View>
        </View>

        <View style={styles.stage3dWrap}>
          <View style={{ width: '100%', aspectRatio: 2.05 }}>
            <Model3DErrorBoundary fallback={fallback}>
              {flat ? (
                fallback
              ) : (
                <Suspense fallback={fallback}>
                  <AlchemyCanvas
                    levels={fills.map((n) => n / target)}
                    hit={hit}
                    correct={!!feedback?.ok}
                    reduced={reduceMotion}
                    failed={async () => setFlat(true)}
                    dom={{ useExpoDOMWebView: false, scrollEnabled: false, style: StyleSheet.absoluteFill }}
                  />
                </Suspense>
              )}
            </Model3DErrorBoundary>
          </View>
          <Text style={styles.stageCaption}>
            Cần đúng {target * 2}/{deck.length} câu và có ít nhất 1 tinh thể ở mỗi lò
          </Text>
        </View>

        {/* Active Floating Knowledge Crystal Orb */}
        {currentOrb ? (
          <Card color="#17153B" style={styles.orbCard}>
            <View style={styles.orbBadgeRow}>
              <Text style={styles.orbBadge}>CÂU NÀY THUỘC CHỦ ĐỀ NÀO?</Text>
            </View>
            <Text style={styles.orbStatement}>{currentOrb.statement}</Text>
            {currentOrb.hint &&
              (hint || feedback ? (
                <Text style={styles.orbHint}>Đáp án · {currentOrb.hint}</Text>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setHint(true)}
                  style={{ minHeight: 40, justifyContent: 'center' }}
                >
                  <Text style={styles.orbHint}>Xem gợi ý · −60 điểm thưởng</Text>
                </Pressable>
              ))}
          </Card>
        ) : null}

        {feedback ? (
          <View
            style={[
              styles.feedbackBanner,
              {
                backgroundColor: feedback.ok ? 'rgba(16, 185, 129, 0.22)' : 'rgba(239, 68, 68, 0.22)',
                borderColor: feedback.ok ? '#10B981' : '#EF4444',
              },
            ]}
          >
            <Text style={{ color: '#F8FAFC', fontSize: 13, fontWeight: '700' }}>{feedback.text}</Text>
            {!feedback.ok && (
              <Button onPress={advance}>
                {hp && orbIndex + 1 < deck.length ? 'Tinh thể tiếp theo' : 'Xem kết quả'}
              </Button>
            )}
          </View>
        ) : null}

        {/* 3 Interactive Elemental Cauldrons */}
        <Text style={styles.pickTitle}>CHỌN LÒ THEO CHỦ ĐỀ</Text>
        <View style={styles.cauldronsGrid}>
          {metals.map((color, idx) => {
            const targetSet = triad[idx];
            return (
              <Pressable
                key={idx}
                accessibilityRole="button"
                disabled={Boolean(feedback) || finished}
                onPress={() => throwIntoCauldron(idx)}
                style={({ pressed }) => [
                  styles.cauldronBtn,
                  {
                    backgroundColor: color + '18',
                    borderColor: color,
                    transform: pressed ? [{ scale: 0.96 }] : undefined,
                  },
                ]}
              >
                <Text style={[styles.cauldronName, { color: color }]}>{names[idx]}</Text>
                <Text style={{ color, fontSize: 15, fontWeight: '900' }}>
                  {fills[idx]} / {target}
                </Text>
                <Text style={styles.cauldronSubject}>
                  {targetSet?.subject || targetSet?.title || 'Tri thức'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Modal
          visible={finished}
          transparent
          animationType={reduceMotion ? 'none' : 'fade'}
          onRequestClose={() => resetRound()}
        >
          <View
            style={[styles.modalBackdrop, { paddingBottom: insets.bottom + 20, paddingTop: insets.top + 20 }]}
          >
            <Card color="#0F172A" style={styles.modalCard}>
              <Text style={{ fontSize: 42 }}>{won ? '🧪✨' : '💥🏺'}</Text>
              <Text style={[typography.heading, { color: won ? '#34D399' : '#F87171', textAlign: 'center' }]}>
                {won ? 'Bậc Thầy Đại Giả Kim!' : hp ? 'Chưa đủ tinh chất' : 'Lò quá tải!'}
              </Text>
              <Text style={{ color: '#CBD5E1', textAlign: 'center' }}>
                Đúng {fills.reduce((a, b) => a + b, 0)}/{deck.length} ·{' '}
                <Text style={{ color: '#FDE68A', fontWeight: '900' }}>{score} điểm</Text>
              </Text>
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  justifyContent: 'center',
                  gap: 10,
                  marginTop: 8,
                }}
              >
                <Button onPress={() => resetRound()}>Luyện lại</Button>
                <Button variant="reward" icon="refresh" onPress={() => resetRound(true)}>
                  Luyện mẻ mới
                </Button>
                <Button variant="secondary" icon="home-outline" onPress={() => router.replace('/')}>
                  Trang chủ
                </Button>
              </View>
            </Card>
          </View>
        </Modal>
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090D26' },
  swapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(16, 185, 129, 0.18)',
    borderWidth: 1,
    borderColor: '#10B981',
  },
  swapText: { color: '#6EE7B7', fontSize: 11.5, fontWeight: '800' },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: spacing.sm,
  },
  stage3dWrap: {
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: 'rgba(15, 23, 66, 0.65)',
    borderWidth: 1.5,
    borderColor: 'rgba(52, 211, 153, 0.35)',
    marginBottom: spacing.sm,
    paddingBottom: 6,
  },
  stageCaption: { color: '#A7F3D0', fontSize: 11, textAlign: 'center', fontWeight: '700' },
  orbCard: {
    borderWidth: 1.5,
    borderColor: 'rgba(167, 139, 250, 0.55)',
    padding: spacing.lg,
    marginBottom: spacing.sm,
  },
  orbBadgeRow: { marginBottom: 6 },
  orbBadge: { color: '#C4B5FD', fontSize: 10.5, fontWeight: '900', letterSpacing: 0.6 },
  orbStatement: { color: '#FFFFFF', fontSize: 16, fontWeight: '800', lineHeight: 24 },
  orbHint: { color: '#FDE68A', fontSize: 12.5, fontWeight: '700', marginTop: 8 },
  feedbackBanner: {
    padding: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  pickTitle: { color: '#94A3B8', fontSize: 11, fontWeight: '900', letterSpacing: 0.6, marginBottom: 8 },
  cauldronsGrid: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  cauldronBtn: {
    flex: 1,
    minWidth: 72,
    borderRadius: radii.md,
    borderWidth: 2,
    padding: 7,
    alignItems: 'center',
    gap: 5,
  },
  cauldronName: { textAlign: 'center', fontSize: 11, fontWeight: '900' },
  cauldronSubject: { color: '#F8FAFC', fontSize: 12.5, fontWeight: '800', textAlign: 'center' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.78)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: { width: '100%', maxWidth: 440, alignSelf: 'center', alignItems: 'center', gap: 10 },
});
