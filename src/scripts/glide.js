// The marker behind a chosen tab or filter slides to the next one instead of jumping.
// Styled in src/styles/floor/motion.css. It only reads which option is on, so each switch keeps its own logic.
const GROUPS = '.wall-seg,.wall-categories,.dg-forum-sort,.creator-tabs,.press-mode,.rl-sorts,.login-tabs,.creator-connections-tabs,.news-filters,.bench-filter,.ranking-period,.talk-topics,.notifications-filter';
const ON = '[aria-pressed=true],[aria-checked=true],[aria-selected=true],[aria-current=page],.active,label:has(input:checked)';

function place(group) {
  const on = group.querySelector(ON);
  const box = on?.getBoundingClientRect();
  if (!box?.width) { delete group.dataset.glide; return; }
  const frame = group.getBoundingClientRect();
  group.style.setProperty('--gx', box.left - frame.left - group.clientLeft + group.scrollLeft + 'px');
  group.style.setProperty('--gy', box.top - frame.top - group.clientTop + 'px');
  group.style.setProperty('--gw', box.width + 'px');
  group.style.setProperty('--gh', box.height + 'px');
  group.dataset.glide = '';
}

/** For a switch that a script adds later. */
export function glide(group) {
  const update = () => place(group);
  update();
  new MutationObserver(update).observe(group, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-pressed', 'aria-checked', 'aria-selected', 'aria-current', 'class', 'hidden'] });
  group.addEventListener('change', update);
  const size = new ResizeObserver(update);
  size.observe(group);
  for (const child of group.children) size.observe(child);
}

// The launch tracker's words are also read on the server, where there is no page.
if (typeof document !== 'undefined') document.querySelectorAll(GROUPS).forEach(glide);
