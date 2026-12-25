import { previewSafe } from '../server/preview-mirror.mjs';
import { handleWall } from '../server/v2-api.mjs';
export default previewSafe(handleWall);
