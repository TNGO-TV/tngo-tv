import {runPublicFramework} from './support/public-framework.mjs';
await runPublicFramework('CP6-S-PUBLIC',async({contextFor,check})=>{
 for(const width of [1440,390]){
  const {context,page,visit}=await contextFor(width);
  await context.setExtraHTTPHeaders({'x-tngo-media':'failure'});await visit('/manufacturers/hardy-rifles#hardy-films');
  await page.getByRole('button',{name:'Retry library'}).waitFor();
  const missingAnchors=()=>page.locator('.hardyHeroActions a,.hardyJourney a').evaluateAll(links=>links.filter(a=>a.hash&&!document.getElementById(decodeURIComponent(a.hash.slice(1)))).map(a=>a.hash));
  check(`${width}: unavailable library retains real hero/contact destinations`,(await missingAnchors()).length===0&&await page.locator('.hardyJourney a').count()===1);
  await context.setExtraHTTPHeaders({'x-tngo-media':'films'});await page.getByRole('button',{name:'Retry library'}).click();await page.locator('#class-hardy').waitFor();
  check(`${width}: client retry restores films and all collection destinations`,await page.locator('.hardyJourney a').count()===4&&(await missingAnchors()).length===0);
  const target=page.locator('.hardyJourney a[href="#class-hardy"]');await target.focus();await page.keyboard.press('Enter');
  await page.waitForFunction(()=>location.hash==='#class-hardy'&&document.getElementById('class-hardy').getBoundingClientRect().top<innerHeight);
  check(`${width}: keyboard collection jump reaches a rendered section`,true);
  await page.getByRole('combobox',{name:'Section',exact:true}).selectOption('Class Hardy');
  check(`${width}: filtering keeps only matching collection and contact`,await page.locator('.hardyJourney a').count()===2&&(await missingAnchors()).length===0);
  await page.getByRole('searchbox',{name:'Search films'}).fill('no-fixture-matches');await page.getByRole('button',{name:'Clear filters'}).waitFor();
  check(`${width}: no-match state leaves no broken collection links`,await page.locator('.hardyJourney a').count()===1&&(await missingAnchors()).length===0);
  await page.getByRole('button',{name:'Clear filters'}).click();await page.locator('#meet-the-line-up').waitFor();
  check(`${width}: Clear filters restores the entire journey`,await page.locator('.hardyJourney a').count()===4&&await page.getByRole('combobox',{name:'Section',exact:true}).inputValue()===''&&await page.getByRole('searchbox').inputValue()==='');
  await visit('/manufacturers/hardy-rifles#%E0%A4%A');await page.locator('#class-hardy').waitFor();
  check(`${width}: malformed incoming fragment preserves hydrated library`,await page.getByRole('searchbox',{name:'Search films'}).count()===1&&(await missingAnchors()).length===0);
  await context.close();
 }
});
