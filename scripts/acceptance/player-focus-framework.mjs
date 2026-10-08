import {runPublicFramework} from './support/public-framework.mjs';
await runPublicFramework('CP6-V-PUBLIC',async({contextFor,check})=>{
 for(const width of [1440,390]){
  const {context,page,visit}=await contextFor(width);
  const item={id:'fixture-carbon',title:'Carbon_Hunter.mp4',description:'Repository film in an isolated fixture',mediaKind:'video',orientation:'landscape',collection:'Meet the line up',channelSection:'Meet the line up',localPreviewPath:null,cardArtworkPath:'/hardy/carbon-hunter-poster.jpg',artworkDisclosure:'Repository artwork',playbackStatus:'ready',playbackKind:'static_mp4',playbackEndpoint:null,previewPlaybackPath:'/hardy/carbon-hunter.mp4'};
  await page.route('**/api/v1/channels/hardy-rifles/official-media',route=>route.fulfill({json:{channel:{name:'Hardy Rifles',disclosure:'Isolated fixture'},counts:{videos:1,playableVideos:1,pendingVideos:0,images:0},items:[item]}}));
  await visit('/watch?channel=hardy-rifles');
  const trigger=page.getByRole('button',{name:'Play Carbon Hunter in the TNGO player',exact:true});
  for(let cycle=0;cycle<6;cycle++){
   const method=['Escape','Close TNGO player','Back to films'][cycle%3];
   await trigger.click();await page.getByRole('button',{name:'Pause film',exact:true}).waitFor({timeout:20000});
   check(`${width} cycle ${cycle+1}: modal opens with real MP4 and focus inside`,await page.locator('.officialPlayer').evaluate(el=>el.contains(document.activeElement))&&await page.locator('.officialPlayer video').evaluate(video=>!video.paused&&video.currentSrc.includes('/hardy/carbon-hunter.mp4')));
   if(cycle===3){
    await page.locator('.officialPlayer video').evaluate(video=>video.dispatchEvent(new Event('error')));
    await page.getByRole('button',{name:'Retry film'}).waitFor();await page.getByRole('button',{name:'Retry film'}).click();
    await page.getByRole('button',{name:'Pause film',exact:true}).waitFor({timeout:20000});
    check(`${width}: playback error/retry recovers actual MP4`,await page.locator('.officialPlayer video').evaluate(video=>!video.paused));
   }
   if(method==='Escape')await page.keyboard.press('Escape');else await page.getByRole('button',{name:method,exact:true}).click();
   await page.locator('.officialPlayer').waitFor({state:'hidden'});
   const immediate=await trigger.evaluate(el=>el===document.activeElement);
   await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Play Carbon Hunter in the TNGO player',{},{timeout:1500});
   check(`${width} cycle ${cycle+1}: ${method} restores original trigger focus`,await trigger.evaluate(el=>el===document.activeElement),{immediateFocusAfterModalHidden:immediate,restorationTimeoutMs:1500});
   check(`${width} cycle ${cycle+1}: close removes playback and scroll lock`,await page.locator('.officialPlayer video').count()===0&&await page.evaluate(()=>document.body.style.overflow!=='hidden'));
  }
  await context.close();
 }
});
