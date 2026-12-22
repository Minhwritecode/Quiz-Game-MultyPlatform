import { lazy } from 'react';

export const ForgeCanvas = lazy(async () => ({ default: (await import('./webScenes.web')).ForgeCanvas }));
export const AlchemyCanvas = lazy(async () => ({ default: (await import('./webScenes.web')).AlchemyCanvas }));
