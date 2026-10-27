import {getPublishedCreatorProfile} from "./creator-public-profiles";
import {getPublicCreatorFilms} from "./public-creator-film";
import {listPublicFlares} from "./brand-flares";
import {exactMediaShape,type BrandMediaTile} from "../domain/brand-presentation";
export async function getCreatorChannelPresentation(slug:string){
  const profile=await getPublishedCreatorProfile(slug);if(!profile)return null;
  const [media,flares]=await Promise.all([getPublicCreatorFilms(slug),listPublicFlares(slug)]);
  const films:BrandMediaTile[]=[],stories:BrandMediaTile[]=[];
  for(const film of media){
    if(!exactMediaShape(film.width,film.height,film.shortForm?"story":"film"))continue;
    const tile={id:film.id,title:film.title,label:film.description,image:film.thumbnailPath??"",href:film.watchPagePath,width:film.width,height:film.height,playbackEndpoint:film.playbackEndpoint,captionsEndpoint:film.captionsEndpoint};
    (film.shortForm?stories:films).push(tile);
  }
  return {profile,films,stories,flares:flares.filter(item=>exactMediaShape(item.width,item.height,"flare"))};
}
