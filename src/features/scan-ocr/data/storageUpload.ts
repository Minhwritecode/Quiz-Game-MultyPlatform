export const MAX_SOCIAL_MEDIA_BYTES = 50 * 1024 * 1024;
export const RESUMABLE_VIDEO_THRESHOLD_BYTES = 6 * 1024 * 1024;
export const RESUMABLE_CHUNK_BYTES = 6 * 1024 * 1024;

export function shouldUseResumableVideoUpload(input: {
  platform: 'web' | 'native';
  contentType: string;
  size: number;
}): boolean {
  return input.platform === 'web'
    && input.contentType.toLowerCase().startsWith('video/')
    && input.size > RESUMABLE_VIDEO_THRESHOLD_BYTES;
}

export function resumableStorageEndpoint(supabaseUrl: string): string {
  const url = new URL(supabaseUrl);
  if (url.hostname.endsWith('.supabase.co') && !url.hostname.endsWith('.storage.supabase.co')) {
    url.hostname = url.hostname.replace(/\.supabase\.co$/, '.storage.supabase.co');
  }
  const root = url.pathname.replace(/\/+$/, '');
  url.pathname = `${root}/storage/v1/upload/resumable`;
  url.search = '';
  url.hash = '';
  return url.toString();
}

export function storageUploadErrorMessage(status: number | undefined, detail: string): string {
  const message = detail.toLowerCase();
  if (status === 413 || /payload too large|file size limit|maximum file size|object exceeds/i.test(detail)) {
    return 'Tệp vượt giới hạn 50 MB của Papyrus. Hãy nén hoặc cắt video rồi thử lại.';
  }
  if (status === 401 || status === 403 || /unauthorized|jwt|permission denied/i.test(message)) {
    return 'Phiên đăng nhập hết hạn hoặc tài khoản chưa có quyền tải tệp. Hãy đăng nhập lại.';
  }
  if (status === 415 || /mime|content.?type|unsupported media/i.test(message)) {
    return 'Định dạng video chưa được hỗ trợ. Hãy dùng MP4, WebM hoặc MOV.';
  }
  if (status === 409) return 'Tệp này đang được tải lên ở nơi khác. Hãy thử lại sau giây lát.';
  if (status && status >= 500) return 'Supabase Storage đang bận. Tệp còn trong trình soạn thảo, hãy thử lại sau.';
  if (status) return `Supabase Storage từ chối tải lên (HTTP ${status}). Hãy kiểm tra dung lượng, định dạng và quyền tệp.`;
  return 'Không kết nối được Supabase Storage. Tệp còn trong trình soạn thảo, hãy thử lại.';
}
