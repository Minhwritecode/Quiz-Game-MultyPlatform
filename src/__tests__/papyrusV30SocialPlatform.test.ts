import { persistSocialPostToSupabase, persistChatMessageToSupabase, fetchSocialHydrationSnapshot } from '@/composition/social';
import { answerLocally } from '@/features/assistant/data/localTutor';
import {
  groupStoriesByAuthor,
  isStoryActive24h,
  STORY_TTL_MS,
} from '@/features/community/domain/models';
import { useCommunityStore } from '@/features/community/state/useCommunityStore';
import {
  acknowledgeWebBuildUpdate,
  checkWebAppVersionUpdate,
} from '@/features/release/data/webVersionCheck';
import {
  areUsersBlocked,
  areUsersFriends,
  canViewerAccessPost,
  canViewerReplyToPost,
  computeIntelligentFriendRecommendations,
  matchesVietnameseSearch,
  projectSafePostForViewer,
  rankAndFilterFeedPosts,
} from '@/features/social/domain/rankingAndPermissions';
import { useSocialStore } from '@/features/social/state/useSocialStore';

let mockUuidCounter = 0;
const mockMemoryStorage = new Map<string, string>();

jest.mock('@/composition/platform', () => ({
  broadcastCommunityEvent: jest.fn(),
  persistentJsonStorage: {
    getItem: (name: string) => mockMemoryStorage.get(name) ?? null,
    setItem: (name: string, value: string) => {
      mockMemoryStorage.set(name, value);
    },
    removeItem: (name: string) => {
      mockMemoryStorage.delete(name);
    },
  },
}));

jest.mock('@/composition/social', () => ({
  askPapyAiFeedAssistant: jest.fn(),
  broadcastCommunityEvent: jest.fn(),
  deleteStoryFromSupabase: jest.fn().mockResolvedValue(false),
  fetchRealProfilesDirectory: jest.fn().mockResolvedValue([]),
  fetchSocialHydrationSnapshot: jest.fn().mockResolvedValue(null),
  generateClientUuid: jest.fn(
    () => `00000000-0000-4000-8000-${String(++mockUuidCounter).padStart(12, '0')}`
  ),
  generatePapyAiPostSummary: jest.fn(),
  persistChatMessageToSupabase: jest.fn().mockResolvedValue(false),
  persistCommunityMembershipToSupabase: jest.fn().mockResolvedValue(false),
  persistCommunityToSupabase: jest.fn().mockResolvedValue(false),
  persistConversationToSupabase: jest.fn().mockResolvedValue(false),
  persistFollowEdgeToSupabase: jest.fn().mockResolvedValue(false),
  respondFollowRequestToSupabase: jest.fn().mockResolvedValue(false),
  persistFriendRequestToSupabase: jest.fn().mockResolvedValue(false),
  persistModerationCaseToSupabase: jest.fn().mockResolvedValue(false),
  persistSocialPostToSupabase: jest.fn().mockResolvedValue(false),
  persistStoryToSupabase: jest.fn().mockResolvedValue(false),
  syncPostEngagementToSupabase: jest.fn().mockResolvedValue(false),
  syncStoryEngagementToSupabase: jest.fn().mockResolvedValue(false),
  syncUnifiedProfileToSupabase: jest.fn().mockResolvedValue(false),
  triggerServerPostLifecycleSweep: jest.fn().mockResolvedValue(undefined),
  updateStoryPinInSupabase: jest.fn().mockResolvedValue(false),
  uploadAdminDocumentToSupabase: jest.fn().mockResolvedValue({
    syncedToCloud: false,
    storagePath: null,
  }),
}));

describe('Papyrus v3.0 — Real Data Social Platform, 24h Grouped Stories & Guest Isolation Suite', () => {
  beforeEach(() => {
    mockUuidCounter = 0;
    mockMemoryStorage.clear();
    useSocialStore.setState(useSocialStore.getInitialState(), true);
    useCommunityStore.setState(useCommunityStore.getInitialState(), true);
  });

  it('keeps directory results in the active account and restores its own visibility settings', async () => {
    const store = useSocialStore.getState();
    store.switchAccountScope('alice');
    const alice = store.ensureUserProfile({ id: 'alice', displayName: 'Alice' });
    const bob = store.ensureUserProfile({ id: 'bob', displayName: 'Bob' });
    jest.mocked(fetchSocialHydrationSnapshot).mockResolvedValueOnce({
      viewerId: alice.id,
      ownSettings: { id: alice.id, privacy: { isPrivateAccount: true, showOnlineStatus: false } },
      profiles: [bob], posts: [], stories: [], communities: [], conversations: [],
      chatMessages: [], follows: [], friendRequests: [],
    });
    await store.syncCloudDirectory();
    const alicePrivacy = useSocialStore.getState().profilesById.alice!.privacy;
    expect(alicePrivacy).toMatchObject({ isPrivateAccount: true, showOnlineStatus: false });
    store.switchAccountScope('guest');
    expect(useSocialStore.getState().profilesById).toEqual({});
    store.switchAccountScope('alice');
    expect(Object.keys(useSocialStore.getState().profilesById)).toEqual(['alice']);
    expect(useSocialStore.getState().profilesById.alice!.privacy).toEqual(alicePrivacy);
  });

  it('delivers chat and permits a single alert only for the signed-in recipient', () => {
    const store = useSocialStore.getState();
    store.switchAccountScope('alice');
    const conversation = store.openOrCreateDirectConversation({ id: 'alice', name: 'Alice', avatar: null }, { id: 'bob', name: 'Bob' })!;
    const message = store.sendChatMessage({
      conversationId: conversation.id, senderId: 'alice', senderName: 'Alice', text: 'Hello', senderAvatar: null,
    })!;
    const event = { conversation, message, inserted: true };
    expect(store.receiveChatDelivery('alice', event)).toBe(false);
    store.switchAccountScope('bob');
    expect(store.receiveChatDelivery('bob', { ...event, inserted: false })).toBe(false);
    expect(store.receiveChatDelivery('bob', event)).toBe(true);
    expect(store.receiveChatDelivery('bob', event)).toBe(false);
    expect(useSocialStore.getState().chatMessages).toHaveLength(1);
    expect(useSocialStore.getState().conversations[0]?.unreadByUserIds.bob).toBe(1);
    store.markConversationRead(conversation.id, 'bob');
    expect(store.receiveChatDelivery('bob', event)).toBe(false);
    expect(useSocialStore.getState().conversations[0]?.unreadByUserIds.bob).toBe(0);
    store.switchAccountScope('carol');
    expect(store.receiveChatDelivery('bob', event)).toBe(false);
    expect(store.receiveChatDelivery('carol', event)).toBe(false);
    expect(useSocialStore.getState().chatMessages).toEqual([]);
    store.switchAccountScope('guest');
    expect(useSocialStore.getState().conversations).toEqual([]);
    store.switchAccountScope('bob');
    expect(useSocialStore.getState().chatMessages[0]?.id).toBe(message.id);
  });

  it('Urgent Bug #1: webVersionCheck records session baseline build and never loops infinitely on reload', async () => {
    const origWindow = (globalThis as { window?: unknown }).window;
    const origFetch = Object.getOwnPropertyDescriptor(globalThis, 'fetch');

    const memStorage = new Map<string, string>();
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => memStorage.get(k) ?? null,
        setItem: (k: string, v: string) => memStorage.set(k, v),
      },
      sessionStorage: {
        getItem: (k: string) => memStorage.get(`s:${k}`) ?? null,
        setItem: (k: string, v: string) => memStorage.set(`s:${k}`, v),
      },
    };

    let servedBuild = '20261126-0100';
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      value: jest.fn(async () => ({
        ok: true,
        json: async () => ({ version: '3.0.0', build: servedBuild }),
      })),
    });

    try {
      expect(await checkWebAppVersionUpdate()).toBe(false);
      expect(await checkWebAppVersionUpdate()).toBe(false);

      servedBuild = '20261126-0200';
      expect(await checkWebAppVersionUpdate()).toBe(true);

      acknowledgeWebBuildUpdate('20261126-0200');
      expect(await checkWebAppVersionUpdate()).toBe(false);
    } finally {
      (globalThis as { window?: unknown }).window = origWindow;
      if (origFetch) {
        Object.defineProperty(globalThis, 'fetch', origFetch);
      } else {
        Reflect.deleteProperty(globalThis, 'fetch');
      }
    }
  });

  it('Urgent Bug #3: Papybot responds naturally to greetings and casual Vietnamese dialogue', () => {
    const greet = answerLocally([{ role: 'user', content: 'hi xin chào' }], '/community');
    expect(greet.toLowerCase()).toContain('chào');
    expect(greet).not.toContain('Phân tích học thuật cho chủ đề');

    const howAreYou = answerLocally(
      [{ role: 'user', content: 'hôm nay bạn thế nào' }],
      '/community'
    );
    expect(howAreYou.length).toBeGreaterThan(20);
    expect(howAreYou).not.toContain('Phân tích học thuật cho chủ đề');
  });

  it('Zero Fake Data & Strict Guest Isolation: fresh store has 0 fake profiles/posts/followers and Guests cannot mutate data', () => {
    const social = useSocialStore.getState();
    const comm = useCommunityStore.getState();

    // Zero fake bot users, zero fake posts, zero fake conversations, zero fake stories
    expect(Object.keys(social.profilesById)).toHaveLength(0);
    expect(social.posts).toHaveLength(0);
    expect(social.conversations).toHaveLength(0);
    expect(social.chatMessages).toHaveLength(0);
    expect(social.follows).toHaveLength(0);
    expect(social.friendRequests).toHaveLength(0);
    expect(comm.stories).toHaveLength(0);
    expect(social.communities.every((c) => c.members.length === 0)).toBe(true);

    // Guest write isolation
    expect(
      social.createSocialPost({
        authorId: 'guest',
        authorName: 'Khách',
        authorAvatar: null,
        threadParts: ['Guest post attempt'],
      })
    ).toBeNull();
    expect(
      comm.addStory({
        authorId: 'guest',
        authorName: 'Khách',
        authorAvatar: null,
        authorLevel: 1,
        text: 'Guest story attempt',
        gradient: ['#1C3F94', '#3B5BDB'],
      })
    ).toBeNull();
    expect(social.toggleFollowUser('guest', 'user-1')).toBe('unfollowed');
    social.sendFriendRequest('guest', 'user-1');
    expect(useSocialStore.getState().posts).toHaveLength(0);
    expect(useSocialStore.getState().follows).toHaveLength(0);
    expect(useSocialStore.getState().friendRequests).toHaveLength(0);
    expect(useCommunityStore.getState().stories).toHaveLength(0);
  });

  it('24h Grouped Stories & Profile Pinning: groups multiple <24h stories into 1 box per user, expires >=24h stories, and pins chosen stories', () => {
    const comm = useCommunityStore.getState();
    const now = Date.now();

    useCommunityStore.setState({owner:'user-minh'});
    const st1 = comm.addStory({
      authorId: 'user-minh',
      authorName: 'Minh',
      authorAvatar: null,
      authorLevel: 2,
      text: 'Slide 1',
      gradient: ['#312E81', '#7C3AED'],
    })!;
    const st2 = comm.addStory({
      authorId: 'user-minh',
      authorName: 'Minh',
      authorAvatar: null,
      authorLevel: 2,
      text: 'Slide 2 Video',
      mediaType: 'video',
      videoUri: 'https://example.com/full-60s.mp4',
      durationSec: 60,
      gradient: ['#065F46', '#0284C7'],
    })!;
    useCommunityStore.setState({owner:'user-lan'});
    const stOther = comm.addStory({
      authorId: 'user-lan',
      authorName: 'Lan',
      authorAvatar: null,
      authorLevel: 1,
      text: 'Lan Story',
      gradient: ['#9A3412', '#E11D48'],
    })!;

    expect(st2.durationSec).toBe(60); // Full video duration preserved (zero 10s/20s cap!)

    const allActive = useCommunityStore
      .getState()
      .stories.filter((s) => isStoryActive24h(s, now));
    const grouped = groupStoriesByAuthor(allActive);

    // 3 stories across 2 users -> strictly 2 single Story Boxes!
    expect(grouped).toHaveLength(2);
    const minhBox = grouped.find((g) => g.authorId === 'user-minh')!;
    expect(minhBox.stories).toHaveLength(2);
    expect(minhBox.stories.map((s) => s.id)).toEqual([st1.id, st2.id]);

    // Fast-forward 25 hours -> stories expire from 24h status
    const after25h = now + STORY_TTL_MS + 3_600_000;
    expect(isStoryActive24h(st1, after25h)).toBe(false);
    expect(isStoryActive24h(stOther, after25h)).toBe(false);

    // Owner pins `st2` onto their Profile -> only `user-minh` sees/owns it, never leaking to `user-lan`
    expect(comm.togglePinStoryOnProfile(st2.id, 'user-lan')).toBe(false);
    useCommunityStore.setState({owner:'user-minh'});
    expect(comm.togglePinStoryOnProfile(st2.id, 'user-minh')).toBe(true);
    const updatedSt2 = useCommunityStore.getState().stories.find((s) => s.id === st2.id)!;
    expect(updatedSt2.pinnedOnProfile).toBe(true);

    // Calling markStoryViewed when already viewed must be a strict no-op (prevents StoryViewerModal infinite loop)
    const refBefore = useCommunityStore.getState().stories;
    comm.markStoryViewed(st1.id, 'user-minh');
    expect(useCommunityStore.getState().stories).toBe(refBefore);
    useCommunityStore.setState({owner:'user-lan'});
    comm.markStoryViewed(st1.id, 'user-lan');
    expect(
      useCommunityStore.getState().stories.find((s) => s.id === st1.id)!.viewedByIds
    ).toContain('user-lan');
    const refAfterFirstView = useCommunityStore.getState().stories;
    comm.markStoryViewed(st1.id, 'user-lan');
    expect(useCommunityStore.getState().stories).toBe(refAfterFirstView);

    // Owner viewing own story does NOT inflate viewer count; peer reactions record and toggle cleanly
    expect(
      useCommunityStore.getState().stories.find((s) => s.id === st1.id)!.viewedByIds
    ).not.toContain('user-minh');
    comm.reactToStory(st1.id, '😂', 'user-lan');
    expect(
      useCommunityStore.getState().stories.find((s) => s.id === st1.id)!.reactions['😂']
    ).toEqual(['user-lan']);
  });

  it('Legacy Content Migration: preserves real user-created posts & messages while discarding legacy fake seeds', () => {
    useCommunityStore.setState({
      posts: [
        {
          id: 'post-seed-1',
          authorId: 'scholar-khanh',
          authorName: 'Khánh Linh',
          authorHandle: '@khanh',
          authorAvatar: null,
          authorLevel: 1,
          threadParts: ['Fake seed post'],
          tags: [],
          reactions: { heart: [], bulb: [], fire: [], clap: [] },
          repostedByIds: [],
          bookmarkedByIds: [],
          comments: [],
          createdAt: '2026-11-24T10:00:00.000Z',
        },
        {
          id: 'real-user-post-1',
          authorId: 'real-uid-999',
          authorName: 'Michael',
          authorHandle: '@michael',
          authorAvatar: null,
          authorLevel: 3,
          threadParts: ['Bài viết thật của người dùng cần được giữ nguyên!'],
          tags: ['CNTT'],
          reactions: { heart: ['u2'], bulb: [], fire: [], clap: [] },
          repostedByIds: [],
          bookmarkedByIds: [],
          comments: [],
          createdAt: '2026-11-25T10:00:00.000Z',
        },
      ],
    });

    useSocialStore.getState().migrateLegacyUserContent();
    const migrated = useSocialStore.getState().posts;
    expect(migrated).toHaveLength(1);
    expect(migrated[0]?.id).toBe('real-user-post-1');
    expect(migrated[0]?.authorName).toBe('Michael');
  });

  it('Section 4: Main Profile Name propagates everywhere & disambiguates same-name users with 0 fake followers', () => {
    const store = useSocialStore.getState();

    store.switchAccountScope('user-khanh-1');
    const u1 = store.ensureUserProfile({
      id: 'user-khanh-1',
      displayName: 'Khánh Linh',
      major: 'Kỹ thuật Phần mềm',
    });
    const u2 = store.ensureUserProfile({
      id: 'user-khanh-2',
      displayName: 'Khánh Linh',
      major: 'Kinh tế Quốc tế',
    });
    expect(u1.followersCount).toBe(0);
    expect(u2.followersCount).toBe(0);
    expect(u1.id).not.toBe(u2.id);
    expect(u1.major).not.toBe(u2.major);

    store.joinOrLeaveCommunity('comm-software-ai', {
      id: 'user-khanh-1',
      name: 'Khánh Linh',
      avatar: null,
    });
    const post = store.createSocialPost({
      authorId: 'user-khanh-1',
      authorName: 'Khánh Linh',
      authorAvatar: null,
      communityId: 'comm-software-ai',
      threadParts: ['Kiến trúc hệ thống phân tán'],
    })!;
    store.addThreadedReply({
      postId: post.id,
      parentCommentId: null,
      authorId: 'user-khanh-1',
      authorName: 'Khánh Linh',
      authorAvatar: null,
      content: 'Bổ sung tài liệu tham khảo',
    });
    const conv = store.openOrCreateDirectConversation(
      { id: 'user-khanh-1', name: 'Khánh Linh', avatar: null },
      { id: 'user-khanh-2', name: 'Khánh Linh', avatar: null }
    )!;
    const msg = store.sendChatMessage({
      conversationId: conv.id,
      senderId: 'user-khanh-1',
      senderName: 'Khánh Linh',
      senderAvatar: null,
      text: 'Chào bạn!',
    })!;

    // Propagate Profile Name update across all social entities
    store.propagateIdentityUpdate('user-khanh-1', {
      displayName: 'Nguyễn Khánh Linh',
      bio: 'Systems Engineer',
    });

    const updated = useSocialStore.getState();
    expect(updated.profilesById['user-khanh-1']?.displayName).toBe('Nguyễn Khánh Linh');
    const updatedPost = updated.posts.find((p) => p.id === post.id)!;
    expect(updatedPost.authorName).toBe('Nguyễn Khánh Linh');
    expect(updatedPost.comments[0]?.authorName).toBe('Nguyễn Khánh Linh');
    const commMember = updated.communities
      .find((c) => c.id === 'comm-software-ai')!
      .members.find((m) => m.userId === 'user-khanh-1')!;
    expect(commMember.displayName).toBe('Nguyễn Khánh Linh');
    expect(updated.chatMessages.find((m) => m.id === msg.id)?.senderName).toBe(
      'Nguyễn Khánh Linh'
    );
  });

  it('Section 4.4–4.6: Separates 1-way Follow (public vs private) from 2-way Friendship & enforces Block', () => {
    const store = useSocialStore.getState();
    store.ensureUserProfile({ id: 'user-alice', displayName: 'Alice Trần' });
    store.ensureUserProfile({ id: 'user-bob', displayName: 'Bob Lê', isPrivateAccount: false });
    store.ensureUserProfile({
      id: 'user-priv',
      displayName: 'Minh Riêng Tư',
      isPrivateAccount: true,
    });

    useSocialStore.setState({activeScopeUserId:'user-bob'});
    const bobPost = store.createSocialPost({
      authorId: 'user-bob',
      authorName: 'Bob Lê',
      authorAvatar: null,
      threadParts: ['Bài viết công khai của Bob'],
    })!;

    useSocialStore.setState({activeScopeUserId:'user-alice'});
    expect(store.toggleFollowUser('user-alice', 'user-bob')).toBe('followed');
    expect(store.toggleFollowUser('user-alice', 'user-priv')).toBe('requested');
    useSocialStore.setState({activeScopeUserId:'user-priv'});
    store.respondFollowRequest('user-priv', 'user-alice', true);
    expect(
      useSocialStore
        .getState()
        .follows.find((f) => f.followerId === 'user-alice' && f.followingId === 'user-priv')
        ?.status
    ).toBe('accepted');

    useSocialStore.setState({activeScopeUserId:'user-alice'});
    store.sendFriendRequest('user-alice', 'user-bob');
    const req = useSocialStore
      .getState()
      .friendRequests.find((r) => r.senderId === 'user-alice' && r.receiverId === 'user-bob')!;
    useSocialStore.setState({activeScopeUserId:'user-bob'});
    store.respondFriendRequest(req.id, true);

    let s = useSocialStore.getState();
    expect(
      areUsersFriends('user-alice', 'user-bob', {
        follows: s.follows,
        friendRequests: s.friendRequests,
        relations: s.relations,
        communities: s.communities,
      })
    ).toBe(true);

    useSocialStore.setState({activeScopeUserId:'user-alice'});
    store.toggleUserRelation('user-alice', 'user-bob', 'block');
    s = useSocialStore.getState();
    const graphAfterBlock = {
      follows: s.follows,
      friendRequests: s.friendRequests,
      relations: s.relations,
      communities: s.communities,
    };
    expect(areUsersBlocked('user-alice', 'user-bob', graphAfterBlock)).toBe(true);
    expect(areUsersFriends('user-alice', 'user-bob', graphAfterBlock)).toBe(false);
    expect(canViewerAccessPost(bobPost, 'user-alice', graphAfterBlock)).toBe(false);
    expect(canViewerReplyToPost(bobPost, 'user-alice', graphAfterBlock)).toBe(false);
  });

  it('Section 5 & 16.5: Draft auto-save isolation, Edit History, Scheduled publish, Ghost expiry & Anonymous masking', async () => {
    const store = useSocialStore.getState();

    store.switchAccountScope('user-a');
    store.saveComposerDraft('user-a', {
      postKind: 'thread',
      threadParts: ['Bản nháp riêng của User A'],
      longFormBody: '',
      mediaItems: [],
      topicsText: 'CNTT',
      audience: 'public',
      replyPermission: 'everyone',
      communityId: null,
      isSpoiler: false,
      spoilerWarning: '',
      isAnonymous: false,
      locationLabel: '',
      scheduledFor: '',
      attachedSetId: '',
      codeSnippet: '',
      debateSideA: '',
      debateSideB: '',
      updatedAt: new Date().toISOString(),
    });
    store.toggleSaveBookmark('user-a', 'post-x');
    store.toggleFavouritePost('user-a', 'post-y');

    store.switchAccountScope('guest');
    const guestSlice = useSocialStore.getState().userSlices.guest!;
    expect(guestSlice.draft).toBeNull();
    expect(guestSlice.bookmarkedPostIds).toHaveLength(0);
    expect(guestSlice.favouritePostIds).toHaveLength(0);

    const futureSchedule = new Date(Date.now() + 60_000).toISOString();
    useSocialStore.setState({activeScopeUserId:'user-a'});
    jest.mocked(persistSocialPostToSupabase).mockResolvedValueOnce(true);
    const scheduled = store.createSocialPost({
      authorId: 'user-a',
      authorName: 'User A',
      authorAvatar: null,
      threadParts: ['Bài hẹn giờ xuất bản'],
      scheduledFor: futureSchedule,
    })!;
    expect(scheduled.lifecycleStatus).toBe('scheduled');

    const ghost = store.createSocialPost({
      authorId: 'user-a',
      authorName: 'User A',
      authorAvatar: null,
      postKind: 'ghost',
      threadParts: ['Bài tự hủy 24h'],
      ghostHours: -1,
    })!;
    store.runScheduledAndGhostSweep();
    const afterSweep = useSocialStore.getState();
    const sweptGhost = afterSweep.posts.find((p) => p.id === ghost.id)!;
    expect(sweptGhost.lifecycleStatus).toBe('expired');
    expect(
      canViewerAccessPost(sweptGhost, 'user-b', {
        follows: afterSweep.follows,
        friendRequests: afterSweep.friendRequests,
        relations: afterSweep.relations,
        communities: afterSweep.communities,
      })
    ).toBe(false);

    const anon = store.createSocialPost({
      authorId: 'user-a',
      authorName: 'User A Thật',
      authorAvatar: 'https://example.com/a.png',
      postKind: 'anonymous',
      isAnonymous: true,
      threadParts: ['Chia sẻ ẩn danh'],
    })!;
    const publicView = projectSafePostForViewer(anon, 'user-b', false);
    expect(publicView.authorId).toBe('anonymous-member');
    expect(publicView.internalAuthorId).toBeUndefined();
    expect(publicView.authorAvatar).toBeNull();

    const modView = projectSafePostForViewer(anon, 'admin-1', true);
    expect(modView.authorName).toContain('User A Thật');

    await store.waitForPost(scheduled.id);
    expect(store.editSocialPost(scheduled.id, 'user-a', ['Nội dung cập nhật v2'])).toBe(true);
    const edited = useSocialStore.getState().posts.find((p) => p.id === scheduled.id)!;
    expect(edited.threadParts[0]).toBe('Nội dung cập nhật v2');
    expect(edited.editHistory).toHaveLength(1);
  });

  it('Section 6, 7 & 9.4: Vietnamese search, Feed ranking, Interactive Polls & Friend Recommendations', () => {
    const store = useSocialStore.getState();

    expect(matchesVietnameseSearch('Kỹ thuật Phần mềm & Hệ Điều Hành', 'he dieu hanh')).toBe(
      true
    );
    expect(matchesVietnameseSearch('Nguyễn Khánh Linh', 'khanh linh')).toBe(true);

    store.ensureUserProfile({ id: 'author-1', displayName: 'Minh Quân', major: 'CNTT' });
    store.ensureUserProfile({ id: 'voter-1', displayName: 'Hải Anh', major: 'CNTT' });

    useSocialStore.setState({activeScopeUserId:'author-1'});
    const pollPost = store.createSocialPost({
      authorId: 'author-1',
      authorName: 'Minh Quân',
      authorAvatar: null,
      topics: ['CNTT', 'AI'],
      threadParts: ['Khảo sát chủ đề ôn tập tuần này'],
      poll: {
        id: 'poll-1',
        scopeType: 'post',
        question: 'Chọn chuyên đề nào?',
        options: [
          { id: 'uopt-1', text: 'Hệ điều hành & Deadlock', voterIds: [] },
          { id: 'uopt-2', text: 'Mạng máy tính', voterIds: [] },
        ],
        allowMultiple: false,
        isAnonymous: false,
        allowAddOptions: true,
        allowChangeVote: true,
        isClosed: false,
        createdBy: 'author-1',
        createdAt: new Date().toISOString(),
      },
    })!;

    const mutedPost = store.createSocialPost({
      authorId: 'author-1',
      authorName: 'Minh Quân',
      authorAvatar: null,
      threadParts: ['Phân tích chi tiết thuật toán chống deadlock'],
    })!;

    store.voteUnifiedPoll('post', pollPost.id, 'uopt-1', 'voter-1');
    store.voteUnifiedPoll('post', pollPost.id, 'uopt-2', 'voter-1');
    let poll = useSocialStore.getState().posts.find((p) => p.id === pollPost.id)!.poll!;
    expect(poll.options[0]?.voterIds).not.toContain('voter-1');
    expect(poll.options[1]?.voterIds).toContain('voter-1');

    store.addUnifiedPollOption('post', pollPost.id, 'Trí tuệ nhân tạo', {
      id: 'voter-1',
      name: 'Hải Anh',
    });
    store.toggleCloseUnifiedPoll('post', pollPost.id, 'author-1');
    store.voteUnifiedPoll('post', pollPost.id, 'uopt-1', 'voter-2');
    poll = useSocialStore.getState().posts.find((p) => p.id === pollPost.id)!.poll!;
    expect(poll.options).toHaveLength(3);
    expect(poll.isClosed).toBe(true);
    expect(poll.options[0]?.voterIds).not.toContain('voter-2');

    store.updateYourAlgo('voter-1', { mutedKeywords: ['deadlock'] });
    const s = useSocialStore.getState();
    const ranked = rankAndFilterFeedPosts({
      posts: s.posts,
      viewerId: 'voter-1',
      mode: 'for_you',
      algo: s.userSlices['voter-1']!.algo,
      graph: {
        follows: s.follows,
        friendRequests: s.friendRequests,
        relations: s.relations,
        communities: s.communities,
      },
    });
    expect(ranked.some((r) => r.post.id === mutedPost.id)).toBe(false);

    const recs = computeIntelligentFriendRecommendations({
      candidates: Object.values(s.profilesById),
      posts: s.posts,
      viewerId: 'voter-1',
      viewerInterests: ['CNTT', 'AI'],
      graph: {
        follows: s.follows,
        friendRequests: s.friendRequests,
        relations: s.relations,
        communities: s.communities,
      },
      dismissedUserIds: [],
    });
    expect(recs.length).toBeGreaterThan(0);
    expect(recs.every((r) => r.profile.id !== 'voter-1')).toBe(true);
  });

  it('Section 13 & 14.8: Moderation workflow + Appeals restoration + Admin Document Gift distribution & Audit Logs', async () => {
    const store = useSocialStore.getState();
    useSocialStore.setState({activeScopeUserId:'user-haianh'});
    const targetPost = store.createSocialPost({
      authorId: 'user-haianh',
      authorName: 'Hải Anh',
      authorAvatar: null,
      isSpoiler: true,
      spoilerWarning: 'Đáp án đề thi thử',
      threadParts: ['Lời giải chi tiết đề thi thử'],
    })!;

    useSocialStore.setState({activeScopeUserId:'user-minhquan'});
    const modCase = store.submitModerationReport({
      reporterId: 'user-minhquan',
      reporterName: 'Minh Quân',
      targetType: 'post',
      targetId: targetPost.id,
      targetPreview: 'Lời giải chi tiết đề thi thử',
      targetOwnerId: 'user-haianh',
      reason: 'Kiểm tra chuyên mục',
      details: 'Xem xét lại nhãn ẩn nội dung',
    })!;
    expect(modCase.workflowStatus).toBe('pending_review');

    store.applyAdminModerationAction(
      modCase.id,
      'Admin',
      'action_applied',
      'remove_content',
      'Tạm gỡ chờ xác minh'
    );
    expect(
      useSocialStore.getState().posts.find((p) => p.id === targetPost.id)?.lifecycleStatus
    ).toBe('removed');

    store.submitUserAppeal(modCase.id, 'user-haianh', 'Bài đã gắn nhãn ẩn nội dung hợp lệ');
    expect(
      useSocialStore.getState().moderationCases.find((c) => c.id === modCase.id)?.workflowStatus
    ).toBe('appealed');

    store.resolveUserAppeal(modCase.id, 'Admin', 'accepted', 'Khôi phục bài viết hợp lệ');
    expect(
      useSocialStore.getState().posts.find((p) => p.id === targetPost.id)?.lifecycleStatus
    ).toBe('published');

    const doc = await store.createOrUpdateAdminDocument('Admin', {
      title: 'Đề Cương Ôn Thi Trí Tuệ Nhân Tạo Đại Học',
      description: 'Tài liệu chính thức',
      coverUrl: null,
      category: 'AI',
      tags: ['AI', 'CNTT'],
      fileFormat: 'pdf',
      richContent: '# Chương 1: Tìm kiếm A* & Minimax',
      status: 'published',
      allowDownload: true,
      recipientUserIds: [],
      recipientCommunityIds: [],
    });

    const gifted = store.giftAdminDocument({
      adminName: 'Admin',
      docId: doc.id,
      targetScope: 'user',
      userIds: ['user-haianh'],
      targetLabel: 'Hải Anh',
    });
    expect(gifted?.recipientUserIds).toContain('user-haianh');
    expect(gifted?.giftHistory).toHaveLength(1);
    expect(useSocialStore.getState().auditLogs.length).toBeGreaterThanOrEqual(3);
  });
});

it('lets the remaining member send a message in a direct conversation', () => {
  const store = useSocialStore.getState();
  store.switchAccountScope('remaining');
  const room = store.openOrCreateDirectConversation(
    { id: 'remaining', name: 'Me', avatar: null }, { id: 'former', name: 'Peer' }
  )!;
  useSocialStore.setState({ conversations: [{ ...room, memberIds: ['remaining'] }] });
  expect(store.sendChatMessage({
    conversationId: room.id, senderId: 'remaining', senderName: 'Me', senderAvatar: null, text: 'Note',
  })).not.toBeNull();
});

it('rejects forged messages and retries a failed send with the original ID', async () => {
  const store = useSocialStore.getState();
  store.switchAccountScope('send-test');
  const conv = store.openOrCreateDirectConversation({id:'send-test',name:'Me',avatar:null},{id:'recipient',name:'Peer'})!;
  const input = {conversationId:conv.id, senderId:'send-test',senderName:'Me',senderAvatar:null,text:'Hi'};
  expect(store.sendChatMessage({...input,senderId:'fake'})).toBeNull();
  expect(store.sendChatMessage({...input,text:'  '})).toBeNull();
  expect(store.sendChatMessage({...input,conversationId:'unknown'})).toBeNull();
  const api = jest.mocked(persistChatMessageToSupabase);
  api.mockClear().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(true);
  const msg = store.sendChatMessage(input)!;
  const messages = () => useSocialStore.getState().chatMessages.filter(m=>m.id === msg.id);
  expect(messages()[0]?.deliveryStatus).toBe('sending');
  await Promise.resolve(); await Promise.resolve();
  expect(messages()[0]?.deliveryStatus).toBe('failed');
  store.retryChatMessage(msg.id,input.senderId);
  store.retryChatMessage(msg.id,input.senderId);
  await Promise.resolve(); await Promise.resolve();
  expect(messages()).toHaveLength(1);
  expect(messages()[0]?.deliveryStatus).toBe('sent');
  expect(api.mock.calls.map(([,m])=>m.id)).toEqual([msg.id,msg.id]);

  api.mockResolvedValueOnce(true);
  const interrupted = store.sendChatMessage({...input,text:'Another message'})!;
  store.switchAccountScope('guest');
  expect(useSocialStore.getState().chatMessages).toEqual([]);
  store.switchAccountScope('send-test');
  await Promise.resolve(); await Promise.resolve();
  expect(useSocialStore.getState().chatMessages.find(m=>m.id===interrupted.id)?.deliveryStatus).toBe('failed');
});

it('checks active author and rolls back rejected edits and deletes', async () => {
  const s = useSocialStore.getState();
  s.switchAccountScope('author-test');
  const input = {authorId:'author-test',authorName:'Author',authorAvatar:null,threadParts:['original']};
  expect(s.createSocialPost({...input,authorId:'forged'})).toBeNull();
  expect(s.createSocialPost({...input,threadParts:['  ']})).toBeNull();
  jest.mocked(persistSocialPostToSupabase).mockResolvedValueOnce(true);
  const post = s.createSocialPost(input)!;
  expect(await s.waitForPost(post.id)).toBe(true);
  expect(s.editSocialPost(post.id,'other',['hijack'])).toBe(false);
  expect(s.editSocialPost(post.id,input.authorId,['edited'])).toBe(true);
  expect(await s.waitForPost(post.id)).toBe(false);
  expect(useSocialStore.getState().posts[0]?.threadParts).toEqual(['original']);
  s.deleteOrArchivePost(post.id,input.authorId,'delete');
  expect(await s.waitForPost(post.id)).toBe(false);
  expect(useSocialStore.getState().posts[0]?.lifecycleStatus).toBe('published');
});

it('requires the pending receiver and prevents duplicate, cross and blocked requests', () => {
  const s=useSocialStore.getState();
  s.switchAccountScope('requester');
  s.sendFriendRequest('requester','requester');
  s.sendFriendRequest('requester','peer');
  s.sendFriendRequest('requester','peer');
  const request=useSocialStore.getState().friendRequests[0]!;
  expect(useSocialStore.getState().friendRequests).toHaveLength(1);
  s.respondFriendRequest(request.id,true);
  expect(useSocialStore.getState().friendRequests[0]?.status).toBe('pending');
  useSocialStore.setState({activeScopeUserId:'peer'});
  s.sendFriendRequest('peer','requester');
  expect(useSocialStore.getState().friendRequests).toHaveLength(1);
  s.respondFriendRequest(request.id,false);
  s.respondFriendRequest(request.id,true);
  expect(useSocialStore.getState().friendRequests[0]?.status).toBe('rejected');
  s.toggleUserRelation('peer','requester','block');
  expect(s.openOrCreateDirectConversation({id:'peer',name:'P',avatar:null},{id:'requester',name:'R'})).toBeNull();
  s.sendFriendRequest('peer','requester');
  expect(useSocialStore.getState().friendRequests).toHaveLength(0);
  s.toggleUserRelation('peer','requester','block');
  expect(useSocialStore.getState().friendRequests).toHaveLength(0);
});

it('normalizes Vietnamese, whitespace and short non-Latin search terms',()=>{
  expect(matchesVietnameseSearch('Đa    nền tảng','  DA NEN  ')).toBe(true);
  expect(matchesVietnameseSearch('日本語 入門','日本')).toBe(true);
});

it('rolls back rejected follow and friendship without dropping other peers', async () => {
  const s = useSocialStore.getState();
  s.switchAccountScope('rollback-actor');
  s.sendFriendRequest('rollback-actor','peer');
  s.toggleFollowUser('rollback-actor','peer');
  expect(useSocialStore.getState().follows).toHaveLength(1);
  expect(useSocialStore.getState().friendRequests).toHaveLength(1);
  await Promise.resolve(); await Promise.resolve();
  expect(useSocialStore.getState().follows).toHaveLength(0);
  expect(useSocialStore.getState().friendRequests).toHaveLength(0);
});
