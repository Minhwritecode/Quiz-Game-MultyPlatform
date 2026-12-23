import {
  MAX_SOCIAL_MEDIA_BYTES,
  RESUMABLE_VIDEO_THRESHOLD_BYTES,
  resumableStorageEndpoint,
  shouldUseResumableVideoUpload,
  storageUploadErrorMessage,
} from './storageUpload';

test('uses Supabase direct storage hostname for hosted projects', () => {
  expect(resumableStorageEndpoint('https://example-ref.supabase.co'))
    .toBe('https://example-ref.storage.supabase.co/storage/v1/upload/resumable');
});

test('keeps custom proxy host and existing base path for resumable upload', () => {
  expect(resumableStorageEndpoint('https://storage.example.test/supabase/'))
    .toBe('https://storage.example.test/supabase/storage/v1/upload/resumable');
});

test('uses TUS only for web videos larger than the recommended 6 MiB threshold', () => {
  expect(shouldUseResumableVideoUpload({
    platform: 'web',
    contentType: 'video/mp4',
    size: RESUMABLE_VIDEO_THRESHOLD_BYTES + 1,
  })).toBe(true);
  expect(shouldUseResumableVideoUpload({ platform: 'web', contentType: 'image/jpeg', size: MAX_SOCIAL_MEDIA_BYTES }))
    .toBe(false);
  expect(shouldUseResumableVideoUpload({
    platform: 'native',
    contentType: 'video/mp4',
    size: MAX_SOCIAL_MEDIA_BYTES,
  })).toBe(false);
});

test('maps storage failures to actionable messages', () => {
  expect(storageUploadErrorMessage(413, 'Payload too large')).toContain('50 MB');
  expect(storageUploadErrorMessage(403, 'permission denied')).toContain('đăng nhập lại');
  expect(storageUploadErrorMessage(415, 'unsupported content type')).toContain('MP4, WebM hoặc MOV');
  expect(storageUploadErrorMessage(503, 'upstream unavailable')).toContain('đang bận');
});
