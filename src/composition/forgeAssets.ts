import model from '../../assets/models/runeforge.glb';
import decoder from '../../assets/models/forge-decoder.bin';
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';

async function assetUrl(moduleId: number, mime: string) {
  const asset = Asset.fromModule(moduleId);
  if (Platform.OS === 'web') return asset.uri;
  const { localUri } = await asset.downloadAsync();
  if (!localUri) throw new Error('Missing forge asset');
  return 'data:' + mime + ';base64,' + await new File(localUri).base64();
}

export function forgeAssets() {
  return Promise.all([
    assetUrl(model, 'model/gltf-binary'),
    assetUrl(decoder, 'text/javascript'),
  ]);
}
