// Shared layout for transactional emails and the weekly digest.
// Tables and inline styles keep the hierarchy intact in older email clients.
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
// The Floor's palette: ink on white, hairline dividers, one blue accent.
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Courier New',monospace";
const HOME = 'https://digivated.com/';
const INK = '#0e1116', INK_2 = '#363c48', MUTED = '#646b78', LINE = '#eaebee', SOFT = '#f7f7f9', ACCENT = '#2546d8';

const paragraph = text => `<p style="margin:0 0 14px;color:${INK_2};font:15px/1.65 ${SANS};overflow-wrap:anywhere">${escape(text)}</p>`;
const textLink = ({ href, label }) => `<a href="${escape(href)}" style="color:${INK};text-decoration:underline">${escape(label)}</a>`;
const asTextLink = ({ href, label }) => `${label}: ${href}`;

// Every email is signed by the founder.
export const SIGNATURE = Object.freeze({
  name: 'techwrk', role: 'Independent Builder & Founder', email: 'techwrk@outlook.com',
  sites: [{ label: 'digivated.com', href: 'https://digivated.com' }, { label: 'indiepvp.com', href: 'https://indiepvp.com' }],
});
const siteLink = ({ label, href }) => `<a href="${href}" style="color:${MUTED};text-decoration:none">${label}</a>`;
const signatureHtml = `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 0"><tr>
<td valign="middle" style="padding-right:16px"><img src="${HOME}email/techwrk-avatar.png" width="47" height="80" alt="techwrk" style="display:block;border:0"></td>
<td valign="middle" style="padding-left:16px;border-left:1px solid #dfe1e6">
<p style="margin:0;color:${INK};font:600 18px/1.25 ${SANS};letter-spacing:.6px">${SIGNATURE.name}</p>
<p style="margin:2px 0 9px;color:${MUTED};font:13px/1.4 ${SANS};letter-spacing:.5px">${escape(SIGNATURE.role)}</p>
<table role="presentation" cellpadding="0" cellspacing="0">
<tr><td valign="middle" style="padding:0 8px 5px 0"><img src="${HOME}email/mail-icon.png" width="18" height="15" alt="" style="display:block;border:0"></td><td valign="middle" style="padding:0 0 5px;font:13px/1.4 ${SANS}"><a href="mailto:${SIGNATURE.email}" style="color:${INK};text-decoration:none">${SIGNATURE.email}</a></td></tr>
<tr><td valign="middle" style="padding:0 8px 0 0"><img src="${HOME}email/link-icon.png" width="15" height="15" alt="" style="display:block;border:0"></td><td valign="middle" style="font:13px/1.4 ${SANS};color:#c3c7cf">${SIGNATURE.sites.map(siteLink).join(' &nbsp;|&nbsp; ')}</td></tr>
</table>
</td></tr></table>`;
const signatureText = ['—', SIGNATURE.name, SIGNATURE.role, SIGNATURE.email, SIGNATURE.sites.map(site => site.label).join(' | ')].join('\n');

function renderRowContent(item) {
  const content = `${item.href ? textLink(item) : escape(item.label)}${item.note ? `<br><span style="font-weight:400;color:${MUTED}">${escape(item.note)}</span>` : ''}`;
  if (!item.art) return content;
  const artwork = item.art.src
    ? `<img src="${escape(item.art.src)}" width="40" height="40" alt="" style="display:block;border:0;border-radius:8px;object-fit:contain">`
    : escape(item.art.initials);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="40" height="40" align="center" valign="middle" style="border:1px solid ${LINE};border-radius:8px;background-color:${SOFT};color:${INK_2};font:600 13px/1 ${SANS}">${artwork}</td>
<td valign="middle" style="padding-left:12px;color:${INK};font:600 15px/1.5 ${SANS};overflow-wrap:anywhere">${content}</td>
</tr></table>`;
}

function renderRows(list, listTitle) {
  if (!list.length) return '';
  return `${listTitle ? `<h2 style="margin:4px 0 8px;color:${INK};font:600 16px/1.4 ${SANS}">${escape(listTitle)}</h2>` : ''}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border-top:1px solid ${LINE};border-bottom:1px solid ${LINE}">
${list.map((item, index) => `<tr><td style="padding:12px 0;${index ? `border-top:1px solid ${LINE};` : ''}color:${INK};font:600 15px/1.5 ${SANS};overflow-wrap:anywhere">${renderRowContent(item)}</td></tr>`).join('')}
</table>`;
}

export function renderEmail({
  label = 'DIGIVATED', title, preheader = '', paragraphs = [], list = [], listTitle,
  links = [], code, cta, after = [], callout, footer = [], signature = true,
}) {
  const category = label.replace(/^DIGIVATED(?:\s*\/\s*)?/i, '');
  const codeCard = code ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;border:1px solid ${LINE};border-radius:10px;background-color:${SOFT}"><tr><td align="center" style="padding:16px 12px 18px">
<p style="margin:0 0 4px;color:${MUTED};font:600 12px/1.4 ${SANS};letter-spacing:.4px">Verification code</p>
<p dir="ltr" style="margin:0;color:${INK};font:700 36px/1.25 ${MONO};letter-spacing:5px">${escape(code)}</p>
</td></tr></table>` : '';
  const button = cta ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 18px"><tr><td bgcolor="${INK}" style="border:1px solid ${INK};border-radius:999px;mso-padding-alt:12px 22px"><a href="${escape(cta.href)}" style="display:inline-block;padding:12px 22px;color:#ffffff;font:600 14px/1.3 ${SANS};text-decoration:none;mso-padding-alt:0">${escape(cta.label)}</a></td></tr></table>` : '';
  const aside = callout ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 8px;border-left:3px solid ${ACCENT};background-color:#eef1fe"><tr><td style="padding:12px 14px;color:${INK_2};font:14px/1.55 ${SANS};overflow-wrap:anywhere"><strong style="color:${INK}">${escape(callout.title)}</strong><br>${escape(callout.body)}</td></tr></table>` : '';
  const foot = footer.map(line => typeof line === 'string' ? escape(line).replace(/\r?\n/g, '<br>') : `<a href="${escape(line.href)}" style="color:${MUTED};text-decoration:underline">${escape(line.label)}</a>`).join(' &nbsp;·&nbsp; ');
  const html = `<!doctype html>
<html lang="en" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escape(title)}</title></head>
<body bgcolor="${SOFT}" style="margin:0;padding:0;background-color:${SOFT};color:${INK}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${escape(preheader || title)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${SOFT}"><tr><td align="center" style="padding:28px 12px">
<!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;text-align:left"><tr><td style="padding:0 4px 14px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="padding-right:9px"><a href="${HOME}"><img src="${HOME}digivated-daylight-mark.png" width="28" height="28" alt="Digivated" style="display:block;border:0;border-radius:7px"></a></td>
<td style="font:600 16px/1.3 ${SANS}"><a href="${HOME}" style="color:${INK};text-decoration:none">Digivated</a>${category ? `<span style="color:#c3c7cf"> &nbsp;/&nbsp; </span><span style="color:${MUTED};font:600 11px/1.3 ${SANS};letter-spacing:1px">${escape(category)}</span>` : ''}</td>
</tr></table>
</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:560px;text-align:left;border:1px solid ${LINE};border-radius:14px">
<tr><td style="padding:28px 28px 10px">
<h1 style="margin:0 0 14px;color:${INK};font:700 26px/1.2 ${SANS};letter-spacing:-.4px;overflow-wrap:anywhere">${escape(title)}</h1>
${paragraphs.map(paragraph).join('')}${codeCard}
${links.map(link => `<p style="margin:0 0 16px;font:600 14px/1.5 ${SANS}">${textLink(link)}</p>`).join('')}
${renderRows(list, listTitle)}${button}${after.map(paragraph).join('')}${aside}
</td></tr>
${signature ? `<tr><td style="padding:8px 28px 26px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding-top:18px;border-top:1px solid ${LINE}">${signatureHtml}</td></tr></table></td></tr>` : '<tr><td style="padding:0 0 18px"></td></tr>'}
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px"><tr><td align="center" style="padding:16px 12px 4px;color:${MUTED};font:12px/1.7 ${SANS}">${foot ? `${foot}<br>` : ''}<a href="${HOME}" style="color:${MUTED};text-decoration:none">Digivated</a> · The indie leaderboard</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
  const text = [
    category ? `Digivated / ${category}` : 'Digivated', title, ...paragraphs,
    ...(code ? [`Your Digivated verification code is ${code}.`] : []),
    ...links.map(asTextLink), ...(list.length && listTitle ? [listTitle] : []),
    ...list.map(item => `- ${item.href ? asTextLink(item) : item.label}${item.note ? `\n  ${item.note}` : ''}`),
    ...(cta ? [asTextLink(cta)] : []), ...after,
    ...(callout ? [`${callout.title}\n${callout.body}`] : []),
    ...(signature ? [signatureText] : []),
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
