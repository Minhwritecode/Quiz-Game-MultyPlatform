// One deferred entry keeps Metro from lifting Three and its loaders into the
// initial common chunk shared by all routes, even on devices without WebGL.
export { default as Model3DCanvas } from '@/shared/Model3DCanvas.web';
export { default as AuthCosmicCanvas } from '@/shared/visuals/AuthCosmicCanvas.web';
export { default as PapyrusCanvas } from '@/shared/visuals/PapyrusCanvas.web';
export { default as PapyrusSplashCanvas } from '@/shared/visuals/PapyrusSplashCanvas.web';
export { default as QuestArenaCanvas } from '@/shared/visuals/QuestArenaCanvas.web';
export { default as RpgCombatCanvas } from '@/shared/visuals/RpgCombatCanvas.web';
export { default as AlchemyCanvas } from '@/features/alchemy/AlchemyCanvas';
export { default as ForgeCanvas } from '@/features/forge/ForgeCanvas';
