const finder = document.querySelector('#console-find');
const dashboard = document.querySelector('#owner-dashboard');
const groups = [...document.querySelectorAll('.console-group')];
const empty = document.querySelector('#console-empty');
function filterSections() {
  const query = finder.value.trim().toLowerCase();
  for (const group of groups) {
    const controls = [...group.querySelectorAll('button, a')];
    for (const control of controls) control.hidden = !control.textContent.toLowerCase().includes(query);
    group.hidden = controls.every(control => control.hidden);
  }
  empty.hidden = groups.some(group => !group.hidden);
}
finder.addEventListener('input', filterSections);
finder.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    finder.value = '';
    filterSections();
  }
  if (event.key === 'Enter') document.querySelector('.console-group:not([hidden]) :is(button,a):not([hidden])')?.click();
});
document.querySelector('.owner-tabs').addEventListener('click', event => {
  if (!event.target.closest('button,a')) return;
  finder.value = '';
  filterSections();
});
document.addEventListener('keydown', event => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !dashboard.hidden && !document.querySelector('dialog[open]')) {
    event.preventDefault();
    const toggle=document.querySelector('#flight-menu');
    if(toggle?.offsetWidth && toggle.getAttribute('aria-expanded')==='false')toggle.click();
    finder.focus();
    finder.select();
  }
});
document.querySelector('.console-find kbd').textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K';
