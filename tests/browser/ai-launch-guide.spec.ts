import {test,expect} from '@playwright/test';

const base='http://127.0.0.1:4321';
for (const width of [320,390,1440]) {
  test(`AI launch links reach themed instructions and a readable prompt at ${width}px`,async({page})=>{
    await page.setViewportSize({width,height:900});
    await page.goto(base+'/launch');
    await page.getByRole('link',{name:'Launch with AI help',exact:true}).click();
    await expect(page).toHaveURL(/\/how-to-launch\/?#ai-assisted-launch$/);
    const guide=page.locator('#ai-assisted-launch');
    await expect(guide.getByRole('heading',{name:'Launch with AI help'})).toBeVisible();
    const top=await guide.evaluate(el=>el.getBoundingClientRect().top);
    expect(top).toBeGreaterThanOrEqual(65);
    const prompt=guide.getByText('Listing prompt',{exact:true});
    expect(await prompt.evaluate(el=>Math.max(...(getComputedStyle(el).color.match(/\d+/g)||[]).slice(0,3).map(Number)))).toBeLessThan(75);
    await prompt.hover();
    expect(await prompt.evaluate(el=>Math.max(...(getComputedStyle(el).color.match(/\d+/g)||[]).slice(0,3).map(Number)))).toBeLessThan(75);
    await prompt.click();
    await expect(guide.locator('#launch-assistant-prompt')).toBeVisible();
    await expect(guide).toContainText('Check my website');
    await page.context().grantPermissions(['clipboard-read','clipboard-write']);
    await guide.getByText('Badge prompt',{exact:true}).click();
    for (const task of ['listing','badge']) {
      const copy=guide.getByRole('button',{name:'Copy '+task+' prompt'});
      await copy.hover();
      await expect(copy).toHaveCSS('color','rgb(255, 255, 255)');
      await expect(copy).toHaveCSS('background-color','rgb(25, 87, 129)');
      await copy.click();
      expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(await guide.locator(task==='listing'?'#launch-assistant-prompt':'#badge-assistant-prompt').textContent());
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
