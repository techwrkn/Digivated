import { previewSafe } from '../server/preview-mirror.mjs';
import { makeSubmissionHandler } from '../server/submissions.mjs';
export default previewSafe(makeSubmissionHandler());
