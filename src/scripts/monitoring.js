import * as Sentry from '@sentry/browser';
import { sanitizeEvent } from '../lib/monitoring-privacy.mjs';

if (import.meta.env.PUBLIC_SENTRY_DSN) {
  try {
    Sentry.init({
      dsn: import.meta.env.PUBLIC_SENTRY_DSN,
      environment: import.meta.env.PUBLIC_SENTRY_ENVIRONMENT,
      // Read from the page, not built in: a commit in this file would rename it on every
      // deployment, and any page still open or being crawled would then ask for a missing script.
      release: document.querySelector('meta[name="release"]')?.content || undefined,
      defaultIntegrations: false,
      integrations: [Sentry.globalHandlersIntegration(), Sentry.browserApiErrorsIntegration(), Sentry.dedupeIntegration()],
      sendDefaultPii: false,
      autoSessionTracking: false,
      tracesSampleRate: 0,
      beforeSend: event => sanitizeEvent(event, 'browser'),
    });
  } catch {
    // Monitoring initialization must never prevent the application from loading.
  }
}
