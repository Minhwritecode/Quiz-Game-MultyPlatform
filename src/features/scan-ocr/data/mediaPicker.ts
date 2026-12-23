import * as ImagePicker from 'expo-image-picker';
import { File as ExpoFile } from 'expo-file-system';
import { Platform } from 'react-native';
import { supabase, supabaseConfig } from '@/core/network/supabase';
import type { SocialMediaItem } from '@/features/social/domain/models';
import {
  MAX_SOCIAL_MEDIA_BYTES,
  RESUMABLE_CHUNK_BYTES,
  shouldUseResumableVideoUpload,
  resumableStorageEndpoint,
  storageUploadErrorMessage,
} from './storageUpload';

export interface PickedStoryMedia {
  mediaType: 'image' | 'video';
  uri: string;
  thumbnailUri: string | null;
  durationSec?: number;
}

export interface StoryMediaDraft {
  mediaType: 'text' | 'image' | 'video';
  imageUri: string | null;
  videoUri: string | null;
  thumbnailUri: string | null;
}

const STORAGE_BUCKET = 'papyrus-media';
const VIDEO_IDB_PREFIX = 'idb-video://';
const MEDIA_IDB_NAME = 'papyrus_story_media_v1';
const MEDIA_IDB_STORE = 'videos';
let mediaDbPromise: Promise<IDBDatabase | null> | null = null;
const liveBlobUrlCache = new Map<string, string>();

async function ensureSupabaseStorageSessionUid(): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const uid = sessionData.session?.user?.id;
    if (uid) return uid;
    const { data: refreshed } = await supabase.auth.refreshSession();
    return refreshed.session?.user?.id ?? null;
  } catch {
    return null;
  }
}

export async function uploadMediaBlobToSupabaseStorage(
  blob: Blob,
  folder: 'covers' | 'avatars' | 'stories' | 'posts',
  ext: string,
  contentType: string
): Promise<string | null> {
  if (!supabase) return null;
  try {
    const uid = await ensureSupabaseStorageSessionUid();
    if (!uid) return null;
    const safeExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'bin';
    const objectPath = `${folder}/${uid}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${safeExt}`;
    const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(objectPath, blob, {
      contentType,
      cacheControl: '86400',
      upsert: true,
    });
    if (error) return null;
    const { data } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(objectPath);
    return data?.publicUrl || null;
  } catch {
    return null;
  }
}

export async function uploadDataUrlToSupabaseStorage(
  dataUrl: string,
  folder: 'covers' | 'avatars' | 'stories' | 'posts',
  ext = 'jpg'
): Promise<string | null> {
  if (!dataUrl || !dataUrl.startsWith('data:')) {
    return /^https?:\/\//i.test(dataUrl) ? dataUrl : null;
  }
  try {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    return await uploadMediaBlobToSupabaseStorage(
      blob,
      folder,
      ext,
      blob.type || 'image/jpeg'
    );
  } catch {
    return null;
  }
}

function openMediaIdb(): Promise<IDBDatabase | null> {
  if (Platform.OS !== 'web' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (mediaDbPromise) return mediaDbPromise;
  mediaDbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(MEDIA_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(MEDIA_IDB_STORE)) {
          db.createObjectStore(MEDIA_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return mediaDbPromise;
}

async function saveVideoBlobToIdb(file: Blob): Promise<string | null> {
  const db = await openMediaIdb();
  if (!db) return null;
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const key = `${VIDEO_IDB_PREFIX}${id}`;
  const ok = await new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(MEDIA_IDB_STORE, 'readwrite');
      tx.objectStore(MEDIA_IDB_STORE).put(file, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
  if (!ok) return null;
  if (typeof URL !== 'undefined') {
    liveBlobUrlCache.set(key, URL.createObjectURL(file));
  }
  return key;
}

async function loadVideoBlobFromIdb(uri: string): Promise<Blob | null> {
  if (Platform.OS !== 'web' || !uri.startsWith(VIDEO_IDB_PREFIX)) return null;
  const db = await openMediaIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MEDIA_IDB_STORE, 'readonly');
      const req = tx.objectStore(MEDIA_IDB_STORE).get(uri);
      req.onsuccess = () => resolve(req.result instanceof Blob ? req.result : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Synchronous fast-path check so `https://` cloud videos and warm cached blobs
 * mount `<video>` immediately on frame 1 inside the user's tap gesture.
 */
export function getImmediatePlayableVideoUri(rawUri?: string | null): string | null {
  if (!rawUri) return null;
  const cached = liveBlobUrlCache.get(rawUri);
  if (cached) return cached;
  if (/^https?:\/\//i.test(rawUri) || rawUri.startsWith('blob:')) {
    return rawUri;
  }
  return null;
}

/**
 * Resolves `idb-video://...`, `https://...`, `data:video/...`, or in-session `blob:...`
 * into a live browser-playable URL for `<video>` on iOS Safari & Desktop Web.
 */
export async function resolvePlayableVideoUri(rawUri?: string | null): Promise<string | null> {
  if (!rawUri) return null;
  if (Platform.OS !== 'web') return rawUri;

  const immediate = getImmediatePlayableVideoUri(rawUri);
  if (immediate) return immediate;

  if (rawUri.startsWith(VIDEO_IDB_PREFIX)) {
    const blob = await loadVideoBlobFromIdb(rawUri);
    if (!blob || typeof URL === 'undefined') return null;
    const objectUrl = URL.createObjectURL(blob);
    liveBlobUrlCache.set(rawUri, objectUrl);
    return objectUrl;
  }

  if (rawUri.startsWith('data:video/')) {
    const cacheKey = rawUri.slice(0, 96);
    const cached = liveBlobUrlCache.get(cacheKey);
    if (cached) return cached;
    try {
      const res = await fetch(rawUri);
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      liveBlobUrlCache.set(cacheKey, objectUrl);
      return objectUrl;
    } catch {
      return rawUri;
    }
  }

  return rawUri;
}

function pickWebFileFast(accept: string): Promise<File | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    input.style.opacity = '0';
    document.body.appendChild(input);

    let settled = false;
    const finish = (file: File | null) => {
      if (settled) return;
      settled = true;
      setTimeout(() => {
        try {
          document.body.removeChild(input);
        } catch {
          // Ignore
        }
      }, 400);
      resolve(file);
    };

    input.onchange = () => {
      finish(input.files?.[0] ?? null);
    };
    input.oncancel = () => finish(null);
    input.click();
  });
}

function cropAndCompressFileFastWeb(
  file: File,
  targetW: number,
  targetH: number,
  quality = 0.82
): Promise<{ blob: Blob | null; previewUrl: string }> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return Promise.reject(new Error('Không thể xử lý tệp ảnh trên môi trường này.'));
  }
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      try {
        const sw = img.naturalWidth || img.width || targetW;
        const sh = img.naturalHeight || img.height || targetH;
        const scale = Math.max(targetW / sw, targetH / sh);
        const drawW = Math.round(sw * scale);
        const drawH = Math.round(sh * scale);
        const dx = Math.round((targetW - drawW) / 2);
        const dy = Math.round((targetH - drawH) / 2);

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Không thể khởi tạo bộ xử lý ảnh.'));
          return;
        }
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, dx, dy, drawW, drawH);
        const previewUrl = canvas.toDataURL('image/jpeg', quality);
        URL.revokeObjectURL(objectUrl);
        if (typeof canvas.toBlob === 'function') {
          canvas.toBlob(
            (blob) => {
              resolve({ blob, previewUrl });
            },
            'image/jpeg',
            quality
          );
        } else {
          resolve({ blob: null, previewUrl });
        }
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Không thể xử lý tệp ảnh đã chọn.'));
    };
    img.src = objectUrl;
  });
}

/**
 * Extracts ONLY a crisp JPEG cover image from a video URL/DataURI on Web
 * while keeping 100% of the original video duration untouched.
 */
function captureFirstVideoFrameWeb(videoSrc: string): Promise<{ thumbnailUri: string; durationSec?: number }> {
  if (typeof document === 'undefined') {
    return Promise.resolve({ thumbnailUri: '' });
  }
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    if (/^https?:\/\//i.test(videoSrc)) {
      video.crossOrigin = 'anonymous';
    }

    let done = false;
    const finish = (thumb: string, dur?: number) => {
      if (done) return;
      done = true;
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // Ignore
      }
      const validDur = dur && Number.isFinite(dur) && dur > 0 ? Math.ceil(dur) : undefined;
      resolve({ thumbnailUri: thumb, durationSec: validDur });
    };

    const timer = setTimeout(() => {
      const validDur =
        Number.isFinite(video.duration) && video.duration > 0 ? Math.ceil(video.duration) : undefined;
      finish('', validDur);
    }, 7000);

    const drawFrame = () => {
      clearTimeout(timer);
      const realDur =
        Number.isFinite(video.duration) && video.duration > 0 ? Math.ceil(video.duration) : undefined;
      try {
        const vw = video.videoWidth || 540;
        const vh = video.videoHeight || 960;
        const maxH = 720;
        const scale = Math.min(1, maxH / Math.max(vw, vh));
        const cw = Math.max(180, Math.round(vw * scale));
        const ch = Math.max(320, Math.round(vh * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, cw, ch);
          const thumb = canvas.toDataURL('image/jpeg', 0.84);
          finish(thumb, realDur);
          return;
        }
      } catch {
        // Fallback
      }
      finish('', realDur);
    };

    video.onloadeddata = () => {
      if (Number.isFinite(video.duration) && video.duration > 0.25) {
        video.currentTime = 0.15;
      } else {
        drawFrame();
      }
    };
    video.onseeked = drawFrame;
    video.onerror = () => {
      clearTimeout(timer);
      finish('');
    };
    video.src = videoSrc;
  });
}

export async function compressCoverImageFileWeb(
  file: File,
  onInstantPreview?: (previewUrl: string) => void
): Promise<string> {
  const { blob, previewUrl } = await cropAndCompressFileFastWeb(file, 960, 320, 0.82);
  onInstantPreview?.(previewUrl);
  const cloudUrl = blob
    ? await uploadMediaBlobToSupabaseStorage(blob, 'covers', 'jpg', 'image/jpeg')
    : await uploadDataUrlToSupabaseStorage(previewUrl, 'covers', 'jpg');
  return cloudUrl || previewUrl;
}

export async function compressAvatarImageFileWeb(
  file: File,
  onInstantPreview?: (previewUrl: string) => void
): Promise<string> {
  const { blob, previewUrl } = await cropAndCompressFileFastWeb(file, 260, 260, 0.84);
  onInstantPreview?.(previewUrl);
  const cloudUrl = blob
    ? await uploadMediaBlobToSupabaseStorage(blob, 'avatars', 'jpg', 'image/jpeg')
    : await uploadDataUrlToSupabaseStorage(previewUrl, 'avatars', 'jpg');
  return cloudUrl || previewUrl;
}

/**
 * Picks & uploads a Profile Cover Photo using zero-copy objectURL canvas compression
 * so the preview displays in <120ms and binary Blob uploads directly to `papyrus-media`.
 */
export async function pickCoverImageDataUrl(
  onInstantPreview?: (previewUrl: string) => void
): Promise<string | null> {
  if (Platform.OS === 'web') {
    const file = await pickWebFileFast('image/*');
    if (!file) return null;
    return await compressCoverImageFileWeb(file, onInstantPreview);
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [16, 6],
    quality: 0.8,
    base64: true,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  const rawUri = asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : asset.uri;
  onInstantPreview?.(rawUri);
  const cloudUrl = await uploadDataUrlToSupabaseStorage(rawUri, 'covers', 'jpg');
  return cloudUrl || rawUri;
}

export async function pickAvatarImageDataUrl(
  onInstantPreview?: (previewUrl: string) => void
): Promise<string | null> {
  if (Platform.OS === 'web') {
    const file = await pickWebFileFast('image/*');
    if (!file) return null;
    return await compressAvatarImageFileWeb(file, onInstantPreview);
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.84,
    base64: true,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  const rawUri = asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : asset.uri;
  onInstantPreview?.(rawUri);
  const cloudUrl = await uploadDataUrlToSupabaseStorage(rawUri, 'avatars', 'jpg');
  return cloudUrl || rawUri;
}

export async function pickStoryMedia(kind: 'image' | 'video'): Promise<PickedStoryMedia | null> {
  if (Platform.OS === 'web') {
    if (kind === 'video' && typeof document !== 'undefined') {
      return new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'video/mp4,video/webm,video/quicktime,video/*';
        input.style.position = 'fixed';
        input.style.left = '-9999px';
        input.style.opacity = '0';
        document.body.appendChild(input);
        const cleanup = () => {
          setTimeout(() => {
            try {
              document.body.removeChild(input);
            } catch {
              // Ignore
            }
          }, 400);
        };
        input.onchange = async () => {
          const file = input.files?.[0];
          cleanup();
          if (!file) {
            resolve(null);
            return;
          }
          const objectUrl = URL.createObjectURL(file);
          const { thumbnailUri, durationSec } = await captureFirstVideoFrameWeb(objectUrl);

          const idbUri = await saveVideoBlobToIdb(file);
          if (idbUri) URL.revokeObjectURL(objectUrl);
          resolve({
            mediaType: 'video',
            uri: idbUri || objectUrl,
            thumbnailUri: thumbnailUri || null,
            durationSec,
          });
        };
        input.oncancel = () => {
          cleanup();
          resolve(null);
        };
        input.click();
      });
    }

    const file = await pickWebFileFast('image/*');
    if (!file) return null;
    const { previewUrl } = await cropAndCompressFileFastWeb(file, 540, 960, 0.82);
    return { mediaType: 'image', uri: previewUrl, thumbnailUri: previewUrl };
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: kind === 'video' ? ['videos'] : ['images'],
    quality: 0.85,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  const isVid = asset.type === 'video' || kind === 'video';
  return {
    mediaType: isVid ? 'video' : 'image',
    uri: asset.uri,
    thumbnailUri: isVid ? null : asset.uri,
    durationSec: asset.duration ? Math.ceil(asset.duration / 1000) : undefined,
  };
}

type SocialMediaFolder = 'stories' | 'posts';
type UploadProgress = (percent: number) => void;
type StagedUpload = { promise: Promise<string>; listeners: Set<UploadProgress> };
const stagedMedia = new Map<string, StagedUpload>();

/** Start uploads while the composer is open and reuse them when publishing. */
export async function stageSocialMedia(
  uri: string | null | undefined,
  folder: SocialMediaFolder,
  fallbackType: string,
  onProgress?: UploadProgress,
): Promise<string | null> {
  if (!uri) return null;
  if (/^https:\/\//i.test(uri)) {
    onProgress?.(100);
    return uri;
  }
  if (!supabase) throw new Error('Ứng dụng chưa được cấu hình lưu trữ đám mây.');
  const { data, error } = await supabase.auth.getSession();
  const uid = data.session?.user.id;
  if (error || !uid) throw new Error('Phiên đăng nhập đã hết. Hãy đăng nhập lại để tải tệp.');
  const cacheKey = JSON.stringify([uid, folder, uri]);
  const cached = stagedMedia.get(cacheKey);
  if (cached) {
    if (onProgress) cached.listeners.add(onProgress);
    try {
      return await cached.promise;
    } finally {
      if (onProgress) cached.listeners.delete(onProgress);
    }
  }
  const listeners = new Set<UploadProgress>();
  if (onProgress) listeners.add(onProgress);
  const task = uploadSelectedMedia(uri, folder, fallbackType, uid, (percent) => {
    listeners.forEach((listener) => listener(percent));
  }).catch((cause: unknown) => {
    stagedMedia.delete(cacheKey);
    throw cause;
  });
  stagedMedia.set(cacheKey, { promise: task, listeners });
  if (stagedMedia.size > 64) stagedMedia.delete(stagedMedia.keys().next().value!);
  try {
    return await task;
  } finally {
    if (onProgress) listeners.delete(onProgress);
  }
}

async function uploadSelectedMedia(
  uri: string,
  folder: SocialMediaFolder,
  fallbackType: string,
  uid: string,
  onProgress?: UploadProgress,
): Promise<string> {
  let source = uri;
  let body: Blob | ArrayBuffer;
  let type: string;
  if (source.startsWith(VIDEO_IDB_PREFIX)) {
    const stored = await loadVideoBlobFromIdb(source);
    if (stored) {
      body = stored;
      type = stored.type || fallbackType;
    } else {
      const playable = await resolvePlayableVideoUri(source);
      if (!playable) throw new Error('Không đọc được video đã chọn. Hãy chọn lại tệp.');
      source = playable;
      const response = await fetch(source);
      if (!response.ok) throw new Error('Không đọc được video đã chọn. Hãy chọn lại tệp.');
      body = await response.blob();
      type = body.type || fallbackType;
    }
  } else if (/^(file|content):/i.test(source)) {
    const file = new ExpoFile(source);
    type = file.type || fallbackType;
    body = Platform.OS === 'web' && type.startsWith('video/') ? file : await file.arrayBuffer();
  } else {
    const response = await fetch(source);
    if (!response.ok) throw new Error('Không đọc được tệp đã chọn. Hãy chọn lại tệp.');
    body = await response.blob();
    type = body.type || fallbackType;
  }
  const size = body instanceof ArrayBuffer ? body.byteLength : body.size;
  if (size > MAX_SOCIAL_MEDIA_BYTES) {
    throw new Error('Tệp vượt giới hạn 50 MB của Papyrus. Hãy nén hoặc cắt video rồi thử lại.');
  }
  const extension = type.includes('video/webm') ? 'webm'
    : type.includes('video/quicktime') ? 'mov'
      : type.includes('video/') ? 'mp4'
        : type.includes('png') ? 'png' : type.includes('webp') ? 'webp'
          : type.includes('gif') ? 'gif' : type.includes('svg') ? 'svg' : 'jpg';
  const isResumable = shouldUseResumableVideoUpload({
    platform: Platform.OS === 'web' ? 'web' : 'native',
    contentType: type,
    size,
  });
  const objectPath = isResumable
    ? `${folder}/${uid}/${stableUploadPath(source, size, type)}.${extension}`
    : `${folder}/${uid}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${extension}`;
  const client = supabase;
  if (!client) throw new Error('Ứng dụng chưa được cấu hình lưu trữ đám mây.');
  onProgress?.(1);
  try {
    if (isResumable && !(body instanceof ArrayBuffer)) {
      await uploadResumableVideo(body, objectPath, type, client, onProgress);
    } else {
      const result = await client.storage.from(STORAGE_BUCKET).upload(objectPath, body, {
        contentType: type,
        cacheControl: '86400',
        upsert: false,
      });
      if (result.error) throw result.error;
    }
  } catch (error) {
    const candidate = error as {
      statusCode?: string | number;
      message?: string;
      originalResponse?: { getStatus?: () => number; getBody?: () => string };
    };
    const status = Number(candidate.originalResponse?.getStatus?.() ?? candidate.statusCode);
    const detail = candidate.originalResponse?.getBody?.() || candidate.message || '';
    throw new Error(storageUploadErrorMessage(Number.isFinite(status) ? status : undefined, detail));
  }
  onProgress?.(100);
  return client.storage.from(STORAGE_BUCKET).getPublicUrl(objectPath).data.publicUrl;
}

function stableUploadPath(source: string, size: number, type: string): string {
  const input = `${source}|${size}|${type}`;
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `video-${(hash >>> 0).toString(36)}`;
}

async function uploadResumableVideo(
  file: Blob,
  objectPath: string,
  type: string,
  client: NonNullable<typeof supabase>,
  onProgress?: UploadProgress,
): Promise<void> {
  const config = supabaseConfig;
  if (!config) throw new Error('Ứng dụng chưa được cấu hình lưu trữ đám mây.');
  const sessionResult = await client.auth.getSession();
  let session = sessionResult.data.session;
  if (sessionResult.error) throw sessionResult.error;
  if (!session || (session.expires_at && session.expires_at * 1000 <= Date.now() + 60_000)) {
    const refreshed = await client.auth.refreshSession();
    if (refreshed.error || !refreshed.data.session) {
      throw refreshed.error ?? new Error('Storage upload requires a valid login.');
    }
    session = refreshed.data.session;
  }
  if (!session) throw new Error('Storage upload requires a valid login.');

  const { Upload } = await import('tus-js-client');
  await new Promise<void>((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint: resumableStorageEndpoint(config.url),
      headers: {
        authorization: `Bearer ${session.access_token}`,
        apikey: config.anonKey,
        'x-upsert': 'true',
      },
      metadata: {
        bucketName: STORAGE_BUCKET,
        objectName: objectPath,
        contentType: type,
        cacheControl: '86400',
      },
      chunkSize: RESUMABLE_CHUNK_BYTES,
      retryDelays: [0, 3_000, 5_000, 10_000, 20_000],
      storeFingerprintForResuming: true,
      removeFingerprintOnSuccess: true,
      fingerprint: async () => `papyrus:${config.url}:${objectPath}:${file.size}:${type}`,
      onProgress: (sent, total) => onProgress?.(Math.min(99, Math.round((sent / Math.max(total, 1)) * 100))),
      onError: reject,
      onSuccess: () => resolve(),
    });
    void upload.findPreviousUploads().then((previous) => {
      if (previous.length) upload.resumeFromPreviousUpload(previous[0]!);
      upload.start();
    }).catch(reject);
  });
}

export async function preparePostMedia(
  items: SocialMediaItem[],
  onProgress?: UploadProgress,
): Promise<SocialMediaItem[]> {
  return Promise.all(items.map(async (item, index) => {
    const report = (value: number) => onProgress?.(Math.round(((index + value / 100) / Math.max(items.length, 1)) * 100));
    const localUri = /^(file:|content:|blob:|data:|idb-video:)/i.test(item.uri);
    const fallback = item.mimeType || (item.kind === 'video' ? 'video/mp4' : 'image/jpeg');
    const uri = localUri ? await stageSocialMedia(item.uri, 'posts', fallback, (value) => report(value * 0.85)) : item.uri;
    if (!uri) throw new Error('Không đọc được tệp bài viết.');
    const thumb = item.thumbnailUri === item.uri ? uri
      : item.thumbnailUri && /^(file:|content:|blob:|data:|idb-video:)/i.test(item.thumbnailUri)
        ? await stageSocialMedia(item.thumbnailUri, 'posts', 'image/jpeg', (value) => report(85 + value * 0.15)) : item.thumbnailUri;
    report(100);
    return { ...item, uri, thumbnailUri: thumb };
  }));
}

/** Upload local story files before publishing so cloud viewers can open them on every device. */
export async function prepareStoryMedia(draft: StoryMediaDraft, onProgress?: UploadProgress): Promise<StoryMediaDraft> {
  if (draft.mediaType === 'video') {
    const [videoUri, thumbnailUri] = await Promise.all([
      stageSocialMedia(draft.videoUri, 'stories', 'video/mp4', (value) => onProgress?.(Math.round(value * 0.9))),
      stageSocialMedia(draft.thumbnailUri, 'stories', 'image/jpeg', (value) => onProgress?.(Math.round(90 + value * 0.1))),
    ]);
    onProgress?.(100);
    return { ...draft, videoUri, thumbnailUri, imageUri: thumbnailUri };
  }
  if (draft.mediaType === 'image') {
    const imageUri = await stageSocialMedia(draft.imageUri, 'stories', 'image/jpeg', onProgress);
    const thumbnailUri = draft.thumbnailUri === draft.imageUri
      ? imageUri
      : await stageSocialMedia(draft.thumbnailUri, 'stories', 'image/jpeg', onProgress);
    onProgress?.(100);
    return { ...draft, imageUri, thumbnailUri };
  }
  return draft;
}
