import { copyField, el } from './v2-common.js';

const attribute = value => String(value).replace(/[&"<>]/g, char => ({
  '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;',
})[char]);
function urlField(value) {
  const url = new URL(value);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw Error('Enter a public HTTP or HTTPS URL.');
  return url;
}

for (const form of document.querySelectorAll('[data-tool]')) {
  const result = form.querySelector('[data-tool-result]');
  const notice = form.querySelector('[data-tool-message]');
  form.addEventListener('input', () => {
    result.hidden = true;
    notice.textContent = '';
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    result.hidden = true;
    notice.textContent = '';
    const data = Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, value.trim()]));
    const missing = [...form.querySelectorAll('[required]')].find(field => !data[field.name]);
    if (missing) {
      notice.textContent = 'Enter a value for ' + missing.labels[0].textContent.trim() + '.';
      missing.focus();
      return;
    }
    let output;
    try {
      const url = urlField(data.url);
      if (form.dataset.tool === 'seo') {
        result.replaceChildren(el('div', { class: 'wall-utility-preview' },
          el('span', {}, url.href), el('strong', {}, data.title), el('span', {}, data.description)));
        notice.textContent = data.title.length + ' title characters · ' + data.description.length + ' description characters';
        result.hidden = false;
        return;
      }
      if (form.dataset.tool === 'utm') {
        for (const key of ['source','medium','campaign','content','term']) {
          const value = data[key];
          if (value) url.searchParams.set('utm_' + key, value);
        }
        output = url.href;
      } else {
        const image = urlField(data.image);
        output = Object.entries({ type: 'website', title: data.title, description: data.description, url: url.href, image: image.href })
          .map(([key, value]) => '<meta property="og:' + key + '" content="' + attribute(value) + '">').join('\n');
      }
      const field = el('textarea', { 'aria-label': 'Generated result', rows: form.dataset.tool === 'og' ? 5 : 2, readonly: true });
      field.value = output;
      const button = el('button', { class: 'wall-btn', type: 'button', onclick: () => copyField(field, button, 'Copy result') }, 'Copy result');
      result.replaceChildren(field, button);
      result.hidden = false;
    } catch (error) { notice.textContent = error.message; }
  });
}
