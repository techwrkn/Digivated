// The two switches every badge picker shares: what the maker's site looks like, and whether the badge moves.
const LOOKS = [['dark', 'Your site', 'Light', 'Dark'], ['still', 'Motion', 'Moving', 'Still']];

/** Changes `look.dark` and `look.still`, then calls `changed`. */
export function badgeLooks(look, changed) {
  const root = document.createElement('div');
  root.className = 'badge-looks';
  for (const [key, label, ...words] of LOOKS) {
    const group = document.createElement('div');
    group.className = 'badge-look';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    words.forEach((word, index) => {
      const button = Object.assign(document.createElement('button'), { type: 'button', textContent: word });
      button.setAttribute('aria-pressed', String(look[key] === Boolean(index)));
      button.addEventListener('click', () => {
        look[key] = Boolean(index);
        [...group.children].forEach(other => other.setAttribute('aria-pressed', String(other === button)));
        changed();
      });
      group.append(button);
    });
    root.append(group);
  }
  return root;
}
