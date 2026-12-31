// Pages people read: the map marks where you are, answers open when linked, and the FAQ can be searched.
const map = document.querySelector('.read-map');
if (map) {
  const links = [...map.querySelectorAll('a')];
  const spots = links.map(link => document.getElementById(link.hash.slice(1)));
  let waiting = 0;
  const mark = () => {
    waiting = 0;
    const line = innerHeight * .35;
    let here = spots.findLastIndex(spot => spot && spot.getBoundingClientRect().top <= line);
    if (here < 0) here = 0;
    if (scrollY + innerHeight >= document.documentElement.scrollHeight - 4) here = spots.length - 1;
    links.forEach((link, index) => index === here ? link.setAttribute('aria-current', 'true') : link.removeAttribute('aria-current'));
  };
  addEventListener('scroll', () => { waiting ||= requestAnimationFrame(mark); }, { passive: true });
  mark();
}

/** A link to an answer opens it. */
function openLinked() {
  if (location.hash.length < 2) return;
  let id;
  try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
  const target = document.getElementById(id);
  if (target instanceof HTMLDetailsElement) { target.open = true; target.scrollIntoView({ block: 'start' }); }
}
addEventListener('hashchange', openLinked);
openLinked();

const search = document.querySelector('[data-answer-search]');
if (search) {
  const answers = [...document.querySelectorAll('.answer')], none = document.querySelector('[data-answer-none]'), ask = document.querySelector('[data-answer-ask]');
  const groups = [...document.querySelectorAll('[data-answer-group]')];
  search.addEventListener('input', () => {
    const words = search.value.toLowerCase().match(/[a-z0-9$.]{2,}/g) || [];
    let found = 0;
    for (const answer of answers) {
      const text = answer.textContent.toLowerCase();
      const fits = words.every(word => text.includes(word));
      answer.hidden = !fits;
      if (fits) found++;
    }
    for (const group of groups) group.hidden = !group.querySelector('.answer:not([hidden])');
    if (words.length && found === 1) answers.find(answer => !answer.hidden).open = true;
    none.hidden = found > 0;
    ask.href = '/threads/new?forum=help&title=' + encodeURIComponent(search.value.trim());
  });
}

// Derive compact row labels from the published comparison headings.
for (const table of document.querySelectorAll('.guide-table')) {
  const headings = table.tHead?.rows[0]?.cells;
  if (!headings) continue;
  for (const row of table.tBodies[0].rows) {
    for (const cell of row.cells) {
      cell.dataset.column = headings[cell.cellIndex].textContent.trim();
      if (cell.cellIndex === 0) continue;
      const content = document.createElement('div');
      content.append(...cell.childNodes);
      cell.append(content);
    }
  }
}
