// The labels that travel with a project: same words on the homepage, directory,
// rankings, creator page, and project page.
export function projectMarks(project) {
  if (!project || typeof project !== 'object') return [];
  const marks = [];
  if (project.status === 'featured' || project.featured === true || project.member === true) marks.push('member');
  else if (project.starter === true) marks.push('starter');
  else if (project.sponsored) marks.push('spot');
  if (project.fresh) marks.push('fresh');
  else if (Number(project.rising) > 0) marks.push('rising');
  return marks;
}

// Paid launches (Starter and Pro) get the gold verified listing on every board.
export const isGoldListing = project => !!project && typeof project === 'object' &&
  (project.member === true || project.starter === true || project.featured === true || project.status === 'featured');

// Launches shared by someone who did not make the product, like a "hunter" on Product Hunt.
export const isHunted = project => !!project && project.hunted === true;

export const PROJECT_MARK_LABEL = Object.freeze({
  member: 'Pro',
  starter: 'Starter',
  spot: 'Spot',
  fresh: 'New this week',
  rising: 'Rising',
});
