import { QuizSteps } from '@/shared/QuizSteps';
import { useI18n } from '@/core/i18n';
import { useAuthStore } from '@/core/state/useAuthStore';
import { randomUUID } from 'expo-crypto';
import { AppError, errorMessage } from '@/core/domain/failure';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { AppIcon } from '@/shared/AppIcon';
import { Badge, Button, Card, ProgressBar, Screen, TopBar, usePalette } from '@/shared/ui';
import { notebookType, radii, spacing, typography } from '@/core/theme/tokens';
import { usePapyrusStore } from '@/core/state/usePapyrusStore';
import { createSourceDocument } from '@/features/scan-ocr/domain/sourceDocument';
import { sanitizeOcrAndDocumentText } from '@/features/scan-ocr/domain/ocrCleaner';
import {
  buildReviewedSourceText,
  createScanPage,
  MAX_SCAN_PAGES,
  MAX_SOURCE_CHARS,
  removeScanPage,
  reorderScanPages,
  togglePageNeedsReview,
  togglePageSelected,
  updatePageText,
  type ScanPage,
} from '@/features/scan-ocr/domain/scanSession';
import { dependencies } from '@/composition/dependencies';
import { useMembershipStore } from '@/features/membership/state/useMembershipStore';
import { useStreakStore } from '@/features/streak/state/useStreakStore';
import { sfx } from '@/core/audio/sfx';

const { pickSourceImages, captureSourceImage, recognizeLocalImage } = dependencies.intake;

const OCR_LANGUAGES: Array<{ code: string; label: string }> = [
  { code: 'vie+eng', label: 'Việt + Anh' },
  { code: 'vie', label: 'Tiếng Việt' },
  { code: 'eng', label: 'English' },
  { code: 'jpn+eng', label: '日本語' },
  { code: 'kor+eng', label: '한국어' },
  { code: 'chi_sim+eng', label: '中文' },
  { code: 'fra+deu+spa+eng', label: 'FR / DE / ES' },
  { code: 'rus+eng', label: 'Русский' },
  { code: 'ara+eng', label: 'العربية' },
];

export default function ScanScreen() {
  const owner = useAuthStore(state => state.user?.id);
  return <ScanSession key={owner ?? 'guest'} />;
}

function ScanSession() {
  const router = useRouter();
  const signedIn = useAuthStore((state) => Boolean(state.user));
  const palette = usePalette(true);
  const vi = useI18n().language === 'vi';
  const [focused,setFocused] = useState(false);
  const [ocrLanguage, setOcrLanguage] = useState('vie+eng');
  const ocrLabel = !vi && ocrLanguage === 'vie+eng' ? 'Vietnamese + English' :
    OCR_LANGUAGES.find(item => item.code === ocrLanguage)?.label;
  const saveSourceDocument = usePapyrusStore((state) => state.saveSourceDocument);
  const [text, setText] = useState('');
  const [pages, setPages] = useState<ScanPage[]>([]);
  const [scanProgress, setScanProgress] = useState<{ current: number; total: number; ratio: number; stage: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [showOcrSettings, setShowOcrSettings] = useState(false);
  const [message, setMessage] = useState('');
  const sourceText = useMemo(() => buildReviewedSourceText(pages, text), [pages, text]);
  const tooShort = [text, ...pages.filter(p => p.selected).map(p => p.text)].join('').trim().length < 24;
  const sourceTooLong = sourceText.length > MAX_SOURCE_CHARS;

  // Rotate scanned image 90 degrees clockwise (Canvas on Web + automatic re-OCR)
  const rotatePage90 = async (page: ScanPage) => {
    if (busy || !page.uri) return;
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      Alert.alert('Xoay trang', 'Bạn có thể dùng nút Chụp lại bên cạnh để căn thẳng trang sách trên camera.');
      return;
    }
    setBusy(true);
    try {
      const rotatedUri = await new Promise<string>((resolve, reject) => {
        const img = new window.Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalHeight || img.height;
          canvas.height = img.naturalWidth || img.width;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas context unavailable'));
            return;
          }
          ctx.translate(canvas.width / 2, canvas.height / 2);
          ctx.rotate(Math.PI / 2);
          ctx.drawImage(img, -img.width / 2, -img.height / 2);
          resolve(canvas.toDataURL('image/jpeg', 0.88));
        };
        img.onerror = () => reject(new Error('Failed to load image for rotation'));
        img.src = page.uri!;
      });

      setScanProgress({ current: 1, total: 1, ratio: 0, stage: vi ? 'Đang nhận diện lại…' : 'Reading rotated page…' });
      const reOcr = (
        await recognizeLocalImage(rotatedUri, {
          language: ocrLanguage,
          onProgress: (ratio, stage) => setScanProgress({ current: 1, total: 1, ratio, stage }),
        })
      ).trim();

      const updated = pages.map((p) =>
        p.id === page.id
          ? {
              ...p,
              uri: rotatedUri,
              text: reOcr || p.text,
              needsReview: reOcr.length < 24,
              status: reOcr ? ('done' as const) : p.status,
            }
          : p
      );
      setPages(updated);
      sfx.playCorrect();
    } catch {
      Alert.alert('Không thể xoay ảnh', 'Vui lòng thử chụp lại trang này.');
    } finally {
      setScanProgress(null);
      setBusy(false);
    }
  };

  const chooseImage = async (camera = false, replacePageId?: string) => {
    if (busy) return;
    if (!useMembershipStore.getState().canScan()) {
      Alert.alert(
        'Đạt giới hạn quét hôm nay',
        'Học Giả Tập Sự được quét tối đa 3 tài liệu/ngày. Bạn có thể nâng cấp lên VIP để quét không giới hạn!'
      );
      return;
    }
    setBusy(true);
    try {
      const images = await (camera ? captureSourceImage() : pickSourceImages());
      if (images.length === 0) return;
      const remainingSlots = replacePageId ? 1 : Math.max(0, MAX_SCAN_PAGES - pages.length);
      if (!replacePageId && images.length > remainingSlots) {
        throw new AppError('validation', `Tối đa ${MAX_SCAN_PAGES} trang mỗi phiên quét (còn ${remainingSlots} chỗ trống).`);
      }

      const newlyScanned: ScanPage[] = [];
      for (let i = 0; i < images.length; i++) {
        setScanProgress({ current: i + 1, total: images.length, ratio: 0, stage: vi ? 'Đang chuẩn bị ảnh…' : 'Preparing image…' });
        const uri = images[i]!;
        const rawText = sanitizeOcrAndDocumentText(
          await recognizeLocalImage(uri, {
            language: ocrLanguage,
            onProgress: (ratio, stage) => {
              setScanProgress({ current: i + 1, total: images.length, ratio, stage });
            },
          })
        );
        newlyScanned.push(
          createScanPage({
            id: replacePageId ?? `page-${Date.now()}-${i}`,
            uri,
            title: replacePageId ? 'Trang chụp lại' : `Trang ${pages.length + i + 1}`,
            text: rawText,
            needsReview: rawText.length < 24,
            status: rawText ? 'done' : 'error',
          })
        );
      }

      const nextPages = replacePageId
        ? pages.map((p) => (p.id === replacePageId ? newlyScanned[0]! : p))
        : [...pages, ...newlyScanned];

      setPages(nextPages);
      useMembershipStore.getState().consumeScan();
      useStreakStore.getState().recordActivity('scan_ocr');
      sfx.playCorrect();
    } catch (error) {
      Alert.alert('Không đọc được ảnh', errorMessage(error, 'Vui lòng chọn hoặc chụp lại ảnh.'));
    } finally {
      setScanProgress(null);
      setBusy(false);
    }
  };

  const chooseDocument = async () => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const picked = await dependencies.intake.pickRichSourceDocument(true);
      if (!picked) return;
      if (!picked.extractedText) {
        setMessage(`Không tìm thấy văn bản trong ${picked.name}. Với bản scan, thử chọn ảnh hoặc dán đoạn cần học.`);
        return;
      }
      if (picked.kind === 'pdf') setMessage('PDF có thể thiếu trang ảnh hoặc công thức. Kiểm tra văn bản và bổ sung trang thiếu bằng OCR.');
      const newPage = createScanPage({
        id: randomUUID(),
        title: picked.name,
        text: picked.extractedText,
        needsReview: false,
      });
      setPages((current) => [...current, newPage]);
      sfx.playCorrect();
    } catch (error) {
      setMessage(errorMessage(error, 'Không đọc được tệp. Hãy chọn lại tệp hoặc dán văn bản.'));
    } finally {
      setBusy(false);
    }
  };

  const continueToShape = async () => {
    if (busy || !sourceText || sourceTooLong || tooShort) return;
    setMessage('');
    setBusy(true);
    try {
      const account = useAuthStore.getState().user?.id;
      const document = createSourceDocument(randomUUID(), sourceText);
      const firstIncludedPage = pages.find((page) => page.selected && page.text.trim());
      if (firstIncludedPage) document.title = firstIncludedPage.title;
      await dependencies.sources.save(document);
      if (useAuthStore.getState().user?.id !== account) return;
      saveSourceDocument(document);
      router.push({ pathname: '/create/generate', params: { sourceId: document.id } });
    } catch (error) {
      setMessage(errorMessage(error, 'Không lưu được tài liệu. Hãy thử lại.'));
    } finally {
      setBusy(false);
    }
  };

  const reviewCount = pages.filter((p) => p.selected && p.needsReview).length;

  return (
    <Screen notebook maxWidth={640}>
      <TopBar title={vi ? 'Tạo Quiz' : 'Create a quiz'} right={<AppIcon name="book-outline" size={20} color={palette.indigo} />} />
      <QuizSteps step={1}/>
      <View style={styles.intro}>
        <Text accessibilityRole="header" style={[notebookType.title,{color:palette.ink}]}>
          {vi ? 'Thêm tài liệu' : 'Add study material'}
        </Text>
      </View>

      <View style={styles.sources}>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void chooseDocument()}
          style={({ pressed }) => [
            styles.fileButton,
            { backgroundColor: pressed ? palette.paperRaised : palette.indigoTint, borderColor: palette.indigoBorder },
          ]}
        >
          <AppIcon name="document-outline" size={23} color={palette.indigo} />
          <View style={styles.sourceCopy}>
            <Text style={[typography.title, { color: palette.ink }]}>{vi ? 'Chọn tệp' : 'Choose a file'}</Text>
            <Text style={[typography.caption, { color: palette.inkMuted }]}>PDF, DOCX, MD, TXT · 20 MB</Text>
          </View>
          <AppIcon name="add" size={20} color={palette.indigo} />
        </Pressable>
        <View style={styles.captureRow}>
          <View style={styles.captureAction}>
            <Button disabled={busy} variant="ghost" icon="camera-outline" onPress={() => void chooseImage(true)} fullWidth>
              {vi ? 'Chụp ảnh' : 'Camera'}
            </Button>
          </View>
          <View style={styles.captureAction}>
            <Button disabled={busy} variant="ghost" icon="images-outline" onPress={() => void chooseImage(false)} fullWidth>
              {vi ? 'Chọn ảnh' : 'Photos'}
            </Button>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: showOcrSettings }}
          onPress={() => setShowOcrSettings((current) => !current)}
          style={styles.ocrToggle}
        >
          <AppIcon name="options-outline" size={16} color={palette.inkMuted} />
          <Text style={[typography.caption, styles.sourceCopy, { color: palette.inkMuted }]}>
            {vi ? 'Ngôn ngữ ảnh' : 'Image language'} · {ocrLabel}
          </Text>
          <AppIcon name={showOcrSettings ? 'chevron-up' : 'chevron-down'} size={14} color={palette.inkMuted} />
        </Pressable>
        {showOcrSettings && (
          <View style={styles.langWrap}>
            {OCR_LANGUAGES.map((item) => {
              const active = ocrLanguage === item.code;
              return (
                <Pressable
                  key={item.code}
                  disabled={busy}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active }}
                  onPress={() => setOcrLanguage(item.code)}
                  style={[
                    styles.langChip,
                    {
                      backgroundColor: active ? palette.indigoTint : palette.paperRaised,
                      borderColor: active ? palette.indigoBorder : palette.paperMuted,
                    },
                  ]}
                >
                  <Text style={[typography.caption, { color: active ? palette.indigoDeep : palette.ink }]}>
                    {!vi && item.code === 'vie+eng' ? 'Vietnamese + English' : item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
        {Platform.OS === 'web' && (
          <Text style={[typography.caption, { color: palette.inkMuted }]}>
            {vi ? 'Khi đăng nhập trên web, ảnh có thể được gửi đi để nhận diện chữ.' : 'When signed in on the web, images may be sent for text recognition.'}
          </Text>
        )}
      </View>

      {scanProgress && (
        <Card style={{ marginTop: spacing.md }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <Text style={[typography.caption, { color: palette.indigo, fontWeight: '800', flex: 1 }]} numberOfLines={1}>
              {vi ? 'Ảnh' : 'Image'} {scanProgress.current}/{scanProgress.total} · {scanProgress.stage}
            </Text>
            <Text style={[typography.caption, { color: palette.indigo, fontWeight: '800', fontVariant: ['tabular-nums'] }]}>
              {Math.round(scanProgress.ratio * 100)}%
            </Text>
          </View>
          <ProgressBar progress={scanProgress.ratio} tone="primary" />
        </Card>
      )}

      {/* Multi-Page Scan Session Manager */}
      {pages.length > 0 && (
        <View style={{ marginTop: spacing.lg }}>
          <View style={styles.sessionHeader}>
            <Text style={[typography.title, { color: palette.ink }]}>
              {vi ? 'Nội dung đã nhập' : 'Imported content'}
            </Text>
            {reviewCount > 0 && <Badge tone="reward">{reviewCount} {vi ? 'mục cần rà soát' : 'to review'}</Badge>}
          </View>

          {pages.map((pg, idx) => (
            <Card
              key={pg.id}
              style={[
                styles.pageCard,
                {
                  borderColor: pg.needsReview ? '#F59E0B' : pg.selected ? palette.indigo : palette.paperMuted,
                  borderWidth: 1.5,
                  opacity: pg.selected ? 1 : 0.6,
                },
              ]}
            >
              <View style={styles.pageTopRow}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: pg.selected, disabled: busy }}
                  disabled={busy}
                  onPress={() => setPages(togglePageSelected(pages, pg.id))}
                  style={styles.pageTitle}
                >
                  <AppIcon
                    name={pg.selected ? 'checkbox' : 'square-outline'}
                    size={20}
                    color={pg.selected ? palette.indigo : palette.inkMuted}
                  />
                  <Text style={[typography.body, styles.sourceCopy, { color: palette.ink, fontWeight: '700' }]} numberOfLines={2}>
                    {idx + 1}. {pg.title}
                  </Text>
                </Pressable>

                <View style={styles.pageTools}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={vi ? 'Đưa lên' : 'Move up'}
                    disabled={busy || idx === 0}
                    onPress={() => setPages(reorderScanPages(pages, idx, idx - 1))}
                    style={[styles.miniBtn, { opacity: idx === 0 ? 0.35 : 1 }]}
                  >
                    <AppIcon name="arrow-up" size={15} color={palette.ink} />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={vi ? 'Đưa xuống' : 'Move down'}
                    disabled={busy || idx === pages.length - 1}
                    onPress={() => setPages(reorderScanPages(pages, idx, idx + 1))}
                    style={[styles.miniBtn, { opacity: idx === pages.length - 1 ? 0.35 : 1 }]}
                  >
                    <AppIcon name="arrow-down" size={15} color={palette.ink} />
                  </Pressable>
                  {pg.uri ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={vi ? 'Xoay trang 90 độ' : 'Rotate 90 degrees'}
                      disabled={busy}
                      onPress={() => void rotatePage90(pg)}
                      style={styles.miniBtn}
                    >
                      <AppIcon name="refresh-circle-outline" size={17} color={palette.indigo} />
                    </Pressable>
                  ) : null}
                  <Pressable accessibilityRole="button" accessibilityLabel={vi ? 'Chụp lại' : 'Retake'} disabled={busy} onPress={() => void chooseImage(true, pg.id)} style={styles.miniBtn}>
                    <AppIcon name="camera-reverse-outline" size={15} color={palette.indigo} />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={pg.needsReview ? 'Bỏ đánh dấu rà soát' : 'Đánh dấu cần rà soát'}
                    disabled={busy}
                    onPress={() => setPages(togglePageNeedsReview(pages, pg.id))}
                    style={[styles.miniBtn, pg.needsReview && { backgroundColor: '#FEF3C7' }]}
                  >
                    <AppIcon name="flag-outline" size={15} color={pg.needsReview ? '#D97706' : palette.inkMuted} />
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={vi ? 'Xóa mục' : 'Remove item'} disabled={busy} onPress={() => setPages(removeScanPage(pages, pg.id))} style={styles.miniBtn}>
                    <AppIcon name="trash-outline" size={15} color={palette.danger} />
                  </Pressable>
                </View>
              </View>

              <TextInput
                accessibilityLabel={`Nội dung ${pg.title}`}
                placeholder="Chưa đọc được chữ. Bạn có thể nhập lại ở đây."
                placeholderTextColor={palette.inkMuted}
                editable={!busy}
                value={pg.text}
                onChangeText={(val) => setPages(updatePageText(pages, pg.id, val))}
                multiline
                style={[styles.pageEditor, { color: palette.ink, borderColor: palette.paperMuted, backgroundColor: palette.paper }]}
              />
            </Card>
          ))}
        </View>
      )}

      <View style={styles.review}>
        <Text style={[typography.title, { color: palette.ink }]}>
          {pages.length ? (vi ? 'Văn bản bổ sung' : 'Additional notes') : (vi ? 'Dán văn bản' : 'Paste text')}
        </Text>
        <TextInput
          accessibilityLabel={vi ? (pages.length ? 'Văn bản bổ sung' : 'Văn bản tài liệu') : 'Document text'}
          value={text}
          onChangeText={setText}
          editable={!busy}
          multiline
          testID="source-text"
          textAlignVertical="top"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={!vi ? 'Paste notes or an excerpt here…' : pages.length ? 'Thêm đoạn ghi chú nếu cần…' : 'Dán ghi chú hoặc đoạn trích ở đây…'}
          placeholderTextColor={palette.inkMuted}
          style={[styles.textArea, { color: palette.ink, borderColor: focused ? palette.indigo : palette.paperMuted, backgroundColor: palette.paperRaised }]}
        />
        <Text style={[typography.caption, { color: sourceTooLong ? palette.danger : palette.inkMuted }]}>
          {!vi ? (sourceTooLong ? 'Over 30,000 characters. Shorten the text or deselect a page.' : tooShort ? 'Add at least 24 characters to continue.' : sourceText.length.toLocaleString('en-US') + ' / 30,000 characters') : sourceTooLong
            ? 'Nội dung vượt 30.000 ký tự. Hãy rút ngắn văn bản hoặc bỏ chọn một mục.'
            : tooShort ? 'Cần ít nhất 24 ký tự để tiếp tục.'
            : `${sourceText.length.toLocaleString('vi-VN')} / 30.000 ký tự`}
        </Text>
      </View>

      {message ? <Text accessibilityRole="alert" style={[typography.body, { color: palette.danger }]}>{message}</Text> : null}
      <View style={styles.footer}>
        <Button testID="source-continue" disabled={busy || !sourceText || sourceTooLong || tooShort} icon="arrow-forward" fullWidth onPress={() => void continueToShape()}>
          {busy ? (vi ? 'Đang xử lý…' : 'Working…') : vi ? 'Thiết lập Quiz' : 'Quiz settings'}
        </Button>
        <Text style={[typography.caption, { color: palette.inkMuted }]}>
          {!vi ? (signedIn ? 'Reviewed text is used to create questions and synced to your account.' : 'Review the content first. Sign in to use AI.') : signedIn
            ? 'Văn bản đã duyệt dùng để tạo câu hỏi và được đồng bộ với tài khoản.'
            : 'Bạn có thể duyệt nội dung trước. Khi muốn tạo bằng AI, hãy đăng nhập để tiếp tục với tài liệu này.'}
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { gap: spacing.xs, marginTop: spacing.xs, marginBottom: spacing.lg },
  sources: { gap: spacing.sm },
  fileButton: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderRadius: radii.md,
  },
  sourceCopy: { flex: 1, minWidth: 0 },
  captureRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  captureAction: { flex: 1, minWidth: 138 },
  ocrToggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44 },
  langWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  langChip: { paddingHorizontal: spacing.sm, minHeight: 44, justifyContent: 'center', borderRadius: radii.sm, borderWidth: 1 },
  review: { gap: spacing.xs, marginTop: spacing.lg, marginBottom: spacing.sm },
  footer: { gap: spacing.sm, marginTop: spacing.sm },
  sessionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, marginBottom: spacing.xs },
  pageCard: { padding: spacing.sm, borderRadius: radii.md, marginBottom: spacing.xs },
  pageTopRow: { gap: spacing.xs, marginBottom: spacing.xs },
  pageTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 36 },
  pageTools: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  miniBtn: { width: 44, height: 44, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  pageEditor: { borderWidth: 1, borderRadius: radii.sm, padding: 8, minHeight: 54, maxHeight: 120, fontSize: 13 },
  textArea: { minHeight: 128, borderWidth: 1, borderRadius: radii.sm, padding: spacing.md, fontSize: 15, lineHeight: 22 },
});
