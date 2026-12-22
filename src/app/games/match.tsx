import { SwordGuard, useSwordGuard } from '@/features/forge/SwordGuard';
import { MAX_HP, takeHit } from '@/features/study/domain/combatHealth';
import { elapsedSeconds, matchReward } from '@/features/study/domain/sessionClock';
import { useAuthStore } from '@/core/state/useAuthStore';
import type { QuestionSet } from '@/core/domain/models';
import { uniquePairs } from '@/features/study/domain/gameDeck';
import { AppIcon } from '@/shared/AppIcon';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useI18n } from '@/core/i18n';
import { usePapyrusStore } from '@/core/state/usePapyrusStore';
import { radii, shadows, spacing, typography } from '@/core/theme/tokens';
import { Button, Card, Screen, TopBar, usePalette } from '@/shared/ui';
import { CharacterHero, CharacterAction } from '@/shared/CharacterHero';
import { GameEnvironment } from '@/shared/GameEnvironment';
import { MagicParticles } from '@/shared/MagicParticles';
import { RpgCombatArena3D } from '@/shared/visuals/RpgCombatArena3D';
import { sfx } from '@/core/audio/sfx';
import { SoundToggle } from '@/shared/SoundToggle';
import { useStreakStore } from '@/features/streak/state/useStreakStore';
import { useMembershipStore } from '@/features/membership/state/useMembershipStore';
import { seedQuestionSets } from '@/composition/preferences';

// ─── 3D Flip Card Component ───────────────────────────────────────────────
const CYAN = '#06B6D4';
const GOLD = '#FBBF24';
const INDIGO = '#4F46E5';
const VIOLET = '#7C3AED';

const FlipCard = memo(function FlipCard({
  card,
  width: cardWidth,
  palette,
  onPressCard,
}: {
  card: MatchCard;
  width: number;
  palette: ReturnType<typeof usePalette>;
  onPressCard: (card: MatchCard) => void;
}) {
  const [flipAnim] = useState(() => new Animated.Value(0));
  const [shakeAnim] = useState(() => new Animated.Value(0));
  const [scaleAnim] = useState(() => new Animated.Value(1));
  const prevState = useRef(card.state);

  useEffect(() => {
    if (prevState.current === card.state) return;
    prevState.current = card.state;

    if (card.state === 'flipped' || card.state === 'matched') {
      Animated.spring(flipAnim, { toValue: 1, useNativeDriver: true, friction: 8, tension: 100 }).start();
    } else if (card.state === 'hidden') {
      Animated.spring(flipAnim, { toValue: 0, useNativeDriver: true, friction: 8, tension: 100 }).start();
    } else if (card.state === 'wrong') {
      // Shake animation
      Animated.sequence([
        Animated.timing(shakeAnim, { toValue: 10, duration: 60, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: -10, duration: 60, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: 8, duration: 60, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: -8, duration: 60, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: 0, duration: 60, useNativeDriver: true }),
      ]).start();
    }

    if (card.state === 'matched') {
      Animated.sequence([
        Animated.timing(scaleAnim, { toValue: 1.08, duration: 150, useNativeDriver: true }),
        Animated.timing(scaleAnim, { toValue: 0.95, duration: 100, useNativeDriver: true }),
        Animated.timing(scaleAnim, { toValue: 1.0, duration: 100, useNativeDriver: true }),
      ]).start();
    }
  }, [card.state, flipAnim, scaleAnim, shakeAnim]);

  const frontRotate = flipAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const backRotate = flipAnim.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] });

  const isMatched = card.state === 'matched';
  const isWrong = card.state === 'wrong';

  const cardH = Math.round(cardWidth * 1.3);

  const matchBg = isMatched
    ? { backgroundColor: 'rgba(16, 185, 129, 0.15)', borderColor: '#10B981', borderWidth: 2 }
    : {};
  const wrongBorder = isWrong ? { borderColor: '#EF4444', borderWidth: 2 } : {};

  return (
    <Animated.View
      style={{
        transform: [{ translateX: shakeAnim }, { scale: scaleAnim }],
        width: cardWidth,
        height: cardH,
      }}
    >
      <Pressable onPress={() => onPressCard(card)} accessibilityRole="button" style={{ flex: 1 }}>
        {/* Back face (hidden) */}
        <Animated.View
          style={[
            styles.flipFace,
            { width: cardWidth, height: cardH, backfaceVisibility: 'hidden', transform: [{ rotateY: frontRotate }] },
            { backgroundColor: 'rgba(79, 70, 229, 0.12)', borderColor: INDIGO, borderWidth: 1.5 },
            wrongBorder,
          ]}
        >
          <View style={{ alignItems: 'center', justifyContent: 'center', flex: 1, gap: 6 }}>
            {/* Rune symbol on back */}
            <Text style={{ fontSize: 28, opacity: 0.7 }}>
              {isWrong ? '💨' : '✦'}
            </Text>
            <Text style={{ fontSize: 10, color: CYAN, fontWeight: '800', letterSpacing: 2, opacity: 0.8 }}>
              {isWrong ? 'WRONG' : 'RUNE'}
            </Text>
          </View>
        </Animated.View>

        {/* Front face (content) */}
        <Animated.View
          style={[
            styles.flipFace,
            {
              position: 'absolute',
              width: cardWidth,
              height: cardH,
              backfaceVisibility: 'hidden',
              transform: [{ rotateY: backRotate }],
            },
            {
              backgroundColor: card.type === 'question'
                ? 'rgba(79, 70, 229, 0.18)'
                : 'rgba(6, 182, 212, 0.14)',
              borderColor: card.type === 'question' ? VIOLET : CYAN,
              borderWidth: 2,
            },
            matchBg,
          ]}
        >
          <View style={{ flex: 1, padding: 8, justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{
                fontSize: 10, fontWeight: '800', letterSpacing: 1,
                color: card.type === 'question' ? VIOLET : CYAN,
              }}>
                {card.type === 'question' ? '📜 Q' : '💡 A'}
              </Text>
              {isMatched && <Text style={{ fontSize: 14 }}>✅</Text>}
            </View>
            <Text style={[styles.cardText, { color: '#F8FAFC' }]} numberOfLines={4}>
              {card.text}
            </Text>
          </View>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
});

// ─── Scroll Mascot Companion ───────────────────────────────────────────────
const ScrollMascot = memo(function ScrollMascot({ action }: { action: 'idle' | 'happy' | 'sad' }) {
  const [bounceAnim] = useState(() => new Animated.Value(0));
  const [rotateAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (action === 'happy') {
      const a1 = Animated.sequence([
        Animated.timing(bounceAnim, { toValue: -18, duration: 180, useNativeDriver: true }),
        Animated.timing(bounceAnim, { toValue: 0, duration: 180, useNativeDriver: true }),
        Animated.timing(bounceAnim, { toValue: -12, duration: 140, useNativeDriver: true }),
        Animated.timing(bounceAnim, { toValue: 0, duration: 140, useNativeDriver: true }),
      ]);
      const a2 = Animated.sequence([
        Animated.timing(rotateAnim, { toValue: 1, duration: 200, useNativeDriver: true }),
        Animated.timing(rotateAnim, { toValue: -1, duration: 200, useNativeDriver: true }),
        Animated.timing(rotateAnim, { toValue: 0, duration: 150, useNativeDriver: true }),
      ]);
      a1.start();
      a2.start();
      return () => {
        a1.stop();
        a2.stop();
      };
    } else if (action === 'sad') {
      const a = Animated.sequence([
        Animated.timing(bounceAnim, { toValue: 5, duration: 200, useNativeDriver: true }),
        Animated.timing(bounceAnim, { toValue: 0, duration: 200, useNativeDriver: true }),
      ]);
      a.start();
      return () => a.stop();
    } else {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(bounceAnim, { toValue: -5, duration: 1000, useNativeDriver: true }),
          Animated.timing(bounceAnim, { toValue: 0, duration: 1000, useNativeDriver: true }),
        ])
      );
      loop.start();
      return () => loop.stop();
    }
  }, [action, bounceAnim, rotateAnim]);

  const rotate = rotateAnim.interpolate({ inputRange: [-1, 0, 1], outputRange: ['-20deg', '0deg', '20deg'] });
  const emoji = action === 'happy' ? '🎉' : action === 'sad' ? '😔' : '📜';

  return (
    <Animated.View style={{ transform: [{ translateY: bounceAnim }, { rotate }], alignItems: 'center' }}>
      <View style={styles.mascotBody}>
        <Text style={{ fontSize: 32 }}>{emoji}</Text>
      </View>
      <Text style={{ fontSize: 10, color: GOLD, fontWeight: '800', marginTop: 2, letterSpacing: 1 }}>
        {action === 'happy' ? 'MATCHED!' : action === 'sad' ? 'TRY AGAIN' : 'SCROLL'}
      </Text>
    </Animated.View>
  );
});

interface MatchCard {
  id: string;
  pairId: string;
  type: 'question' | 'answer';
  text: string;
  state: 'hidden' | 'flipped' | 'matched' | 'wrong';
}

function shuffle<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = temp;
  }
  return arr;
}

export default function MatchGameScreen() {
  const owner = usePapyrusStore(s => s.activeUserId);
  const { setId } = useLocalSearchParams<{ setId?: string }>();
  const storeQuestionSets = usePapyrusStore((s) => s.questionSets);
  const questionSets = useMemo(
    () => (storeQuestionSets.length > 0 ? storeQuestionSets : seedQuestionSets).map(set => ({
      ...set, questions: uniquePairs(set.questions),
    })),
    [storeQuestionSets]
  );
  const [activeSetId, setActiveSetId] = useState<string | null>(setId ?? null);
  const [showSetPicker, setShowSetPicker] = useState(false);

  // Fallback to first available set with at least 3 questions
  const currentSet = useMemo(() => {
    if (activeSetId) {
      const found = questionSets.find((s) => s.id === activeSetId);
      if (found) return found;
    }
    return questionSets.find((s) => s.questions.length >= 3) ?? questionSets[0] ?? null;
  }, [activeSetId, questionSets]);

  const playable = (currentSet?.questions.length ?? 0) >= 3;
  return <MatchSession key={owner + ':' + currentSet?.id + ':' + playable} owner={owner} currentSet={currentSet}
    questionSets={questionSets} setActiveSetId={setActiveSetId}
    showSetPicker={showSetPicker} setShowSetPicker={setShowSetPicker} />;
}

function makeBoard(currentSet: QuestionSet | null) {
  if (!currentSet || currentSet.questions.length < 3) return [];
  // Pick up to 6 questions for a balanced 12-card puzzle
  const questionsPool = shuffle(currentSet.questions).slice(0, 6);
  const newCards: MatchCard[] = [];

  questionsPool.forEach((q, index) => {
    const pairId = `pair-${index}`;
    const correctOption = q.options[q.correctIndex]!;

    newCards.push({
      id: `${pairId}-q`,
      pairId,
      type: 'question',
      text: q.content,
      state: 'hidden',
    });

    newCards.push({
      id: `${pairId}-a`,
      pairId,
      type: 'answer',
      text: correctOption,
      state: 'hidden',
    });
  });

  return shuffle(newCards);
}

function MatchSession({ owner, currentSet, questionSets, setActiveSetId, showSetPicker, setShowSetPicker }: {
  owner: string;
  currentSet: QuestionSet | null;
  questionSets: QuestionSet[];
  setActiveSetId: (id: string) => void;
  showSetPicker: boolean;
  setShowSetPicker: (show: boolean) => void;
}) {
  const guard = useSwordGuard();
  const guardStrike = guard.strike;
  const router = useRouter();
  const palette = usePalette();
  const { t, language } = useI18n();
  const { width } = useWindowDimensions();
  const isVip = useMembershipStore((state) => state.tier === 'archmage');

  // Game Play State
  const [cards, setCards] = useState<MatchCard[]>(() => makeBoard(currentSet));
  const [selectedCards, setSelectedCards] = useState<MatchCard[]>([]);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [matchedPairs, setMatchedPairs] = useState(0);
  const totalPairs = cards.length / 2;
  const reduceMotion = usePapyrusStore(s => s.reduceMotion);
  const [hit, setHit] = useState<ReturnType<typeof takeHit> | null>(null);
  const hp = hit?.remaining ?? MAX_HP;
  const [moves, setMoves] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [xpEarned, setXpEarned] = useState(0);
  const [isGameOver, setIsGameOver] = useState(false);
  const [characterAction, setCharacterAction] = useState<CharacterAction>('idle');
  const [mascotAction, setMascotAction] = useState<'idle' | 'happy' | 'sad'>('idle');
  const [particleTrigger, setParticleTrigger] = useState(0);

  const resolved = useRef(false);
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

  const initGame = () => {
    clearScheduledTimeouts();
    resolved.current = false;
    setCards(makeBoard(currentSet));
    setStartedAt(null);
    setXpEarned(0);
    setMatchedPairs(0);
    setMoves(0);
    setHit(null);
    setCharacterAction('idle');
    setCombo(0);
    setMaxCombo(0);
    setSeconds(0);
    setSelectedCards([]);
    setIsEvaluating(false);
    setIsGameOver(false);
  };

  useEffect(() => clearScheduledTimeouts, [clearScheduledTimeouts]);

  useEffect(() => {
    if (startedAt === null || isGameOver) return;
    const tick = () => setSeconds(elapsedSeconds(startedAt, Date.now()));
    const timer = setInterval(tick, 1000);
    const listener = AppState.addEventListener('change', status => {
      if (status === 'active') tick();
    });
    return () => {
      clearInterval(timer);
      listener.remove();
    };
  }, [startedAt, isGameOver]);

  const handleCardPress = useCallback((card: MatchCard) => {
    if (resolved.current || hp === 0 || isEvaluating || card.state === 'matched' || card.state === 'flipped') return;

    sfx.playCardFlip();

    // Start timer on first card tap
    const now = Date.now();
    if (startedAt === null) setStartedAt(now);
    const elapsed = elapsedSeconds(startedAt ?? now, now);

    const nextFlippedCard: MatchCard = { ...card, state: 'flipped' };
    const nextCards = cards.map((c) => (c.id === card.id ? nextFlippedCard : c));
    setCards(nextCards);

    const newSelected = [...selectedCards, nextFlippedCard];
    setSelectedCards(newSelected);

    if (newSelected.length === 2) {
      setIsEvaluating(true);
      setMoves((m) => m + 1);

      const [first, second] = newSelected;
      if (!first || !second) {
        setIsEvaluating(false);
        return;
      }

      if (first.pairId === second.pairId) {
        // MATCH!
        const nextCombo = combo + 1;
        setCombo(nextCombo);
        if (nextCombo > maxCombo) setMaxCombo(nextCombo);
        if (nextCombo >= 2) {
          sfx.playCombo();
        } else {
          sfx.playCorrect();
        }
        setCharacterAction('attack');
        setMascotAction('happy');
        setParticleTrigger((p) => p + 1);

        const won = matchedPairs + 1 === totalPairs;
        if (won) {
          resolved.current = true;
          setSeconds(elapsed);
          setStartedAt(null);
          const reward = matchReward(totalPairs, elapsed, Math.max(maxCombo, nextCombo), isVip);
          if (usePapyrusStore.getState().activeUserId === owner &&
              (useAuthStore.getState().user?.id ?? 'guest') === owner) {
            usePapyrusStore.getState().addBonusXp(reward);
            setXpEarned(reward);
            useStreakStore.getState().recordActivity('study_quiz');
          }
        }
        scheduleTimeout(() => {
          setCards((prev) =>
            prev.map((c) =>
              c.id === first.id || c.id === second.id ? { ...c, state: 'matched' } : c
            )
          );
          setSelectedCards([]);
          setIsEvaluating(false);

          const nextMatched = matchedPairs + 1;
          setMatchedPairs(nextMatched);

          if (won) {
            sfx.playLevelUp();
            setIsGameOver(true);
            setCharacterAction('victory');
            setMascotAction('happy');
          } else {
            setCharacterAction('idle');
            scheduleTimeout(() => setMascotAction('idle'), 800);
          }
        }, 760);
      } else {
        const strike = guardStrike(hp);
        if (!strike.remaining) {
          resolved.current = true;
          setSeconds(elapsed);
          setStartedAt(null);
        }
        setHit(strike);
        sfx.playWrong();
        setCombo(0);
        setCharacterAction('hurt');
        setMascotAction('sad');
        scheduleTimeout(() => {
          setCards((prev) =>
            prev.map((c) =>
              c.id === first.id || c.id === second.id ? { ...c, state: 'wrong' } : c
            )
          );
        }, 200);

        scheduleTimeout(() => {
          setCards((prev) =>
            prev.map((c) =>
              c.id === first.id || c.id === second.id ? { ...c, state: 'hidden' } : c
            )
          );
          setSelectedCards([]);
          setIsEvaluating(false);
          if (strike.remaining === 0) {
            setIsGameOver(true);
          } else {
            setCharacterAction('idle');
            scheduleTimeout(() => setMascotAction('idle'), 400);
          }
        }, 900);
      }
    }
  }, [guardStrike, owner, isVip, hp, cards, combo, isEvaluating, startedAt, matchedPairs, maxCombo, scheduleTimeout, selectedCards, totalPairs]);

  // Calculations for Victory
  const starsEarned = useMemo(() => {
    if (!totalPairs) return 1;
    if (moves <= totalPairs + 2) return 3;
    if (moves <= totalPairs * 2) return 2;
    return 1;
  }, [moves, totalPairs]);

  const formatTimer = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Layout calculations
  const columns = width >= 800 ? 4 : 3;
  const cardWidth = Math.min((width - 48 - (columns - 1) * 12) / columns, 240);

  const matchCombatState =
    characterAction === 'victory' ? 'victory' : characterAction === 'attack'
      ? 'player_attack'
      : characterAction === 'hurt'
      ? 'enemy_attack'
      : 'idle';

  return (
    <GameEnvironment gameMode="match" enable3DToggle={false} actionEffect={characterAction} pulseTrigger={particleTrigger}>
      <Screen scroll={true} transparent>
      <TopBar
        title={t.match.title}
        lightContent
        action={
          <Pressable
            onPress={() => setShowSetPicker(true)}
            style={({ pressed }) => [styles.pickerPill, { opacity: pressed ? 0.75 : 1 }]}
            accessibilityRole="button"
            accessibilityLabel="Switch question set"
          >
            <AppIcon name="folder-outline" size={16} color={CYAN} />
            <Text style={[styles.pickerPillText, { color: CYAN }]} numberOfLines={1}>
              {currentSet?.title || t.match.selectSet}
            </Text>
            <AppIcon name="chevron-down" size={14} color={CYAN} />
          </Pressable>
        }
      />

      <SwordGuard sword={guard.sword} blocked={guard.blocked} />
      {/* Immersive 3D Grand Library RPG Stage */}
      <RpgCombatArena3D
        combatState={matchCombatState}
        combo={combo}
        triggerKey={matchedPairs * 10 + moves + particleTrigger}
        playerHp={hp}
        reduceMotion={reduceMotion}
        critical={matchCombatState === 'enemy_attack' && hit?.critical}
        damageAmount={matchCombatState === 'enemy_attack' ? hit?.damage : 10}
        bossHp={Math.max(0, totalPairs - matchedPairs - (matchCombatState === 'player_attack' ? 1 : 0)) * 10}
        bossMaxHp={Math.max(1, totalPairs) * 10}
        playerLabel="Đại Pháp Sư (Bạn)"
        bossLabel="Thủ Thư Hắc Ám"
        arenaTheme="library"
        height={198}
      />

      {/* Library Environment Header */}
      <View style={styles.libraryHeader}>
        <View style={{ flex: 1 }}>
          <Text style={[typography.heading, { color: '#FEF3C7' }]}>🏛️ {t.match.title}</Text>
          <Text style={[typography.body, { color: 'rgba(254,243,199,0.78)', marginTop: 4 }]}>
            {t.match.subtitle}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <SoundToggle />
        </View>
      </View>

      {/* Scroll Mascot Companion + Particle burst on match */}
      <View style={{ alignItems: 'center', marginBottom: spacing.xs, position: 'relative' }}>
        <MagicParticles color={GOLD} count={8} type="butterflies" trigger={particleTrigger}
          style={{ position: 'absolute', top: -20, zIndex: 10 }} />
        <ScrollMascot action={mascotAction} />
        {combo > 1 && (
          <View style={styles.comboBadge}>
            <Text style={styles.comboText}>🔥 COMBO x{combo}!</Text>
          </View>
        )}
      </View>

      {/* Stat Bar — high contrast dark glass */}
      <View style={[styles.statRow, { backgroundColor: 'rgba(15,23,42,0.78)', borderColor: 'rgba(251,191,36,0.35)' }]}>
        <View style={styles.statItem}>
          <Text style={[typography.caption, { color: '#CBD5E1' }]}>{t.match.timer}</Text>
          <View style={styles.statValRow}>
            <AppIcon name="timer-outline" size={18} color="#818CF8" />
            <Text style={[typography.title, { color: '#F8FAFC', fontVariant: ['tabular-nums'] }]}>{formatTimer(seconds)}</Text>
          </View>
        </View>

        <View style={styles.statItemDivider} />

        <View style={styles.statItem}>
          <Text style={[typography.caption, { color: '#CBD5E1' }]}>{t.match.moves}</Text>
          <View style={styles.statValRow}>
            <AppIcon name="swap-horizontal" size={18} color={GOLD} />
            <Text style={[typography.title, { color: '#F8FAFC', fontVariant: ['tabular-nums'] }]}>{moves}</Text>
          </View>
        </View>

        <View style={styles.statItemDivider} />

        <View style={styles.statItem}>
          <Text style={[typography.caption, { color: '#CBD5E1' }]}>{t.match.combo}</Text>
          <View style={styles.statValRow}>
            <AppIcon name="flame" size={18} color={combo > 1 ? '#FB7185' : '#94A3B8'} />
            <Text
              style={[
                typography.title,
                { color: combo > 1 ? '#FB7185' : '#F8FAFC', fontVariant: ['tabular-nums'] },
              ]}
            >
              x{combo}
            </Text>
          </View>
        </View>

        <View style={styles.statItemDivider} />

        <View style={styles.statItem}>
          <Text style={[typography.caption, { color: '#CBD5E1' }]}>{t.match.pairsFound}</Text>
          <View style={styles.statValRow}>
            <AppIcon name="checkmark-done" size={18} color="#34D399" />
            <Text style={[typography.title, { color: '#34D399', fontVariant: ['tabular-nums'] }]}>
              {matchedPairs}/{totalPairs}
            </Text>
          </View>
        </View>
      </View>

      {selectedCards.length === 1 && (
        <Text accessibilityLiveRegion="polite" style={[typography.body, { color: '#F8FAFC', marginVertical: 10 }]}>
          {selectedCards[0]?.text}
        </Text>
      )}
      {/* Card Grid */}
      {(!currentSet || currentSet.questions.length < 3) ? (
        <Card color="rgba(15, 23, 42, 0.88)" style={[styles.emptySetCard, { borderColor: 'rgba(251,191,36,0.45)' }]}>
          <AppIcon name="alert-circle-outline" size={48} color={GOLD} />
          <Text style={[typography.title, { color: '#FEF3C7', marginTop: spacing.md, textAlign: 'center' }]}>
            {language === 'vi' ? 'Cần ít nhất 3 cặp câu hỏi và đáp án khác nhau.' : 'Choose a set with at least 3 distinct pairs.'}
          </Text>
          <View style={{ marginTop: spacing.lg, width: '100%', maxWidth: 300 }}>
            <Button variant="primary" fullWidth onPress={() => setShowSetPicker(true)}>
              {t.match.selectSet}
            </Button>
          </View>
        </Card>
      ) : (
        <View style={styles.gridContainer}>
          {cards.map((card) => (
            <FlipCard
              key={card.id}
              card={card}
              width={cardWidth}
              palette={palette}
              onPressCard={handleCardPress}
            />
          ))}
        </View>
      )}

      {/* Set Picker Modal */}
      <Modal visible={showSetPicker} animationType="slide" transparent={true}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: palette.paper }]}>
            <View style={styles.modalHeader}>
              <Text style={[typography.title, { color: palette.ink }]}>{t.match.selectSet}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Đóng" onPress={() => setShowSetPicker(false)} style={styles.closeBtn}>
                <AppIcon name="close" size={24} color={palette.ink} />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 360 }}>
              {questionSets.map((s) => (
                <Pressable
                  key={s.id}
                  onPress={() => {
                    setActiveSetId(s.id);
                    setShowSetPicker(false);
                  }}
                  style={({ pressed }) => [
                    styles.setOptionRow,
                    {
                      backgroundColor: s.id === currentSet?.id ? palette.indigoTint : 'transparent',
                      opacity: pressed ? 0.8 : 1,
                    },
                  ]}
                >
                  <AppIcon
                    name={s.questions.length >= 3 ? 'book' : 'alert-circle'}
                    size={22}
                    color={s.questions.length >= 3 ? palette.indigo : palette.gold}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[typography.title, { fontSize: 16, color: palette.ink }]}>
                      {s.title}
                    </Text>
                    <Text style={[typography.caption, { color: palette.inkMuted }]}>
                      {s.questions.length} {t.library.questionsCount} · {s.subject || t.library.uncategorized}
                    </Text>
                  </View>
                  {s.id === currentSet?.id && (
                    <AppIcon name="checkmark-circle" size={22} color={palette.indigo} />
                  )}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Victory Modal */}
      <Modal visible={isGameOver} animationType="fade" transparent={true}>
        <View style={styles.modalOverlay}>
          <View style={[styles.victoryModal, { backgroundColor: palette.paper }]}>
            <View style={{ alignItems: 'center', marginBottom: spacing.xs }}>
              <CharacterHero action={hp ? 'victory' : 'hurt'} size="md" />
            </View>

            <Text style={[typography.display, { color: palette.ink, textAlign: 'center', fontSize: 26 }]}>
              {hp ? t.match.victoryTitle : t.survival.knockoutTitle}
            </Text>
            <Text style={[typography.body, { color: palette.inkMuted, textAlign: 'center', marginTop: 6 }]}>
              {hp ? t.match.victorySubtitle : t.survival.knockoutSub}
            </Text>

            {/* Stars row */}
            <View style={styles.starsRow}>
              <AppIcon name={hp > 0 && starsEarned >= 1 ? 'star' : 'star-outline'} size={38} color={palette.gold} />
              <AppIcon name={hp > 0 && starsEarned >= 2 ? 'star' : 'star-outline'} size={46} color={palette.gold} style={{ marginHorizontal: 8 }} />
              <AppIcon name={hp > 0 && starsEarned >= 3 ? 'star' : 'star-outline'} size={38} color={palette.gold} />
            </View>

            {/* Scorecard */}
            <View style={[styles.victoryCard, { backgroundColor: palette.paperRaised, borderColor: palette.paperMuted }]}>
              <View style={styles.victoryRow}>
                <Text style={[typography.body, { color: palette.inkMuted }]}>{t.match.timeTaken}</Text>
                <Text style={[typography.title, { color: palette.ink }]}>{formatTimer(seconds)}</Text>
              </View>
              <View style={styles.victoryRow}>
                <Text style={[typography.body, { color: palette.inkMuted }]}>{t.match.totalMoves}</Text>
                <Text style={[typography.title, { color: palette.ink }]}>{moves}</Text>
              </View>
              <View style={styles.victoryRow}>
                <Text style={[typography.body, { color: palette.inkMuted }]}>{t.match.combo} Max</Text>
                <Text style={[typography.title, { color: palette.danger }]}>x{maxCombo}</Text>
              </View>
              <View style={[styles.victoryRow, { borderTopWidth: 1, borderColor: palette.paperMuted, paddingTop: 10 }]}>
                <Text style={[typography.title, { color: palette.indigo }]}>
                  {isVip ? `${t.match.xpEarned} (👑 ×2 VIP)` : t.match.xpEarned}
                </Text>
                <Text style={[typography.display, { color: palette.gold, fontSize: 24 }]}>+{hp ? xpEarned : 0} XP</Text>
              </View>
            </View>

            {/* Actions */}
            <View style={styles.victoryActions}>
              <Button variant="reward" fullWidth icon="refresh" onPress={initGame}>
                {t.match.playAgain}
              </Button>
              <View style={{ height: 10 }} />
              <Button
                variant="secondary"
                fullWidth
                icon="folder-open"
                onPress={() => {
                  initGame();
                  setShowSetPicker(true);
                }}
              >
                {t.match.changeSet}
              </Button>
              <View style={{ height: 10 }} />
              <Button
                variant="ghost"
                fullWidth
                icon="home-outline"
                onPress={() => router.replace('/')}
              >
                {t.match.backHome}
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
  libraryHeader: {
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  comboBadge: {
    backgroundColor: 'rgba(239, 68, 68, 0.9)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginTop: 4,
  },
  comboText: {
    color: '#FFF',
    fontWeight: '800',
    fontSize: 13,
  },
  mascotBody: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(251, 191, 36, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  flipFace: {
    borderRadius: radii.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerInfo: {
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  pickerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(99, 102, 241, 0.1)',
    maxWidth: 160,
  },
  pickerPillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: radii.md,
    borderWidth: 1,
    marginBottom: spacing.lg,
  },
  statItem: {
    alignItems: 'center',
  },
  statValRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  statItemDivider: {
    width: 1,
    height: 28,
    backgroundColor: 'rgba(150, 150, 150, 0.2)',
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    justifyContent: 'center',
    paddingBottom: spacing.xxl,
  },
  cardWrapper: {
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderBottomWidth: 4,
    padding: 10,
    justifyContent: 'center',
    alignItems: 'center',
    ...shadows.card,
  },
  cardBackContent: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBackLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginTop: 6,
  },
  cardFrontContent: {
    flex: 1,
    width: '100%',
    justifyContent: 'space-between',
  },
  cardTypeBadge: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
  },
  cardText: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
    marginVertical: 'auto',
  },
  emptySetCard: {
    alignItems: 'center',
    padding: spacing.xl,
    marginTop: spacing.xl,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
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
  trophyWrapper: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 14,
  },
  victoryCard: {
    width: '100%',
    borderRadius: radii.md,
    borderWidth: 1,
    padding: 14,
    marginVertical: 14,
    gap: 10,
  },
  victoryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  victoryActions: {
    width: '100%',
    marginTop: 8,
  },
});
