import { makeCreatorPageHandler } from './creator-page.mjs';
import { makeCategoryPageHandler } from './category-page.mjs';
import { makeDiscoverPageHandler } from './discover-page.mjs';
import { makeProjectIndexHandler } from './project-index.mjs';
import { makeHomePageHandler } from './home-page.mjs';
import { makeThreadPageHandler, threadSlugFromPath } from './thread-page.mjs';
import { makeLaunchQueueHandler, makeBadgeCheckHandler } from './launch-queue.mjs';
import {makeNewsHandler} from './news-handler.mjs';
import { makeNewsStoryPageHandler } from './news-story-page.mjs';
import { makeNewsFeedHandler, makeNewsPageHandler } from './news-feed-page.mjs';
import { newsIdFromPath } from '../src/lib/news-story.mjs';
import { makeStripeCheckoutHandler } from './stripe-handlers.mjs';
import { makePublicHandler } from './public-community.mjs';
import { makeSavedItemHandler } from './saved-items.mjs';
import { makeProjectViewHandler } from './project-views.mjs';
import { makeResourceViewHandler } from './resource-views.mjs';
import { makeCardInteractionHandler } from './card-interactions.mjs';
import { makeLinkVoteHandler } from './link-votes.mjs';
import { makeFeedbackPointsHandler } from './feedback-points.mjs';
import { makeDiscussionHandler } from './discussions.mjs';
import { makeThreadsHandler } from './threads.mjs';
import { makeLaunchesHandler } from './launches.mjs';
import { makeMakerStatsHandler } from './maker-stats.mjs';
import { makeCarouselHandler, makeCarouselPublishHandler } from './carousels.mjs';
import { makeProjectAccountHandler } from './project-account.mjs';
import { makeCreatorProfileHandler } from './creator-profile.mjs';
import { makeCreatorInboxHandler } from './creator-inbox.mjs';
import { makeNotificationsHandler } from './notifications-handler.mjs';
import { makeReturnEmailHandler } from './return-emails.mjs';
import { makeSiteActivityHandler } from './site-activity.mjs';
import { makeBadgeHandler } from './badge.mjs';
import { makeWallPageHandler, wallTarget } from './wall-page.mjs';
import { makeProductsHandler } from './products-page.mjs';
import { makeHelperHandler } from './helper.mjs';
import { makeAgentHandler } from './agent.mjs';
import { aiHandlers, aiPlace, lostPlace } from './mcp/routes.mjs';

// Share one deployment entry point; each handler retains its validation and response.
// Carousel routes stay on this router so the deployment does not add a serverless function.
export function defaultPublicHandlers(overrides = {}) {
  return {
    'launch-queue':makeLaunchQueueHandler(),
    'badge-check':makeBadgeCheckHandler(),
    news:makeNewsHandler(),
    'news-page': makeNewsPageHandler(),
    'news-feed': makeNewsFeedHandler(),
    'news-story-page': makeNewsStoryPageHandler(),
    'site-activity': makeSiteActivityHandler(),
    'invstr-activity': makeSiteActivityHandler({}, 'invstr'),
    'stripe-checkout': makeStripeCheckoutHandler(),
    content: makePublicHandler('content'),
    'saved-item': makeSavedItemHandler(),
    'project-views': makeProjectViewHandler(),
    'resource-views': makeResourceViewHandler(),
    'card-interactions': makeCardInteractionHandler(),
    'link-votes': makeLinkVoteHandler(),
    'feedback-points': makeFeedbackPointsHandler(),
    discussions: makeDiscussionHandler(),
    launches: makeLaunchesHandler(),
    'maker-stats': makeMakerStatsHandler(),
    threads: makeThreadsHandler(),
    carousels: makeCarouselHandler(),
    'carousel-publish': makeCarouselPublishHandler(),
    'project-account': makeProjectAccountHandler(),
    'creator-profile': makeCreatorProfileHandler(),
    'creator-page': makeCreatorPageHandler(),
    'category-page': makeCategoryPageHandler(),
    'discover-page': makeDiscoverPageHandler(),
    'project-index': makeProjectIndexHandler(),
    'home-page': makeHomePageHandler(),
    'thread-page': makeThreadPageHandler(),
    'creator-inbox': makeCreatorInboxHandler(),
    notifications: makeNotificationsHandler(),
    'return-emails': makeReturnEmailHandler(),
    badge: makeBadgeHandler(),
    helper: makeHelperHandler(),
    agent: makeAgentHandler(),
    'wall-page': makeWallPageHandler(),
    'products-page': makeProductsHandler(),
    ...aiHandlers(),
    ...overrides,
  };
}
export function makePublicRouter(handlers = defaultPublicHandlers()) {
  return (req, res) => {
    const path = new URL(req.url, 'https://digivated.invalid').pathname;
    const retiredPage = path.replace(/\/$/, '');
    if (retiredPage === '/creators' || retiredPage === '/inbox') {
      res.statusCode = 308;
      res.setHeader('Location', retiredPage === '/creators' ? '/community' : '/dashboard');
      return res.end();
    }
    // Vercel preserves the original URL for rewritten requests.
    const route = aiPlace(path) || (path === '/' ? 'home-page' : /^\/creator(?:\/[a-z0-9][a-z0-9-]{0,80})?\/?$/.test(path) || /^\/@[A-Za-z0-9_-]{1,40}\/?$/.test(path) ? 'creator-page' : /^\/categories\/[a-z0-9][a-z0-9-]{0,80}\/?$/.test(path) ? 'wall-page' : /^\/products\/?$/.test(path) ? 'products-page' : path === '/discover' ? 'discover-page' : /^\/projects\/?$/.test(path) ? 'project-index' : /^\/news\/?$/.test(path) ? 'news-page' : /^\/news\/(?:feed|atom)\.xml$/.test(path) ? 'news-feed' : /^\/sitemap(?:-core|-news)?\.xml$/.test(path) ? 'sitemap' : threadSlugFromPath(path) ? 'thread-page' : newsIdFromPath(path) ? 'news-story-page' : /^\/badge\/[^/]+\/?$/.test(path) ? 'badge' : wallTarget(path) ? 'wall-page' : /^\/api\/([^/]+)$/.exec(path)?.[1]) || lostPlace(req);
    if (route && Object.hasOwn(handlers, route)) return handlers[route](req, res);
    res.statusCode = 404;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ error: 'Not found.' }));
  };
}
