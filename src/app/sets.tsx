import { AppIcon } from '@/shared/AppIcon';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Modal, Platform, Pressable, Share, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { BookSpine } from '@/shared/visuals/NotebookArt';
import { Badge, Button, Card, EmptyState, OnlineStatusDot, Screen, usePalette } from '@/shared/ui';
import { radii, spacing, typography } from '@/core/theme/tokens';
import { useAuthStore } from '@/core/state/useAuthStore';
import { usePapyrusStore } from '@/core/state/usePapyrusStore';
import { useI18n } from '@/core/i18n';
import { dependencies } from '@/composition/dependencies';
import { saveQuestionSet } from '@/features/question-sets/domain/saveQuestionSet';
import {
  exportQuestionSetToCsv,
  parseQuizCsv,
  SAMPLE_QUIZ_CSV,
} from '@/features/question-sets/domain/csvTransfer';
import { cloneQuestionSet } from '@/features/study/domain/setAnalytics';
import type { QuestionSet } from '@/core/domain/models';

const SETS_PAGE_SIZE = 10;

export default function LibraryScreen() {
  const router = useRouter();
  const palette = usePalette(true);
  const signedIn = useAuthStore(state => Boolean(state.user));
  const { width } = useWindowDimensions();
  const wideShelf = width >= 960;
  const { language, t } = useI18n();
  const [query, setQuery] = useState('');
  const syncMessage = usePapyrusStore((state) => state.syncMessage);
  const sets = usePapyrusStore((state) => state.questionSets);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [csvError, setCsvError] = useState('');
  const [csvBusy, setCsvBusy] = useState(false);
  const [visibleCount, setVisibleCount] = useState(SETS_PAGE_SIZE);
  const [menuSet, setMenuSet] = useState<QuestionSet | null>(null);

  const handleDuplicateSet = async (original: QuestionSet) => {
    setActionBusyId(original.id);
    setActionError('');
    try {
      const stamp = Date.now();
      const cloned = cloneQuestionSet(
        original,
        `copy-${stamp}-${Math.random().toString(36).slice(2, 6)}`,
        (idx) => `q-copy-${stamp}-${idx}`,
        language === 'vi' ? '(Bản sao)' : '(Copy)'
      );
      await saveQuestionSet(dependencies.questionSets, cloned);
      usePapyrusStore.getState().saveQuestionSet(cloned);
    } catch {
      setActionError(language === 'vi' ? 'Không thể nhân bản bộ câu hỏi lúc này.' : 'Could not duplicate this set.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleImportCsv = async () => {
    if (csvBusy) return;
    setCsvError('');
    setCsvBusy(true);
    try {
      const parsed = parseQuizCsv(csvText);
      const newSet: QuestionSet = {
        id: `csv-set-${Date.now()}`,
        title: parsed.title,
        subject: parsed.subject,
        questions: parsed.questions,
        updatedAt: new Date().toISOString(),
        syncStatus: 'pending',
      };
      await saveQuestionSet(dependencies.questionSets, newSet);
      usePapyrusStore.getState().saveQuestionSet(newSet);
      Alert.alert(
        language === 'vi' ? 'Đã nhập CSV' : 'CSV imported',
        language === 'vi'
          ? `Đã nhập ${parsed.questions.length} câu hỏi.${parsed.skippedRows ? ` Bỏ qua ${parsed.skippedRows} dòng không hợp lệ.` : ''}`
          : `Imported ${parsed.questions.length} questions.${parsed.skippedRows ? ` Skipped ${parsed.skippedRows} invalid rows.` : ''}`,
      );
      setCsvModalOpen(false);
      setCsvText('');
    } catch (err) {
      setCsvError(err instanceof Error ? err.message : 'Không thể đọc dữ liệu CSV.');
    } finally {
      setCsvBusy(false);
    }
  };

  const handleExportCsv = async (set: QuestionSet) => {
    const csv = exportQuestionSetToCsv(set);
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${set.title.replace(/[^a-z0-9-_]+/gi, '_') || 'papyrus-quiz'}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    await Share.share({ title: `${set.title}.csv`, message: csv }).catch(() => undefined);
  };

  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return sets;
    return sets.filter((item) =>
      `${item.title} ${item.subject}`.toLowerCase().includes(normalizedQuery)
    );
  }, [query, sets]);

  const visibleSets = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount]);

  const removeSet = async (id: string) => {
    setActionBusyId(id);
    setActionError('');
    try {
      await dependencies.questionSets.remove(id);
      await dependencies.study.clearProgress(id).catch(() => undefined);
      usePapyrusStore.getState().deleteQuestionSet(id);
    } catch {
      setActionError(t.home.deleteSetError);
    } finally {
      setActionBusyId(null);
    }
  };

  const confirmDelete = (id: string) => {
    const doDelete = () => void removeSet(id);
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(t.home.confirmDeleteSet)) doDelete();
      return;
    }
    Alert.alert(t.home.deleteSet, t.home.confirmDeleteSet, [
      { text: language === 'vi' ? 'Hủy' : 'Cancel', style: 'cancel' },
      { text: t.home.deleteSet, style: 'destructive', onPress: doDelete },
    ]);
  };

  return (
    <Screen notebook bottomNav maxWidth={1100}>
      <View style={[styles.header, { borderBottomColor: palette.paperMuted }]}>
        <View style={styles.headerTitles}>
          <Text accessibilityRole="header" style={[typography.display, { color: palette.ink }]}>
            {t.library.title}
          </Text>
          <Text style={[typography.caption, { color: palette.inkMuted, marginTop: 4 }]}>
            {language === 'vi' ? 'Chọn một bộ để bắt đầu ôn tập.' : 'Choose a set to start studying.'}
          </Text>
        </View>

        <View style={styles.primaryActions}>
          <View style={styles.actionFlex}>
            <Button icon="sparkles" onPress={() => router.push('/create/scan')} variant="primary" multiline fullWidth>
              {language === 'vi' ? 'Từ tài liệu' : 'From a file'}
            </Button>
          </View>
          <View style={styles.actionFlex}>
            <Button
              icon="add"
              onPress={() => router.push('/create/generate?mode=manual')}
              variant="secondary"
              multiline
              fullWidth
            >
              {language === 'vi' ? 'Tự soạn' : 'Write quiz'}
            </Button>
          </View>
        </View>

        <View style={styles.utilityRow}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setCsvError('');
              setCsvModalOpen(true);
            }}
            style={[styles.utilityChip, { backgroundColor: palette.paperRaised, borderColor: palette.paperMuted }]}
          >
            <AppIcon name="cloud-upload-outline" size={15} color={palette.indigo} />
            <Text style={[typography.caption, { color: palette.ink, fontWeight: '700' }]}>
              {language === 'vi' ? 'Nhập CSV' : 'Import CSV'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/sync')}
            style={[styles.utilityChip, { backgroundColor: palette.paperRaised, borderColor: palette.paperMuted }]}
          >
            <AppIcon name="sync-outline" size={15} color={palette.indigo} />
            <Text style={[typography.caption, { color: palette.ink, fontWeight: '700' }]}>
              {language === 'vi' ? 'Đồng bộ' : 'Sync'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/study/history')}
            style={[styles.utilityChip, { backgroundColor: palette.paperRaised, borderColor: palette.paperMuted }]}
          >
            <AppIcon name="time-outline" size={15} color={palette.indigo} />
            <Text style={[typography.caption, { color: palette.ink, fontWeight: '700' }]}>
              {t.study.historyTitle}
            </Text>
          </Pressable>
        </View>
      </View>

      {actionError ? (
        <Text accessibilityRole="alert" style={[typography.caption, { color: palette.danger, marginBottom: spacing.md }]}>
          {actionError}
        </Text>
      ) : null}

      {!!syncMessage && (
        <Text accessibilityLiveRegion="polite" style={[typography.caption, { color: palette.inkMuted, marginBottom: spacing.sm }]}>
          {syncMessage}
        </Text>
      )}

      {/* Search Input */}
      <View style={[styles.search, { borderColor: palette.paperMuted, backgroundColor: palette.paperRaised }]}>
        <AppIcon name="search" size={19} color={palette.inkMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t.library.searchPlaceholder}
          placeholderTextColor={palette.inkMuted}
          style={[styles.searchInput, { color: palette.ink }]}
        />
        {query.length > 0 && (
          <Pressable
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={language === 'vi' ? 'Xóa tìm kiếm' : 'Clear search'}
            onPress={() => setQuery('')}
          >
            <AppIcon name="close-circle" size={18} color={palette.inkMuted} />
          </Pressable>
        )}
      </View>

      {/* Meta Bar */}
      <View style={styles.meta}>
        <Text style={[typography.caption, { color: palette.inkMuted }]}>
          {t.library.displayMeta} {filtered.length} / {sets.length} {language === 'vi' ? 'bộ câu hỏi' : 'question sets'}
        </Text>
        <OnlineStatusDot />
      </View>

      {/* Sets List */}
      {filtered.length === 0 ? (
        <EmptyState
          icon="library-outline"
          title={query.trim() ? (language === 'vi' ? 'Không tìm thấy bộ đề' : 'No matching sets') : t.library.emptyTitle}
          message={
            query
              ? language === 'vi'
                ? `Không có kết quả nào phù hợp với từ khóa "${query}".`
                : `No question sets matched "${query}".`
              : t.library.emptyDesc
          }
        />
      ) : (
        <View style={styles.shelf}>
          {visibleSets.map((set) => {
            const openStudy = () =>
              router.push({ pathname: '/study/[setId]', params: { setId: set.id } });
            return (
              <Card key={set.id} style={[styles.setCard, { width: wideShelf ? '49%' : '100%', borderColor: palette.paperMuted }]}>
                <View style={styles.setRowTop}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={set.title}
                    onPress={openStudy}
                    style={({ pressed }) => [
                      styles.setMainTap,
                      pressed ? { opacity: 0.84 } : undefined,
                    ]}
                  >
                    <BookSpine subject={set.subject || set.title} />
                    <View style={styles.copy}>
                      <Text style={[typography.title, { color: palette.ink }]} numberOfLines={2}>
                        {set.title}
                      </Text>
                      <Text style={[typography.caption, { color: palette.inkMuted, marginTop: 2 }]} numberOfLines={1}>
                        {set.subject || t.library.uncategorized}
                      </Text>
                      <Text style={[typography.caption, { color: palette.inkMuted }]}>
                        {set.questions.length} {t.library.questionsCount}
                      </Text>
                    </View>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={language === 'vi' ? `Tùy chọn cho ${set.title}` : `Options for ${set.title}`}
                    disabled={actionBusyId === set.id}
                    hitSlop={8}
                    onPress={() => setMenuSet(set)}
                    style={[styles.moreBtn, { backgroundColor: palette.paper }]}
                  >
                    <AppIcon name="ellipsis-horizontal" size={20} color={palette.inkMuted} />
                  </Pressable>
                </View>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={language === 'vi' ? `Học ngay ${set.title}` : `Study ${set.title}`}
                  onPress={openStudy}
                  style={({ pressed }) => [
                    styles.setRowFooter,
                    { borderTopColor: palette.paperMuted, opacity: pressed ? 0.84 : 1 },
                  ]}
                >
                  <View style={styles.footerLeft}>
                    <Badge
                      tone={
                        !signedIn ? 'reward' : set.syncStatus === 'conflict'
                          ? 'danger'
                          : set.syncStatus === 'pending' || set.syncStatus === 'failed'
                          ? 'reward'
                          : 'success'
                      }
                    >
                      {!signedIn ? (language === 'vi' ? 'Trên máy' : 'Local') : set.syncStatus === 'conflict'
                        ? language === 'vi'
                          ? 'Xung đột'
                          : 'Conflict'
                        : set.syncStatus === 'failed'
                        ? language === 'vi'
                          ? 'Chờ thử lại'
                          : 'Retry pending'
                        : set.syncStatus === 'pending'
                        ? t.library.pendingSync
                        : t.library.synced}
                    </Badge>
                    <Text style={[typography.caption, { color: palette.inkMuted, fontSize: 12 }]}>
                      {new Date(set.updatedAt).toLocaleDateString(language === 'vi' ? 'vi-VN' : 'en-US')}
                    </Text>
                  </View>

                  <View style={styles.studyPill}>
                    <Text style={[typography.caption, { color: palette.indigo, fontWeight: '800' }]}>
                      {language === 'vi' ? 'Học ngay' : 'Study'}
                    </Text>
                    <AppIcon name="arrow-forward" size={14} color={palette.indigo} />
                  </View>
                </Pressable>
              </Card>
            );
          })}
        </View>
      )}

      {filtered.length > visibleCount && (
        <View style={{ marginTop: spacing.xs, marginBottom: spacing.md }}>
          <Button variant="secondary" onPress={() => setVisibleCount((c) => c + SETS_PAGE_SIZE)} fullWidth>
            {language === 'vi'
              ? `Xem thêm bộ câu hỏi (${filtered.length - visibleCount} còn lại)`
              : `Load more sets (${filtered.length - visibleCount} remaining)`}
          </Button>
        </View>
      )}

      {/* Clean Action Sheet for Set Options */}
      <Modal
        visible={Boolean(menuSet)}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuSet(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setMenuSet(null)}>
          <Pressable style={styles.sheetWrap} onPress={() => undefined}>
            {menuSet ? (
              <Card style={styles.modalCard}>
                <View style={styles.sheetHeader}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[typography.title, { color: palette.ink }]} numberOfLines={2}>
                      {menuSet.title}
                    </Text>
                    <Text style={[typography.caption, { color: palette.inkMuted, marginTop: 2 }]}>
                      {menuSet.questions.length} {t.library.questionsCount}
                    </Text>
                  </View>
                  <Pressable accessibilityLabel="Đóng" onPress={() => setMenuSet(null)} hitSlop={8} accessibilityRole="button">
                    <AppIcon name="close" size={22} color={palette.inkMuted} />
                  </Pressable>
                </View>

                <View style={styles.sheetList}>
                  {menuSet.questions.length >= 3 && (
                    <Pressable accessibilityRole="button" style={styles.sheetItem}
                      onPress={() => {
                        const id = menuSet.id;
                        setMenuSet(null);
                        router.push({ pathname: '/games/forge', params: { setId: id } });
                      }}>
                      <AppIcon name="hammer" size={20} color={palette.gold} />
                      <Text style={[typography.body, { color: palette.ink, flexShrink: 1 }]}>
                        {language === 'vi' ? 'Chơi Lò rèn cổ ngữ 3D' : 'Play Runeforge 3D'}
                      </Text>
                    </Pressable>
                  )}
                  {menuSet.questions.length >= 3 && (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          const id = menuSet.id;
                          setMenuSet(null);
                          router.push({ pathname: '/games/survival', params: { setId: id } });
                        }}
                        style={styles.sheetItem}
                      >
                        <AppIcon name="skull-outline" size={20} color={palette.danger} />
                        <Text style={[typography.body, { color: palette.ink }]}>
                          {language === 'vi' ? 'Chơi Đấu trường Sinh tồn 3D' : 'Play 3D Survival Arena'}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          const id = menuSet.id;
                          setMenuSet(null);
                          router.push({ pathname: '/games/match', params: { setId: id } });
                        }}
                        style={styles.sheetItem}
                      >
                        <AppIcon name="extension-puzzle-outline" size={20} color={palette.gold} />
                        <Text style={[typography.body, { color: palette.ink }]}>
                          {language === 'vi' ? 'Chơi Ghép thẻ Thư viện 3D' : 'Play 3D Match Pairs'}
                        </Text>
                      </Pressable>
                    </>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      const id = menuSet.id;
                      setMenuSet(null);
                      router.push({ pathname: '/create/generate', params: { mode: 'manual', setId: id } });
                    }}
                    style={styles.sheetItem}
                  >
                    <AppIcon name="create-outline" size={20} color={palette.indigo} />
                    <Text style={[typography.body, { color: palette.ink }]}>{t.home.editSet}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      const target = menuSet;
                      setMenuSet(null);
                      void handleDuplicateSet(target);
                    }}
                    style={styles.sheetItem}
                  >
                    <AppIcon name="copy-outline" size={20} color={palette.indigo} />
                    <Text style={[typography.body, { color: palette.ink }]}>
                      {language === 'vi' ? 'Nhân bản bộ câu hỏi' : 'Duplicate set'}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      const target = menuSet;
                      setMenuSet(null);
                      void handleExportCsv(target);
                    }}
                    style={styles.sheetItem}
                  >
                    <AppIcon name="download-outline" size={20} color={palette.mint} />
                    <Text style={[typography.body, { color: palette.ink }]}>
                      {language === 'vi' ? 'Xuất tệp CSV' : 'Export CSV'}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      const id = menuSet.id;
                      setMenuSet(null);
                      confirmDelete(id);
                    }}
                    style={styles.sheetItem}
                  >
                    <AppIcon name="trash-outline" size={20} color={palette.danger} />
                    <Text style={[typography.body, { color: palette.danger, fontWeight: '700' }]}>
                      {t.home.deleteSet}
                    </Text>
                  </Pressable>
                </View>
              </Card>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Bulk CSV Import Modal */}
      <Modal visible={csvModalOpen} transparent animationType="fade" onRequestClose={() => setCsvModalOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setCsvModalOpen(false)}>
          <Pressable style={styles.modalWrap} onPress={() => undefined}>
            <Card style={styles.modalCard}>
              <Text style={[typography.title, { color: palette.ink }]}>
                {language === 'vi' ? 'Nhập bộ câu hỏi hàng loạt (CSV)' : 'Bulk Import Question Set (CSV)'}
              </Text>
              <Text style={[typography.caption, { color: palette.inkMuted, marginTop: 4 }]}>
                {language === 'vi'
                  ? 'Dán nội dung CSV chuẩn (hỗ trợ mẫu 12 cột hoặc Question,A,B,C,D,Correct).'
                  : 'Paste standard CSV content (12-column format or Question,A,B,C,D,Correct).'}
              </Text>

              <Pressable
                onPress={() => {
                  setCsvText(SAMPLE_QUIZ_CSV);
                  setCsvError('');
                }}
                style={[styles.samplePill, { backgroundColor: palette.indigoTint, borderColor: palette.indigo }]}
              >
                <AppIcon name="document-text-outline" size={15} color={palette.indigo} />
                <Text style={[typography.caption, { color: palette.indigoDeep, fontWeight: '700' }]}>
                  {language === 'vi' ? 'Chèn nhanh dữ liệu CSV mẫu' : 'Insert sample CSV'}
                </Text>
              </Pressable>

              <TextInput
                value={csvText}
                onChangeText={setCsvText}
                multiline
                autoCapitalize="none"
                autoCorrect={false}
                placeholder='"Question","A","B","C","D","Correct"'
                placeholderTextColor={palette.inkMuted}
                style={[
                  styles.csvInput,
                  { color: palette.ink, borderColor: palette.paperMuted, backgroundColor: palette.paper },
                ]}
              />

              {csvError ? (
                <Text accessibilityRole="alert" style={[typography.caption, { color: palette.danger, marginBottom: spacing.sm }]}>
                  {csvError}
                </Text>
              ) : null}

              <View style={styles.modalActions}>
                <View style={{ flex: 1 }}>
                  <Button variant="ghost" onPress={() => setCsvModalOpen(false)} fullWidth>
                    {language === 'vi' ? 'Hủy' : 'Cancel'}
                  </Button>
                </View>
                <View style={{ flex: 1 }}>
                  <Button
                    variant="primary"
                    disabled={csvBusy || !csvText.trim()}
                    onPress={() => void handleImportCsv()}
                    fullWidth
                  >
                    {csvBusy
                      ? language === 'vi'
                        ? 'Đang nhập...'
                        : 'Importing...'
                      : language === 'vi'
                      ? 'Nhập vào thư viện'
                      : 'Import to library'}
                  </Button>
                </View>
              </View>
            </Card>
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'column',
    gap: spacing.md,
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
    borderBottomWidth: 1,
    paddingBottom: spacing.lg,
  },
  headerTitles: { width: '100%' },
  primaryActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  actionFlex: { flex: 1, minWidth: 174 },
  utilityRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  utilityChip: {
    minHeight:44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    borderRadius: radii.sm,
    borderWidth: 0,
  },
  search: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radii.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.md,
  },
  searchInput: { flex: 1, fontSize: 15 },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  shelf: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.md, paddingBottom: spacing.md },
  setCard: {
    padding: spacing.md,
    gap: spacing.sm,
    borderRadius: radii.sm,

  },
  setRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  setMainTap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  copy: { flex: 1, minWidth: 0 },
  moreBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  setRowFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.xs,
    minHeight: 42,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
  },
  footerLeft: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, flexShrink: 1 },
  studyPill: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 10, 36, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  modalWrap: { width: '100%', maxWidth: 520 },
  sheetWrap: { width: '100%', maxWidth: 420 },
  modalCard: { padding: spacing.lg, borderRadius: radii.lg },
  sheetHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, marginBottom: spacing.md },
  sheetList: { gap: 4 },
  sheetItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: 12,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.sm,
  },
  samplePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    marginTop: spacing.sm,
  },
  csvInput: {
    minHeight: 130,
    maxHeight: 220,
    borderWidth: 1,
    borderRadius: radii.sm,
    padding: spacing.sm,
    marginVertical: spacing.md,
    fontFamily: 'monospace',
    fontSize: 12,
    textAlignVertical: 'top',
  },
  modalActions: { flexDirection: 'row', gap: spacing.sm },
});
