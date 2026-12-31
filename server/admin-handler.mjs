import { adminDirectoryListings, DirectoryListingError, setDirectoryVisibility } from './directory-listings.mjs';
import { verifiedAccount } from './project-account.mjs';
import { TECHWRK_ID } from './techwrk.mjs';
import { verifyContribution } from './reputation-verification.mjs';
import { moderateThread, listThreadsForAdmin } from './threads.mjs';
import {listNewsRecords,getNewsRecord,saveNewsRecord,newsStatus,setNewsPaused} from './news-store.mjs';
import { v2db } from './v2-store.mjs';
import { adminWall, adminQueuedListing, reviewListing, saveAdminQueuedListing } from './admin-wall.mjs';
import { changeFounder, changeListings, changePoints, changeReview, changeSponsor, changeWallet, deskLog, deskPeople, deskPulse, deskRoster, listingRecord, personRecord, readNote, saveNote } from './admin-desk.mjs';
import {adminOverview} from './admin-overview.mjs';
import {adminAnalytics, analyticsPeriods} from './admin-analytics.mjs';
import { ownerCarouselList, ownerCarouselPreview } from './owner-carousels.mjs';
import { renderLaunch, launchPublic } from './launch-pages.mjs';
import { createHmac } from 'node:crypto';
import { redisClient } from './submissions.mjs';
import { lastSync, runStripeSync } from './stripe-sync.mjs';
import { paymentConfig } from './v2-payments.mjs';
import { AdminError, adminConfig, verifyPassword, createSession, requireSession, jsonBody, cookie, tokenFrom, digest } from './admin-auth.mjs';
import { archiveDuplicateProjects, badgeFilters, deleteStuckSubmissions, stuckSubmissions, isDigivatedPick, launchStages, listRecords, saveRecord, saveOwnerFollowUp, storageKey, validId } from './admin-store.mjs';
import { legacyGuestCommentBatch, listPendingComments, moderateComment } from './card-interactions.mjs';
import { listAccounts, setAccountBan } from './admin-accounts.mjs';
import { notifyProjectApproval } from './notifications.mjs';
import { sendBadgeEmail, sendProjectUpdate } from './account-mail.mjs';
import { checkPendingBadges, checkOwnerProjectBadge, remindOwnerProjectBadge, holdLegacyProjectForBadge, restoreLegacyBadgeHold } from './launch-queue.mjs';
const LIMIT = `local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],900) end; return n`;
// What is waiting in the older store. Either half can be missing without hiding the rest of the workspace.
async function deskQueues(redis, env) {
  const [comments, news] = await Promise.allSettled([listPendingComments(redis, 0), newsStatus(redis)]);
  const waiting = comments.status === 'fulfilled' ? comments.value.items.filter(item => item.status === 'pending') : null;
  return {
    comments: waiting && waiting.slice(0, 5),
    commentsWaiting: waiting && waiting.length,
    news: news.status === 'fulfilled' ? { paused: Boolean(news.value.paused), enabled: env.NEWS_AUTO_PUBLISH_ENABLED === 'true', review: Number(await redis(['ZCARD', 'digivated:news:index:review']).catch(() => 0)) || 0 } : null,
  };
}
export function makeAdminHandler(deps = {}) {
  return async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Vary', 'Cookie');
    const send = (status, body) => { res.statusCode = status; res.end(JSON.stringify(body)); };
    try {
      if (!['GET', 'POST'].includes(req.method)) { res.setHeader('Allow', 'GET, POST'); throw new AdminError(405, 'Use the dashboard.'); }
      const env = deps.env || process.env;
      const cfg = adminConfig(env);
      if (req.headers['sec-fetch-site'] === 'cross-site' || (req.method === 'POST' && req.headers.origin !== cfg.origin)) throw new AdminError(403, 'Open the dashboard on its configured website.');
      const redis = deps.redis || redisClient(env);
      if (req.method === 'POST') {
        if (String(req.url).includes('?')) throw new AdminError(400, 'Use the dashboard form.');
        const body = await jsonBody(req, 2900000);
        if (body.action === 'login') {
          const ip = req.headers['x-real-ip'];
          if (!deps.redis && (env.VERCEL !== '1' || typeof ip !== 'string' || !ip)) throw new AdminError(503, 'Owner sign-in is temporarily unavailable.');
          const bucket = createHmac('sha256', cfg.secret).update(String(ip || 'fixture')).digest('hex');
          const attempts = await redis(['EVAL', LIMIT, 1, `digivated:admin:login:${bucket}`]);
          if (attempts > 5) { res.setHeader('Retry-After', '900'); throw new AdminError(429, 'Too many sign-in attempts. Try again in 15 minutes.'); }
          const owner = await (deps.verifyAccount || verifiedAccount)(req, env, deps.fetcher || fetch);
          if (owner?.id !== TECHWRK_ID || owner.email !== 'techwrk@outlook.com') {
            throw new AdminError(401, 'Sign in with the verified owner account first.');
          }
          if (!await verifyPassword(body.password, cfg)) throw new AdminError(401, 'The password is incorrect.');
          // A successful sign-in replaces this browser's previous session.
          const old = tokenFrom(req); if (old) await redis(['DEL', `digivated:admin:session:${digest(old)}`]);
          const session = await createSession(redis, cfg);
          res.setHeader('Set-Cookie', cookie(session.token));
          return send(200, { ok: true, csrf: session.csrf });
        }
        const session = await requireSession(req, redis, cfg);
        if (req.headers['x-admin-csrf'] !== session.csrf) throw new AdminError(403, 'Refresh the dashboard before saving.');
        if (body.action === 'directory-visibility') return send(200, await setDirectoryVisibility(redis, body.id, body.hidden));
        const desk = { env, db: deps.wallDb, redis };
        const change = { 'listing-change': changeListings, 'points-change': changePoints, 'wallet-change': changeWallet,
          'founder-change': changeFounder, 'review-change': changeReview, 'sponsor-change': changeSponsor };
        if (Object.hasOwn(change, body.action)) return send(200, await change[body.action](desk, body));
        if (body.action === 'stripe-check') {
          try { return send(200, await (deps.stripeSync || runStripeSync)(redis, { db: deps.wallDb, config: deps.stripeSync ? undefined : paymentConfig(env) })); }
          catch { throw new AdminError(503, 'Stripe didn’t answer. The payments already recorded are safe. Try again in a minute.'); }
        }
        if (body.action === 'note-save') return send(200, await saveNote(redis, body));
        if (body.action === 'desk-review') return send(200,await reviewListing(env,body,deps.wallDb));
        if (body.action === 'wall-queue-save') return send(200, await saveAdminQueuedListing({ env, db: deps.wallDb, body }));
        if(body.action==='news-save')return send(200,{ok:true,record:await saveNewsRecord(redis,body.record)});
        if(body.action==='news-pause')return send(200,await setNewsPaused(redis,body.paused));
        if (body.action === 'logout') {
          await redis(['DEL', `digivated:admin:session:${digest(tokenFrom(req))}`]);
          res.setHeader('Set-Cookie', cookie('', true)); return send(200, { ok: true });
        }
        // Owner recovery uses the same website validation and atomic queue save
        // as the automatic checker; never trust a supplied verification flag.
        if (body.action === 'save-follow-up') return send(200, await saveOwnerFollowUp(redis, body));
        if (body.action === 'restore-legacy-badge-hold') {
          return send(200, await restoreLegacyBadgeHold(redis, { id: body.id, revision: body.revision }));
        }
        if (body.action === 'hold-for-badge') {
          const result = await holdLegacyProjectForBadge(redis, { id: body.id, revision: body.revision, readSite: deps.readSite });
          if (result.status !== 'held') return send(200, { status: result.status });
          let notification = 'failed';
          try { notification = await (deps.notifyProjectUpdate || sendProjectUpdate)(result.previous, result.record, env, deps.fetcher || fetch, deps.accountClient); }
          catch { /* The hold is saved even if the notification fails. */ }
          return send(200, { status: result.status, notification });
        }
        if (body.action === 'check-project-badge') return send(200, await checkOwnerProjectBadge(redis, body.id, deps.readSite));
        if (body.action === 'remind-project-badge') {
          return send(200, await remindOwnerProjectBadge(redis, body.id, {
            readSite: deps.readSite,
            mail: (record, stage) => sendBadgeEmail(record, stage, env, deps.fetcher || fetch, deps.accountClient),
          }));
        }
        if (body.action === 'check-badges') return send(200, await checkPendingBadges(redis, { silent: true, ...(deps.readSite ? { readSite: deps.readSite } : {}) }));
        if (body.action === 'verify-contribution' && env.DIGIVATED_REPUTATION === '1') return send(200, await verifyContribution(redis, body));
        if (body.action === 'legacy-guest-comments') {
          if (!Number.isSafeInteger(body.offset) || body.offset < 0) throw new AdminError(400, 'Invalid comments page.');
          return send(200, await legacyGuestCommentBatch(redis, body.offset, body.apply === true));
        }
        if (body.action === 'moderate-comment') {
          const result=await moderateComment(redis,body.id,body.status);
          if(result===-3)throw new AdminError(400,'This feedback is private. The author did not give permission for a public quote.');
          if(result!==1)throw new AdminError(result===-2?400:404,result===-2?'This item is no longer published.':'This comment is no longer pending. Refresh the list.');
          return send(200,{ok:true});
        }
        if (body.action === 'moderate-thread') {
          const change={};if(['published','removed'].includes(body.status))change.status=body.status;if(typeof body.pinned==='boolean')change.pinned=body.pinned;
          if(!Object.keys(change).length)throw new AdminError(400,'Choose a thread change.');
          if(!await moderateThread(redis,body.id,change))throw new AdminError(404,'This thread could not be found.');
          return send(200,{ok:true});
        }
        if (body.action === 'archive-duplicate-projects') return send(200, { count: await archiveDuplicateProjects(redis, body.apply === true) });
        if (body.action === 'stuck-submissions') return send(200, { items: await stuckSubmissions(redis) });
        if (body.action === 'delete-stuck-submissions') return send(200, { count: await deleteStuckSubmissions(redis, body.ids) });
        if (body.action === 'account-status') return send(200, await setAccountBan(env, body.id, body.operation, deps.accountClient));
        if (body.action !== 'save' || !['submission', 'resource', 'product'].includes(body.kind) || !body.record || typeof body.record !== 'object') throw new AdminError(400, 'Invalid dashboard action.');
        const previous = body.kind === 'submission' ? await redis(['GET',storageKey('submission',body.record.id)]) : null;
        const record = await saveRecord(redis, body.kind, body.record);
        let notification = 'skipped';
        if (body.kind === 'submission') {
          try { await notifyProjectApproval(redis, previous ? JSON.parse(previous) : null, record); } catch { /* Saving the project must not depend on the activity feed. */ }
          try { notification = await (deps.notifyProjectUpdate || sendProjectUpdate)(previous ? JSON.parse(previous) : null,record,env,deps.fetcher||fetch,deps.accountClient); }
          catch { notification = 'failed'; }
        }
        return send(200, { ok: true, record, notification });
      }
      const session = await requireSession(req, redis, cfg);
      const url = new URL(req.url, cfg.origin);
      const action = url.searchParams.get('action') || 'session';
      if (action === 'directories') {
        const records = await adminDirectoryListings(redis, { includeVisibility: true });
        return send(200, { listings: records.map(record => ({
          id: record.id, name: record.name, domain: record.domain, url: record.url,
          slug: record.slug, status: record.status, plan: record.plan, email: record.email,
          badgeUrl: record.badgeUrl, badgeVerifiedAt: record.badgeVerifiedAt,
          badgeFailures: record.badgeFailures, paidAt: record.paidAt, createdAt: record.createdAt,
          hidden: record.hidden,
        })) });
      }
      if(action==='news-list')return send(200,await listNewsRecords(redis,{status:url.searchParams.get('status')||'review',cursor:url.searchParams.get('cursor')||0}));
      if(action==='news-record')return send(200,await getNewsRecord(redis,url.searchParams.get('id')));
      if(action==='news-status')return send(200,{...await newsStatus(redis),enabled:env.NEWS_AUTO_PUBLISH_ENABLED==='true'});
      if (action === 'session') return send(200, { authenticated: true, csrf: session.csrf });
      if (action === 'wall-queue-detail') return send(200, await adminQueuedListing({ env, db: deps.wallDb, id: url.searchParams.get('id') }));
      if (action === 'launch-signals') {
        const items=[];
        const client=deps.wallDb||v2db(env);
        for(let offset=0;offset<50000;offset+=500){
          const {data,error}=await client.from('listings').select('id,user_id,name,status,created_at,launched_at,outbound_clicks').order('id').range(offset,offset+499);
          if(error) throw new AdminError(503,'Launch data unavailable.');
          items.push(...data);
          if(data.length<500)return send(200,{items});
        }
        throw new AdminError(503,'Launch data too large.');
      }
      const desk = { env, db: deps.wallDb, redis };
      if (action === 'desk') return send(200, await deskRoster(desk));
      if (action === 'people') return send(200, await deskPeople(desk));
      if (action === 'pulse') return send(200, { ...await deskPulse(desk), ...await deskQueues(redis, env), stripe: await lastSync(redis) });
      if (action === 'log') return send(200, await deskLog(desk));
      if (action === 'note') return send(200, await readNote(redis));
      if (action === 'listing') return send(200, await listingRecord(desk, url.searchParams.get('id')));
      if (action === 'person') return send(200, await personRecord(desk, url.searchParams.get('id')));
      if (action === 'wall-listings') return send(200, await adminWall({ env, params: url.searchParams, db: deps.wallDb }));
      if (action === 'overview') return send(200, await adminOverview(redis));
      if (action === 'analytics') {
        const days = Number(url.searchParams.get('days') || 28);
        const source = url.searchParams.get('source') || '';
        const campaigns = url.searchParams.get('view') === 'campaigns';
        if (!analyticsPeriods.includes(days) || source.length > 200) throw new AdminError(400, 'Choose a valid analytics period or source.');
        return send(200, await (deps.adminAnalytics || adminAnalytics)({env, fetcher:deps.fetcher || fetch, days, source, campaigns}));
      }
      if (action === 'threads') {
        const offset=Number(url.searchParams.get('offset')||0);
        if(!Number.isInteger(offset)||offset<0||offset>100000)throw new AdminError(400,'Invalid page.');
        return send(200,await listThreadsForAdmin(redis,offset));
      }
      if (action === 'comments') {
        const offset=Number(url.searchParams.get('offset')||0);
        if(!Number.isInteger(offset)||offset<0||offset>100000)throw new AdminError(400,'Invalid page.');
        return send(200,{...await listPendingComments(redis,offset), ...(env.DIGIVATED_REPUTATION === '1' ? { reputation: true } : {})});
      }
      if (action === 'accounts') return send(200, await listAccounts(env, Number(url.searchParams.get('page') || 1), deps.accountClient));
      if(action==='carousels'){
        const offset=Number(url.searchParams.get('offset')||0);
        if(!Number.isInteger(offset)||offset<0||offset>100000)throw new AdminError(400,'Invalid page.');
        return send(200,await ownerCarouselList(redis,offset));
      }
      if(action==='preview'&&url.searchParams.get('kind')==='carousel'){
        const html=await ownerCarouselPreview(redis,url.searchParams.get('id'));
        res.setHeader('Content-Type','text/html; charset=utf-8');
        res.setHeader('X-Robots-Tag','noindex, nofollow');
        res.setHeader('Content-Security-Policy',"default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
        res.statusCode=200;return res.end(html);
      }
      const kind = url.searchParams.get('kind');
      if (!['submission', 'resource', 'product'].includes(kind)) throw new AdminError(400, 'Invalid content type.');
      if (action === 'list') {
        const offset = Number(url.searchParams.get('offset') || 0);
        if (!Number.isInteger(offset) || offset < 0 || offset > 100000) throw new AdminError(400, 'Invalid page.');
        const status=url.searchParams.get('status')||'';
        if(status&&!(kind==='submission'?['pending','approved','featured','rejected','archived','live']:['draft','published','archived']).includes(status))throw new AdminError(400,'Invalid status.');
        const stage = url.searchParams.get('stage') || '';
        if (stage && (kind !== 'submission' || !launchStages.includes(stage))) throw new AdminError(400, 'Invalid launch stage.');
        const query = (url.searchParams.get('q') || '').trim();
        const followUp = url.searchParams.get('followUp') === '1';
        if (query.length > 120 || (followUp && kind !== 'submission')) throw new AdminError(400, 'Check the search filters.');
        const scope = url.searchParams.get('scope') || '';
        if (scope && (kind !== 'submission' || !['active', 'archives'].includes(scope))) throw new AdminError(400, 'Invalid submission view.');
        const badge = url.searchParams.get('badge') || '';
        if (badge && (kind !== 'submission' || !badgeFilters.includes(badge))) throw new AdminError(400, 'Invalid badge status.');
        const badgeAge = url.searchParams.get('badgeAge') || '';
        if (badgeAge && (scope !== 'active' || !['current', 'older'].includes(badgeAge))) throw new AdminError(400, 'Invalid badge age filter.');
        return send(200, await listRecords(redis, kind, offset, status, stage, query, followUp, scope, badge, badgeAge));
      }
      if (action === 'detail' || (action === 'preview' && kind === 'submission')) {
        const id = url.searchParams.get('id');
        if (!validId(id)) throw new AdminError(400, 'Invalid identifier.');
        const raw = await redis(['GET', storageKey(kind, id)]);
        if (!raw) throw new AdminError(404, 'This item could not be found.');
        if (action === 'preview') { res.setHeader('Content-Type','text/html; charset=utf-8'); res.setHeader('X-Robots-Tag','noindex, nofollow'); res.statusCode=200; return res.end(await renderLaunch(launchPublic(JSON.parse(raw),true),{draft:true})); }
        const record = JSON.parse(raw);
        return send(200, { record: kind === 'submission' ? {...record,pick:isDigivatedPick(record)} : record });
      }
      throw new AdminError(400, 'Invalid dashboard action.');
    } catch (error) {
      if (error instanceof DirectoryListingError) return send(error.status, { error: error.message });
      // Never log private requests, passwords, cookies, Redis responses, or notes.
      send(error instanceof AdminError ? error.status : 503, { error: error instanceof AdminError ? error.message : 'Storage is unavailable. Check the submission storage settings or try again shortly.' });
    }
  };
}
