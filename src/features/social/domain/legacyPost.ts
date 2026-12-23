import type { ThreadPost } from '@/features/community/domain/models';
import type { SocialPostItem } from './models';

export function legacyPostToSocial(lp: ThreadPost): SocialPostItem {
  return {
    id: lp.id,
    authorId: lp.authorId,
    internalAuthorId: lp.authorId,
    authorName: lp.authorName,
    authorAvatar: lp.authorAvatar,
    postKind: lp.threadParts.length > 1 ? 'thread' : 'standard',
    threadParts: lp.threadParts,
    mediaItems: lp.imageUri
      ? [{ id: `img-${lp.id}`, kind: 'image', uri: lp.imageUri, thumbnailUri: lp.imageUri }]
      : [],
    poll: lp.poll
      ? {
          id: `poll-${lp.id}`,
          scopeType: 'post',
          question: lp.poll.question,
          options: lp.poll.options,
          allowMultiple: false,
          isAnonymous: false,
          allowAddOptions: false,
          allowChangeVote: true,
          isClosed: false,
          createdBy: lp.authorId,
          createdAt: lp.createdAt,
        }
      : null,
    attachedQuiz: lp.attachedQuiz ?? null,
    codeSnippet: lp.codeSnippet,
    linkPreview: lp.sourceCitation
      ? {
          url: lp.sourceCitation.url,
          title: lp.sourceCitation.title,
          description: lp.sourceCitation.sourceName || '',
          siteName: lp.sourceCitation.sourceName,
        }
      : null,
    isSpoiler: false,
    isAnonymous: false,
    audience: 'public',
    selectedAudienceIds: [],
    replyPermission: 'everyone',
    topics: lp.tags ?? [],
    hashtags: lp.tags ?? [],
    mentionedUserIds: [],
    reactions: {
      love: lp.reactions?.heart ?? [],
      bulb: lp.reactions?.bulb ?? [],
      fire: lp.reactions?.fire ?? [],
      clap: lp.reactions?.clap ?? [],
    },
    repostedByIds: lp.repostedByIds ?? [],
    quoteCount: 0,
    comments: (lp.comments ?? []).map((c) => ({
      id: c.id,
      postId: lp.id,
      parentCommentId: null,
      authorId: c.authorId,
      authorName: c.authorName,
      authorAvatar: c.authorAvatar,
      content: c.content,
      mentionedUserIds: [],
      reactions: {},
      isPinned: false,
      isEdited: false,
      createdAt: c.createdAt,
    })),
    isPinnedProfile: false,
    isPinnedCommunity: false,
    lifecycleStatus: 'published',
    editHistory: [],
    impressionsCount: 1,
    viewsCount: 1,
    sharesCount: 0,
    videoWatchSec: 0,
    createdAt: lp.createdAt,
    updatedAt: lp.createdAt,
  };
}
