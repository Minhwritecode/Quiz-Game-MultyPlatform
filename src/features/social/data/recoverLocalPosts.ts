import * as Crypto from 'expo-crypto';
import { useCommunityStore } from '@/features/community/state/useCommunityStore';
import { useSocialStore } from '@/features/social/state/useSocialStore';
import { legacyPostToSocial } from '../domain/legacyPost';
import { findExistingSocialPostIds, isValidUuid, persistSocialPostToSupabase } from './socialCloudRepository';
import { preparePostMedia } from '@/features/scan-ocr/data/mediaPicker';
import type { SocialPostItem } from '../domain/models';

// Old clients used non-UUID IDs. A stable ID makes repeated recovery safe.
async function recoveryId(owner: string, original: string): Promise<string> {
  if (isValidUuid(original)) return original;
  const hash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `papyrus-legacy:${owner}:${original}`);
  const chars = hash.slice(0, 32).split('');
  chars[12] = '4';
  chars[16] = ((parseInt(chars[16]!, 16) & 3) | 8).toString(16);
  const h = chars.join('');
  return [h.slice(0,8), h.slice(8,12), h.slice(12,16), h.slice(16,20), h.slice(20)].join('-');
}

export async function recoverLocalPosts(owner: string): Promise<{ restored: number; skipped: number; failed: number; total: number }> {
  if (!isValidUuid(owner)) throw new Error('Hãy đăng nhập để khôi phục bài viết.');
  const community = useCommunityStore.getState();
  const social = useSocialStore.getState();
  if (social.activeScopeUserId !== owner) throw new Error('Tài khoản đã thay đổi.');
  const legacy = [...(community.caches[owner]?.posts ?? []), ...(community.owner === owner ? community.posts : [])]
    .filter(p => p.authorId === owner && !['post-seed-1','post-seed-2','spost-1','spost-2','spost-3'].includes(p.id))
    .map(legacyPostToSocial);
  const candidates: SocialPostItem[] = [
    ...legacy,
    ...social.posts.filter(p => (p.internalAuthorId || p.authorId) === owner &&
      p.lifecycleStatus === 'published' && !p.expiresAt),
  ];
  const byId = new Map<string, { id: string; post: SocialPostItem }>();
  for (const post of candidates) {
    const id = await recoveryId(owner, post.id);
    if (!byId.has(id)) byId.set(id, { id, post });
  }
  const total = byId.size;
  const existing = await findExistingSocialPostIds([...byId.keys()]);
  if (!existing) throw new Error('Không kiểm tra được các bài hiện có trên cloud. Hãy thử lại khi dịch vụ hoạt động.');
  let skipped = 0;
  let restored = 0;
  let failed = 0;
  for (const [id, { post }] of byId) {
    if (existing.has(id)) { skipped++; continue; }
    try {
      const mediaItems = await preparePostMedia(post.mediaItems);
      const item = { ...post, id, mediaItems, comments: post.comments.map(c => ({ ...c, postId: id })) };
      if (useSocialStore.getState().activeScopeUserId !== owner) throw new Error('Tài khoản đã thay đổi.');
      if (await persistSocialPostToSupabase(item, true)) restored++;
      else failed++;
    } catch { failed++; }
  }
  await useSocialStore.getState().syncCloudDirectory('feed');
  return { restored, skipped, failed, total };
}
