import { previewSafe } from '../server/preview-mirror.mjs';
import { makePublicHandler } from '../server/public-community.mjs';
export default previewSafe(makePublicHandler('projects'));
