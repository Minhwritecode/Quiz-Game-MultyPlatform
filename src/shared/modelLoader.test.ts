import { loadModelDataUri } from './modelLoader';
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

jest.mock('../../assets/models/papyrus_character_animated.glb', () => 1);
jest.mock('../../assets/models/study_sanctuary.glb', () => 2);
jest.mock('expo-asset', () => ({
  Asset: { fromModule: jest.fn((id: number) => ({
    downloadAsync: async () => ({ localUri: 'file:///model-' + id }),
  })) },
}));
jest.mock('expo-file-system', () => ({
  File: jest.fn((uri: string) => ({ base64: async () => uri.endsWith('1') ? 'YQ==' : 'Yg==' })),
}));

it('reads only the selected local GLB for the native WebView', async () => {
  expect(await loadModelDataUri('character')).toBe('data:model/gltf-binary;base64,YQ==');
  expect(Asset.fromModule).toHaveBeenCalledWith(1);
  expect(File).toHaveBeenCalledWith('file:///model-1');
  expect(await loadModelDataUri('study')).toBe('data:model/gltf-binary;base64,Yg==');
  expect(File).toHaveBeenCalledWith('file:///model-2');
});
