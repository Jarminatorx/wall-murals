import { fileURLToPath } from 'node:url';
import { compilePack } from '@foundryvtt/foundryvtt-cli';

export const SCENES = fileURLToPath(new URL('scenes', import.meta.url));

export const compileScenes = (dest, options) => compilePack(SCENES, dest, options);
