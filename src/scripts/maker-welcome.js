import { makerReady } from './maker-step.js';

/** After a launch from /launch: a maker with no photo, name or @handle is shown the way to add them. */
export async function welcomeMaker(session, project, receipt) {
  const dialog = document.getElementById('maker-welcome');
  if (!dialog?.showModal || dialog.open || project.submitterRole === 'hunter') return;
  const response = await fetch('/api/creator-profile', { headers: { Authorization: 'Bearer ' + session.access_token }, cache: 'no-store', signal: AbortSignal.timeout(5000) });
  if (!response.ok) return;
  const { profile, id } = await response.json();
  if (id !== session.user.id || makerReady(profile)) return;
  const badge = !document.getElementById('submission-badge').hidden && !receipt.launch?.badgeVerifiedAt;
  dialog.querySelector('[data-receipt]').textContent = badge ? 'Project saved. Badge still needed.' :
    receipt.status === 'approved' ? 'Your project is live.' : 'Project submitted.';
  const skip = dialog.querySelector('button');
  skip.textContent = badge ? 'Go to badge' : 'Do this later';
  skip.onclick = () => dialog.close();
  dialog.showModal();
}
