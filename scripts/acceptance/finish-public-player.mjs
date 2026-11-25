import {runPublicFramework} from './support/public-framework.mjs';
await runPublicFramework('FINISH-PUBLIC-player',async({contextFor,check})=>{
 for(const width of [1440,390]){
  const {context,page,visit}=await contextFor(width);
  await visit('/watch');await page.getByRole('button',{name:'Play Carbon Hunter',exact:true}).click();await page.getByRole('button',{name:'Pause video'}).waitFor({timeout:20000});
  const home=page.locator('.homePlayer video');
  await page.waitForFunction(()=>document.querySelector('.homePlayer video')?.textTracks[0]?.cues?.length>0);
  check(`${width}: supplied homepage captions load as English`,await home.evaluate(v=>v.textTracks.length===1&&v.textTracks[0].language==='en'&&v.textTracks[0].label==='English'&&v.textTracks[0].cues.length===5));
  check(`${width}: captions are the existing repository caption asset`,await page.locator('.homePlayer track').getAttribute('src')==='/hardy/carbon-hunter.vtt');
  check(`${width}: homepage exposes caption visibility control`,await page.getByRole('button',{name:'Hide English captions',exact:true}).count()===1);
  await page.getByRole('button',{name:'Hide English captions',exact:true}).click();
  check(`${width}: caption toggle disables the existing track`,await home.evaluate(v=>v.textTracks[0].mode==='disabled'));
  await page.getByRole('button',{name:'Show English captions',exact:true}).focus();await page.keyboard.press('Enter');
  check(`${width}: keyboard toggle restores English captions`,await home.evaluate(v=>v.textTracks[0].mode==='showing'));
  await page.getByRole('button',{name:'Enter fullscreen',exact:true}).click();await page.getByRole('button',{name:'Exit fullscreen',exact:true}).waitFor();
  check(`${width}: homepage full-screen stage and label agree`,await page.evaluate(()=>Boolean(document.fullscreenElement?.contains(document.querySelector('.homePlayer video')))));
  await page.getByRole('button',{name:'Exit fullscreen',exact:true}).click();await page.getByRole('button',{name:'Enter fullscreen',exact:true}).waitFor();
  const item={id:'fixture-film',title:'Carbon_Hunter.mp4',description:'Isolated authentic repository clip',mediaKind:'video',orientation:'landscape',collection:'Meet the line up',channelSection:'Meet the line up',localPreviewPath:null,cardArtworkPath:'/hardy/carbon-hunter-poster.jpg',playbackStatus:'ready',playbackKind:'static_mp4',playbackEndpoint:null,previewPlaybackPath:'/hardy/carbon-hunter.mp4'};
  await page.route('**/api/v1/channels/hardy-rifles/official-media',route=>route.fulfill({json:{channel:{name:'Hardy Rifles',disclosure:'Fixture'},counts:{videos:2,playableVideos:1,pendingVideos:1,images:0},items:[item,{...item,id:'pending',title:'Pending fixture',playbackStatus:'preparing',playbackKind:null,previewPlaybackPath:null}]}}));
  await visit('/watch?channel=hardy-rifles');const play=page.getByRole('button',{name:'Play Carbon Hunter in the TNGO player',exact:true});await play.waitFor();
  check(`${width}: unplayable item remains labelled without play control`,await page.getByText('Coming soon',{exact:true}).count()>0&&await page.getByRole('button',{name:/Play Pending fixture/}).count()===0);
  let hold=true;const held=[];await page.route('**/hardy/carbon-hunter.mp4',route=>hold?held.push(route):route.fallback());
  await play.click();await page.locator('.officialPlayerStage.loading').waitFor();
  check(`${width}: loading state is busy and prevents seek`,await page.locator('.officialPlayerStage').getAttribute('aria-busy')==='true'&&await page.locator('.officialPlayer').getByRole('slider').isDisabled());
  hold=false;for(const route of held)await route.fallback();await page.getByRole('button',{name:'Pause film'}).waitFor({timeout:20000});
  check(`${width}: library truthfully supplies no caption track absent from its contract`,await page.locator('.officialPlayer track').count()===0);
  await page.getByRole('button',{name:'Enter fullscreen',exact:true}).click();await page.getByRole('button',{name:'Exit fullscreen',exact:true}).waitFor();
  const first=page.locator('.officialPlayerControls button').first();await first.focus();await page.keyboard.press('Shift+Tab');
  check(`${width}: reverse Tab remains inside actual fullscreen element`,await page.evaluate(()=>document.fullscreenElement?.contains(document.activeElement)));
  await page.getByRole('button',{name:'Exit fullscreen',exact:true}).click();await page.getByRole('button',{name:'Enter fullscreen',exact:true}).waitFor();
  await page.locator('.officialPlayer video').evaluate(v=>v.dispatchEvent(new Event('error')));await page.getByRole('button',{name:'Retry film'}).waitFor();
  check(`${width}: media failure provides retry and no playing video`,await page.locator('.officialPlayer video').count()===0&&await page.getByRole('button',{name:'Retry film'}).isEnabled());
  await page.getByRole('button',{name:'Retry film'}).click();await page.getByRole('button',{name:'Pause film'}).waitFor({timeout:20000});await page.keyboard.press('Escape');await page.locator('.officialPlayer').waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Play Carbon Hunter in the TNGO player');
  check(`${width}: exit after playback retry returns original library control`,await play.evaluate(el=>el===document.activeElement));
  await context.close();
 }
});
