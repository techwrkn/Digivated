import { previewSafe } from '../server/preview-mirror.mjs';
import { handleReviews } from '../server/v2-api.mjs';
export default previewSafe(handleReviews);
