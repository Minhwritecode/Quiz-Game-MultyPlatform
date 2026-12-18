import { useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppIcon } from '@/shared/AppIcon';
import { Button, Card, EmptyState, Screen, TopBar, usePalette } from '@/shared/ui';
import { radii, spacing, typography } from '@/core/theme/tokens';
import { useQuizStore } from '@/features/quiz-library/state/useQuizStore';
import { QuizCard } from '@/features/quiz-library/components/QuizCard';
import { QuestionReviewModal } from '@/features/quiz-library/components/QuestionReviewModal';
import type { QuizItem } from '@/features/quiz-library/domain/models';

export default function QuizLibraryScreen() {
  const router = useRouter();
  const palette = usePalette(true);
  const { quizzes, isLoading, loadQuizzes, deleteQuiz } = useQuizStore();
  const [search, setSearch] = useState('');
  const [reviewingQuiz, setReviewingQuiz] = useState<QuizItem | null>(null);

  useEffect(() => {
    void loadQuizzes();
  }, [loadQuizzes]);

  const filteredQuizzes = quizzes.filter((q) =>
    q.title.toLowerCase().includes(search.toLowerCase()) ||
    q.description.toLowerCase().includes(search.toLowerCase())
  );

  const handleStartLive = (quiz: QuizItem) => {
    setReviewingQuiz(null);
    const roomCode = Math.random().toString(36).substring(2, 8).toUpperCase();
    router.push({
      pathname: '/multiplayer/host/[roomCode]',
      params: { roomCode, quizId: quiz.id },
    });
  };

  return (
    <Screen notebook maxWidth={1040} scroll={false}>
      <TopBar title="Thư viện Quiz của tôi" />

      <View style={styles.container}>
        <FlatList
          data={filteredQuizzes}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={isLoading}
              onRefresh={() => void loadQuizzes()}
              tintColor={palette.indigo}
            />
          }
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <>
              {/* Action Header */}
              <View style={styles.topActions}>
                <View style={styles.actionBtn}>
                  <Button
                    icon="sparkles"
                    variant="reward"
                    onPress={() => router.push('/ai-quiz')}
                  >
                    Tạo bằng AI
                  </Button>
                </View>
                <View style={styles.actionBtn}>
                  <Button
                    icon="create-outline"
                    variant="secondary"
                    onPress={() => router.push('/quiz-editor/create')}
                  >
                    Tạo thủ công
                  </Button>
                </View>
              </View>

              {/* Search Input */}
              <View style={[styles.searchBox, { backgroundColor: palette.paperRaised, borderColor: palette.paperMuted }]}>
                <AppIcon name="search-outline" size={20} color={palette.inkMuted} />
                <TextInput
                  value={search}
                  onChangeText={setSearch}
                  placeholder="Tìm kiếm quiz theo tiêu đề hoặc mô tả..."
                  placeholderTextColor={palette.inkMuted}
                  style={[styles.searchInput, { color: palette.ink }]}
                />
                {search ? (
                  <Pressable accessibilityRole="button" accessibilityLabel="Xóa tìm kiếm" hitSlop={10} onPress={() => setSearch('')}>
                    <AppIcon name="close-circle" size={18} color={palette.inkMuted} />
                  </Pressable>
                ) : null}
              </View>
            </>
          }
          renderItem={({ item }) => (
            <QuizCard
              quiz={item}
              onDelete={deleteQuiz}
              onStartLive={handleStartLive}
              onReview={(quiz) => setReviewingQuiz(quiz)}
            />
          )}
          ListEmptyComponent={
            !isLoading ? (
              <View style={styles.emptyCard}>
                <EmptyState
                  icon="library-outline"
                  title="Chưa có quiz nào"
                  message="Bạn có thể tự tay soạn câu hỏi hoặc để AI tạo tự động chỉ trong vài giây."
                />
              </View>
            ) : undefined
          }
        />
      </View>

      {/* QUESTION REVIEW MODAL FROM STUDYWARS */}
      <QuestionReviewModal
        visible={!!reviewingQuiz}
        quiz={reviewingQuiz}
        onClose={() => setReviewingQuiz(null)}
        onGoLive={handleStartLive}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, width: '100%', maxWidth: 760, alignSelf: 'center' },
  topActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  actionBtn: {
    flex: 1,
    minWidth: 140,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    marginBottom: spacing.md,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
  },
  listContent: {
    paddingBottom: 60,
  },
  emptyCard: {
    padding: spacing.xl,
    borderRadius: radii.lg,
    marginTop: spacing.md,
  },
});
