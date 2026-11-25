import {runPublicFramework} from './support/public-framework.mjs';
await runPublicFramework('CP6-T-PUBLIC',async({contextFor,check})=>{
 for(const width of [1440,390])for(const state of ['unknown','ineligible','outage']){
  const {context,page,visit}=await contextFor(width);
  await context.setExtraHTTPHeaders({'x-tngo-catalog':state==='outage'?'failure':state==='ineligible'?'empty':'all'});
  const response=await visit(`/manufacturers/${state==='unknown'?'cp6-missing':'archon-firearms'}?source=acceptance`);
  const missing=state!=='outage';const label=`${width} ${state}`;
  await page.getByRole('heading',{name:missing?'Channel not found.':'Brand page could not load.',exact:true}).waitFor();
  check(`${label}: not-found and outage remain distinct`,await page.getByRole('button',{name:'Retry page',exact:true}).count()===(missing?0:1)&&await page.locator('.officialChannelPage').count()===0&&!(await page.locator('body').innerText()).includes('ISOLATED_CATALOGUE_FAILURE'));
  const robots=await page.locator('meta[name="robots"]').first().getAttribute('content');
  check(`${label}: fallback retains review noindex with recorded response status`,[200,404,500].includes(response.status())&&robots.includes('noindex'),{status:response.status(),robots});
  await context.setExtraHTTPHeaders({});await page.getByRole('link',{name:'Browse brands',exact:true}).click();
  await page.getByRole('searchbox',{name:'Search brands'}).waitFor();
  await page.locator('.brandDirectoryCard[href="/manufacturers/archon-firearms"]').click();await page.locator('.officialChannelPage').waitFor();
  check(`${label}: recovery navigates directory to eligible brand without stale fallback`,new URL(page.url()).pathname==='/manufacturers/archon-firearms'&&await page.locator('.brandRecovery').count()===0);
  await context.close();
 }
});
