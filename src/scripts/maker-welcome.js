import { needsSetup } from '../lib/starter-profile.mjs';

export async function welcomeMaker(session, project, receipt) {
  const dialog = document.getElementById('maker-welcome');
  if (!dialog?.showModal || project.submitterRole === 'hunter') return;
  const headers = { Authorization: 'Bearer ' + session.access_token };
  const response = await fetch('/api/creator-profile', { headers, cache: 'no-store', signal: AbortSignal.timeout(5000) });
  if (!response.ok) return;
  const { profile, id } = await response.json();
  if (!profile || id !== session.user.id || !needsSetup(profile) || dialog.open) return;

  const form = dialog.querySelector('form');
  const fields = form.elements;
  const save = form.querySelector('[type=submit]');
  const skip = form.querySelector('[type=button]');
  const message = form.querySelector('[role=status]');
  const badge = !document.getElementById('submission-badge').hidden && !receipt.launch?.badgeVerifiedAt;
  dialog.querySelector('[data-receipt]').textContent = badge ? 'Project saved · Badge still needed' :
    receipt.status === 'approved' ? 'Your project is live' : 'Project submitted';
  skip.textContent = badge ? 'Go to badge' : 'Maybe later';
  fields.display.value = (profile.name || project.creator || '').slice(0,60);
  fields.bio.value = 'Building ' + project.name;
  fields.website.value = project.url.length <= 300 ? project.url : '';
  message.textContent = '';
  skip.onclick = () => dialog.close();
  form.onsubmit = async event => {
    event.preventDefault();
    save.disabled = true;
    message.textContent = 'Saving…';
    try {
      const result = await fetch('/api/creator-profile?action=setup', {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: fields.display.value.trim(), bio: fields.bio.value.trim(), website: fields.website.value.trim() }),
        signal: AbortSignal.timeout(10000)
      });
      if (!result.ok) throw new Error();
      const link = document.createElement('a');
      link.href = '/creator?id=' + encodeURIComponent(id);
      link.textContent = 'View your profile →';
      document.getElementById('submission-status').append(' Profile saved. ', link);
      dialog.close();
    } catch {
      message.textContent = 'Your project is safe. Check your details or finish your profile later in your dashboard.';
    } finally { save.disabled = false; }
  };
  dialog.showModal();
}
