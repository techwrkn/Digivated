// Where someone goes after signing in or finishing their profile. Only pages on this site that make sense to return to.
const renamed = { '/new-launch': '/launch', '/submit-project': '/launch', '/feedback-points': '/points', '/membership': '/pricing' };

export function returnPath(requested) {
  const next = Object.hasOwn(renamed, requested) ? renamed[requested] : requested;
  const submit = next === '/submit' || Boolean(next?.startsWith('/submit?'));
  const community = next === '/community' || /^\/threads\/new\?forum=[a-z0-9-]{1,60}&starter=[a-z0-9-]{1,60}$/.test(next);
  const connect = /^\/oauth\/consent\?request=[A-Za-z0-9_-]{20,60}$/.test(next);
  const safe = Boolean(next) && (next === '/admin' || submit || community || connect ||
    /^\/dashboard\?tab=(analytics|profile|settings)$/.test(next) || /^\/dashboard#project-[a-z0-9_-]{1,100}$/i.test(next) || /^\/creator\?id=[a-f0-9-]{36}$/i.test(next) ||
    /^\/(?:p\/[a-z0-9][a-z0-9-]{0,79}(?:#(?:badge|share))?|categories\/[a-z-]{1,40}|products|launch|new-launch|submit-project|notifications|dashboard|account|saved|pricing|membership|points|feedback-points|welcome)$/.test(next) ||
    /^\/(?:threads(?:\/(?:new|[a-z0-9][a-z0-9-]{0,99}))?(?:\?(?:forum|view|q|sort)=[a-z0-9 %-]{0,60})?|projects\/(?:listing\/)?[a-z0-9][a-z0-9-]{0,99})?(?:#(?:feedback|launching-next|comment-[a-f0-9-]{36}))?$/.test(next));
  return { path: safe ? next : '', submit, community, connect };
}
