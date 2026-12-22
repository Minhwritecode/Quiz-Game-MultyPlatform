import { type ComponentRef, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Animated, AppState, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import { useArmory } from '@/features/forge/useArmory';
import { useAuthStore } from '@/core/state/useAuthStore';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { seedQuestionSets } from '@/composition/preferences';
import { sfx } from '@/core/audio/sfx';
import { useI18n } from '@/core/i18n';
import { usePapyrusStore } from '@/core/state/usePapyrusStore';
import { useStreakStore } from '@/features/streak/state/useStreakStore';
import { cursorAt, drawThree, forgeQuestions, forgeStep, grade, initialForge, qualities, windowSize } from '@/features/forge/forge';
import { ForgeStage } from '@/features/forge/ForgeStage';
import motion from '@/features/forge/motion.json';
import { AppIcon } from '@/shared/AppIcon';
import type { Question } from '@/core/domain/models';

type Deck = { id: string; title: string; questions: Question[] };
const gold = '#FFBC62';
const aqua = '#80E7DB';
const ink = '#FFF5E4';

function Meter({ span, paused, strike }: { span: number; paused: boolean; strike: (position: number) => void }) {
  const { language } = useI18n();
  const [x] = useState(() => new Animated.Value(0));
  const [width, setWidth] = useState(0);
  const shown = useRef(0);
  useEffect(() => {
    if (!width || paused) return;
    let id = 0;
    const start = performance.now();
    const tick = () => {
      shown.current = cursorAt(performance.now() - start);
      x.setValue((width - 6) * shown.current);
      id = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(id);
  }, [paused, width, x]);
  return <>
    <View style={styles.track} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      <View style={[styles.target, { width: Math.max(0, width - 6) * span }]} />
      <Animated.View style={[styles.cursor, { transform: [{ translateX: x }] }]} />
    </View>
    <Action label={language === 'vi' ? 'Gõ búa' : 'Strike'} onPress={() => strike(shown.current)} />
  </>;
}

function Action({ label, onPress, cold }: { label: string; onPress: () => void; cold?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => [styles.action, cold && { backgroundColor: aqua, borderColor: '#368A97' }, pressed && styles.pressed]}>
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

function Session({ deck, select, replay, hidden }: { deck: Deck; hidden: boolean; select: () => void; replay: () => void }) {
  const { language } = useI18n();
  const vi = language === 'vi';
  const reduced = usePapyrusStore(s => s.reduceMotion);
  const router = useRouter();
  const armory = useArmory();
  const [weaponId] = useState(() => randomUUID());
  const stored = armory.swords.some(item => item.id === weaponId);
  const [questions] = useState(() => drawThree(deck.questions));
  const [game, dispatch] = useReducer(forgeStep, initialForge);
  const { marks, phase, streak, wrong } = game;
  const [active, setActive] = useState(true);
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  useEffect(() => {
    const listener = AppState.addEventListener('change', status => setActive(status === 'active'));
    return () => listener.remove();
  }, []);
  const paused = hidden || !active || !focused;
  const { width, fontScale } = useWindowDimensions();
  const q = questions[Math.min(marks.length, 2)]!;
  const maxChars = Math.max(5, Math.floor((Math.min(width, 596) - 185) / (18 * fontScale)));
  const longAnswers = q.options.some(opt => opt.length > maxChars);
  const quality = qualities[grade(game)]!;
  const step = phase === 'heat' ? 0 : phase === 'aim' || phase === 'strike' ? 1 : 2;
  const hit = marks[marks.length - 1];
  const recorded = useRef(false);
  const completed = useRef<number | null>(null);
  const save = armory.save;
  const saveSword = useCallback(() => {
    completed.current ??= Date.now();
    void save({ id: weaponId, forged_at: completed.current, marks });
  }, [save, weaponId, marks]);

  useEffect(() => {
    if (phase === 'strike') {
      const sound = setTimeout(() => sfx.playForgeStrike(Boolean(hit)), motion.contactFrame * 1000 / motion.fps);
      const settle = setTimeout(() => dispatch({ type: 'settle' }), 1140);
      return () => { clearTimeout(sound); clearTimeout(settle); };
    }
    if (phase === 'cooling') {
      const splash = setTimeout(() => sfx.playQuench(), 410);
      const finish = setTimeout(() => dispatch({ type: 'finish' }), 1480);
      return () => { clearTimeout(splash); clearTimeout(finish); };
    }
    if (phase === 'done' && !recorded.current) {
      recorded.current = true;
      saveSword();
      sfx.playLevelUp();
      useStreakStore.getState().recordActivity('study_quiz');
    }
  }, [phase, hit, saveSword]);

  const strike = (cursor: number) => dispatch({ type: 'hammer', cursor, reduced });
  return <>
    <Pressable onPress={select} accessibilityRole="button" style={styles.deck}>
      <AppIcon name="bookmarks" size={16} color={gold} />
      <Text numberOfLines={1} style={styles.deckName}>{deck.title}</Text>
      <Text style={styles.link}>{vi ? 'Đổi bộ đề' : 'Change set'}</Text>
    </Pressable>
    <View style={styles.card}>
      <View style={styles.steps}>
        {(vi ? ['Nung', 'Rèn', 'Tôi kiếm'] : ['Heat', 'Hammer', 'Quench']).map((s, i) => (
          <View key={s} style={[styles.step, step === i && styles.active]}>
            <Text numberOfLines={1} style={[styles.small, { color: step === i ? gold : step > i ? aqua : '#A69AAF' }]}>
              {step > i ? '✓' : '0' + (i + 1)}  {s}
            </Text>
          </View>
        ))}
      </View>
      <ForgeStage game={game} reduced={reduced} paused={paused} />
      <View style={styles.status}>
        <Text style={styles.small}>{vi ? 'Kiếm Bình Minh' : 'Dawnblade'}</Text>
        <View style={styles.diamonds}>
          {[0, 1, 2].map(i => <View key={i} style={[styles.diamond, marks[i] !== undefined && {
            borderColor: marks[i] ? aqua : '#D19269', backgroundColor: marks[i] ? aqua : '#815B4F',
          }]} />)}
        </View>
        <Text style={styles.small}>{marks.length}/3</Text>
      </View>
      <View style={styles.panel}>
        {phase === 'heat' && <>
          <Text style={styles.eyebrow}>{vi ? 'Câu' : 'Question'} {marks.length + 1}/3  ·  {vi ? 'Trả lời đúng để nung thép' : 'Answer to heat the steel'}</Text>
          <Text style={styles.question}>{q.content}</Text>
          {!!q.codeSnippet && <Text selectable style={styles.code}>{q.codeSnippet}</Text>}
          <View style={styles.options}>
            {q.options.map((opt, i) => {
              const missed = wrong.includes(i);
              return <Pressable accessibilityRole="button" disabled={missed} key={i}
                onPress={() => {
                  if (q.correctIndex === i) sfx.playCorrect();
                  else sfx.playWrong();
                  dispatch({ type: 'answer', option: i, question: q });
                }}
                style={({ pressed }) => [styles.option, longAnswers && { flexBasis: '100%' }, missed && styles.miss, pressed && styles.pressed]}>
                <Text style={[styles.letter, missed && { color: '#FF937D' }]}>{missed ? '×' : String.fromCharCode(65 + i)}</Text>
                <Text style={styles.choice}>{opt}</Text>
              </Pressable>;
            })}
          </View>
          {wrong.length > 0 && <Text accessibilityLiveRegion="polite" style={styles.hint}>
            {vi ? 'Chưa đúng. Thử lại nhé, các dấu ấn đã rèn vẫn được giữ.' : 'Try again. Your forged marks are safe.'}
          </Text>}
        </>}
        {phase === 'aim' && <>
          <Text style={styles.eyebrow}>{vi ? 'Thép đã nóng' : 'Steel heated'}  ·  {vi ? 'Chuỗi đúng' : 'Streak'} {streak}</Text>
          <Text style={styles.question}>{reduced
            ? (vi ? 'Gõ búa để khắc dấu ấn' : 'Strike to carve the mark')
            : (vi ? 'Gõ khi vạch vào vùng xanh' : 'Strike inside the teal zone')}</Text>
          {reduced
            ? <Action label={vi ? 'Gõ búa' : 'Strike'} onPress={() => strike(.5)} />
            : <Meter span={windowSize(game)} paused={paused} strike={strike} />}
          <Text style={styles.hint}>{vi ? 'Đáp án' : 'Answer'} · {q.options[q.correctIndex]}</Text>
          {!!q.explanation && <Text style={styles.hint}>{q.explanation}</Text>}
        </>}
        {phase === 'strike' && <Text accessibilityLiveRegion="polite" style={styles.question}>
          {hit ? (vi ? 'Dấu ấn đã phát sáng!' : 'The mark shines!') : (vi ? 'Đã khắc một dấu ấn thường' : 'Plain mark engraved')}
        </Text>}
        {phase === 'quench' && <>
          <Text style={styles.eyebrow}>{vi ? 'Đã khắc đủ ba dấu ấn' : 'All three marks forged'}</Text>
          <Text style={styles.question}>{vi ? 'Tôi lưỡi kiếm trong nước lạnh' : 'Cool the blade in water'}</Text>
          <Action cold label={vi ? 'Nhúng kiếm' : 'Quench blade'} onPress={() => dispatch({ type: 'dip' })} />
        </>}
        {phase === 'cooling' && <Text style={styles.question}>{vi ? 'Đang tôi kiếm…' : 'Quenching…'}</Text>}
        {phase === 'done' && <>
          <Text style={styles.eyebrow}>{grade(game)}/3 {vi ? 'dấu ấn phát sáng' : 'glowing marks'}</Text>
          <Text accessibilityLiveRegion="polite" style={[styles.question, { color: quality.color, fontSize: 24, lineHeight: 31 }]}>
            {vi ? quality.vi : quality.en}
          </Text>
          <Text style={styles.hint} accessibilityLiveRegion="polite">
            {armory.saveFailed ? (vi ? 'Chưa lưu được kiếm trên thiết bị.' : 'Could not save the sword on this device.')
              : !stored || armory.saving ? (vi ? 'Đang lưu…' : 'Saving…')
              : armory.owner === 'guest' ? (vi ? 'Đã lưu vào kho khách trên thiết bị này.' : 'Saved to this device’s guest armory.')
              : armory.pending.includes(weaponId) ? (vi ? 'Đã lưu trên máy · Chờ đồng bộ' : 'Saved locally · Sync pending')
              : (vi ? 'Đã lưu vào kho của bạn.' : 'Saved to your armory.')}
          </Text>
          {armory.saveFailed && <Action cold label={vi ? 'Lưu lại' : 'Retry save'} onPress={saveSword} />}
          {stored && <Action cold label={vi ? 'Xem kiếm trong kho' : 'Inspect in armory'}
            onPress={() => router.push({ pathname: '/games/armory', params: { id: weaponId } })} />}
          <Action label={vi ? 'Rèn thanh kiếm mới' : 'Forge again'} onPress={replay} />
        </>}
      </View>
    </View>
    <View style={styles.ranks}>
      {qualities.map((rank, i) => (
        <Text key={rank.en} style={[styles.rank, { color: rank.color }, phase === 'done' && grade(game) !== i && { opacity: .55 }]}>
          {i} ◆ {vi ? rank.vi : rank.en}
        </Text>
      ))}
    </View>
    <Text style={styles.note}>{reduced
      ? (vi ? 'Giảm chuyển động đang bật. Mỗi câu đúng ngay lần đầu thắp sáng một dấu ấn.' : 'Reduced motion is on. Each first-try answer lights one mark.')
      : (vi ? 'Mỗi nhát chuẩn thắp sáng một dấu ấn. Trả lời đúng liên tiếp giúp mở rộng vùng xanh.' : 'Each timed strike lights a mark. Consecutive correct answers widen the target.')}</Text>
  </>;
}

export default function ForgeScreen() {
  const { language } = useI18n();
  const vi = language === 'vi';
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { setId } = useLocalSearchParams<{ setId?: string }>();
  const owner = useAuthStore(s => s.user?.id ?? 'guest');
  const sets = usePapyrusStore(s => s.questionSets);
  const decks = useMemo(() => {
    const list = sets.map(s => ({ ...s, questions: forgeQuestions(s.questions) })).filter(s => s.questions.length >= 3);
    return list.length ? list : seedQuestionSets.map(s => ({ ...s, questions: forgeQuestions(s.questions) })).filter(s => s.questions.length >= 3);
  }, [sets]);
  const [chosen, setChosen] = useState(setId);
  const [pick, setPick] = useState(false);
  const [run, next] = useReducer(n => n + 1, 0);
  const [muted, setMuted] = useState(sfx.isSfxMuted());
  const deck = chosen ? decks.find(d => d.id === chosen) : decks[0];
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const back = () => {
    if (pick && deck) setPick(false);
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  return (
    <ScrollView ref={scroll} style={styles.screen}
      contentContainerStyle={[styles.page, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 88 }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={vi ? 'Quay lại' : 'Back'} onPress={back} style={styles.icon}>
          <AppIcon name="arrow-back" color={ink} size={21} />
        </Pressable>
        <Text style={styles.title}>{vi ? 'Lò rèn cổ ngữ' : 'Runeforge'}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={muted ? (vi ? 'Bật âm' : 'Unmute') : (vi ? 'Tắt âm' : 'Mute')}
          onPress={() => { sfx.setSfxMuted(!muted); setMuted(!muted); }} style={styles.icon}>
          <AppIcon name={muted ? 'volume-mute-outline' : 'volume-high-outline'} color={gold} size={20} />
        </Pressable>
      </View>
      <Pressable accessibilityRole="button" onPress={() => router.push('/games/armory')} style={styles.armory}>
        <AppIcon name="sword" size={18} color={gold} />
        <Text style={[styles.link, { flex: 1 }]}>{vi ? 'Kho vũ khí' : 'Armory'}</Text>
        <AppIcon name="chevron-forward" size={17} color={gold} />
      </Pressable>
      {deck && <View style={pick ? { display: 'none' } : undefined}>
        <Session key={owner + ':' + deck.id + '-' + run} deck={deck} hidden={pick} select={() => setPick(true)}
          replay={() => { next(); scroll.current?.scrollTo({ y: 0, animated: false }); }} />
      </View>}
      {(pick || !deck) && <View style={styles.panel}>
        <Text style={styles.question}>{vi ? 'Chọn bộ đề để rèn' : 'Choose a study set'}</Text>
        <Text style={styles.hint}>{vi ? 'Cần ít nhất ba câu trắc nghiệm hoặc đúng sai khác nhau. Chọn bộ đề sẽ bắt đầu lượt mới.' : 'Use at least three distinct single-answer questions. Selecting a set starts a new run.'}</Text>
        {decks.map(item => <Pressable accessibilityRole="button" key={item.id} style={styles.deck}
          onPress={() => { setChosen(item.id); next(); setPick(false); scroll.current?.scrollTo({ y: 0, animated: false }); }}>
          <Text style={styles.deckName}>{item.title}</Text><Text style={styles.link}>{item.questions.length} ›</Text>
        </Pressable>)}
        {!decks.length && <Action label={vi ? 'Thư viện' : 'Library'} onPress={() => router.push('/sets')} />}
      </View>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  armory: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 14, gap: 9,
    backgroundColor: '#2C2230', borderWidth: 1, borderColor: '#584039', borderRadius: 13, marginTop: 10 },
  screen: { flex: 1, backgroundColor: '#100F1A' },
  page: { width: '100%', maxWidth: 596, alignSelf: 'center', paddingHorizontal: 14 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  icon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#242131' },
  title: { color: ink, fontSize: 23, fontWeight: '900', flexShrink: 1, letterSpacing: -.65 },
  deck: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 6, paddingVertical: 14, minHeight: 48 },
  deckName: { color: '#D7CEDC', fontWeight: '600', flex: 1, fontSize: 14 },
  link: { color: gold, fontSize: 13, fontWeight: '700', flexShrink: 1 },
  card: { backgroundColor: '#211E30', borderRadius: 22, borderColor: '#614750', borderWidth: 1, overflow: 'hidden' },
  steps: { flexDirection: 'row', backgroundColor: '#1C1928' },
  step: { flex: 1, alignItems: 'center', paddingVertical: 13, borderBottomWidth: 2, borderColor: 'transparent' },
  active: { backgroundColor: '#362632', borderColor: gold },
  small: { flexShrink: 1, color: '#FBE4CC', fontSize: 12, fontWeight: '800' },
  status: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 10, paddingVertical: 10, backgroundColor: '#151421' },
  diamonds: { flexDirection: 'row', flex: 1, gap: 10, justifyContent: 'flex-end', marginRight: 3 },
  diamond: { width: 11, height: 11, transform: [{ rotate: '45deg' }], borderColor: '#9487A4', borderWidth: 1.5, borderRadius: 2 },
  panel: { padding: 17, gap: 12 },
  eyebrow: { color: gold, fontWeight: '800', fontSize: 12, letterSpacing: .6, textTransform: 'uppercase', flexShrink: 1 },
  question: { color: ink, fontSize: 19, lineHeight: 26, fontWeight: '800', flexShrink: 1 },
  code: { backgroundColor: '#14121D', borderRadius: 9, color: aqua, padding: 10, flexShrink: 1 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  option: { flexDirection: 'row', alignItems: 'center', flexGrow: 1, flexBasis: '46%', minWidth: 100, gap: 9, borderWidth: 1,
    borderRadius: 14, padding: 12, minHeight: 54, borderColor: '#574C69', backgroundColor: '#342E46' },
  choice: { fontSize: 15, lineHeight: 21, color: ink, fontWeight: '600', flex: 1, minWidth: 0 },
  letter: { color: gold, fontSize: 15, fontWeight: '900' },
  miss: { backgroundColor: '#462A35', borderColor: '#DC827D', opacity: .76 },
  track: { backgroundColor: '#100E1D', borderRadius: 7, height: 24, marginVertical: 12, justifyContent: 'center', alignItems: 'center' },
  target: { backgroundColor: '#36B8A6', borderRadius: 5, height: 23, borderWidth: 1, borderColor: aqua },
  cursor: { backgroundColor: '#FFF7D6', height: 36, width: 6, borderRadius: 4, position: 'absolute', left: 0 },
  action: { borderRadius: 14, padding: 15, alignItems: 'center', borderBottomWidth: 4, backgroundColor: gold, borderColor: '#B25C29' },
  actionText: { color: '#2D1822', fontSize: 17, fontWeight: '900', flexShrink: 1 },
  pressed: { opacity: .8, transform: [{ translateY: 2 }] },
  hint: { color: '#DCCFE2', fontSize: 14, lineHeight: 20, flexShrink: 1 },
  ranks: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center', marginTop: 19 },
  rank: { fontWeight: '800', fontSize: 12, flexShrink: 1 },
  note: { color: '#B3AABE', textAlign: 'center', fontSize: 13, lineHeight: 19, marginTop: 12, paddingHorizontal: 8 },
});
