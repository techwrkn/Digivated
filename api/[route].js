import { previewSafe } from '../server/preview-mirror.mjs';
import { makePublicRouter } from '../server/public-router.mjs';
export default previewSafe(makePublicRouter());
