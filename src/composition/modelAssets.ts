import { Asset } from 'expo-asset';
import type { Model3DType } from '@/shared/Model3DView';

export function modelAsset(model: Model3DType): Asset {
  switch (model) {
    case 'character':
      return Asset.fromModule(require('../../assets/models/papyrus_character_animated.glb'));
    case 'survival':
      return Asset.fromModule(require('../../assets/models/survival_arena.glb'));
    case 'battle':
      return Asset.fromModule(require('../../assets/models/battle_colosseum.glb'));
    case 'match':
      return Asset.fromModule(require('../../assets/models/library_archives.glb'));
    case 'questEmblem':
      return Asset.fromModule(require('../../assets/models/papyrus_quest_emblem.glb'));
    case 'splashMorph':
      return Asset.fromModule(require('../../assets/models/papyrus_splash_morph.glb'));
    case 'bossGolem':
      return Asset.fromModule(require('../../assets/models/obsidian_golem_boss.glb'));
    case 'archerBow':
      return Asset.fromModule(require('../../assets/models/arcane_bow_turret.glb'));
    case 'royalScroll':
      return Asset.fromModule(require('../../assets/models/royal_papyrus_scroll.glb'));
    case 'alchemyCauldrons':
      return Asset.fromModule(require('../../assets/models/alchemy_cauldrons.glb'));
    case 'study':
    default:
      return Asset.fromModule(require('../../assets/models/study_sanctuary.glb'));
  }
}

export async function loadModelBuffer(model: Model3DType): Promise<ArrayBuffer> {
  const response = await fetch(modelAsset(model).uri);
  if (!response.ok) throw new Error('Could not load the 3D model.');
  return response.arrayBuffer();
}
