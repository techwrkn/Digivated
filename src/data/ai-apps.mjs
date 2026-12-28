// What an AI app can be allowed to do with a maker's account. The sign-in page, the dashboard and the server all use these words.
export const SCOPES = {
  'account:read': { label: 'See your products and results', detail: 'Rank, points, visits, notifications and your public profile. Always included.' },
  'products:write': { label: 'Launch and edit your products', detail: 'Submit a product, change its text or logo, check the badge and prepare payment links. It can never pay for you.' },
  'community:write': { label: 'Post in the community as you', detail: 'Start threads, reply, and change the text on your profile.' },
};
