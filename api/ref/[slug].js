import { previewSafe } from '../../server/preview-mirror.mjs';
import { handleReferral } from '../../server/v2-api.mjs';
export default previewSafe(handleReferral);
