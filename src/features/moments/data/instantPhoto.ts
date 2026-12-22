import { Platform } from 'react-native';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as Picker from 'expo-image-picker';
import { File } from 'expo-file-system';

function release(uri: string) {
  if (Platform.OS === 'web') {
    if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
  } else if (uri.startsWith('file:')) {
    try {
      new File(uri).delete();
    } catch {
      /* OS-managed temporary cache */
    }
  }
}

// Always re-encode the pixels before sharing. Never upload the source file or EXIF.
async function jpeg({ uri, width, height }: { uri: string; width: number; height: number }) {
  const context = ImageManipulator.manipulate(uri);
  try {
    if (Math.max(width, height) > 1440) context.resize(width > height ? { width: 1440 } : { height: 1440 });
    const frame = await context.renderAsync();
    try {
      const result = await frame.saveAsync({ format: SaveFormat.JPEG, compress: 0.78, base64: true });
      release(result.uri);
      if (!result.base64 || result.base64.length > 2796204) throw Error('image size');
      context.resize(width > height ? { width: 100 } : { height: 100 });
      const thumbnail = await context.renderAsync();
      try {
        const small = await thumbnail.saveAsync({ format: SaveFormat.JPEG, compress: 0.6, base64: true });
        release(small.uri);
        return {
          bytes: result.base64,
          preview: small.base64 && small.base64.length <= 16384 ? small.base64 : null,
        };
      } finally {
        thumbnail.release();
      }
    } finally {
      frame.release();
    }
  } finally {
    context.release();
  }
}

export async function pickInstantPhoto() {
  const result = await Picker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  if (!result.canceled && result.assets[0]) return jpeg(result.assets[0]);
}

export async function prepareCameraPhoto(shot: { uri: string; width: number; height: number }) {
  try {
    return await jpeg(shot);
  } finally {
    release(shot.uri);
  }
}
