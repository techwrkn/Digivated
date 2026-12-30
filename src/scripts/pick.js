// Every select opens our own list instead of the browser's. The select stays in place and keeps its value,
// so forms, labels, "change" listeners and screen readers see the control they always did.
let open = null;
const touchInput = matchMedia('(pointer: coarse)');
function wanted(target) {
  const field = target.closest?.('select');
  if (!field || field.multiple || field.size > 1 || field.disabled) return null;
  // iOS can open its own picker even after the custom touch handler runs.
  if (touchInput.matches && field.hasAttribute('data-native-touch-picker')) return null;
  return field.closest('.wall-body,.wall-editorial') ? field : null;
}
const make = (tag, name, text) => { const node = document.createElement(tag); node.className = name; if (text !== undefined) node.textContent = text; return node; };

function close(back = true) {
  if (!open) return;
  const { field, list, stop } = open;
  open = null;
  stop.abort();
  list.remove();
  field.classList.remove('is-picking');
  field.removeAttribute('aria-expanded'); field.removeAttribute('aria-controls');
  if (back) field.focus({ preventScroll: true });
}
function choose(option) {
  if (!option || option.disabled) return;
  const { field } = open, changed = field.value !== option.value || field.selectedOptions[0] !== option;
  option.selected = true;
  close();
  if (changed) for (const type of ['input', 'change']) field.dispatchEvent(new Event(type, { bubbles: true }));
}
function at(index, scroll = true) {
  const { rows, list } = open;
  open.index = Math.max(0, Math.min(rows.length - 1, index));
  rows.forEach((row, place) => row.node.classList.toggle('is-at', place === open.index));
  const now = rows[open.index];
  if (!now) return;
  list.setAttribute('aria-activedescendant', now.node.id);
  if (scroll) now.node.scrollIntoView({ block: 'nearest' });
}
function step(from, by) {
  let index = from + by;
  while (open.rows[index]?.option.disabled) index += by;
  if (open.rows[index]) at(index);
}
function place() {
  const { field, list } = open, box = field.getBoundingClientRect(), high = innerHeight, wide = document.documentElement.clientWidth;
  if (box.bottom < 0 || box.top > high) { close(false); return; }
  list.style.minWidth = Math.min(Math.max(box.width, 190), wide - 20) + 'px';
  const below = high - box.bottom - 16, above = box.top - 16, up = below < Math.min(list.scrollHeight, 260) && above > below;
  list.style.maxHeight = Math.min(380, Math.max(120, up ? above : below)) + 'px';
  list.classList.toggle('is-above', up);
  list.style.left = Math.max(10, Math.min(box.left, wide - list.offsetWidth - 10)) + 'px';
  list.style.top = up ? 'auto' : box.bottom + 6 + 'px';
  list.style.bottom = up ? high - box.top + 6 + 'px' : 'auto';
}
function show(field) {
  if (open?.field === field) { close(); return; }
  close(false);
  const list = make('div', 'pick'), rows = [], stop = new AbortController(), id = 'pick-' + (field.id || field.name || 'list');
  list.id = id; list.tabIndex = -1;
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', field.getAttribute('aria-label') || field.labels?.[0]?.firstChild?.textContent?.trim() || 'Choices');
  const add = option => {
    if (option.hidden) return;
    const node = make('div', 'pick-option');
    node.id = `${id}-${rows.length}`;
    node.append(make('span', '', option.textContent));
    node.setAttribute('role', 'option');
    node.setAttribute('aria-selected', String(option.selected));
    if (option.disabled) node.setAttribute('aria-disabled', 'true');
    const index = rows.push({ option, node }) - 1;
    node.addEventListener('pointermove', event => { if (event.pointerType === 'mouse' && open.index !== index) at(index, false); });
    node.addEventListener('click', () => choose(option));
    list.append(node);
  };
  for (const child of field.children) {
    if (child.tagName === 'OPTGROUP') { list.append(make('div', 'pick-group', child.label)); for (const option of child.children) add(option); }
    else if (child.tagName === 'OPTION') add(child);
  }
  // Inside an open dialog, only what belongs to the dialog can be seen or pressed.
  (field.closest('dialog[open],[popover]:popover-open') || document.querySelector('.wall-body,.wall-editorial')).append(list);
  open = { field, list, rows, stop, index: 0 };
  field.classList.add('is-picking');
  field.setAttribute('aria-expanded', 'true'); field.setAttribute('aria-controls', id);
  place();
  if (!open) return;
  at(Math.max(0, rows.findIndex(row => row.option.selected)));
  list.focus({ preventScroll: true });

  const on = { signal: stop.signal };
  let typed = '', typedAt = 0;
  list.addEventListener('keydown', event => {
    const { key } = event;
    if (key === 'ArrowDown') step(open.index, 1);
    else if (key === 'ArrowUp') step(open.index, -1);
    else if (key === 'Home') at(0);
    else if (key === 'End') at(rows.length - 1);
    else if (key === 'Enter' || (key === ' ' && !typed)) choose(rows[open.index]?.option);
    else if (key === 'Escape') close();
    else if (key === 'Tab') { close(); return; }
    else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      typed = (Date.now() - typedAt < 700 ? typed : '') + key.toLowerCase(); typedAt = Date.now();
      const found = rows.findIndex(row => row.option.textContent.trim().toLowerCase().startsWith(typed));
      if (found >= 0) at(found);
    } else return;
    event.preventDefault(); event.stopPropagation();
  }, on);
  addEventListener('pointerdown', event => { if (!list.contains(event.target) && event.target !== field) close(false); }, { ...on, capture: true });
  addEventListener('scroll', event => { if (open && !list.contains(event.target)) place(); }, { ...on, capture: true, passive: true });
  addEventListener('resize', () => { if (open) place(); }, on);
  field.closest('dialog')?.addEventListener('close', () => close(false), on);
}

// "Filled in" stays on a field until the maker changes it themselves.
document.addEventListener('input', event => { if (event.isTrusted) event.target.classList?.remove('is-filled'); });

// The browser opens its own list on press, on tap or on a key. Each is answered with ours.
let press = null, touched = 0;
document.addEventListener('mousedown', event => {
  const field = wanted(event.target);
  if (!field || event.button) return;
  event.preventDefault();
  if (Date.now() - touched > 700) show(field);
});
document.addEventListener('touchstart', event => { const field = wanted(event.target), [touch] = event.touches; press = field && event.touches.length === 1 ? { field, x: touch.clientX, y: touch.clientY } : null; }, { passive: true });
document.addEventListener('touchend', event => {
  const [touch] = event.changedTouches, now = press;
  press = null;
  if (!now || Math.hypot(touch.clientX - now.x, touch.clientY - now.y) > 10) return;
  event.preventDefault();
  touched = Date.now();
  show(now.field);
}, { passive: false });
document.addEventListener('keydown', event => {
  const field = wanted(event.target);
  if (field && [' ', 'Enter', 'ArrowDown', 'ArrowUp'].includes(event.key)) { event.preventDefault(); show(field); }
});
