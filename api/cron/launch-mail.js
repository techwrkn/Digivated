import { handleCron } from '../../server/v2-api.mjs';

export const dynamic = 'force-dynamic';
export const GET = handleCron('launch-mail');
export default GET;
