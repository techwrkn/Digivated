const form = document.querySelector('[data-badge-builder]');
const field = form.elements.listing;
const code = document.querySelector('[data-guide-code]');
const copy = document.querySelector('[data-guide-copy]');
const verify = document.querySelector('[data-guide-verify]');
const preview = document.querySelector('[data-guide-preview]');
const status = document.querySelector('[data-guide-status]');
const example = code.textContent;

function setListing(slug) {
  const valid = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug || '');
  const path = valid ? '/p/' + slug : '';
  code.textContent = valid ? '<a href="https://digivated.com' + path + '">Find us on Digivated</a>' : example;
  preview.replaceChildren();
  if (valid) {
    const link = document.createElement('a');
    link.href = path;
    link.textContent = 'Find us on Digivated';
    preview.append(link);
  } else preview.textContent = 'Find us on Digivated';
  verify.href = valid ? path + '#site-badge' : '/dashboard';
  verify.textContent = valid ? 'Open badge verification' : 'Open your dashboard';
  copy.hidden = !valid;
  return valid;
}
form.hidden = false;
const slug = new URLSearchParams(location.search).get('listing');
if (setListing(slug)) field.value = 'https://digivated.com/p/' + slug;
field.addEventListener('input', () => { setListing(null); status.textContent = ''; });
form.addEventListener('submit', event => {
  event.preventDefault();
  const url = new URL(field.value);
  const match = url.origin === 'https://digivated.com' && !url.username && !url.password && url.pathname.match(/^\/p\/([^/]+)\/?$/);
  status.textContent = setListing(match && match[1]) ? 'Your embed code is ready.' : 'Use the Digivated listing URL that starts with https://digivated.com/p/.';
});
copy.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(code.textContent); status.textContent = 'HTML copied.'; }
  catch {
    const range = document.createRange();
    range.selectNodeContents(code);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    status.textContent = 'HTML selected. Use your device’s copy command.';
  }
});
