// Every copy button: it copies its data-copy text, or the code box it sits in, and says so.
const LABEL_MS = 1800;

function selectAll(node) {
  const range = document.createRange();
  range.selectNodeContents(node);
  getSelection().removeAllRanges();
  getSelection().addRange(range);
}

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-copy]');
  if (!button) return;
  const box = button.closest('.code-box')?.querySelector('code');
  const label = button.querySelector('[data-copy-label]') || button;
  label.dataset.says ??= label.textContent;
  try {
    await navigator.clipboard.writeText(button.dataset.copy || box.textContent);
    label.textContent = 'Copied';
  } catch {
    if (box) selectAll(box);
    label.textContent = box ? 'Selected, now copy it' : 'Copy the address above';
  }
  clearTimeout(label.timer);
  label.timer = setTimeout(() => { label.textContent = label.dataset.says; }, LABEL_MS);
});
