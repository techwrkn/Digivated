import { previewSafe } from '../server/preview-mirror.mjs';
import { makeAdminHandler } from '../server/admin-handler.mjs';
export default previewSafe(makeAdminHandler());
