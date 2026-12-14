import {test,expect} from '@playwright/test';
const base='http://127.0.0.1:4321';
async function setup(page){
 await page.route('**/api/**',route=>route.fulfill({json:{items:[],next:null,ready:false,counts:{},views:{}}}));
 await page.goto(base+'/');
 await expect(page.locator('.dg-hero-stats dt')).toHaveText(['Products','Browsing now','Site visits']);
 await expect(page.locator('[data-stat-products]')).toHaveAttribute('aria-label','0');
}
async function metric(page,selector,value){await page.locator(selector).evaluate((node,value)=>node.dispatchEvent(new CustomEvent('digivated:metric',{detail:value,cancelable:true})),value);}
for(const width of [320,390,768,1440])test(`launch explanation and rolling pulse fit at ${width}px`,async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setViewportSize({width,height:1000});await setup(page);
 await expect(page.locator('.board-introduction')).toHaveText('A daily launch site for indie startups, side projects, and AI tools.');
 await expect(page.locator('.dg-hero-actions a')).toHaveCount(1);
 for(const [selector,value] of [['[data-stat-products]','79'],['[data-site-online]','9'],['[data-site-visits]','12,013']])await metric(page,selector,value);
 await expect(page.locator('[data-site-visits]')).toHaveAttribute('aria-label','12,013');
 await expect(page.locator('[data-home-metric] .dg-roll-track')).toHaveCount(3);
 const phrases=page.locator('#dg-home-title .hero-phrase');
 await expect(phrases).toHaveText(['Launch it.', 'Get seen.']);
 await expect(phrases.first()).toHaveCSS('animation-name','home-arrive');
 const before=await page.locator('.dg-hero-panel').boundingBox();
 const actions=await page.locator('.dg-hero-actions').boundingBox();
 // Stats sit centered under the single New Launch button.
 expect(Math.abs((before!.x+before!.width/2)-(actions!.x+actions!.width/2))).toBeLessThan(1);
 await metric(page,'[data-site-online]','10');await metric(page,'[data-site-visits]','12,014');
 await page.waitForTimeout(900);
 const after=await page.locator('.dg-hero-panel').boundingBox();expect(after!.height).toBe(before!.height);
 await expect(page.locator('.dg-roll-strip.is-moving')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 const clipped=await page.locator('.dg-hero-stat').evaluateAll(nodes=>nodes.some(node=>{const n=node.querySelector('dd')!.getBoundingClientRect(),r=node.getBoundingClientRect();return n.right>r.right+1;}));expect(clipped).toBe(false);
 await expect(page.locator('.dg-hero-panel [role=timer]')).toHaveCount(0);
 expect(errors).toEqual([]);
});
test('metrics settle on real values through repeated updates, digit boundaries and temporary failures',async({page})=>{
 await setup(page);const count=page.locator('[data-site-visits]');
 for(const value of ['999','1,000','1,000','998','0','—','12,015']){await metric(page,'[data-site-visits]',value);await expect(count).toHaveAttribute('aria-label',value==='—'?'Currently unavailable':value);}
 await page.waitForTimeout(900);await expect(count.locator('.dg-roll-track')).toHaveCount(1);await expect(count.locator('.is-moving')).toHaveCount(0);
 const digits=await count.locator('.dg-roll-strip').evaluateAll(nodes=>nodes.map(node=>{const y=new DOMMatrix(getComputedStyle(node).transform).m42;return Math.round(-y/(parseFloat(getComputedStyle(node).fontSize)*1.25))%10;}).join(''));
 expect(digits).toBe('12015');
});
test('reduced motion keeps real activity counts without animated strips',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});await setup(page);
 await expect(page.locator('.hero-phrase').first()).toHaveCSS('animation-name','none');
 await expect(page.locator('.dg-hero-stat').first()).toHaveCSS('animation-name','none');
 await metric(page,'[data-site-visits]','12,013');
 await expect(page.locator('[data-site-visits]')).toHaveAttribute('aria-label','12,013');
 await expect(page.locator('.dg-roll-strip.is-moving')).toHaveCount(0);
 expect(await page.locator('.dg-roll-strip').evaluateAll(nodes=>nodes.every(node=>getComputedStyle(node).transitionDuration.split(',').every(value=>parseFloat(value)<=0.001)))).toBe(true);
});
