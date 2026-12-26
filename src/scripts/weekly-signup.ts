export {};
const form = document.querySelector<HTMLFormElement>('[data-footer-digest]');
if (form) {
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const status = form.querySelector<HTMLElement>('[data-footer-digest-status]')!;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    const email = new FormData(form).get('email');
    button.disabled = true;
    status.textContent = 'Sending…';
    try {
      const response = await fetch(form.action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }), signal: AbortSignal.timeout(12000),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.pending !== true) throw new Error(data.error || 'Couldn’t subscribe. Try again.');
      form.reset();
      status.textContent = 'Check your inbox to confirm. Already subscribed? You’re all set.';
    } catch (error) {
      status.textContent = error instanceof Error && !(error instanceof DOMException)
        ? error.message : 'Couldn’t send confirmation. Try again.';
    } finally {
      button.disabled = false;
    }
  });
}
