import { getD1 } from '../../db';
import { getMediaBucket } from './storage';

type Original = {id:string;filename:string;kind:string;storage_key:string|null;byte_size:number|null;sha256:string|null;archive_provider:string;provider_asset_id:string|null;status:string};
export async function inspectOriginals(organizationId:string, after:string) {
  const result=await getD1().prepare(`SELECT id,filename,kind,storage_key,byte_size,sha256,archive_provider,provider_asset_id,status FROM media_assets
    WHERE organization_id=? AND archive_provider IN ('r2_owned','r2_private_test') AND id>? ORDER BY id LIMIT 21`).bind(organizationId,after).all<Original>();
  const selected=result.results.slice(0,20);
  const items=[];
  for(const row of selected){
    let presence:string='no_object_key';let actualBytes:number|null=null;
    if(row.storage_key){try{const object=await getMediaBucket().head(row.storage_key);presence=object ? 'present':'absent';actualBytes=object?.size??null;}catch{presence='check_failed';}}
    items.push({...row,presence,actualBytes,sizeMatches:actualBytes===null||row.byte_size===null?null:actualBytes===row.byte_size,checksumRecorded:!!row.sha256});
  }
  return {checkedAt:new Date().toISOString(),items,nextAfter:result.results.length>20?selected.at(-1)!.id:null,checksumRecomputed:false};
}
