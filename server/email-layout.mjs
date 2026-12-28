// Shared layout for transactional emails and the weekly digest.
// Tables and inline styles keep the hierarchy intact in older email clients.
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
// The Floor's palette: ink on white, hairline dividers, one blue accent.
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Courier New',monospace";
const HOME = 'https://digivated.com/';
const INK = '#0a0b0d', INK_2 = '#363c48', MUTED = '#646b78', LINE = '#eaebee', SOFT = '#f7f7f9', ACCENT = '#0b6cb8';

const paragraph = text => `<p style="margin:0 0 14px;color:${INK_2};font:15px/1.65 ${SANS};overflow-wrap:anywhere">${escape(text)}</p>`;
const textLink = ({ href, label }) => `<a href="${escape(href)}" style="color:${INK};text-decoration:underline">${escape(label)}</a>`;
const asTextLink = ({ href, label }) => `${label}: ${href}`;

// Every email is signed by the founder.
export const SIGNATURE = Object.freeze({
  name: 'techwrk', role: 'Independent Builder & Founder', email: 'techwrk@outlook.com',
  sites: [{ label: 'digivated.com', href: 'https://digivated.com' }, { label: 'indiepvp.com', href: 'https://indiepvp.com' }],
});
const signLink = (href, label, color) => `<a href="${href}" style="display:inline-block;margin-right:14px;color:${color};text-decoration:none;white-space:nowrap">${label}</a>`;
const signatureHtmlFor = sites => `<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td valign="middle" style="padding-right:14px"><img src="${HOME}email/techwrk-avatar.png" width="28" height="48" alt="techwrk" style="display:block;border:0"></td>
<td valign="middle">
<p style="margin:0;color:${INK};font:600 15px/1.4 ${SANS}"><span style="display:inline-block;margin-right:8px">${SIGNATURE.name}</span> <span style="display:inline-block;color:${MUTED};font-weight:400;font-size:13px">${escape(SIGNATURE.role)}</span></p>
<p style="margin:3px 0 0;color:${MUTED};font:13px/1.6 ${SANS}">${[signLink(`mailto:${SIGNATURE.email}`, SIGNATURE.email, MUTED), ...sites.map(site => signLink(site.href, site.label, MUTED))].join(' ')}</p>
</td></tr></table>`;
const signatureTextFor = sites => ['—', SIGNATURE.name, SIGNATURE.role, SIGNATURE.email, sites.map(site => site.label).join(' ')].join('\n');
export const DEFAULT_REPLY_TO = 'techwrk@outlook.com';
export const resendTags = flow => flow ? [{ name: 'flow', value: String(flow).toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 50) }] : undefined;

// The three colours of a score bar on The Floor: bought, earned and bonus points.
const bar = `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px"><tr>${[[26, '#1d9bf0'], [15, '#e7701b'], [9, '#109a62']]
  .map(([width, color], index) => `<td width="${width}" height="4" bgcolor="${color}" style="width:${width}px;height:4px;border-radius:2px;font-size:0;line-height:4px">&nbsp;</td>${index < 2 ? '<td width="3" style="width:3px;font-size:0;line-height:4px">&nbsp;</td>' : ''}`).join('')}</tr></table>`;

// A quiet card of figures: "Now" beside "With your badge", or a listing's results so far.
const figure = ({ label, value, note, accent }, index, cells) => `<td width="${Math.floor(100 / cells.length)}%" valign="top" style="width:${Math.floor(100 / cells.length)}%;padding:14px ${cells.length > 2 ? 10 : 18}px 15px;${index ? `border-left:1px solid ${LINE};` : ''}overflow-wrap:anywhere">
<p style="margin:0 0 4px;color:${MUTED};font:12px/1.4 ${SANS};white-space:nowrap">${escape(label)}</p>
<p style="margin:0;color:${accent ? ACCENT : INK};font:700 ${cells.length > 2 ? 19 : 22}px/1.25 ${SANS};letter-spacing:-.3px;font-variant-numeric:tabular-nums">${escape(value)}</p>${note ? `
<p style="margin:3px 0 0;color:${MUTED};font:13px/1.4 ${SANS};font-variant-numeric:tabular-nums">${escape(note)}</p>` : ''}
</td>`;
const PANEL = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;border:1px solid ${LINE};border-radius:12px;background-color:${SOFT}">`;
const renderPanel = ({ cells }) => `${PANEL}<tr>${cells.map(figure).join('')}</tr></table>`;
// Several listings side by side: one row each, under the same column names.
const compared = ({ value, note, accent }) => `<td valign="top" style="padding:12px 10px 13px 0;border-top:1px solid ${LINE};color:${accent ? ACCENT : INK};font:600 14px/1.4 ${SANS};font-variant-numeric:tabular-nums;white-space:nowrap">${escape(value)}<br><span style="color:${MUTED};font-weight:400;font-size:13px">${escape(note)}</span></td>`;
const renderCompare = ({ columns, rows }) => `${PANEL}<tr><td style="padding:10px 0"></td>${columns.map(name => `<td style="padding:10px 10px 9px 0;color:${MUTED};font:12px/1.4 ${SANS}">${escape(name)}</td>`).join('')}</tr>
${rows.map(row => `<tr><td width="42%" valign="top" style="width:42%;padding:12px 14px 13px 16px;border-top:1px solid ${LINE};color:${INK};font:600 14px/1.4 ${SANS};overflow-wrap:anywhere">${textLink({ href: row.href, label: row.title })}</td>${row.cells.map(compared).join('')}</tr>`).join('')}</table>`;
const cellText = cell => `${cell.label}: ${cell.value}${cell.note ? `, ${cell.note}` : ''}`;
const compareText = ({ rows }) => rows.map(row => [asTextLink({ label: row.title, href: row.href }), ...row.cells.map(cellText)].join('\n')).join('\n\n');

function renderRowContent(item, index) {
  const content = `${item.href ? `<a href="${escape(item.href)}" style="color:${INK};text-decoration:none">${escape(item.label)}</a>` : escape(item.label)}${item.note ? `<br><span style="font-weight:400;font-size:14px;color:${MUTED}">${escape(item.note)}</span>` : ''}${item.picture ? `<img src="${escape(item.picture.src)}" width="${Number(item.picture.width)}" height="${Number(item.picture.height)}" alt="${escape(item.picture.alt)}" style="display:block;border:0;margin:12px 0 4px">` : ''}`;
  const row = (width, mark) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="${width}" valign="top" style="width:${width}px;padding-top:2px">${mark}</td>
<td valign="top" style="padding-left:14px;color:${INK};font:600 15px/1.5 ${SANS};overflow-wrap:anywhere">${content}</td>
</tr></table>`;
  if (item.step) return row(26, `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="24" height="24" align="center" valign="middle" style="width:24px;height:24px;border:1px solid ${LINE};border-radius:13px;background-color:${SOFT};color:${INK};font:600 12px/24px ${SANS}">${index + 1}</td></tr></table>`);
  if (!item.art) return content;
  return row(42, item.art.src
    ? `<img src="${escape(item.art.src)}" width="40" height="40" alt="" style="display:block;width:40px;height:40px;border:1px solid ${LINE};border-radius:10px;object-fit:contain">`
    : `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="40" height="40" align="center" valign="middle" style="width:40px;height:40px;border:1px solid ${LINE};border-radius:10px;background-color:${SOFT};color:${INK_2};font:600 13px/1 ${SANS}">${escape(item.art.initials)}</td></tr></table>`);
}

function renderRows(list, listTitle) {
  if (!list.length) return '';
  return `${listTitle ? `<h2 style="margin:4px 0 8px;color:${INK};font:600 16px/1.4 ${SANS}">${escape(listTitle)}</h2>` : ''}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;border-top:1px solid ${LINE};border-bottom:1px solid ${LINE}">
${list.map((item, index) => `<tr><td style="padding:14px 0;${index ? `border-top:1px solid ${LINE};` : ''}color:${INK};font:600 15px/1.5 ${SANS};overflow-wrap:anywhere">${renderRowContent(item, index)}</td></tr>`).join('')}
</table>`;
}

export function renderEmail({
  label = 'DIGIVATED', title, preheader = '', paragraphs = [], panel, compare, list = [], listTitle,
  links = [], code, cta, after = [], callout, footer = [], signature = true,
}) {
  const signatureSites = signature === 'digivated' ? SIGNATURE.sites.filter(site => site.label === 'digivated.com') : SIGNATURE.sites;
  const category = label.replace(/^DIGIVATED(?:\s*\/\s*)?/i, '');
  const codeCard = code ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;border:1px solid ${LINE};border-radius:12px;background-color:${SOFT}"><tr><td align="center" style="padding:22px 12px">
<p dir="ltr" style="margin:0;color:${INK};font:700 36px/1.2 ${MONO};letter-spacing:6px">${escape(code)}</p>
</td></tr></table>` : '';
  const button = cta ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 18px"><tr><td bgcolor="${INK}" style="border:1px solid ${INK};border-radius:10px;mso-padding-alt:12px 22px"><a href="${escape(cta.href)}" style="display:inline-block;padding:12px 22px;color:#ffffff;font:600 14px/1.3 ${SANS};text-decoration:none;mso-padding-alt:0">${escape(cta.label)}</a></td></tr></table>` : '';
  const aside = callout ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 8px;border-radius:12px;background-color:#e6f3fd"><tr><td style="padding:14px 16px;border-radius:12px;color:${INK_2};font:14px/1.55 ${SANS};overflow-wrap:anywhere"><strong style="color:${ACCENT}">${escape(callout.title)}</strong><br>${escape(callout.body)}</td></tr></table>` : '';
  const foot = footer.map(line => typeof line === 'string' ? escape(line).replace(/\r?\n/g, '<br>') : `<a href="${escape(line.href)}" style="color:${MUTED};text-decoration:underline">${escape(line.label)}</a>`).join(' &nbsp;&nbsp;&nbsp; ');
  const html = `<!doctype html>
<html lang="en" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escape(title)}</title></head>
<body bgcolor="${SOFT}" style="margin:0;padding:0;background-color:${SOFT};color:${INK}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${escape(preheader || title)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${SOFT}"><tr><td align="center" style="padding:28px 12px">
<!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;text-align:left"><tr><td style="padding:0 4px 14px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="padding-right:9px"><a href="${HOME}"><img src="${HOME}digivated-daylight-mark.png" width="28" height="28" alt="Digivated" style="display:block;border:0"></a></td>
<td style="font:600 16px/1.3 ${SANS}"><a href="${HOME}" style="color:${INK};text-decoration:none">Digivated</a>${category ? `<span style="color:#c3c7cf"> &nbsp;/&nbsp; </span><span style="color:${MUTED};font:600 11px/1.3 ${SANS};letter-spacing:1px">${escape(category)}</span>` : ''}</td>
</tr></table>
</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:560px;text-align:left;border:1px solid ${LINE};border-radius:14px">
<tr><td style="padding:30px 28px 10px">
${bar}<h1 style="margin:0 0 14px;color:${INK};font:700 26px/1.2 ${SANS};letter-spacing:-.4px;overflow-wrap:anywhere">${escape(title)}</h1>
${paragraphs.map(paragraph).join('')}${codeCard}
${links.map(link => `<p style="margin:0 0 16px;font:600 14px/1.5 ${SANS}">${textLink(link)}</p>`).join('')}
${panel ? renderPanel(panel) : ''}${compare ? renderCompare(compare) : ''}${renderRows(list, listTitle)}${button}${after.map(paragraph).join('')}${aside}
</td></tr>
${signature ? `<tr><td style="padding:8px 28px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding-top:18px;border-top:1px solid ${LINE}">${signatureHtmlFor(signatureSites)}</td></tr></table></td></tr>` : '<tr><td style="padding:0 0 18px"></td></tr>'}
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px"><tr><td align="center" style="padding:16px 12px 4px;color:${MUTED};font:12px/1.7 ${SANS}">${foot ? `${foot}<br>` : ''}<a href="${HOME}" style="color:${MUTED};text-decoration:none">Digivated</a> runs The Floor, the open leaderboard for indie products</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
  const text = [
    category ? `Digivated / ${category}` : 'Digivated', title, ...paragraphs,
    ...(code ? [`Your Digivated verification code is ${code}.`] : []),
    ...links.map(asTextLink), ...(panel ? [panel.cells.map(cellText).join('\n')] : []), ...(compare ? [compareText(compare)] : []), ...(list.length && listTitle ? [listTitle] : []),
    ...list.map((item, index) => `${index + 1}. ${item.href ? asTextLink(item) : item.label}${item.note ? `\n  ${item.note}` : ''}`),
    ...(cta ? [asTextLink(cta)] : []), ...after,
    ...(callout ? [`${callout.title}\n${callout.body}`] : []),
    ...(signature ? [signatureTextFor(signatureSites)] : []),
    ['Digivated', ...footer.map(line => typeof line === 'string' ? line : asTextLink(line))].join('\n'),
  ].join('\n\n');
  return { html, text };
}

const postEmail = (key, from, fetcher, { to, subject, html, text, idempotencyKey, headers, replyTo, flow }) => fetcher('https://api.resend.com/emails', {
  method: 'POST',
  headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
  body: JSON.stringify({ from, to: [to], subject, html, text, reply_to: replyTo || DEFAULT_REPLY_TO, ...(resendTags(flow) ? { tags: resendTags(flow) } : {}), ...(headers ? { headers } : {}) }),
  signal: AbortSignal.timeout(8000),
  redirect: 'error',
});

// Only a rejected key or sender (401/403) gets one retry through the sign-in
// sender. Other failures may already have been accepted or will fail again.
const retryable = status => [401, 403].includes(status);

// The provider will never accept this address, so asking again cannot help.
async function addressRefused(response) {
  if (response.status !== 422) return false;
  try {
    const { name, message } = await response.json();
    return name === 'validation_error' && /\bto\b[`'"]? field/i.test(message);
  } catch { return false; }
}

/** 'sent', 'failed' (worth another try later) or 'refused' (this address can never work). */
export async function deliverEmail(env, fetcher, message) {
  const response = await postEmail(env.RESEND_API_KEY, env.ACCOUNT_EMAIL_FROM, fetcher, message);
  if (response.ok) return 'sent';
  const fallback = env.SIGNUP_RESEND_API_KEY && env.SIGNUP_EMAIL_FROM && env.SIGNUP_RESEND_API_KEY !== env.RESEND_API_KEY;
  if (!fallback || !retryable(response.status)) {
    console.warn('Email provider rejected send', { status: response.status ?? null });
    return await addressRefused(response) ? 'refused' : 'failed';
  }
  const retry = await postEmail(env.SIGNUP_RESEND_API_KEY, env.SIGNUP_EMAIL_FROM, fetcher, message);
  console.warn('Email provider rejected send', { status: response.status ?? null, fallback: retry.ok ? 'sent' : (retry.status ?? null) });
  return retry.ok ? 'sent' : 'failed';
}

export const sendEmail = async (env, fetcher, message) => await deliverEmail(env, fetcher, message) === 'sent';
