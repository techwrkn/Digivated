// Answers a question in plain words at /ask, the way NLWeb 0.55 describes it (github.com/nlweb-ai/website). Behind it is the same search
// the MCP server uses. No AI writes these answers: they are the help pages and what makers published.
import { MCP_URL } from '../../src/data/ai-connect.mjs';
import { productNode } from '../product-schema.mjs';
import { asApiError, floor, link, makeContext, searchAll, SITE } from './data.mjs';
import { help } from './help.mjs';
import { sentence } from './text.mjs';
import { addressOf, bodyOf, caller, limiter, openToAll, send, showRoom } from './wire.mjs';

export const ASK_VERSION = '0.55';
const SHARED = 'public, max-age=0, s-maxage=20, stale-while-revalidate=60';
const FORMATS = ['conversational_search', 'chatgpt_app'], EXAMPLE = `${SITE}/ask?query=a+calendar+for+small+teams`;
/** What each kind of result is called in schema.org, and the other names people use when they want one kind only. */
const KINDS = {
  product: ['SoftwareApplication', 'product', 'webapplication', 'mobileapplication'], maker: ['Person', 'maker'], thread: ['DiscussionForumPosting', 'thread'],
  news: ['NewsArticle', 'article', 'news'], help: ['Question', 'faqpage', 'answer', 'help'], tool: ['WebSite', 'tool'],
};
const kindNamed = name => Object.keys(KINDS).find(kind => KINDS[kind].some(word => word.toLowerCase() === name));

class AskError extends Error { constructor(code, message, status = 200) { super(message); Object.assign(this, { code, status }); } }
const wrong = message => new AskError('INVALID_QUERY', `${message} Send {"query":{"text":"your question"}} with POST, or open ${EXAMPLE}`, 400);
const words = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
const flag = value => value === undefined || value === null || value === '' ? undefined : !/^(?:false|0|no)$/i.test(String(value));

/** The question as NLWeb sends it. A link carries the same parts in its address. */
async function read(req) {
  let body;
  if (req.method === 'POST') {
    try { body = await bodyOf(req, 50_000); } catch (error) { throw wrong(error.message); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw wrong('Send one JSON object.');
  } else {
    const has = addressOf(req).searchParams, first = (...names) => names.map(name => has.get(name)).find(Boolean);
    body = {
      query: { text: first('query', 'q', 'text'), site: first('site'), itemType: first('itemType', 'item_type') }, context: { prev: has.getAll('prev') },
      prefer: { streaming: flag(has.get('streaming')), response_format: first('response_format'), mode: first('mode', 'generate_mode') },
    };
  }
  const query = typeof body.query === 'string' ? { ...body, text: body.query } : body.query || {}, prefer = body.prefer || {}, accept = String(req.headers.accept || '');
  const ask = { text: words(query.text), format: words(prefer.response_format) || FORMATS[0], stream: prefer.streaming === undefined || prefer.streaming === null ? /text\/event-stream/i.test(accept) && !/application\/json/i.test(accept) : Boolean(prefer.streaming) };
  // Everything after this can go wrong in the form the caller asked for.
  const check = () => {
    if (!ask.text) throw wrong('There is no question.');
    if (ask.text.length > 1000) throw wrong('A question can have up to 1,000 characters.');
    if (!FORMATS.includes(ask.format)) throw new AskError('UNSUPPORTED_FORMAT', `Choose one of these formats: ${FORMATS.join(', ')}.`);
    const modes = (words(prefer.mode) || 'list').split(/\s*,\s*/);
    if (!modes.every(mode => /^(?:list|summari[sz]e|none)$/.test(mode))) throw new AskError('UNSUPPORTED_MODE', 'Choose list, summarize, or both with a comma between them.');
    ask.summary = modes.some(mode => /^summar/.test(mode));
    const site = words(query.site).toLowerCase().replace(/^https?:\/\//, '').replace(/^www\.|\/$/g, '');
    if (site && !['digivated.com', 'digivated', 'all'].includes(site)) throw new AskError('NO_RESULTS', 'Only digivated.com can be searched here.');
    const wanted = words(query.itemType).toLowerCase().replace(/^.*[/:]/, '');
    ask.type = wanted ? kindNamed(wanted) : undefined;
    if (wanted && !ask.type) throw new AskError('NO_RESULTS', `There is nothing of that type here. The types are ${Object.values(KINDS).map(([name]) => name).join(', ')}.`);
    ask.before = words([body.context?.prev].flat().filter(value => typeof value === 'string').at(-1)).slice(0, 300);
    return ask;
  };
  return { ask, check };
}

const more = (name, description, tool, input) => ({ name, description, protocol: 'MCP', server: MCP_URL, tool, arguments: input });
function shape(item, products) {
  const base = { '@type': KINDS[item.type][0], name: item.title, url: item.url, description: item.summary }, grounding = { source_urls: [item.url] };
  if (item.type === 'product') {
    const slug = item.id.slice(8), product = products.find(row => row.slug === slug);
    // The address is the page to cite. The product’s own website stands next to it.
    return {
      ...(product && productNode(product, product.maker)), ...base, ...(product?.url ? { sameAs: product.url } : {}), grounding,
      actions: [
        { '@context': 'https://schema.org', '@type': 'ViewAction', name: 'open_website', description: `Open ${item.title}’s own website`, protocol: 'HTTP', method: 'GET', endpoint: link('/api/ref/' + slug) },
        more('get_product', 'Read its points, reviews and launch details', 'get_product', { product: slug }),
      ],
    };
  }
  if (item.type === 'help') {
    const answer = help.find(row => 'help:' + row.id === item.id);
    return { ...base, ...(answer ? { acceptedAnswer: { '@type': 'Answer', text: answer.text, url: item.url } } : {}), grounding };
  }
  if (item.type === 'tool') return { ...base, grounding: { source_urls: [link('/tools')] } };
  return { ...base, ...(/^(?:thread|news)$/.test(item.type) ? { headline: item.title } : {}), grounding, actions: [more('fetch', 'Read all of it', 'fetch', { id: item.id })] };
}

/** The answer in a sentence or two, made from the best match. */
function summary([best, ...others], results) {
  if (best.type === 'help') return results[0].acceptedAnswer?.text || best.summary;
  const also = others.filter(item => item.type === best.type).slice(0, 3).map(item => item.title);
  return `The closest match on Digivated is ${best.title}: ${sentence(best.summary)}${also.length ? ` Also worth a look: ${also.join(', ')}.` : ''}`;
}

async function answer(ctx, ask) {
  const search = query => searchAll(ctx, { query, type: ask.type, limit: 8 });
  let { results: found } = await search(ask.text);
  // “And for teams?” says little alone, so a question that finds nothing is read together with the one before it.
  if (!found.length && ask.before) ({ results: found } = await search(`${ask.before} ${ask.text}`));
  if (!found.length) throw new AskError('NO_RESULTS', 'Nothing on Digivated matches that. Try fewer or simpler words.');
  const products = found.some(item => item.type === 'product') ? await floor(ctx) : [], results = found.map(item => shape(item, products));
  return { results, said: summary(found, results) };
}

const meta = (type, more = {}) => ({ response_type: type, version: ASK_VERSION, ...more });
const failure = ({ code, message }) => ({ _meta: meta('failure'), error: { code, message } });
const asAskError = error => {
  if (error instanceof AskError) return error;
  const known = asApiError(error);
  return new AskError('INTERNAL_ERROR', known.message, known.status >= 500 ? known.status : 500);
};

const visitors = limiter(120);
export function makeAskHandler(deps = {}) {
  return async (req, res) => {
    if (openToAll(req, res, 'GET, POST')) return;
    res.setHeader('X-Robots-Tag', 'noindex');
    res.setHeader('Vary', 'Accept');
    let ask = null, open = false;
    const tell = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    const start = () => {
      if (open) return;
      open = true;
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');
    };
    try {
      if (!/^(?:GET|HEAD|POST)$/.test(req.method)) { res.setHeader('Allow', 'GET, POST'); throw new AskError('INVALID_QUERY', 'Ask with GET or POST.', 405); }
      const room = visitors(caller(req));
      if (!room.ok) { showRoom(res, room); throw new AskError('RATE_LIMITED', `Too many questions. Try again in ${room.reset} seconds.`, 429); }
      const asked = await read(req);
      ask = asked.ask;
      asked.check();
      const { results, said } = await answer(makeContext(deps), ask), about = { response_format: ask.format };
      const items = ask.summary ? [{ '@type': 'SearchSummary', text: said }, ...results] : results;
      if (ask.stream) {
        start();
        tell('start', { _meta: meta('answer', { ...about, streaming: true }) });
        items.forEach((item, index) => tell('result', { index, item }));
        tell('complete', { _meta: meta('answer', about) });
        return res.end();
      }
      const body = ask.format === 'chatgpt_app' ? { content: [{ type: 'text', text: said }], structuredData: results } : { results: items };
      return send(req, res, 200, { _meta: meta('answer', about), ...body }, { cache: req.method === 'POST' ? 'no-store' : SHARED });
    } catch (error) {
      const known = asAskError(error);
      if (!ask?.stream || known.status !== 200) return open ? res.end() : send(req, res, known.status, failure(known));
      start();
      tell('error', failure(known));
      tell('complete', { _meta: meta('failure') });
      return res.end();
    }
  };
}
