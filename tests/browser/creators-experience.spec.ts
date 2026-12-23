import {test,expect} from '@playwright/test';

const base='http://127.0.0.1:4321';
const people=[{id:'11111111-1111-4111-8111-111111111111',name:'Ada Maker',bio:'Building helpful software',logoUrl:''},{id:'22222222-2222-4222-8222-222222222222',name:'Noah Builder',bio:'Designing useful tools',logoUrl:''}];

test('retired creator pages forward bookmarks without exposing the old pages', async ({page}) => {
 for (const [source, destination, heading] of [
  ['/creators?post=old-post', '/threads', /Threads/],
  ['/inbox?id=old-contact', '/dashboard', 'Dashboard'],
 ] as const) {
  await page.goto(base + source);
  await expect(page).toHaveURL(base + destination);
  await expect(page.getByRole('heading', {level:1, name:heading})).toBeVisible();
  await expect(page.locator('a[href^="/creators"], a[href^="/inbox"]')).toHaveCount(0);
 }
});

test('a public creator profile keeps post actions and projects in one place',async({page})=>{
 const person=people[0],postId='33333333-3333-4333-8333-333333333333';
 await page.route('**/api/creator-profile*',route=>{
  const url=new URL(route.request().url());
  if(url.searchParams.get('action')==='posts')return route.fulfill({json:{posts:[{id:postId,body:'Testing a new launch',createdAt:'2026-11-10T12:00:00.000Z',likes:2,replies:1,author:person}],next:null}});
  return route.fulfill({json:{profile:{name:person.name,bio:person.bio,website:'',social:'',logoUrl:''},projects:[],followers:3,following:false,ownProfile:false}});
 });
 await page.goto(base+'/creator?id='+person.id);
 await expect(page.getByRole('heading',{name:person.name})).toBeVisible();
 await expect(page.locator('#creator-posts')).toContainText('Testing a new launch');
 await expect(page.locator('#post-'+postId)).toContainText('Testing a new launch');
 await expect(page.locator('a[href^="/creators"], a[href^="/inbox"]')).toHaveCount(0);
 await expect(page.locator('#creator-posts').getByRole('button',{name:/Like/})).toBeVisible();
 await expect(page.locator('#creator-posts').getByRole('button',{name:'Save'})).toBeVisible();
});

for (const width of [1100, 390]) {
 test(`creator profile header is ordered and nothing overlaps at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});
  const person=people[0];
  await page.route('**/api/creator-profile*',route=>{
   const url=new URL(route.request().url());
   if(url.searchParams.get('action')==='posts')return route.fulfill({json:{posts:[],next:null}});
   return route.fulfill({json:{profile:{name:person.name,bio:person.bio,website:'',social:'',logoUrl:''},projects:[],followers:0,following:false,ownProfile:false}});
  });
  await page.goto(base+'/creator?id='+person.id);
  await expect(page.getByRole('heading',{name:person.name})).toBeVisible();
  await expect(page.locator('#creator-public-status')).toBeVisible();
  // Sample the layout in one frame so entrance motion cannot skew comparisons.
  await page.evaluate(()=>document.fonts.ready);
  const [avatar, title, tabs, status, cover] = await page.evaluate(() =>
   ['#creator-avatar', '#creator-title', '.creator-public > .creator-tabs', '#creator-public-status', '.creator-cover'].map(selector =>
    document.querySelector(selector)!.getBoundingClientRect().toJSON()));
  // Profile v2: the avatar overlaps the cover band on purpose; the name and text never do.
  expect(title.top, 'the name sits below the cover').toBeGreaterThanOrEqual(cover.bottom - 1);
  if (width > 640) expect(avatar.right).toBeLessThanOrEqual(title.left);
  else expect(title.top, 'on phones the name sits under the avatar').toBeGreaterThanOrEqual(avatar.bottom - 1);
  expect(status.top,'status text sits under the tabs').toBeGreaterThanOrEqual(tabs.bottom-1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 });
}

test('creator profile fits a narrow phone viewport',async({page})=>{
 await page.setViewportSize({width:375,height:812});
 const person=people[0];
 await page.route('**/api/creator-profile*',route=>{
  const url=new URL(route.request().url());
  if(url.searchParams.get('action')==='posts')return route.fulfill({json:{posts:[],next:null}});
  return route.fulfill({json:{profile:{name:person.name,bio:person.bio,website:'',social:'',logoUrl:''},projects:[],followers:0,following:false,ownProfile:false}});
 });
 await page.goto(base+'/creator?id='+person.id);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

for(const width of [320, 768, 1440])for(const ownProfile of [false,true])test(`all profile variants preserve visibility and tabs at ${width}px (own=${ownProfile})`,async({page})=>{
 await page.setViewportSize({width,height:900});
 const person=people[ownProfile?1:0];
 const name=ownProfile?'Builder'+ 'WithALongName'.repeat(8):person.name;
 await page.route('**/api/creator-profile*',route=>{
  const url=new URL(route.request().url());
  if(url.searchParams.get('action')==='posts')return route.fulfill({json:{posts:[],next:null}});
  return route.fulfill({json:{profile:{name,bio:'Building '+ 'software'.repeat(60),website:'',social:'',logoUrl:ownProfile?'/digivated-ascii-icon-transparent.png':''},projects:[{id:'example',name:'A published project',description:'Useful software',url:'https://example.com'}],followers:1,ownProfile}});
 });
 await page.route('**/api/wall?view=maker*',route=>route.fulfill({json:{listings:[{slug:'example',name:'A published project',tagline:'Useful software',rank:3,total_points:45}]}}));
 await page.goto(base+'/creator?id='+person.id);
 await expect(page.locator('#creator-title')).toHaveText(name);
 for(const selector of ['#creator-website','#creator-social'])await expect(page.locator(selector)).toBeHidden();
 if(ownProfile)await expect(page.locator('#creator-follow')).toBeHidden();
 else await expect(page.locator('#creator-follow')).toBeVisible();
 await expect(page.locator('#creator-message')).toHaveCount(0);
 // Makers open on their Wall products.
 await expect(page.getByRole('button',{name:'Products',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#creator-projects')).toBeVisible();
 await expect(page.locator('#creator-projects')).toContainText('A published project');
 await expect(page.locator('.creator-wall-score').first()).toContainText('#3');
 await expect(page.locator('.creator-wall-score').first()).toContainText('45 pts');
 await expect(page.locator('#creator-stat-projects')).toHaveText('1');
 await expect(page.locator('#creator-posts')).toBeHidden();
 await page.getByRole('button',{name:'Posts',exact:true}).click();
 await expect(page.locator('#creator-public-status')).toHaveText('No posts yet.');
 await expect(page.locator('#creator-projects')).toBeHidden();
 await expect(page.locator('#creator-posts')).not.toHaveAttribute('hidden');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('Products works while the creator’s posts are still loading', async ({ page }) => {
 const person = people[0];
 await page.route('**/api/wall?view=maker*', route => route.fulfill({ json: { listings: [] } }));
 let releasePosts!: () => void;
 const postsReady = new Promise<void>(resolve => { releasePosts = resolve; });
 await page.route('**/api/creator-profile*', async route => {
  if (new URL(route.request().url()).searchParams.get('action') === 'posts') {
   await postsReady;
   return route.fulfill({ json: { posts: [], next: null } });
  }
  return route.fulfill({
   json: { profile: { name: person.name, bio: person.bio }, projects: [], followers: 0, ownProfile: false },
  });
 });
 await page.goto(base + '/creator?id=' + person.id);
 try {
  await expect(page.locator('#creator-public-status')).toHaveText('Loading posts…');
  await page.getByRole('button', { name: 'Products', exact: true }).click();
  await expect(page.locator('#creator-public-status')).toHaveText('No products on The Floor yet.');
 } finally {
  releasePosts();
 }
 await page.getByRole('button', { name: 'Posts', exact: true }).click();
 await expect(page.locator('#creator-public-status')).toHaveText('No posts yet.');
});

test('profile reads like a social profile: real link labels, post photos and ages, products open their Wall page', async ({ page }) => {
 const person = people[0];
 await page.route('**/api/wall?view=maker*', route => route.fulfill({ json: { listings: [{ slug: 'shippress', name: 'ShipPress', tagline: 'Builds sites', logo_url: '', rank: 2, total_points: 30 }] } }));
 await page.route('**/api/creator-profile*', route => {
  const url = new URL(route.request().url());
  if (url.searchParams.get('action') === 'posts') return route.fulfill({ json: { posts: [{ id: '55555555-5555-4555-8555-555555555555', body: 'Shipped it', createdAt: new Date(Date.now() - 3 * 3600e3).toISOString(), likes: 0 }], next: null } });
  return route.fulfill({ json: { profile: { name: person.name, bio: person.bio, website: 'https://shippress.app/', social: 'https://x.com/oberon', logoUrl: '' }, projects: [{ id: 'p1', name: 'ShipPress', description: 'Builds sites', url: 'https://shippress.app', pageUrl: '/projects/shippress', category: 'No-Code', date: '2026-10-28', image: '' }], followers: 3, ownProfile: false } });
 });
 await page.goto(base + '/creator?id=' + person.id);
 await expect(page.locator('#creator-website')).toHaveText('shippress.app');
 await expect(page.locator('#creator-social')).toHaveText('@oberon');
 await page.getByRole('button', { name: 'Posts', exact: true }).click();
 const post = page.locator('.creator-post').first();
 await expect(post.locator('.creator-post-avatar')).toBeVisible();
 await expect(post.locator('time')).toHaveText('3h');
 await expect(post.getByRole('button', { name: 'Save' })).toBeVisible();
 await page.getByRole('button', { name: 'Products', exact: true }).click();
 await expect(page.locator('.creator-project-main').first()).toHaveAttribute('href', '/p/shippress');
 await expect(page.locator('.creator-wall-score').first()).toContainText('30 pts');
 expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

async function signedInAs(page, id: string) {
 const user = { id, email: 'maker@example.com', email_confirmed_at: new Date().toISOString() };
 const expires = Math.floor(Date.now() / 1000) + 3600;
 const token = ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify({ sub: id, email: user.email, exp: expires })).toString('base64url'), 'fixture'].join('.');
 await page.addInitScript(({ token, user, expires }) => localStorage.setItem('sb-fixture-auth-token', JSON.stringify({ access_token: token, refresh_token: 'fixture', expires_at: expires, expires_in: 3600, token_type: 'bearer', user })), { token, user, expires });
 await page.route('https://fixture.supabase.co/**', route => route.fulfill({ json: user }));
 await page.route('**/api/project-account*', route => route.fulfill({ json: new URL(route.request().url()).searchParams.get('action') === 'config' ? { ready: true, url: 'https://fixture.supabase.co', key: 'sb_publishable_fixture' } : { email: user.email } }));
}

for (const width of [390, 1280]) test(`your own profile has Edit profile, saves every field and updates the page in place at ${width}px`, async ({ page }) => {
 await page.setViewportSize({ width, height: 900 });
 const person = people[0];
 await signedInAs(page, person.id);
 let saved: any = { name: person.name, bio: 'Old bio', website: '', social: '', headline: 'Old headline', location: 'Lisbon', building: 'A tool', skills: ['Design'], openTo: ['feedback'], github: 'https://github.com/ada', linkedin: '' };
 const posts: any[] = [];
 await page.route('**/api/creator-profile*', route => {
  const url = new URL(route.request().url());
  if (route.request().method() === 'POST') { const body = route.request().postDataJSON(); posts.push(body); saved = { ...saved, ...body, skills: String(body.skills).split(',').map(s => s.trim()).filter(Boolean) }; return route.fulfill({ json: { profile: saved, id: person.id } }); }
  if (url.searchParams.get('action') === 'posts') return route.fulfill({ json: { posts: [], next: null } });
  if (url.searchParams.get('action') === 'avatar') return route.fulfill({ status: 204, body: '' });
  if (url.searchParams.get('id')) return route.fulfill({ json: { profile: { ...saved, id: person.id, logoUrl: '' }, projects: [], followers: 2, followingCount: 1, ownProfile: true } });
  return route.fulfill({ json: { profile: saved, id: person.id, role: 'maker' } });
 });
 await page.goto(base + '/creator?id=' + person.id);
 await expect(page.locator('#creator-follow')).toBeHidden();
 await page.getByRole('button', { name: 'Edit profile' }).click();
 const dialog = page.getByRole('dialog', { name: 'Edit profile' });
 await expect(dialog).toBeVisible();
 await expect(dialog.getByLabel('Name')).toHaveValue(person.name);
 await expect(dialog.getByLabel('Headline')).toHaveValue('Old headline');
 await dialog.getByLabel('Additional social links').fill('instagram.com/ada');
 await dialog.getByLabel('Additional social links').press('Enter');
 await dialog.getByRole('button',{name:'Edit',exact:true}).click();
 await dialog.getByLabel('Additional social links').fill('@adastudio');
 await dialog.getByRole('button',{name:'Update'}).click();
 await dialog.getByLabel('Headline').fill('Indie maker');
 await dialog.getByLabel('Website').fill('adamaker.dev');
 await dialog.getByLabel('Contact email').fill('ada@adamaker.dev');
 await dialog.getByRole('button', { name: 'Save' }).click();
 await expect(dialog).toBeHidden();
 await expect(page.locator('#creator-action-status')).toHaveText('Profile saved.');
 await expect(page.locator('[data-network=instagram]')).toHaveAttribute('href','https://instagram.com/adastudio');
 await expect(page.locator('[data-network=instagram] svg')).toHaveAttribute('data-brand','instagram');
 await expect(page.locator('#creator-headline')).toHaveText('Indie maker');
 await expect(page.locator('#creator-website')).toHaveText('adamaker.dev');
 await expect(page.locator('#creator-email')).toHaveAttribute('href', 'mailto:ada@adamaker.dev');
 // Fields the dialog did not touch are sent back unchanged, so nothing is lost.
 expect(posts).toHaveLength(1);
 expect(posts[0]).toMatchObject({ name: person.name, website: 'https://adamaker.dev', location: 'Lisbon', building: 'A tool', skills: 'Design', openTo: ['feedback'], github: 'https://github.com/ada', email: 'ada@adamaker.dev' });
 expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('other people’s profiles never show Edit profile', async ({ page }) => {
 const person = people[0];
 await signedInAs(page, people[1].id);
 await page.route('**/api/creator-profile*', route => {
  if (new URL(route.request().url()).searchParams.get('action') === 'posts') return route.fulfill({ json: { posts: [], next: null } });
  return route.fulfill({ json: { profile: { name: person.name, bio: person.bio }, projects: [], followers: 0, ownProfile: false } });
 });
 await page.goto(base + '/creator?id=' + person.id);
 await expect(page.locator('#creator-follow')).toBeVisible();
 await expect(page.getByRole('button', { name: 'Edit profile' })).toBeHidden();
});

test('opening your own profile before setting it up points to setup', async ({ page }) => {
 const person = people[0];
 await signedInAs(page, person.id);
 await page.route('**/api/creator-profile*', route => route.fulfill({ status: 404, json: { error: 'Creator profile not found.' } }));
 await page.goto(base + '/creator?id=' + person.id);
 await expect(page.getByRole('link', { name: 'Set up your profile →' })).toHaveAttribute('href', '/dashboard?tab=profile');
});

for (const width of [390, 1280]) test(`People lists who to follow, filters and searches, and Follow works at ${width}px`, async ({ page }) => {
 await page.setViewportSize({ width, height: 900 });
 const me = { id: '99999999-9999-4999-8999-999999999999', name: 'Me Myself', bio: 'That is me', role: 'maker', logoUrl: '' };
 const crowd = [
  { ...people[0], headline: 'Founder of ShipPress', role: 'maker', path: '/creator/ada-maker' },
  { ...people[1], role: 'maker' },
  { id: '44444444-4444-4444-8444-444444444444', name: 'Bea Browser', bio: 'Trying new tools every week', role: 'browser', logoUrl: '' },
  me,
 ];
 await signedInAs(page, me.id);
 const follows: any[] = [];
 await page.route('**/api/creator-profile*', async route => {
  const url = new URL(route.request().url());
  const action = url.searchParams.get('action');
  if (action === 'discover') return route.fulfill({ json: { creators: crowd } });
  if (action === 'follow-status') return route.fulfill({ json: { following: [people[1].id] } });
  if (action === 'follow') { const body = route.request().postDataJSON(); follows.push(body); return route.fulfill({ json: { following: body.operation === 'follow' } }); }
  return route.fulfill({ status: 404, json: {} });
 });
 await page.goto(base + '/community');
 await expect(page.getByRole('heading', { level: 1, name: 'Community' })).toBeVisible();
 const cards = page.locator('.people-card');
 await expect(cards).toHaveCount(4);
 await expect(page.locator('[data-people-status]')).toHaveText('4 people');
 await expect(cards.first().locator('.people-about')).toHaveText('Founder of ShipPress');
 // Cards link straight to the profile address when the server sends one, else the id form.
 await expect(cards.first().getByRole('link')).toHaveAttribute('href', '/creator/ada-maker');
 await expect(cards.nth(1).getByRole('link')).toHaveAttribute('href', '/creator?id=' + people[1].id);
 // Your own card has no Follow button; people you follow say Following.
 await expect(cards.filter({ hasText: me.name }).locator('.dg-follow')).toBeHidden();
 await expect(page.getByRole('button', { name: 'Unfollow Noah Builder' })).toBeVisible();
 await page.getByRole('button', { name: 'Follow Ada Maker' }).click();
 await expect(page.getByRole('button', { name: 'Unfollow Ada Maker' })).toBeVisible();
 expect(follows).toEqual([{ id: people[0].id, operation: 'follow' }]);
 await page.getByRole('button', { name: 'Browsers' }).click();
 await expect(cards).toHaveCount(1);
 await expect(cards.first()).toContainText('Bea Browser');
 await page.getByRole('button', { name: 'Everyone' }).click();
 await page.getByPlaceholder('Search by name or what they build').fill('shippress');
 await expect(cards).toHaveCount(1);
 await expect(cards.first()).toContainText('Ada Maker');
 await page.getByPlaceholder('Search by name or what they build').fill('zzz');
 await expect(cards).toHaveCount(0);
 await expect(page.locator('[data-people-status]')).toContainText('No one matches');
 expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const width of [390, 1280]) test(`People spotlights makers with a photo, invites you to finish your profile, and fits at ${width}px`, async ({ page }) => {
 await page.setViewportSize({ width, height: 900 });
 const crowd = Array.from({ length: 7 }, (_, i) => ({ id: `${i + 1}`.repeat(8) + '-1111-4111-8111-111111111111', name: i === 1 ? 'Maker 1' : `Maker ${i + 1}`, headline: `Building thing ${i + 1}`, bio: '', role: i === 6 ? 'browser' : 'maker', logoUrl: i < 5 ? `/api/creator-profile?logo=${i}` : '' }));
 crowd[5] = { ...crowd[5], headline: 'Community member', bio: 'Part of the Digivated community.', logoUrl: '/community-avatar.svg' };
 await page.route('**/api/creator-profile*', route => {
  const url = new URL(route.request().url());
  if (url.searchParams.get('logo')) return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8"/></svg>' });
  return route.fulfill({ json: { creators: crowd } });
 });
 await page.goto(base + '/community');
 await expect(page.locator('.people-card')).toHaveCount(7);
 // Five makers have a photo and a headline: the spotlight shows a full row of three.
 await expect(page.locator('.people-spot')).toHaveCount(3);
 // Two accounts share a name: the spotlight shows it once.
 await expect(page.locator('.people-spot').filter({ hasText: 'Maker 1' })).toHaveCount(1);
 await expect(page.locator('[data-people-count]')).toHaveText('7 people on Digivated');
 await expect(page.locator('.people-face')).toHaveCount(5);
 const neutral = page.locator('.people-card').filter({ hasText: 'Maker 6' });
 // An empty profile shows only its name: no filler line and no Maker label.
 await expect(neutral.locator('.people-about')).toHaveCount(0);
 await expect(neutral.locator('.people-role')).toHaveCount(0);
 await expect.poll(() => neutral.locator('img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
 await page.getByRole('button', { name: 'Show other makers' }).click();
 await expect(page.locator('.people-spot').filter({ hasText: 'Maker 6' })).toHaveCount(0);
 await expect(page.getByRole('link', { name: /Set up your profile/ })).toHaveAttribute('href', '/dashboard?tab=profile');
 await page.getByPlaceholder('Search by name or what they build').fill('Maker 7');
 await expect(page.locator('[data-people-spotlight]')).toBeHidden();
 await expect(page.locator('.people-card')).toHaveCount(1);
 expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const width of [390, 1280]) test(`profile links show real brand marks and a contact email at ${width}px`, async ({ page }) => {
 await page.setViewportSize({ width, height: 900 });
 const person = people[0];
 await page.route('**/api/creator-profile*', route => {
  const url = new URL(route.request().url());
  if (url.searchParams.get('action') === 'posts') return route.fulfill({ json: { posts: [], next: null } });
  return route.fulfill({ json: { profile: { name: person.name, bio: person.bio, website: 'https://shippress.app/', social: 'https://www.threads.net/@ada', github: 'https://github.com/ada', linkedin: 'https://www.linkedin.com/in/ada', email: 'hello@ada.dev', logoUrl: '' }, projects: [], followers: 1, ownProfile: false } });
 });
 await page.goto(base + '/creator?id=' + person.id);
 await expect(page.locator('#creator-social')).toHaveText('@ada');
 await expect(page.locator('#creator-social svg.dg-brand')).toHaveAttribute('data-brand', 'threads');
 await expect(page.locator('#creator-github svg.dg-brand')).toHaveAttribute('data-brand', 'github');
 await expect(page.locator('#creator-linkedin svg.dg-brand')).toHaveAttribute('data-brand', 'linkedin');
 await expect(page.locator('#creator-website svg.dg-brand')).toHaveCount(0);
 const email = page.getByRole('link', { name: `Email ${person.name}` });
 await expect(email).toHaveAttribute('href', 'mailto:hello@ada.dev');
 await expect(email).toHaveText('hello@ada.dev');
 await expect(page.getByRole('link', { name: 'Threads: @ada (opens a new tab)' })).toHaveAttribute('href', 'https://www.threads.net/@ada');
 expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Community preserves old links and recovers from failed loads, empty searches and rotation',async({page})=>{
  await page.setViewportSize({width:375,height:812});
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  const members=['Zed','Bri','Clare','Ari'].map((name,i)=>({
    name, id:'55555555-5555-4555-8555-55555555555'+i,
    headline:'Working on project '+i,role:'maker',logoUrl:'/digivated-daylight-mark.png'
  }));
  let attempts=0;
  await page.route('**/api/creator-profile?action=discover*',route=>{
    attempts++;
    return attempts===1 ? route.fulfill({status:503,json:{}}) : route.fulfill({json:{creators:members}});
  });
  await page.goto(base+'/people');
  await expect(page).toHaveURL(/\/community\/?$/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href','https://digivated.com/community');
  await page.getByRole('button',{name:'Try again',exact:true}).click();
  await expect(page.locator('.people-card')).toHaveCount(4);
  await page.locator('[data-people-sort]').selectOption('name');
  await expect(page.locator('.people-card').first()).toContainText('Ari');
  await page.locator('[data-people-search]').fill('nothing-here');
  await page.locator('[data-people-reset]').click();
  await expect(page.locator('[data-people-search]')).toBeFocused();
  await expect(page.locator('.people-card')).toHaveCount(4);
  await page.locator('.people-jump').click();
  await page.locator('[data-people-rotate]').click();
  await expect(page.locator('.people-spot').first()).toContainText('Bri');
  await expect(page.locator('.people-intro')).toHaveAttribute('href','/threads/new?forum=introductions&starter=intro-hello');
  await expect(page.locator('.people-topics a').nth(1)).toHaveAttribute('href','/threads?forum=feedback');
  expect(errors).toEqual([]);
});

for(const width of [320,390,1280]) test(`profile tools fit and save skills and networks at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:830});
 const person=people[0];
 await signedInAs(page,person.id);
 const profile={...person,skills:['Design'],openTo:['feedback'],social:'https://x.com/ada',socialLinks:['https://threads.net/@ada']};
 let body;
 await page.route('**/api/creator-profile*',route=>{
  if(route.request().method()==='POST')body=route.request().postDataJSON();
  return route.fulfill({json:{profile,id:person.id,role:'maker',projects:[],ownProfile:true,posts:[]}});
 });
 await page.goto(base+'/dashboard?tab=profile');
 const form=page.locator('#creator-profile-form');
 await expect(form).toBeVisible();
 await form.getByRole('button',{name:'Remove Design'}).click();
 await form.getByRole('button',{name:'+ Product design'}).click();
 await form.getByLabel('Add a skill').fill('Research, Research');
 await form.getByLabel('Add a skill').press('Enter');
 await form.getByLabel('Collaborators').check();
 await form.getByRole('button',{name:'Instagram',exact:true}).click();
 const links=form.getByLabel('Additional social links');
 await links.fill('@ada');
 await links.press('Enter');
 await links.fill('youtube.com/@ada https://producthunt.com/@ada');
 await links.press('Enter');
 await expect(form.locator('.pe-item')).toHaveCount(4);
 await form.getByRole('button',{name:'Remove Threads link'}).click();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
 await form.screenshot({path:test.info().outputPath('profile-'+width+'.png')});
 await form.getByRole('button',{name:'Save profile'}).click();
 await expect.poll(()=>body).toMatchObject({skills:'Product design, Research',socialLinks:['https://instagram.com/ada','https://youtube.com/@ada','https://producthunt.com/@ada'],openTo:['feedback','collaborators'],social:profile.social});
});

for(const scheme of ['dark','light'] as const) test(`Community photos stay centered and brand cutout stays visible in ${scheme} mode`,async({page})=>{
 await page.emulateMedia({colorScheme:scheme});
 const creators=['Wide','Tall','Broken','Missing'].map((name,i)=>({
  name:name+' Longname'.repeat(6),headline:'Builder '.repeat(24),role:'maker',
  id:'55555555-5555-4555-8555-55555555555'+i,logoUrl:i===3?'':'/avatar-'+i+'.svg'
 }));
 await page.route('**/api/creator-profile?action=discover*',route=>route.fulfill({json:{creators}}));
 await page.route('**/avatar-*.svg',route=>{
  if(route.request().url().endsWith('2.svg'))return route.fulfill({status:404,body:''});
  const wide=route.request().url().endsWith('0.svg');
  return route.fulfill({contentType:'image/svg+xml',body:`<svg xmlns="http://www.w3.org/2000/svg" width="${wide?200:50}" height="${wide?50:200}"><rect width="100%" height="100%" fill="red"/></svg>`});
 });
 await page.goto(base+'/community');
 await expect(page.locator('.people-card')).toHaveCount(4);
 for(const width of [1440,1024,768,390,320]){
  await page.setViewportSize({width,height:950});
  const photo=page.locator('.people-card .people-avatar img').first();
  await photo.scrollIntoViewIfNeeded();
  await expect(photo).toHaveJSProperty('naturalWidth',200);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
  const offsets=await page.locator('.people-avatar img,.people-face img').evaluateAll(images=>images.map(img=>{
   const frame=img.parentElement!,a=frame.getBoundingClientRect(),b=img.getBoundingClientRect();
   return Math.max(Math.abs(a.x+frame.clientLeft-b.x),Math.abs(a.y+frame.clientTop-b.y),Math.abs(frame.clientWidth-b.width),Math.abs(frame.clientHeight-b.height));
  }));
  expect(Math.max(...offsets)).toBeLessThanOrEqual(1);
  await expect(page.locator('.people-card .people-avatar').nth(2)).toHaveText('B');
  await expect(page.locator('.people-card .people-avatar').last()).toHaveText('M');
 }
 const cutout=page.locator('.wall-top .wall-logo .logo g path').nth(1);
 expect(await cutout.evaluate(el=>getComputedStyle(el).stroke===getComputedStyle(el).fill && getComputedStyle(el).stroke!==getComputedStyle(el).color)).toBe(true);
});

for (const width of [390, 1280]) test(`Community leads with makers on The Floor, stays readable and is in the menu at ${width}px`, async ({ page }) => {
 await page.setViewportSize({ width, height: 900 });
 const id = (n: number) => `${n}`.repeat(8) + '-1111-4111-8111-111111111111';
 const creators = [
  { id: id(1), name: 'emptyaccount', headline: 'Community member', bio: 'Part of the Digivated community.', role: 'maker', logoUrl: '/community-avatar.svg' },
  { id: id(2), name: 'Filled Profile', headline: 'Building a planner', bio: '', role: 'maker', logoUrl: '' },
  { id: id(3), name: 'Rajkumar Thirunavukkarasu', headline: 'Maker of Third', bio: '', role: 'maker', logoUrl: '' },
  { id: id(4), name: 'handlemaker', handle: 'HandleMaker', headline: 'Community member', bio: 'Part of the Digivated community.', role: 'maker', logoUrl: '/community-avatar.svg' },
 ];
 const listing = (rank: number, name: string, url: string) => ({ id: name, slug: name.toLowerCase(), name, rank, total_points: 60 - rank, logo_url: '', created_at: '2026-12-14T00:00:00Z', maker: { name: 'x', url } });
 await page.route('**/api/creator-profile?action=discover*', route => route.fulfill({ json: { creators } }));
 await page.route('**/api/wall?mode=all', route => route.fulfill({ json: { listings: [listing(1, 'First', '/@handlemaker'), listing(3, 'Third', '/creator?id=' + id(3)), listing(9, 'Ninth', '/creator?id=' + id(3))] } }));
 await page.route('**/api/threads?sort=new', route => route.fulfill({ json: { threads: [{ slug: 'hello-1', title: 'Hello there', comments: 2, author: { name: 'Ada' } }] } }));
 await page.goto(base + '/community');
 const cards = page.locator('.people-card');
 await expect(cards.locator('.people-name strong')).toHaveText(['handlemaker', 'Rajkumar Thirunavukkarasu', 'Filled Profile', 'emptyaccount']);
 await expect(cards.nth(1).locator('.people-product')).toHaveText('Third#3 · 57 pts');
 await expect(cards.nth(1).locator('.people-product')).toHaveAttribute('href', '/p/third');
 await expect(page.locator('[data-people-floor]')).toHaveText(' · 2 on The Floor', { useInnerText: false });
 await expect(page.locator('[data-people-latest] a')).toHaveAttribute('href', '/threads/hello-1');
 // A maker's name is never squeezed out by the label or the Follow button.
 expect(await cards.locator('.people-name strong').evaluateAll(names => names.every(name => name.getBoundingClientRect().width > 60))).toBe(true);
 await page.locator('[data-people-sort]').selectOption('new');
 await expect(cards.first()).toContainText('emptyaccount');
 if (width < 1100) await page.getByRole('button', { name: 'Open navigation' }).click();
 await expect(page.locator('.wall-head nav:visible').getByRole('link', { name: 'Community' })).toHaveAttribute('aria-current', 'page');
 expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
