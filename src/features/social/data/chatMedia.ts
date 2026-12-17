import { fetch } from 'expo/fetch';
import { File } from 'expo-file-system';
import { supabase } from '@/core/network/supabase';
import type { SocialMediaItem } from '../domain/models';

const prefix = 'papyrus-chat://';
const bucket = 'papyrus-chat';

function isGiphyMedia(uri: string): boolean {
  try {
    const url = new URL(uri);
    return url.protocol === 'https:' &&
      (url.hostname === 'giphy.com' || url.hostname.endsWith('.giphy.com'));
  } catch {
    return false;
  }
}

export function isChatMedia(uri: string): boolean {
  return uri.startsWith(prefix);
}

export async function resolveChatMedia(uri: string): Promise<string | null> {
  if (!isChatMedia(uri)) return uri;
  const result = await supabase?.storage.from(bucket).createSignedUrl(uri.slice(prefix.length), 120);
  return result?.data?.signedUrl ?? null;
}

export function isLegacyChatMedia(uri: string): boolean {
  return /^https?:\/\/[^/]+\/storage\/v1\/object\/public\/papyrus-media\/posts\//i.test(uri);
}

export async function resolveMessageAttachment(
  uri: string, conversationId: string, messageId: string, attachmentId: string, preview: boolean,
): Promise<string | null> {
  if (isChatMedia(uri) && (!uri.startsWith(prefix + conversationId + '/') || uri.includes('..'))) return null;
  if (!isLegacyChatMedia(uri)) return resolveChatMedia(uri);
  // Persisted inboxes can contain the public URL long after its source is retired.
  const result = await supabase?.from('chat_messages').select('attachments')
    .eq('conversation_id', conversationId).eq('id', messageId).eq('is_recalled', false).maybeSingle();
  const items = result?.data?.attachments;
  if (!Array.isArray(items)) return null;
  const item = items.find(entry => entry?.id === attachmentId);
  const current = preview ? item?.thumbnailUri || item?.uri : item?.uri;
  return typeof current === 'string' && current.startsWith(prefix + conversationId + '/') &&
    !current.includes('..') ? resolveChatMedia(current) : null;
}

/** Persist references in message rows. Resolve private preview URLs only while rendering. */
export async function storeChatMedia(
  conversationId: string, senderId: string, messageId: string, attachments: SocialMediaItem[]
): Promise<SocialMediaItem[]> {
  async function store(uri: string, part: string, mime?: string): Promise<string> {
    if (uri.includes('..') || uri.includes('/storage/v1/object/') || (isChatMedia(uri) && !uri.startsWith(prefix + conversationId + '/'))) {
      throw new Error('Tệp không thuộc cuộc trò chuyện này.');
    }
    if (uri.startsWith(prefix + conversationId + '/')) return uri;
    const fromGiphy = isGiphyMedia(uri);
    if (!isChatMedia(uri) && !/^(blob:|file:|content:|data:(image|video)\/)/i.test(uri) && !fromGiphy) return uri;
    const source = await resolveChatMedia(uri);
    if (!source || !supabase) throw new Error('Không thể đọc tệp đính kèm.');
    let bytes: ArrayBuffer;
    let contentType: string;
    if (/^(file|content):/.test(source)) {
      const file = new File(source);
      if (file.size > 52428800) throw new Error('Tệp vượt quá 50 MB.');
      bytes = await file.arrayBuffer();
      contentType = file.type || mime || 'application/octet-stream';
    } else {
      const response = await fetch(source);
      if (!response.ok) throw new Error('Không thể đọc tệp đính kèm.');
      bytes = await response.arrayBuffer();
      contentType = response.headers.get('content-type') || mime || 'application/octet-stream';
    }
    if (!bytes.byteLength || bytes.byteLength > 52428800 ||
        !/^(image\/(jpeg|jpg|png|heic|heif|gif|webp)|video\/(mp4|webm|quicktime))(;|$)/i.test(contentType)) {
      throw new Error('Định dạng hoặc kích thước tệp không hợp lệ.');
    }
    const path = `${conversationId}/${senderId}/${messageId}/${part}`;
    const { error } = await supabase.storage.from(bucket).upload(path, bytes,
      { contentType, upsert: true });
    if (error) throw error;
    return prefix + path;
  }

  return Promise.all(attachments.map(async (item, index) => {
    if (item.kind !== 'sticker' && /^https?:/i.test(item.uri) && !isGiphyMedia(item.uri)) throw new Error('Tệp chat phải dùng bộ nhớ riêng.');
    if (item.kind !== 'image' && item.kind !== 'video' && item.kind !== 'gif' && item.kind !== 'sticker') throw new Error('Loại tệp chưa được hỗ trợ.');
    const uri = await store(item.uri, String(index), item.mimeType);
    const thumbnailUri = item.thumbnailUri && item.thumbnailUri !== item.uri
      ? await store(item.thumbnailUri, `${index}-thumb`, 'image/jpeg') : uri;
    return { ...item, uri, thumbnailUri };
  }));
}
