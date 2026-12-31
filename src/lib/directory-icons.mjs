const localIcons = new Set([
  'aifinder.site',
  'aitoolboard.com',
  'cssdesignawards.com',
  'dailypings.com',
  'devhunt.org',
  'earlyhunt.com',
  'fazier.com',
  'findly.tools',
  'firsto.co',
  'indie.deals',
  'indievoice.app',
  'launchai.tools',
  'launchboard.dev',
  'launchigniter.com',
  'launchingnext.com',
  'launchvault.dev',
  'launchy.tools',
  'microsaasexamples.com',
  'open-launch.com',
  'peerpush.com',
  'pitchwall.co',
  'producthunt.com',
  'showmysites.com',
  'smollaunch.com',
  'sumodir.com',
  'tinylaunch.com',
  'toolkitly.com',
  'trustpilot.com',
  'turbo0.com',
  'twelve.tools',
  'uneed.best',
]);

export function directoryIcon(domain) {
  if (domain === 'digivated.com') return '/digivated-icon-192.png';
  if (domain === 'launchnest.io') return '/directory-icons/launchnest.io.svg';
  if (localIcons.has(domain)) return '/directory-icons/' + domain + '.png';
  if (!domain || !/^[a-z0-9.-]+$/i.test(domain)) return '';
  return 'https://icons.duckduckgo.com/ip3/' + domain + '.ico';
}
