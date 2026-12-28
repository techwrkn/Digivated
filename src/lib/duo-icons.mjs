// Solar by 480 Design, CC BY 4.0. Only the selected drawings are rendered by Astro.
import { icons } from '@iconify-json/solar';

const names = {
  products: 'box-minimalistic',
  directory: 'library',
  placement: 'chart-2',
  trophy: 'cup-star',
  calendar: 'calendar-date',
  threads: 'chat-round-dots',
  community: 'users-group-rounded',
  maker: 'user-rounded',
  news: 'document-text',
  tools: 'widget',
  moon: 'moon-stars',
  sun: 'sun',
  bell: 'bell',
  wallet: 'wallet',
  dashboard: 'widget-2',
  login: 'login-2',
  visits: 'eye',
  rating: 'shield-check',
  launches: 'rocket-2',
  today: 'calendar-mark',
  history: 'clock-circle',
  activity: 'bolt',
  ranking: 'ranking',
  fresh: 'stars',
  upvoted: 'round-arrow-up',
  clicked: 'cursor-click',
  expiring: 'fire',
  settings: 'settings',
  connect: 'plug-circle',
  code: 'code-square',
};

// Two decimals are a hundredth of a pixel at the sizes used here, and a quarter less to download on every page.
export const duoIcons = Object.fromEntries(Object.entries(names).map(([name, icon]) =>
  [name, icons.icons[icon + '-bold-duotone'].body.replace(/(\.\d\d)\d+/g, '$1')]));
