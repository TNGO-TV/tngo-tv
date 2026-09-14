import {runPublicFramework} from './support/public-framework.mjs';
await runPublicFramework('FINISH-PUBLIC-journeys',async({contextFor,check})=>{
 for(const width of [1440,390]){
  const {context,page,visit}=await contextFor(width);
  const nav=async label=>{const link=page.getByRole('navigation',{name:'Primary navigation',exact:true}).getByRole('link',{name:label,exact:true});if(!(await link.isVisible()))await page.getByRole('button',{name:'Menu',exact:true}).click();await link.click();await page.waitForLoadState('networkidle');};
  await visit('/');await nav('Brands');await page.getByRole('searchbox',{name:'Search brands'}).waitFor();
  check(`${width}: homepage Brands gateway reaches searchable directory`,new URL(page.url()).pathname==='/manufacturers'&&await page.locator('.brandDirectoryCard').count()===4);
  await page.locator('.brandDirectoryCard[href="/manufacturers/hardy-rifles"]').click();await page.locator('.hardyPage').waitFor();
  check(`${width}: directory opens Hardy with official disclosure`,await page.locator('.hardyIdentity').innerText().then(text=>text.includes('From Hardy Rifles’ official channel.')));
  await nav('Watch');await page.getByRole('button',{name:'Play Carbon Hunter',exact:true}).waitFor();
  check(`${width}: brand to Watch reaches explicit featured film`,new URL(page.url()).pathname==='/watch');
  await nav('Creators');await page.locator('.creatorFilmArtwork').click();await page.getByRole('button',{name:'Play Carbon Hunter',exact:true}).waitFor();
  check(`${width}: Creators film returns directly to Watch`,new URL(page.url()).pathname==='/watch'&&!new URL(page.url()).hash);
  await nav('Shooting Sports');const footer=page.locator('main footer');await footer.getByRole('link',{name:'TNGO TV · Home',exact:true}).click();await page.locator('.homeBroadcast').waitFor();
  check(`${width}: Shooting Sports return link reaches homepage`,new URL(page.url()).pathname==='/');
  check(`${width}: mobile menu closes after successful navigation`,width>560||await page.getByRole('button',{name:'Menu',exact:true}).getAttribute('aria-expanded')==='false');
  await context.close();
 }
});
