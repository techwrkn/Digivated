// Rolls the number inside the D to a new rank, one digit column at a time.
export function setRank(mark, text) {
  const digits = mark.querySelector('[data-rank-digits]');
  const value = String(text).replace(/^#/, '');
  if (mark.dataset.rank === value) return;
  mark.dataset.rank = value;
  const columns = [...digits.children].slice(1);
  const same = columns.length === value.length && columns.every(column => column.firstChild.classList.contains('is-roll'));
  if (!same) {
    while (digits.children.length > 1) digits.lastChild.remove();
    for (const character of value) {
      const column = document.createElement('span');
      if (/\d/.test(character)) {
        const strip = document.createElement('span');
        strip.className = 'is-roll';
        strip.style.setProperty('--n', columns.length ? character : '0');
        for (let n = 0; n < 10; n += 1) { const i = document.createElement('i'); i.textContent = n; strip.append(i); }
        strip.style.display = 'block';
        column.append(strip);
      } else {
        const i = document.createElement('i');
        i.textContent = character;
        column.append(i);
      }
      digits.append(column);
    }
    void digits.offsetWidth;
  }
  [...digits.children].slice(1).forEach((column, index) => {
    const strip = column.firstChild;
    if (!strip.classList.contains('is-roll')) return;
    strip.style.transitionDelay = index * 50 + 'ms';
    strip.style.setProperty('--n', value[index]);
  });
}
