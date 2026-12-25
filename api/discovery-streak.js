import { previewSafe } from '../server/preview-mirror.mjs';
import { handleDiscovery } from '../server/v2-api.mjs';
export default previewSafe(handleDiscovery);
