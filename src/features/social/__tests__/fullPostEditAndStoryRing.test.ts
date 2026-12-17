// This suite exercises store edits, without booting Expo uploads or push registration.
jest.mock('@/composition/social', () => ({
  generateClientUuid: jest.fn(() => 'test-post'),
  broadcastCommunityEvent: jest.fn(),
  persistSocialPostToSupabase: jest.fn().mockResolvedValue(true),
  persistStoryToSupabase: jest.fn().mockResolvedValue(true),
  updateStoryPinInSupabase: jest.fn().mockResolvedValue(true),
}));

jest.mock('@/composition/platform', () => ({
  broadcastCommunityEvent: jest.fn(),
}));

import { useSocialStore } from '../state/useSocialStore';
import { matchesVietnameseSearch } from '../domain/rankingAndPermissions';
import { formatStoryElapsedVi } from '@/features/community/domain/models';
import { useCommunityStore } from '@/features/community/state/useCommunityStore';

describe('Full Post Editing & Story Video Cloud Persistence', () => {
  const editorId = '616852d7-99dd-4e04-9e94-c4e362e61222';

  beforeEach(() => {
    useSocialStore.setState({ activeScopeUserId:editorId, posts: [] });
    useCommunityStore.setState({ owner:editorId, stories: [] });
  });

  it('edits all post fields including media, poll, quiz, code, debate, spoiler, and audience', async () => {
    const created = useSocialStore.getState().createSocialPost({
      authorId: editorId,
      authorName: 'Minh Michael',
      authorAvatar: null,
      postKind: 'thread',
      threadParts: ['Nội dung ban đầu'],
      mediaItems: [],
      audience: 'public',
      replyPermission: 'everyone',
      topics: ['CNTT'],
      hashtags: ['CNTT'],
    });

    expect(created).not.toBeNull();
    const postId = created!.id;
    await useSocialStore.getState().waitForPost(postId);

    const ok = useSocialStore.getState().editSocialPost(postId, editorId, {
      postKind: 'debate',
      threadParts: ['Phần 1 đã chỉnh sửa', 'Phần 2 bổ sung'],
      longFormBody: 'Nội dung chi tiết mở rộng sau khi chỉnh sửa.',
      mediaItems: [
        {
          id: 'img-edit-1',
          kind: 'image',
          uri: 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=800',
          thumbnailUri: 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=800',
        },
      ],
      poll: {
        id: 'poll-edit-1',
        scopeType: 'post',
        question: 'Bạn chọn hướng tiếp cận nào?',
        options: [
          { id: 'opt-1', text: 'REST + WebSocket', voterIds: [] },
          { id: 'opt-2', text: 'GraphQL Subscriptions', voterIds: [] },
        ],
        allowMultiple: false,
        isAnonymous: false,
        allowAddOptions: true,
        allowChangeVote: true,
        isClosed: false,
        createdBy: editorId,
        createdAt: new Date().toISOString(),
      },
      attachedQuiz: {
        setId: 'set-algo-1',
        title: 'Thuật toán nâng cao',
        questionCount: 10,
        subject: 'CNTT',
      },
      codeSnippet: 'const controller = new AbortController();',
      debate: {
        sideALabel: 'REST + WS',
        sideBLabel: 'GraphQL',
        sideAVoterIds: [],
        sideBVoterIds: [],
        arguments: [],
      },
      isSpoiler: true,
      spoilerWarning: 'Đáp án đề thi mẫu',
      audience: 'friends',
      replyPermission: 'followers',
      topics: ['KiếnTrúc', 'WebSocket'],
      hashtags: ['KiếnTrúc', 'WebSocket'],
      locationLabel: 'TP. Hồ Chí Minh',
    });

    expect(ok).toBe(true);
    const updated = useSocialStore.getState().posts.find((p) => p.id === postId);
    expect(updated).toBeDefined();
    expect(updated?.postKind).toBe('debate');
    expect(updated?.threadParts).toEqual(['Phần 1 đã chỉnh sửa', 'Phần 2 bổ sung']);
    expect(updated?.longFormBody).toBe('Nội dung chi tiết mở rộng sau khi chỉnh sửa.');
    expect(updated?.mediaItems).toHaveLength(1);
    expect(updated?.poll?.question).toBe('Bạn chọn hướng tiếp cận nào?');
    expect(updated?.attachedQuiz?.title).toBe('Thuật toán nâng cao');
    expect(updated?.codeSnippet).toContain('AbortController');
    expect(updated?.debate?.sideALabel).toBe('REST + WS');
    expect(updated?.isSpoiler).toBe(true);
    expect(updated?.audience).toBe('friends');
    expect(updated?.replyPermission).toBe('followers');
    expect(updated?.locationLabel).toBe('TP. Hồ Chí Minh');
    expect(updated?.editHistory).toHaveLength(1);
    expect(updated?.editHistory[0]?.previousParts).toEqual(['Nội dung ban đầu']);
  });

  it('preserves playable cloud or local videoUri across mergeCloudStories without downgrading to thumbnail', () => {
    const story = useCommunityStore.getState().addStory({
      authorId: editorId,
      authorName: 'Minh Michael',
      authorAvatar: null,
      authorLevel: 5,
      text: 'Video ôn tập cấu trúc dữ liệu',
      subtext: '#CNTT',
      gradient: ['#1E3A8A', '#4F46E5'],
      mediaType: 'video',
      imageUri: 'https://rqfolapnysclnmolrsva.supabase.co/storage/v1/object/public/papyrus-media/stories/thumb.jpg',
      videoUri: 'https://rqfolapnysclnmolrsva.supabase.co/storage/v1/object/public/papyrus-media/stories/clip.mp4',
      thumbnailUri: 'https://rqfolapnysclnmolrsva.supabase.co/storage/v1/object/public/papyrus-media/stories/thumb.jpg',
      durationSec: 28,
      isHighlight: true,
      pinnedOnProfile: true,
    });

    expect(story).not.toBeNull();

    // Even if a partial remote snapshot temporarily lacks videoUri, local/cloud videoUri must never be wiped!
    useCommunityStore.getState().mergeCloudStories([
      {
        ...story!,
        videoUri: null,
      },
    ]);

    const merged = useCommunityStore.getState().stories.find((s) => s.id === story!.id);
    expect(merged?.mediaType).toBe('video');
    expect(merged?.videoUri).toBe(
      'https://rqfolapnysclnmolrsva.supabase.co/storage/v1/object/public/papyrus-media/stories/clip.mp4'
    );
    expect(merged?.durationSec).toBe(28);
  });

  it('formats elapsed story upload time concisely instead of seconds', () => {
    const now = Date.parse('2026-12-10T12:00:00Z');
    expect(formatStoryElapsedVi(now - 20_000, now)).toBe('Vừa xong');
    expect(formatStoryElapsedVi(now - 5 * 60_000, now)).toBe('5 phút trước');
    expect(formatStoryElapsedVi(now - 3 * 3600_000, now)).toBe('3 giờ trước');
    expect(formatStoryElapsedVi(now - 48 * 3600_000, now)).toBe('2 ngày trước');
  });

  it('prevents short search keywords from matching unrelated substrings mid-word', () => {
    expect(matchesVietnameseSearch('Trợ lý AI cho sinh viên', 'ai')).toBe(true);
    expect(matchesVietnameseSearch('Tài liệu bài học lịch sử', 'ai')).toBe(false);
    expect(matchesVietnameseSearch('Xe bay eVTOL thế hệ mới', 'xe bay')).toBe(true);
    expect(matchesVietnameseSearch('Kỹ thuật Phần mềm & Hệ Điều Hành', 'he dieu hanh')).toBe(true);
  });
});
