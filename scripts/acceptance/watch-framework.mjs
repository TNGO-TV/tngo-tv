import {runPublicFramework} from './support/public-framework.mjs';
await runPublicFramework('CP6-Q-PUBLIC',async({contextFor,check})=>{
 for(const width of [1440,390]){
  const {context,page,visit}=await contextFor(width);
  await context.setExtraHTTPHeaders({'x-tngo-catalog':'failure'});
  await visit('/watch?channel=hardy-rifles');
  check(`${width}: outage differs from unavailable selection`,await page.getByText('Channels could not load.',{exact:false}).count()===1&&await page.getByText('This channel is unavailable.',{exact:false}).count()===0);
  const retry=page.getByRole('link',{name:'Retry channels'});
  check(`${width}: retry retains selected channel`,await retry.getAttribute('href')==='/watch?channel=hardy-rifles');
  await context.setExtraHTTPHeaders({});await retry.click();
  await page.getByRole('heading',{level:1,name:'Hardy Rifles',exact:true}).waitFor({timeout:15000});
  check(`${width}: retry restores channel through real navigation`,await page.getByRole('link',{name:'Visit official channel',exact:false}).getAttribute('href')==='/manufacturers/hardy-rifles');
  await page.getByText('No published films are available yet.',{exact:true}).waitFor();
  check(`${width}: selected empty library has honest state`,await page.getByRole('searchbox').count()===0);
  await visit('/watch?channel=cp6-missing');await page.getByRole('link',{name:'Choose another film'}).click();
  await page.getByRole('heading',{name:'FIND YOUR NEXT FILM.',exact:true}).waitFor();
  await page.getByRole('button',{name:'Play Carbon Hunter',exact:true}).waitFor();
  check(`${width}: unknown-channel recovery reaches featured Watch`,new URL(page.url()).pathname==='/watch'&&!new URL(page.url()).search&&await page.getByRole('button',{name:'Play Carbon Hunter',exact:true}).count()===1);
  await context.setExtraHTTPHeaders({'x-tngo-catalog':'empty'});await visit('/watch');
  check(`${width}: empty channel catalogue retains explicit featured film`,await page.getByRole('button',{name:'Play Carbon Hunter',exact:true}).count()===1&&await page.locator('.watchChannelCard').count()===0);
  await context.close();
 }
});
