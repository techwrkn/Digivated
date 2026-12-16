// Shared layout for transactional emails and the weekly digest.
// Tables and inline styles keep the hierarchy intact in older email clients.
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const SANS = 'Arial,Helvetica,sans-serif';
const MONO = "'Courier New',Courier,monospace";
const HOME = 'https://digivated.com/';

const paragraph = text => `<p style="margin:0 0 14px;color:#3f3f49;font:16px/1.6 ${SANS};overflow-wrap:anywhere">${escape(text)}</p>`;
const textLink = ({ href, label }) => `<a href="${escape(href)}" style="color:#343044;text-decoration:underline">${escape(label)}</a>`;
const asTextLink = ({ href, label }) => `${label}: ${href}`;

function renderRowContent(item) {
  const content = `${item.href ? textLink(item) : escape(item.label)}${item.note ? `<br><span style="font-weight:400;color:#4d495a">${escape(item.note)}</span>` : ''}`;
  if (!item.art) return content;
  const artwork = item.art.src
    ? `<img src="${escape(item.art.src)}" width="40" height="40" alt="" style="display:block;border:0;border-radius:8px;object-fit:contain">`
    : escape(item.art.initials);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="40" height="40" align="center" valign="middle" style="border-radius:8px;background-color:#eeeaf5;color:#54486f;font:700 13px/1 ${SANS}">${artwork}</td>
<td valign="middle" style="padding-left:12px;color:#24212d;font:700 15px/1.5 ${SANS};overflow-wrap:anywhere">${content}</td>
</tr></table>`;
}

function renderRows(list, listTitle) {
  if (!list.length) return '';
  return `${listTitle ? `<h2 style="margin:0 0 8px;color:#201e28;font:700 18px/1.4 ${SANS}">${escape(listTitle)}</h2>` : ''}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border:1px solid #e5e3eb;border-radius:12px;background-color:#faf9fc">
${list.map((item, index) => `<tr><td style="padding:13px 15px;${index ? 'border-top:1px solid #e5e3eb;' : ''}color:#24212d;font:700 15px/1.5 ${SANS};overflow-wrap:anywhere">${renderRowContent(item)}</td></tr>`).join('')}
</table>`;
}

export function renderEmail({
  label = 'DIGIVATED', title, preheader = '', paragraphs = [], list = [], listTitle,
  links = [], code, cta, after = [], callout, footer = [],
}) {
  const category = label.replace(/^DIGIVATED(?:\s*\/\s*)?/i, '');
  const codeCard = code ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;border:1px solid #ddd6f0;border-radius:12px;background-color:#f3effb"><tr><td align="center" style="padding:17px 12px 18px">
<p style="margin:0 0 4px;color:#54486f;font:700 12px/1.4 ${SANS}">Verification code</p>
<p dir="ltr" style="margin:0;color:#222033;font:700 39px/1.25 ${MONO};letter-spacing:4px">${escape(code)}</p>
</td></tr></table>` : '';
  const button = cta ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:2px 0 16px"><tr><td bgcolor="#24212d" style="border:1px solid #24212d;border-radius:9px;mso-padding-alt:13px 20px"><a href="${escape(cta.href)}" style="display:inline-block;padding:13px 20px;color:#ffffff;font:700 14px/1.3 ${SANS};text-decoration:none;mso-padding-alt:0">${escape(cta.label)}</a></td></tr></table>` : '';
  const aside = callout ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 6px;border-left:3px solid #b6a6df;background-color:#f6f3fc"><tr><td style="padding:12px 14px;color:#42394e;font:14px/1.55 ${SANS};overflow-wrap:anywhere"><strong>${escape(callout.title)}</strong><br>${escape(callout.body)}</td></tr></table>` : '';
  const foot = footer.map(line => typeof line === 'string' ? escape(line).replace(/\r?\n/g, '<br>') : textLink(line)).join('<br>');
  const html = `<!doctype html>
<html lang="en" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escape(title)}</title></head>
<body bgcolor="#f4f3f7" style="margin:0;padding:0;background-color:#f4f3f7;color:#201e28">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${escape(preheader || title)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f4f3f7"><tr><td align="center" style="padding:22px 12px">
<!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:560px;text-align:left;border:1px solid #e5e3eb;border-radius:16px">
<tr><td style="padding:18px 22px 12px;border-top:4px solid #a99acb;border-radius:16px 16px 0 0">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="padding-right:11px"><img src="${HOME}digivated-daylight-mark.png" width="48" height="48" alt="" style="display:block;border:0;border-radius:11px;background-color:#ffffff"></td>
<td style="font:700 19px/1.35 ${SANS}"><a href="${HOME}" style="color:#201e28;text-decoration:none">Digivated</a>${category ? `<br><span style="color:#645a78;font:700 11px/1.4 ${SANS};letter-spacing:1px">${escape(category)}</span>` : ''}</td>
</tr></table>
</td></tr>
<tr><td style="padding:9px 22px 19px">
<h1 style="margin:0 0 13px;color:#201e28;font:700 28px/1.2 ${SANS};letter-spacing:-.35px;overflow-wrap:anywhere">${escape(title)}</h1>
${paragraphs.map(paragraph).join('')}${codeCard}
${links.map(link => `<p style="margin:0 0 17px;font:700 14px/1.5 ${SANS}">${textLink(link)}</p>`).join('')}
${renderRows(list, listTitle)}${button}${after.map(paragraph).join('')}${aside}
</td></tr>
<tr><td bgcolor="#faf9fc" style="padding:14px 22px 17px;border-top:1px solid #e5e3eb;border-radius:0 0 16px 16px;color:#575363;font:13px/1.65 ${SANS}"><p style="margin:0">Digivated${foot ? `<br>${foot}` : ''}</p></td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
  const text = [
    category ? `Digivated / ${category}` : 'Digivated', title, ...paragraphs,
    ...(code ? [`Your Digivated verification code is ${code}.`] : []),
    ...links.map(asTextLink), ...(list.length && listTitle ? [listTitle] : []),
    ...list.map(item => `- ${item.href ? asTextLink(item) : item.label}${item.note ? `\n  ${item.note}` : ''}`),
    ...(cta ? [asTextLink(cta)] : []), ...after,
    ...(callout ? [`${callout.title}\n${callout.body}`] : []),
    ['Digivated', ...footer.map(line => typeof line === 'string' ? line : asTextLink(line))].join('\n'),
  ].join('\n\n');
  return { html, text };
}

const postEmail = (key, from, fetcher, { to, subject, html, text, idempotencyKey, headers, replyTo }) => fetcher('https://api.resend.com/emails', {
  method: 'POST',
  headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
  body: JSON.stringify({ from, to: [to], subject, html, text, ...(headers ? { headers } : {}), ...(replyTo ? { reply_to: replyTo } : {}) }),
  signal: AbortSignal.timeout(8000),
  redirect: 'error',
});

// A rejected key or sender (401/403/422), a rate limit or a provider error
// gets one retry through the sign-in sender, which is a separate verified key.
// A malformed message (400) is not retried.
const retryable = status => [401, 403, 422, 429].includes(status) || status >= 500;

export async function sendEmail(env, fetcher, message) {
  const response = await postEmail(env.RESEND_API_KEY, env.ACCOUNT_EMAIL_FROM, fetcher, message);
  if (response.ok) return true;
  const fallback = env.SIGNUP_RESEND_API_KEY && env.SIGNUP_EMAIL_FROM && env.SIGNUP_RESEND_API_KEY !== env.RESEND_API_KEY;
  if (!fallback || !retryable(response.status)) {
    console.warn('Email provider rejected send', { status: response.status ?? null });
    return false;
  }
  const retry = await postEmail(env.SIGNUP_RESEND_API_KEY, env.SIGNUP_EMAIL_FROM, fetcher,
    { ...message, ...(message.idempotencyKey ? { idempotencyKey: `${message.idempotencyKey}:fallback` } : {}) });
  console.warn('Email provider rejected send', { status: response.status ?? null, fallback: retry.ok ? 'sent' : (retry.status ?? null) });
  return retry.ok;
}
