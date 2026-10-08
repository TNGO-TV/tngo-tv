import {runPublicFramework} from './support/public-framework.mjs';
await runPublicFramework('CP6-R-PUBLIC',async({contextFor,check})=>{
 for(const width of [1440,390]){
  const {context,page,visit}=await contextFor(width);
  await context.setExtraHTTPHeaders({'x-tngo-catalog':'failure'});await visit('/manufacturers');
  check(`${width}: directory outage has retry without misleading search`,await page.getByRole('link',{name:'Retry directory'}).count()===1&&await page.getByRole('searchbox').count()===0&&await page.getByText('No matches.',{exact:false}).count()===0);
  await context.setExtraHTTPHeaders({});await page.getByRole('link',{name:'Retry directory'}).click();
  await page.getByRole('searchbox',{name:'Search brands'}).waitFor();
  check(`${width}: retry restores eligible directory`,await page.locator('.brandDirectoryCard').count()===4);
  await page.getByRole('searchbox').fill('  ARCHON  ');
  check(`${width}: case and whitespace search finds intended brand`,await page.locator('.brandDirectoryCard').count()===1&&await page.locator('.brandDirectoryCard').getAttribute('href')==='/manufacturers/archon-firearms');
  await page.getByRole('searchbox').fill('no-fixture-brand');await page.getByRole('button',{name:'Clear search'}).waitFor();
  check(`${width}: no-match state differs from empty catalogue`,await page.getByText('No matches. Try another name or topic.',{exact:true}).count()===1&&await page.getByText('No published brand channels are available.',{exact:false}).count()===0);
  await page.getByRole('button',{name:'Clear search'}).click();
  check(`${width}: clearing search restores all eligible cards`,await page.locator('.brandDirectoryCard').count()===4&&await page.getByRole('searchbox').inputValue()==='');
  await context.setExtraHTTPHeaders({'x-tngo-catalog':'empty'});await visit('/manufacturers');
  check(`${width}: empty inventory has honest state without filters`,await page.getByText('No published brand channels are available.',{exact:false}).count()===1&&await page.getByRole('searchbox').count()===0);
  await page.getByRole('link',{name:'Return to Watch'}).click();await page.getByRole('heading',{name:'FIND YOUR NEXT FILM.',exact:true}).waitFor();
  check(`${width}: empty-directory recovery navigates to Watch`,new URL(page.url()).pathname==='/watch');
  await context.close();
 }
});
