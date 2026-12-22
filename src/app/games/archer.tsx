import { SwordGuard, useSwordGuard } from '@/features/forge/SwordGuard';
import { MAX_HP, takeHit } from '@/features/study/domain/combatHealth';
import { Meteor } from '@/shared/visuals/Meteor';
import { playable } from '@/features/study/domain/gameDeck';
import { AppIcon } from '@/shared/AppIcon';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Badge, Button, Card, Screen, TopBar } from '@/shared/ui';
import { Model3DView } from '@/shared/Model3DView';
import { Model3DErrorBoundary } from '@/shared/Model3DErrorBoundary';
import { RpgCombatArena3D, type RpgCombatState } from '@/shared/visuals/RpgCombatArena3D';
import { usePapyrusStore } from '@/core/state/usePapyrusStore';
import { seedQuestionSets } from '@/composition/preferences';
import { useStreakStore } from '@/features/streak/state/useStreakStore';
import { SoundToggle } from '@/shared/SoundToggle';
import { sfx } from '@/core/audio/sfx';
import { radii, spacing, typography } from '@/core/theme/tokens';

interface FallingMeteor {
  id: string;
  lane: number;
  label: string;
  isTarget: boolean;
  color: string;
  border: string;
  shattered?: boolean;
}

const METEOR_PALETTES = [
  { color: 'rgba(249, 115, 22, 0.28)', border: '#FB923C' },
  { color: 'rgba(6, 182, 212, 0.28)', border: '#22D3EE' },
  { color: 'rgba(168, 85, 247, 0.28)', border: '#C084FC' },
  { color: 'rgba(16, 185, 129, 0.28)', border: '#34D399' },
];

/**
 * Non-Quiz 3D Action Learning Game #1:
 * Cung Thủ Diệt Thiên Thạch 3D (Rune Meteor Defense 3D)
 * Active Recall via Direct 3D Meteor Sniping & Spell-Forge Typing (Zero A/B/C/D Buttons!)
 */
export default function RuneArcherGameScreen() {
  const guard = useSwordGuard();
  const guardStrike = guard.strike;
  const router = useRouter();
  const { setId } = useLocalSearchParams<{ setId?: string }>();
  const reduceMotion = usePapyrusStore(s => s.reduceMotion);
  const storeSets = usePapyrusStore((s) => s.questionSets);
  const recordGameResult = usePapyrusStore((s) => s.recordGameResult);

  const allSets = useMemo(() => (storeSets.length > 0 ? storeSets : seedQuestionSets), [storeSets]);
  const [activeSetId, setActiveSetId] = useState<string>(setId || allSets[0]?.id || '');
  const [showPicker, setShowPicker] = useState(false);

  const currentSet = useMemo(
    () => allSets.find((s) => s.id === activeSetId) ?? allSets[0],
    [activeSetId, allSets]
  );

  const [wave, setWave] = useState(0);
  const [shieldHp, setShieldHp] = useState(MAX_HP);
  const [hit, setHit] = useState<ReturnType<typeof takeHit> | null>(null);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [freezeCharges, setFreezeCharges] = useState(2);
  const [stormCharges, setStormCharges] = useState(2);
  const [frozenUntil, setFrozenUntil] = useState(0);
  const [spellInput, setSpellInput] = useState('');
  const [combatState, setCombatState] = useState<RpgCombatState>('idle');
  const [triggerKey, setTriggerKey] = useState(0);
  const [meteors, setMeteors] = useState<FallingMeteor[]>([]);
  const [gameOver, setGameOver] = useState(false);
  const [victory, setVictory] = useState(false);

  const [fallAnim] = useState(() => new Animated.Value(0));
  const waveResolvedRef = useRef(false);
  const spentMeteors = useRef(new Set<string>());

  const deck = useMemo(() => currentSet?.questions.filter(playable) ?? [], [currentSet]);
  const currentClue = deck[wave % Math.max(1, deck.length)];

  const nextTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const thawTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hpRef = useRef(MAX_HP);
  const scoreRef = useRef(0);
  const [session, setSession] = useState(0);
  const damage = useCallback(() => {
    const strike = guardStrike(hpRef.current);
    setHit(strike);
    hpRef.current = strike.remaining;
    setShieldHp(hpRef.current);
    if (hpRef.current > 0) return true;
    waveResolvedRef.current = true;
    fallAnim.stopAnimation();
    nextTimer.current = setTimeout(() => setGameOver(true), 1150);
    setVictory(false);
    recordGameResult(scoreRef.current, false);
    return false;
  }, [fallAnim, recordGameResult, guardStrike]);

  const drop = useCallback((duration: number) => {
    Animated.timing(fallAnim, { toValue: 1, duration, useNativeDriver: true }).start(({ finished }) => {
      if (!finished || waveResolvedRef.current) return;
      waveResolvedRef.current = true;
      sfx.playWrong();
      setCombo(0);
      setCombatState('enemy_attack');
      setTriggerKey(k => k + 1);
      if (damage()) nextTimer.current = setTimeout(() => setWave(w => w + 1), 1100);
    });
  }, [damage, fallAnim]);

  const spawnWave = useCallback(
    (waveIdx: number) => {
      if (deck.length === 0) return;
      waveResolvedRef.current = false;
      spentMeteors.current.clear();
      setSpellInput('');
      const q = deck[waveIdx % deck.length]!;
      const targetText = q.options[q.correctIndex]!.trim();
      const decoys = q.options.filter((_, idx) => idx !== q.correctIndex);

      const pool = [
        { label: targetText, isTarget: true },
        ...decoys.slice(0, 3).map((d) => ({ label: d, isTarget: false })),
      ];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = pool[i]!;
        pool[i] = pool[j]!;
        pool[j] = tmp;
      }

      const spawned: FallingMeteor[] = pool.map((item, idx) => {
        const pal = METEOR_PALETTES[idx % METEOR_PALETTES.length]!;
        return {
          id: `m-${waveIdx}-${idx}`,
          lane: idx,
          label: item.label,
          isTarget: item.isTarget,
          color: pal.color,
          border: pal.border,
        };
      });

      setMeteors(spawned);
      fallAnim.setValue(0);
      const durationMs = Math.max(6800, 11500 - waveIdx * 380);
      drop(durationMs);
    },
    [deck, fallAnim, drop]
  );

  // Read the latest loadout and score without restarting an active falling animation.
  const startWave = useEffectEvent(() => {
    if (wave >= Math.min(12, deck.length)) {
      setGameOver(true);
      setVictory(true);
      sfx.playLevelUp();
      recordGameResult(score, true);
      useStreakStore.getState().recordActivity('study_quiz');
      return;
    }
    setFrozenUntil(0);
    setCombatState('idle');
    spawnWave(wave);
  });

  useEffect(() => {
    if (gameOver || deck.length === 0) return;
    const frame = requestAnimationFrame(() => startWave());
    return () => {
      cancelAnimationFrame(frame);
      waveResolvedRef.current = true;
      clearTimeout(nextTimer.current);
      clearTimeout(thawTimer.current);
      fallAnim.stopAnimation();
    };
  }, [wave, gameOver, deck.length, session, activeSetId, fallAnim]);

  const fireAtMeteor = (meteor: FallingMeteor) => {
    if (waveResolvedRef.current || gameOver || meteor.shattered || spentMeteors.current.has(meteor.id)) return;
    spentMeteors.current.add(meteor.id);
    if (meteor.isTarget) {
      waveResolvedRef.current = true;
      fallAnim.stopAnimation();
      sfx.playSpellCast();
      sfx.playCorrect();
      const nextCombo = combo + 1;
      setCombo(nextCombo);
      const gained = 150 + nextCombo * 35;
      scoreRef.current += gained;
      setScore(scoreRef.current);
      setCombatState('player_attack');
      setTriggerKey((k) => k + 1);
      setMeteors((prev) => prev.map((m) => (m.id === meteor.id ? { ...m, shattered: true } : m)));
      nextTimer.current = setTimeout(() => {
        setWave((w) => w + 1);
      }, 920);
    } else {
      // Decoy meteor hit — shakes castle shield!
      sfx.playWrong();
      setCombo(0);
      setCombatState('enemy_attack');
      setTriggerKey((k) => k + 1);
      setMeteors((prev) => prev.map((m) => (m.id === meteor.id ? { ...m, shattered: true } : m)));
      damage();
    }
  };

  // Spell-Forge Typing Active Recall: typing >= 3 matching characters auto-fires homing Fire Arrow!
  const handleSpellType = (txt: string) => {
    setSpellInput(txt);
    const clean = txt.trim().toLowerCase();
    if (clean.length < 2) return;
    const target = meteors.find((m) => m.isTarget && !m.shattered);
    if (
      target &&
      (target.label.toLowerCase().startsWith(clean) ||
        (clean.length >= 4 && target.label.toLowerCase().includes(clean)))
    ) {
      fireAtMeteor(target);
    }
  };

  const activateFreeze = () => {
    if (!deck.length || waveResolvedRef.current || freezeCharges <= 0 || Date.now() < frozenUntil) return;
    setFreezeCharges(c => c - 1);
    setFrozenUntil(Date.now() + 4500);
    fallAnim.stopAnimation(cur => {
      if (waveResolvedRef.current) return;
      const remaining = (1 - cur) * Math.max(6800, 11500 - wave * 380);
      thawTimer.current = setTimeout(() => {
        setFrozenUntil(0);
        if (!waveResolvedRef.current) drop(Math.max(1, remaining));
      }, 4500);
    });
  };

  const activateMeteorStorm = () => {
    if (waveResolvedRef.current || stormCharges <= 0) return;
    setStormCharges((c) => c - 1);
    let cleared = 0;
    setMeteors((prev) =>
      prev.map((m) => {
        if (!m.isTarget && !m.shattered && cleared < 2) {
          cleared++;
          return { ...m, shattered: true };
        }
        return m;
      })
    );
    sfx.playCombo();
  };

  const restartGame = () => {
    hpRef.current = MAX_HP;
    setHit(null);
    scoreRef.current = 0;
    setSession(n => n + 1);
    setMeteors([]);
    setWave(0);
    setShieldHp(MAX_HP);
    setScore(0);
    setCombo(0);
    setFreezeCharges(2);
    setStormCharges(2);
    setCombatState('idle');
    setGameOver(false);
    setVictory(false);
  };

  if (!deck.length && !showPicker) return (
    <Screen>
      <TopBar title="Cung thủ thiên thạch" />
      <Button onPress={() => setShowPicker(true)}>Chọn bộ có câu hỏi một đáp án hợp lệ</Button>
    </Screen>
  );

  const totalWaves = Math.min(12, Math.max(1, deck.length));

  return (
    <View style={styles.root}>
      <Screen transparent>
        <TopBar
          title="Cung thủ"
          lightContent
          action={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <SoundToggle />
              <Pressable onPress={() => setShowPicker(true)} style={styles.setChip}>
                <AppIcon name="book-outline" size={14} color="#FDE68A" />
                <Text style={styles.setChipText} numberOfLines={1}>
                  Đổi bộ đề
                </Text>
              </Pressable>
            </View>
          }
        />

        <SwordGuard sword={guard.sword} blocked={guard.blocked} />
        {/* Top RPG HUD */}
        <View style={styles.hudRow}>
          <Badge tone="reward">⭐ {score} XP</Badge>
          <Badge tone="primary">
            Đợt {Math.min(wave + 1, totalWaves)}/{totalWaves}
          </Badge>
          {combo >= 2 ? <Badge tone="fire">🔥 Combo x{combo}</Badge> : null}
        </View>

        {/* Live 3D RPG Archer vs Meteor Golem Stage */}
        <RpgCombatArena3D
          combatState={combatState}
          combo={combo}
          reduceMotion={reduceMotion}
          triggerKey={triggerKey}
          playerHp={shieldHp}
          playerMaxHp={MAX_HP}
          critical={combatState === 'enemy_attack' && hit?.critical}
          damageAmount={combatState === 'enemy_attack' ? hit?.damage : 10}
          bossHp={Math.max(0, totalWaves - wave - (combatState === 'player_attack' ? 1 : 0)) * 10}
          bossMaxHp={totalWaves * 10}
          playerLabel="Cung Thủ Cổ Ngữ"
          bossLabel="Chúa Tể Thiên Thạch"
          arenaTheme="sanctuary"
          height={188}
        />

        {/* Crossbow Target Clue Banner (Zero A/B/C/D — Pure Active Recall!) */}
        <Card color="#131942" style={styles.clueCard}>
          <View style={styles.clueHeader}>
            <View style={styles.bowMini}>
              <Model3DErrorBoundary>
                <Model3DView
                  model="archerBow"
                  height={56}
                  autoRotate={false}
                  autoplay={!reduceMotion}
                  cameraOrbit="0deg 21deg 110%"
                  animationName={combatState === 'player_attack' ? 'Cast_Spell' : 'Idle'}
                  interactive={false}
                  style={{ borderWidth: 0, backgroundColor: 'transparent' }}
                />
              </Model3DErrorBoundary>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.clueEyebrow}>🎯 MỤC TIÊU KHÓA NỎ LỬA (CHẠM BẮN HOẶC GÕ CHỮ ĐẦU)</Text>
              <Text style={styles.cluePrompt}>{currentClue?.content || 'Đang nạp mục tiêu...'}</Text>
            </View>
          </View>
        </Card>

        {/* 3D Sky Meteor Lanes — Tap the Falling Meteor to Fire Blazing Arrow! */}
        <View style={styles.skyBox}>
          <View style={styles.castleWallLine}>
            <Text style={styles.wallWarning}>🔥 TƯỜNG THÀNH HỌC VIỆN — ĐỪNG ĐỂ THIÊN THẠCH RƠI CHẠM ĐÁY!</Text>
          </View>

          <View style={styles.lanesRow}>
            {meteors.map((m) => (
              <View key={m.id} style={styles.laneCol}>
                {!m.shattered ? (
                  <Animated.View
                    style={{
                      width: '100%',
                      transform: [
                        {
                          translateY: fallAnim.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0, 114],
                          }),
                        },
                      ],
                    }}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Bắn thiên thạch ${m.label}`}
                      onPress={() => fireAtMeteor(m)}
                      style={({ pressed }) => [
                        styles.meteorOrb,
                        {
                          backgroundColor: m.color,
                          borderColor: m.border,
                          transform: pressed ? [{ scale: 0.92 }] : undefined,
                        },
                      ]}
                    >
                      <Meteor color={m.border} lane={m.lane} paused={reduceMotion || frozenUntil > 0 || gameOver} />
                      <Text style={styles.meteorText} numberOfLines={3}>
                        {m.label}
                      </Text>
                    </Pressable>
                  </Animated.View>
                ) : (
                  <View style={styles.shatteredBurst}>
                    <Text style={{ fontSize: 26 }}>{m.isTarget ? '💥🔥' : '💨'}</Text>
                  </View>
                )}
              </View>
            ))}
          </View>
        </View>

        {/* Spell-Forge Typing Bar + Tactical Power-Ups */}
        <View style={styles.controlsBar}>
          <TextInput
            value={spellInput}
            onChangeText={handleSpellType}
            placeholder="⌨️ Gõ nhanh chữ đầu của mục tiêu để bắn tên tự tìm đích..."
            placeholderTextColor="#94A3B8"
            style={styles.spellInput}
          />
          <View style={styles.skillsRow}>
            <Pressable
              disabled={freezeCharges <= 0}
              onPress={activateFreeze}
              style={[styles.skillBtn, freezeCharges <= 0 && { opacity: 0.4 }]}
            >
              <Text style={styles.skillBtnText}>❄️ Ngưng Đọng ({freezeCharges})</Text>
            </Pressable>
            <Pressable
              disabled={stormCharges <= 0}
              onPress={activateMeteorStorm}
              style={[styles.skillBtn, { borderColor: '#F59E0B' }, stormCharges <= 0 && { opacity: 0.4 }]}
            >
              <Text style={[styles.skillBtnText, { color: '#FDE68A' }]}>
                💥 Phá Mồi Nhử ({stormCharges})
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Question Set Picker Modal */}
        <Modal visible={showPicker} transparent animationType="slide" onRequestClose={() => setShowPicker(false)}>
          <View style={styles.modalBackdrop}>
            <Card color="#0F172A" style={styles.modalSheet}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <Text style={[typography.title, { color: '#F8FAFC' }]}>Chọn bộ tri thức nạp đạn ({allSets.length})</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Đóng bộ chọn" onPress={() => setShowPicker(false)}>
                  <AppIcon name="close-circle" size={26} color="#94A3B8" />
                </Pressable>
              </View>
              <ScrollView style={{ maxHeight: 360 }}>
                {allSets.map((s) => (
                  <Pressable
                    key={s.id}
                    onPress={() => {
                      setActiveSetId(s.id);
                      setShowPicker(false);
                      restartGame();
                    }}
                    style={[
                      styles.setRow,
                      s.id === currentSet?.id && { backgroundColor: 'rgba(99, 102, 241, 0.25)', borderColor: '#818CF8' },
                    ]}
                  >
                    <Text style={{ color: '#F8FAFC', fontWeight: '700', flex: 1 }}>{s.title}</Text>
                    <Text style={{ color: '#94A3B8', fontSize: 12 }}>{s.questions.length} mục tiêu</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </Card>
          </View>
        </Modal>

        {/* Victory / Defeat Result Modal */}
        <Modal visible={gameOver} transparent animationType="fade">
          <View style={styles.modalBackdrop}>
            <Card color="#0F172A" style={[styles.modalSheet, { alignItems: 'center', gap: 10 }]}>
              <Text style={{ fontSize: 42 }}>{victory ? '🏆🏹' : '🪨🛡️'}</Text>
              <Text style={[typography.heading, { color: victory ? '#FBBF24' : '#F87171', textAlign: 'center' }]}>
                {victory ? 'Bảo Vệ Thành Công Tòa Tháp!' : 'Tường Thành Đã Thất Thủ!'}
              </Text>
              <Text style={{ color: '#CBD5E1', textAlign: 'center' }}>
                Tổng điểm xạ thủ: <Text style={{ color: '#FDE68A', fontWeight: '900' }}>{score} XP</Text>
              </Text>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
                <Button variant="reward" icon="refresh" onPress={restartGame}>
                  Bắn lại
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
  root: { flex: 1, backgroundColor: '#070B24' },
  setChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(245, 158, 11, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.5)',
  },
  setChipText: { color: '#FDE68A', fontSize: 11.5, fontWeight: '800', maxWidth: 110 },
  hudRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: spacing.sm },
  clueCard: { borderColor: 'rgba(34, 211, 238, 0.45)', borderWidth: 1.5, padding: spacing.md, marginBottom: spacing.sm },
  clueHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bowMini: { width: 62, height: 56 },
  clueEyebrow: { color: '#22D3EE', fontSize: 10.5, fontWeight: '900', letterSpacing: 0.5 },
  cluePrompt: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '800', marginTop: 3, lineHeight: 22 },
  skyBox: {
    minHeight: 284,
    borderRadius: radii.lg,
    backgroundColor: 'rgba(15, 23, 66, 0.72)',
    borderWidth: 1.5,
    borderColor: 'rgba(129, 140, 248, 0.32)',
    padding: spacing.sm,
    position: 'relative',
    overflow: 'hidden',
  },
  lanesRow: { flexDirection: 'row', gap: 8, flex: 1 },
  laneCol: { flex: 1, alignItems: 'center' },
  meteorOrb: {
    width: '100%',
    minHeight: 86,
    borderRadius: 16,
    borderWidth: 2,
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  meteorText: { color: '#F8FAFC', fontSize: 12, fontWeight: '800', textAlign: 'center', lineHeight: 16 },
  shatteredBurst: { height: 86, alignItems: 'center', justifyContent: 'center' },
  castleWallLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingVertical: 5,
    backgroundColor: 'rgba(239, 68, 68, 0.22)',
    borderTopWidth: 1.5,
    borderTopColor: '#EF4444',
    alignItems: 'center',
  },
  wallWarning: { color: '#FCA5A5', fontSize: 10, fontWeight: '800' },
  controlsBar: { marginTop: spacing.sm, gap: spacing.xs },
  spellInput: {
    minHeight: 44,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.45)',
    backgroundColor: '#0F172A',
    color: '#F8FAFC',
    paddingHorizontal: spacing.md,
    fontSize: 13.5,
  },
  skillsRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  skillBtn: {
    flex: 1,
    minWidth: 140,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: radii.md,
    backgroundColor: 'rgba(14, 165, 233, 0.16)',
    borderWidth: 1,
    borderColor: '#38BDF8',
    alignItems: 'center',
  },
  skillBtnText: { color: '#BAE6FD', fontSize: 12.5, fontWeight: '800' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.76)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalSheet: { width: '100%', maxWidth: 480, alignSelf: 'center', borderColor: 'rgba(129, 140, 248, 0.4)' },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
    marginBottom: 8,
    gap: 8,
  },
});
