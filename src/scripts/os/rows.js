// The product row used by Launches, with its checkbox, its state in words and its actions.
import { act, busy, el, icon, makerName, menu, missing, missingText, num } from './core.js';
import { commands, runCommand } from './listings.js';
import { openProduct, productMark, publicPage, standing } from './product.js';

const quick = row => ['launch', 'schedule', 'restore', 'revive', 'extend', 'gift'].filter(name => commands[name].fits(row)).slice(0, row.status === 'queued' ? 2 : 1);

export function productRow(row, { chosen, choose, drag } = {}) {
  const need = missing(row), first = quick(row);
  const node = el('article', { class: 'row', data: { key: row.id } },
    choose && el('label', { class: 'row-tick' }, el('input', { type: 'checkbox', checked: chosen.has(row.id), 'aria-label': `Choose ${row.name}`, onclick: event => choose(row.id, event.target.checked, event.shiftKey) })),
    el('button', { type: 'button', class: 'row-main', data: { do: 'open' }, onclick: () => openProduct(row.id) }, productMark(row, 42),
      el('span', null, el('b', null, row.name), el('small', null, row.tagline || 'No tagline'), need.length > 0 && row.status === 'queued' && el('small', { class: 'is-warn' }, missingText(row)))),
    el('div', { class: 'row-facts' }, el('span', null, makerName(row)), el('span', null, standing(row))),
    el('div', { class: 'row-num' }, el('b', null, num(row.total_points)), el('small', null, row.total_points === 1 ? 'point' : 'points')),
    el('div', { class: 'row-num is-wide' }, el('b', null, num(row.clicks)), el('small', null, row.clicks === 1 ? 'click' : 'clicks')),
    el('div', { class: 'row-ends' }, first.map(name => act(name === 'gift' ? 'Make permanent' : commands[name].label, event => busy(event.currentTarget, () => runCommand(name, [row])), { data: { do: name }, 'aria-label': `${commands[name].label}: ${row.name}` })),
      el('button', { type: 'button', class: 'plain', data: { do: 'more' }, 'aria-haspopup': 'menu', 'aria-label': `More for ${row.name}`, onclick: event => menu(event.currentTarget, [
        { label: 'Open', run: () => openProduct(row.id) }, { label: 'Edit its words', run: () => openProduct(row.id, 'words') },
        row.status === 'active' && { label: 'See its page', run: () => window.open(publicPage(row), '_blank', 'noopener') },
        ...Object.keys(commands).filter(name => commands[name].fits(row)).map(name => ({ label: commands[name].label, bad: commands[name].bad, run: () => runCommand(name, [row]) })),
      ]) }, icon('dots', 20))));
  if (drag) {
    node.draggable = true;
    node.classList.add('can-drag');
    node.addEventListener('dragstart', event => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', row.name); requestAnimationFrame(() => node.classList.add('is-held')); drag.start(row); });
    node.addEventListener('dragend', () => { node.classList.remove('is-held'); drag.end(); });
  }
  return node;
}
/** A place that takes dragged products. */
export function dropPlace(node, held, drop) {
  node.addEventListener('dragover', event => { if (held()) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; node.classList.add('is-over'); } });
  node.addEventListener('dragleave', event => { if (!node.contains(event.relatedTarget)) node.classList.remove('is-over'); });
  node.addEventListener('drop', event => { event.preventDefault(); node.classList.remove('is-over'); drop(); });
  return node;
}
