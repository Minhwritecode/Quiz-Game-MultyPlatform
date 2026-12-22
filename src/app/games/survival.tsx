import { SwordGuard, useSwordGuard } from '@/features/forge/SwordGuard';
import { MAX_HP, takeHit } from '@/features/study/domain/combatHealth';
import { HealthBar } from '@/shared/visuals/HealthBar';
import { playable } from '@/features/study/domain/gameDeck';
import { AppIcon, type IconName } from '@/shared/AppIcon';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useI18n } from '@/core/i18n';
import type { QuestionSet } from '@/core/domain/models';
import { usePapyrusStore } from '@/core/state/usePapyrusStore';
import { radii, shadows, spacing, typography } from '@/core/theme/tokens';
import { Badge, Button, Screen, TopBar } from '@/shared/ui';
import { CharacterHero, CharacterAction } from '@/shared/CharacterHero';
import { GameEnvironment } from '@/shared/GameEnvironment';
import { RpgCombatArena3D } from '@/shared/visuals/RpgCombatArena3D';
import { sfx } from '@/core/audio/sfx';
import { SoundToggle } from '@/shared/SoundToggle';
import { useStreakStore } from '@/features/streak/state/useStreakStore';
import { useMembershipStore } from '@/features/membership/state/useMembershipStore';
import { seedQuestionSets } from '@/composition/preferences';

// ─── Color palette ────────────────────────────────────────────────────────
const INDIGO = '#4F46E5';
const GOLD = '#FBBF24';
const CYAN = '#06B6D4';
const DARK = '#0F172A';

interface Competitor {
  id: string;
  name: string;
  avatar: IconName;
  hp: number;
  score: number;
  isBot: boolean;
  status: 'alive' | 'knocked_out';
}

function createRoster(language: string): Competitor[] {
  return [
      { id: 'user', name: language === 'vi' ? 'Bạn' : 'You', avatar: 'person', hp: MAX_HP, score: 0, isBot: false, status: 'alive' },
      { id: 'bot-1', name: 'Alpha', avatar: 'shield', hp: MAX_HP, score: 0, isBot: true, status: 'alive' },
      { id: 'bot-2', name: 'Reflex', avatar: 'flash', hp: MAX_HP, score: 0, isBot: true, status: 'alive' },
      { id: 'bot-3', name: 'Rookie', avatar: 'fitness', hp: MAX_HP, score: 0, isBot: true, status: 'alive' },
  ];
}

// ─── Timer Orb ─────────────────────────────────────────────────────────────
const TimerOrb = memo(function TimerOrb({ seconds, maxSeconds = 12 }: { seconds: number; maxSeconds?: number }) {
  const ratio = seconds / maxSeconds;
  const orbColor =
    ratio > 0.5 ? GOLD :
    ratio > 0.25 ? '#F59E0B' :
    '#EF4444';

  const [pulseAnim] = useState(() => new Animated.Value(1));
  const reduceMotion = usePapyrusStore(state => state.reduceMotion);
  const isUrgent = !reduceMotion && seconds <= 3;

  useEffect(() => {
    if (!isUrgent) {
      pulseAnim.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.2, duration: 300, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 300, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => {
      loop.stop();
      pulseAnim.setValue(1);
    };
  }, [isUrgent, pulseAnim]);

  const orbSize = 20 + ratio * 20;

  return (
    <Animated.View
      style={{
        width: orbSize,
        height: orbSize,
        borderRadius: orbSize / 2,
        backgroundColor: orbColor,
        shadowColor: orbColor,
        shadowRadius: 10,
        shadowOpacity: 0.9,
        elevation: 15,
        transform: [{ scale: pulseAnim }],
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: '#fff', fontWeight: '900', fontSize: 10 }}>{seconds}</Text>
    </Animated.View>
  );
});

// ─── Main Screen ───────────────────────────────────────────────────────────
export default function SurvivalGameScreen() {
  const owner = usePapyrusStore(s => s.activeUserId);
  const { setId } = useLocalSearchParams<{ setId?: string }>();

  const storeQuestionSets = usePapyrusStore((s) => s.questionSets);
  const questionSets = useMemo(
    () => (storeQuestionSets.length > 0 ? storeQuestionSets : seedQuestionSets).map(set => ({
      ...set, questions: set.questions.filter(playable),
    })),
    [storeQuestionSets]
  );
  const [activeSetId, setActiveSetId] = useState<string | null>(setId ?? null);

  const currentSet = useMemo(() => {
    if (activeSetId) {
      const found = questionSets.find((s) => s.id === activeSetId);
      if (found) return found;
    }
    return questionSets.find((s) => s.questions.length >= 3) ?? questionSets[0] ?? null;
  }, [activeSetId, questionSets]);

  return <SurvivalSession key={owner + ':' + currentSet?.id} currentSet={currentSet}
    questionSets={questionSets} setActiveSetId={setActiveSetId} />;
}

function SurvivalSession({ currentSet, questionSets, setActiveSetId }: {
  currentSet: QuestionSet | null;
  questionSets: QuestionSet[];
  setActiveSetId: (id: string) => void;
}) {
  const guard = useSwordGuard();
  const router = useRouter();
  const isVip = useMembershipStore((state) => state.tier === 'archmage');
  const { t, language } = useI18n();
  const { width } = useWindowDimensions();
  const [showSetPicker, setShowSetPicker] = useState(false);
  const questions = currentSet?.questions ?? [];

  // Game Loop State
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [isAnswerLocked, setIsAnswerLocked] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(12);
  const [isGameOver, setIsGameOver] = useState(false);
  const [isVictory, setIsVictory] = useState(false);
  const [roundsSurvived, setRoundsSurvived] = useState(0);
  const [correctAnswersCount, setCorrectAnswersCount] = useState(0);
  const [characterAction, setCharacterAction] = useState<CharacterAction>('idle');

  // Visual state
  const reduceMotion = usePapyrusStore(state => state.reduceMotion);
  const roundLocked = useRef(false);
  const deadline = useRef(0);
  const [hit, setHit] = useState<ReturnType<typeof takeHit> | null>(null);
  const [particleTrigger, setParticleTrigger] = useState(0);
  const bossMaxHp = Math.max(1, questions.length) * 10;
  const bossHp = Math.max(0, bossMaxHp - correctAnswersCount * 10);

  // Score display animation
  const [scoreDisplayAnim] = useState(() => new Animated.Value(1));

  // Competitors Roster: User + 3 AI Challengers
  const [competitors, setCompetitors] = useState(() => createRoster(language));

  const [timerAnim] = useState(() => new Animated.Value(1));
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearScheduledTimeouts = useCallback(() => {
    timeoutsRef.current.forEach((id) => clearTimeout(id));
    timeoutsRef.current = [];
  }, []);

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timeoutsRef.current = timeoutsRef.current.filter((item) => item !== id);
      fn();
    }, ms);
    timeoutsRef.current.push(id);
    return id;
  }, []);

  useEffect(() => () => clearScheduledTimeouts(), [clearScheduledTimeouts]);

  const currentQuestion = questions[questionIndex];
  const userPlayer = competitors.find((c) => c.id === 'user');

  // Start / Restart Game
  const startNewGame = () => {
    clearScheduledTimeouts();
    setQuestionIndex(0);
    setSelectedOption(null);
    setIsAnswerLocked(false);
    setCharacterAction('idle');
    setSecondsLeft(12);
    setIsGameOver(false);
    setIsVictory(false);
    setRoundsSurvived(0);
    setCorrectAnswersCount(0);
    roundLocked.current = false;
    setHit(null);
    setCompetitors(createRoster(language));
  };

  const resolveRound = (userChoice: number | null) => {
    if (roundLocked.current || isGameOver || !currentQuestion) return;
    roundLocked.current = true;
    setIsAnswerLocked(true);

    const isUserCorrect =
      userChoice !== null &&
      currentQuestion !== undefined &&
      userChoice === currentQuestion.correctIndex;

    if (isUserCorrect) {
      sfx.playSpellCast();
      sfx.playCorrect();
      setCorrectAnswersCount((c) => c + 1);
      setCharacterAction('attack');
      setParticleTrigger(t => t + 1);
      // Animate score
      Animated.sequence([
        Animated.timing(scoreDisplayAnim, { toValue: 1.2, duration: 150, useNativeDriver: true }),
        Animated.timing(scoreDisplayAnim, { toValue: 1, duration: 200, useNativeDriver: true }),
      ]).start();
    } else {
      sfx.playWrong();
      sfx.playCrystalBreak();
      setCharacterAction('hurt');
    }

    const hitTaken = isUserCorrect ? null : guard.strike(userPlayer?.hp ?? MAX_HP);
    setHit(hitTaken);
    const nextCompetitors = competitors.map((c): Competitor => {
      if (c.hp <= 0) return c;
      const accuracy = c.id === 'bot-1' ? 0.8 : c.id === 'bot-2' ? 0.65 : 0.5;
      const correct = c.isBot ? Math.random() < accuracy : isUserCorrect;
      if (correct) {
        const points = c.isBot ? 800 + Math.floor(Math.random() * 400)
          : (1000 + secondsLeft * 50) * (isVip ? 2 : 1);
        return { ...c, score: c.score + points };
      }
      const hp = c.isBot ? takeHit(c.hp).remaining : hitTaken?.remaining ?? c.hp;
      return { ...c, hp, status: hp === 0 ? 'knocked_out' : 'alive' };
    });

    setCompetitors(nextCompetitors);

    const updatedUser = nextCompetitors.find((c) => c.id === 'user')!;
    const aliveCount = nextCompetitors.filter((c) => c.status === 'alive').length;
    const isLastRound = questionIndex >= questions.length - 1;

    setRoundsSurvived((r) => r + 1);

    scheduleTimeout(() => {
      if (updatedUser.hp <= 0) {
        setIsGameOver(true);
        setCharacterAction('hurt');
      } else if (aliveCount === 1 || isLastRound) {
        sfx.playLevelUp();
        useStreakStore.getState().recordActivity('study_quiz');
        setIsVictory(true);
        setIsGameOver(true);
        setCharacterAction('victory');
      } else {
        setSecondsLeft(12);
        setQuestionIndex((i) => i + 1);
        setSelectedOption(null);
        setIsAnswerLocked(false);
        setCharacterAction('idle');
      }
    }, 1800);
  };

  const handleOptionPress = (index: number, now: number) => {
    if (roundLocked.current || isAnswerLocked || isGameOver || !userPlayer?.hp) return;
    if (timerRef.current) clearInterval(timerRef.current);
    timerAnim.stopAnimation();
    const choice = now < deadline.current ? index : null;
    setSelectedOption(choice);
    resolveRound(choice);
  };

  const timeOut = useEffectEvent(() => resolveRound(null));

  // Round Timer & Countdown
  useEffect(() => {
    if (isGameOver || !currentQuestion || showSetPicker || isAnswerLocked) return;

    timerAnim.setValue(1);

    const barAnim = Animated.timing(timerAnim, {
      toValue: 0,
      duration: 12000,
      useNativeDriver: true,
    });
    barAnim.start();

    if (timerRef.current) clearInterval(timerRef.current);

    deadline.current = Date.now() + 12000;
    roundLocked.current = false;
    timerRef.current = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining <= 0) {
        clearInterval(timerRef.current!);
        timeOut();
      }
    }, 250);

    return () => {
      barAnim.stop();
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [questionIndex, isGameOver, currentQuestion, showSetPicker, isAnswerLocked, timerAnim]);

  const timerColor = secondsLeft <= 3 ? '#EF4444' : secondsLeft <= 6 ? '#F59E0B' : CYAN;

  const rpgCombatState =
    characterAction === 'attack'
      ? 'player_attack'
      : characterAction === 'hurt'
      ? 'enemy_attack'
      : characterAction === 'victory'
      ? 'victory'
      : 'idle';

  return (
    <GameEnvironment gameMode="survival" enable3DToggle={false} actionEffect={characterAction} pulseTrigger={particleTrigger}>
      <Screen scroll={true} transparent>
        <TopBar
          title={width < 480 ? t.survival.modeSurvival : t.survival.title}
          lightContent
          action={
            <Pressable
              onPress={() => setShowSetPicker(true)}
              style={({ pressed }) => [styles.pickerPill, { opacity: pressed ? 0.75 : 1 }]}
              accessibilityRole="button"
              accessibilityLabel="Switch question set"
            >
              <AppIcon name="folder-outline" size={15} color={CYAN} />
              <Text style={[styles.pickerPillText, { color: CYAN }]} numberOfLines={1}>
                {currentSet?.title || t.survival.selectSet}
              </Text>
              <AppIcon name="chevron-down" size={14} color={CYAN} />
            </Pressable>
          }
        />

        <SwordGuard sword={guard.sword} blocked={guard.blocked} />
        {/* Hero Stats */}
        <View style={styles.gameHeader}>
          <View style={styles.badgeRow}>
            <Badge tone="primary">
              {t.survival.round} {questionIndex + 1}/{questions.length}
            </Badge>
            <Animated.Text numberOfLines={1} style={{ color: GOLD, fontWeight: '900', flexShrink: 1,
              transform: [{ scale: reduceMotion ? 1 : scoreDisplayAnim }] }}>
              ★ {userPlayer?.score ?? 0} pts {isVip ? '×2' : ''}
            </Animated.Text>
            <SoundToggle />
          </View>

          {/* Timer Row with Orb */}
          <View style={[styles.timerContainer, { backgroundColor: 'rgba(15,23,42,0.85)', borderColor: CYAN }]}>
            <View style={styles.timerMetaRow}>
              <View style={styles.timerMetaLeft}>
                <TimerOrb seconds={secondsLeft} />
                <Text style={[typography.title, { color: timerColor, fontSize: 16 }]}>
                  {secondsLeft} {t.survival.secondsLeft}
                </Text>
              </View>
              <Text style={{ color: '#CFFAFE', fontSize: 12, flexShrink: 1 }} numberOfLines={1}>
                {language === 'vi' ? 'Sai hoặc hết giờ sẽ mất HP' : 'Miss or time out to lose HP'}
              </Text>
            </View>

            {/* Animated Countdown Bar (GPU native-driver scaleX) */}
            <View style={styles.progressBarTrack}>
              <Animated.View
                style={[
                  styles.progressBarFill,
                  {
                    backgroundColor: timerColor,
                    width: '100%',
                    transformOrigin: 'left',
                    transform: [{ scaleX: timerAnim }],
                    shadowColor: timerColor,
                    shadowRadius: 6,
                    shadowOpacity: 0.8,
                  },
                ]}
              />
            </View>
          </View>
        </View>

        <View style={styles.rosterContainer}>
          {competitors.filter(c => c.isBot).map(c => (
            <View key={c.id} style={[styles.rosterCard, c.hp === 0 && { opacity: 0.6 }]}>
              <View style={styles.rosterName}>
                <AppIcon name={c.hp ? c.avatar : 'skull'} size={13} color={c.hp ? '#87DAFF' : '#FDA4AF'} />
                <Text style={{ flexShrink: 1, color: '#E0E7FF', fontWeight: '700', fontSize: 12 }} numberOfLines={1}>
                  {c.name}
                </Text>
              </View>
              <HealthBar hp={c.hp} compact reduceMotion={reduceMotion} delay={460} />
              <Text numberOfLines={1} style={{ color: c.hp ? GOLD : '#FCA5A5', fontWeight: '800', fontSize: 11 }}>
                {c.hp ? `${c.score} pts` : t.survival.eliminated}
              </Text>
            </View>
          ))}
        </View>

        <RpgCombatArena3D
          combatState={rpgCombatState}
          triggerKey={questionIndex * 10 + (isAnswerLocked ? 1 : 0) + particleTrigger}
          playerHp={userPlayer?.hp ?? MAX_HP}
          playerMaxHp={MAX_HP}
          reduceMotion={reduceMotion}
          critical={hit?.critical}
          damageAmount={hit?.damage ?? 10}
          bossHp={bossHp}
          bossMaxHp={bossMaxHp}
          playerLabel={userPlayer?.name ?? 'Đại Pháp Sư (Bạn)'}
          bossLabel="Golem Hắc Thạch"
          arenaTheme="colosseum"
          height={232}
        />

        {/* Question Card — glass-morphism */}
        {!questions.length && <Button onPress={() => setShowSetPicker(true)}>
          {language === 'vi' ? 'Chọn bộ có câu hỏi một đáp án' : 'Choose a set with single-answer questions'}
        </Button>}
        {currentQuestion ? (
          <View style={[styles.glassCard, { borderColor: CYAN }]}>
            <Text style={[typography.heading, { color: '#E0F7FF', fontSize: 17, lineHeight: 26 }]}>
              {currentQuestion.content}
            </Text>

            <View style={styles.optionsList}>
              {currentQuestion.options.map((option, index) => {
                const isSelected = selectedOption === index;
                const isCorrect = isAnswerLocked && index === currentQuestion.correctIndex;
                const isWrong = isAnswerLocked && isSelected && index !== currentQuestion.correctIndex;

                let btnVariant: 'primary' | 'secondary' | 'success' | 'danger' = 'secondary';
                if (isCorrect) btnVariant = 'success';
                else if (isWrong) btnVariant = 'danger';
                else if (isSelected) btnVariant = 'primary';

                return (
                  <Button
                    key={index}
                    variant={btnVariant}
                    fullWidth
                    disabled={isAnswerLocked || (userPlayer?.hp ?? 0) <= 0}
                    onPress={() => handleOptionPress(index, Date.now())}
                  >
                    {String.fromCharCode(65 + index)}. {option}
                  </Button>
                );
              })}
            </View>

            {isAnswerLocked && currentQuestion.explanation && (
              <View style={[styles.explanationBox, { backgroundColor: 'rgba(6,182,212,0.1)', borderColor: CYAN }]}>
                <AppIcon name="information-circle" size={18} color={CYAN} />
                <Text style={[typography.caption, { color: '#BAE6FD', flex: 1, lineHeight: 18 }]}>
                  {currentQuestion.explanation}
                </Text>
              </View>
            )}
          </View>
        ) : (
          <View style={[styles.glassCard, { alignItems: 'center', paddingVertical: spacing.xl }]}>
            <AppIcon name="alert-circle" size={44} color={GOLD} />
            <Text style={[typography.title, { color: '#E0E7FF', marginTop: spacing.md }]}>
              Chưa có câu hỏi nào trong bộ này
            </Text>
          </View>
        )}

        {/* Set Picker Modal */}
        <Modal visible={showSetPicker} animationType="slide" transparent={true}>
          <View style={styles.modalOverlay}>
            <View style={[styles.modalContent, { backgroundColor: DARK, borderColor: CYAN, borderWidth: 1 }]}>
              <View style={styles.modalHeader}>
                <Text style={[typography.title, { color: '#E0F7FF' }]}>{t.survival.selectSet}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Đóng" onPress={() => { setSecondsLeft(12); setShowSetPicker(false); }} style={styles.closeBtn}>
                  <AppIcon name="close" size={24} color="#E0F7FF" />
                </Pressable>
              </View>

              <ScrollView style={{ maxHeight: 360 }}>
                {questionSets.map((s) => (
                  <Pressable
                    key={s.id}
                    onPress={() => {
                      setSecondsLeft(12);
                      setActiveSetId(s.id);
                      setShowSetPicker(false);
                    }}
                    style={({ pressed }) => [
                      styles.setOptionRow,
                      {
                        backgroundColor: s.id === currentSet?.id ? 'rgba(79,70,229,0.3)' : 'transparent',
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}
                  >
                    <AppIcon name="book" size={20} color={CYAN} />
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.title, { fontSize: 15, color: '#E0F7FF' }]}>
                        {s.title}
                      </Text>
                      <Text style={[typography.caption, { color: 'rgba(255,255,255,0.5)' }]}>
                        {s.questions.length} câu hỏi · {s.subject || 'Chưa phân loại'}
                      </Text>
                    </View>
                    {s.id === currentSet?.id && (
                      <AppIcon name="checkmark-circle" size={22} color={CYAN} />
                    )}
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          </View>
        </Modal>

        {/* Knockout / Victory Dialog */}
        <Modal visible={isGameOver} animationType="fade" transparent={true}>
          <View style={styles.modalOverlay}>
            <View style={[styles.victoryModal, { backgroundColor: DARK, borderColor: isVictory ? GOLD : '#EF4444', borderWidth: 2 }]}>
              <View style={{ alignItems: 'center', marginBottom: spacing.xs }}>
                <CharacterHero
                  action={isVictory ? 'victory' : 'hurt'}
                  size="md"
                />
              </View>

              {isVictory && (
                <Text style={{ fontSize: 32, textAlign: 'center' }}>🏆</Text>
              )}

              <Text
                style={[
                  typography.display,
                  {
                    color: isVictory ? GOLD : '#EF4444',
                    textAlign: 'center',
                    fontSize: 24,
                    textShadowColor: isVictory ? GOLD : '#EF4444',
                    textShadowRadius: 10,
                  },
                ]}
              >
                {isVictory ? t.survival.survivalChampion : t.survival.knockoutTitle}
              </Text>
              <Text style={[typography.body, { color: 'rgba(255,255,255,0.65)', textAlign: 'center', marginTop: 6 }]}>
                {isVictory ? t.survival.championSub : t.survival.knockoutSub}
              </Text>

              {/* Scoreboard Card */}
              <View style={[styles.victoryCard, { backgroundColor: 'rgba(255,255,255,0.05)', borderColor: 'rgba(255,255,255,0.1)' }]}>
                <View style={styles.statRowItem}>
                  <Text style={[typography.body, { color: 'rgba(255,255,255,0.6)' }]}>{t.survival.survivedRounds}</Text>
                  <Text style={[typography.title, { color: '#E0E7FF' }]}>
                    {roundsSurvived} / {questions.length}
                  </Text>
                </View>
                <View style={styles.statRowItem}>
                  <Text style={[typography.body, { color: 'rgba(255,255,255,0.6)' }]}>Số câu chính xác</Text>
                  <Text style={[typography.title, { color: '#4ADE80' }]}>
                    {correctAnswersCount}
                  </Text>
                </View>
                <View style={styles.statRowItem}>
                  <Text style={[typography.body, { color: 'rgba(255,255,255,0.6)' }]}>{t.survival.livesLabel}</Text>
                  <View style={{ width: 100 }}><HealthBar hp={userPlayer?.hp ?? 0} /></View>
                </View>
                <View style={[styles.statRowItem, { borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.1)', paddingTop: 10 }]}>
                  <Text style={[typography.title, { color: INDIGO }]}>
                    {isVip ? 'Điểm sinh tồn (XP 👑 ×2 VIP)' : 'Điểm sinh tồn (XP)'}
                  </Text>
                  <Text style={[typography.display, { color: GOLD, fontSize: 24 }]}>
                    +{(roundsSurvived * 40 + (isVictory ? 200 : 0)) * (isVip ? 2 : 1)} XP
                  </Text>
                </View>
              </View>

              {/* Actions */}
              <View style={{ width: '100%', marginTop: 8 }}>
                <Button variant="reward" fullWidth icon="refresh" onPress={startNewGame}>
                  {t.survival.playAgain}
                </Button>
                <View style={{ height: 10 }} />
                <Button
                  variant="secondary"
                  fullWidth
                  icon="folder-open"
                  onPress={() => {
                    startNewGame();
                    setShowSetPicker(true);
                  }}
                >
                  {t.survival.selectSet}
                </Button>
                <View style={{ height: 10 }} />
                <Button
                  variant="ghost"
                  fullWidth
                  icon="home-outline"
                  onPress={() => router.replace('/')}
                >
                  {t.survival.backHome}
                </Button>
              </View>
            </View>
          </View>
        </Modal>
      </Screen>
    </GameEnvironment>
  );
}

const styles = StyleSheet.create({
  pickerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(6, 182, 212, 0.15)',
    maxWidth: 135,
  },
  pickerPillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  gameHeader: {
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
  },
  badgeRow: {
    flexWrap: 'wrap',
    gap: 6,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  timerContainer: {
    borderRadius: radii.md,
    borderWidth: 1.5,
    padding: 12,
  },
  timerMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  timerMetaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  progressBarTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(150, 150, 150, 0.15)',
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 4,
  },
  rosterContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: spacing.md,
  },
  rosterCard: {
    flex: 1,
    minWidth: 76,
    gap: 5,
    padding: 7,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: '#39446C',
    backgroundColor: '#161E3B',
  },
  rosterName: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  glassCard: {
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    borderRadius: radii.lg,
    borderWidth: 1.5,
    padding: spacing.lg,
    marginBottom: spacing.xxl,
  },
  optionsList: {
    gap: 10,
    marginTop: spacing.lg,
  },
  explanationBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: radii.sm,
    marginTop: spacing.md,
    borderWidth: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    width: '100%',
    maxWidth: 440,
    borderRadius: radii.lg,
    padding: 20,
    maxHeight: '80%',
    ...shadows.card,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  closeBtn: {
    padding: 4,
  },
  setOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radii.md,
    marginBottom: 6,
  },
  victoryModal: {
    width: '100%',
    maxWidth: 420,
    borderRadius: radii.lg,
    padding: 24,
    alignItems: 'center',
    ...shadows.card,
  },
  victoryCard: {
    width: '100%',
    borderRadius: radii.md,
    borderWidth: 1,
    padding: 14,
    marginVertical: 14,
    gap: 10,
  },
  statRowItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
