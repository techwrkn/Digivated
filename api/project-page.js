import { previewSafe } from '../server/preview-mirror.mjs';
import { makeLaunchHandler } from '../server/launch-pages.mjs';
export default previewSafe(makeLaunchHandler());
