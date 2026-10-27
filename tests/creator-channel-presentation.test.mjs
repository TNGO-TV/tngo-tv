import assert from "node:assert/strict";
import test from "node:test";
import {load} from "./helpers/studios-fixture.mjs";
test("Creator channel keeps native media shapes and uses the signed poster endpoint",async()=>{
  const source=[{id:"film",title:"Reviewed film",description:"Label",width:1920,height:1080,shortForm:false,thumbnailPath:"/signed-poster",watchPagePath:"/watch/films/film",playbackEndpoint:"/play/film"},{id:"story",title:"Reviewed Story",description:"Label",width:1080,height:1920,shortForm:true,watchPagePath:"/watch/films/story",playbackEndpoint:"/play/story"},{id:"wrong",width:1000,height:1000,shortForm:false}];
  const service=await load("lib/server/creator-channel-presentation.ts",{...await load("lib/domain/brand-presentation.ts"),getPublishedCreatorProfile:async slug=>slug==="creator"?{slug}:null,getPublicCreatorFilms:async()=>source,listPublicFlares:async()=>[{id:"flare",width:1080,height:1350},{id:"wrong",width:1080,height:1080}]});
  const data=await service.getCreatorChannelPresentation("creator");
  assert.deepEqual(data.films.map(item=>item.id),["film"]);assert.equal(data.films[0].image,"/signed-poster");
  assert.deepEqual(data.stories.map(item=>item.id),["story"]);assert.equal(data.stories[0].image,"");
  assert.deepEqual(data.flares.map(item=>item.id),["flare"]);assert.equal(await service.getCreatorChannelPresentation("private"),null);
});
