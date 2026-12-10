import { File } from 'expo-file-system';
import type { Model3DType } from '@/shared/Model3DView';
import { modelAsset } from './modelAssets';

export async function loadModelDataUri(model: Model3DType): Promise<string> {
  const { localUri } = await modelAsset(model).downloadAsync();
  if (!localUri) throw new Error('3D model is unavailable on this device.');
  const encoded = await new File(localUri).base64();
  return 'data:model/gltf-binary;base64,' + encoded;
}
