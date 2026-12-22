import { Platform } from 'react-native';
import { getDocumentAsync } from 'expo-document-picker';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { supabase } from '@/core/network/supabase';

export type Media = { name: string; bytes: ArrayBuffer; uri: string; peaks?: number[] };
export async function studioAction(op: 'list' | 'draft' | 'enable' | 'disable', input: object) {
  if (!supabase) throw Error();
  const { data, error } = await supabase.rpc('note_music_studio', { p_action: op, p_input: input });
  if (error) throw error;
  return data;
}
export async function uploadStudioFile(id: string, bytes: ArrayBuffer, isCover: boolean) {
  if (!supabase) throw Error();
  const { error } = await supabase.storage
    .from(isCover ? 'note-covers' : 'note-music')
    .upload(id + (isCover ? '.jpg' : '.mp3'), bytes, { contentType: isCover ? 'image/jpeg' : 'audio/mpeg' });
  if (error) throw error;
}
export async function readFile(cover: boolean): Promise<Media | undefined> {
  const result = await getDocumentAsync({
    type: cover ? ['image/jpeg', 'image/png'] : ['audio/mpeg', 'audio/mp3'],
    copyToCacheDirectory: true,
  });
  if (result.canceled) return;
  const file = result.assets[0]!;
  if ((file.size ?? 0) > (cover ? 8 : 2) * 1024 * 1024) throw Error();
  if (cover) {
    const context = ImageManipulator.manipulate(file.uri);
    try {
      const original = await context.renderAsync();
      const { width, height } = original;
      original.release();
      const size = Math.min(width, height);
      context
        .crop({
          originX: Math.floor((width - size) / 2),
          originY: Math.floor((height - size) / 2),
          width: size,
          height: size,
        })
        .resize({ width: 480 });
      const frame = await context.renderAsync();
      try {
        const { uri } = await frame.saveAsync({ format: SaveFormat.JPEG, compress: 0.82 });
        const bytes =
          Platform.OS === 'web' ? await (await fetch(uri)).arrayBuffer() : await new File(uri).arrayBuffer();
        if (bytes.byteLength > 524288) throw Error();
        return { uri, name: file.name, bytes };
      } finally {
        frame.release();
      }
    } finally {
      context.release();
    }
  }
  const bytes =
    Platform.OS === 'web' ? await file.file!.arrayBuffer() : await new File(file.uri).arrayBuffer();
  const header = new Uint8Array(bytes);
  if (
    bytes.byteLength > 2097152 ||
    bytes.byteLength < 128 ||
    !(
      (header[0] === 255 && (header[1]! & 224) === 224) ||
      (header[0] === 73 && header[1] === 68 && header[2] === 51)
    )
  )
    throw Error();
  let peaks: number[] | undefined;
  if (Platform.OS === 'web' && typeof OfflineAudioContext !== 'undefined') {
    const samples = (
      await new OfflineAudioContext(1, 1, 16000).decodeAudioData(bytes.slice(0))
    ).getChannelData(0);
    peaks = Array.from({ length: 64 }, (_, i) => {
      let value = 0;
      for (let j = Math.floor((samples.length * i) / 64); j < (samples.length * (i + 1)) / 64; j += 8)
        value = Math.max(value, Math.abs(samples[j]!));
      return Math.min(100, Math.round(100 * value));
    });
  }
  return { name: file.name, uri: file.uri, bytes, peaks };
}
