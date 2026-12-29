// The numbers the public API promises. The server keeps them, and the reference and /openapi.json print them.
export const API_VERSION = '1.0.0';
/** Requests a minute, and how long a finished answer is kept for the same Idempotency-Key. */
export const LIMITS = { visitor: 120, maker: 240, idempotencyHours: 24, testMinutes: 10 };
/** A key anyone can use. It speaks for a made-up maker and is no secret: sandbox.mjs answers for it. */
export const TEST_KEY = 'dgk_test';
/** The one product and the maker everyone has there. They have no pages, so their links open the guide. */
export const EXAMPLE = { slug: 'example-app', handle: 'example', guide: '/developers/api#sandbox' };
/** Where every request counts as sent with the test key, for apps that connect by address alone. */
export const SANDBOX = { mcp: 'https://digivated.com/mcp/sandbox', api: 'https://digivated.com/api/sandbox/v1' };
/** The same server with no prices or payment links, for app directories and teams where nothing may be bought from a chat. */
export const NO_PAYMENTS = 'https://digivated.com/mcp/no-payments';
