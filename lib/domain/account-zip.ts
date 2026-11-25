/** A single stored JSON entry in a standards-compliant ZIP (no compression dependency). */
export function accountJsonZip(value:unknown){
 const name=new TextEncoder().encode('tngo-account.json'),data=new TextEncoder().encode(JSON.stringify(value,null,2));
 if(data.length>20*1024*1024)throw Error('EXPORT_TOO_LARGE');
 let crc=0xffffffff;for(const byte of data){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}crc=(crc^0xffffffff)>>>0;
 const localLength=30+name.length+data.length,centralLength=46+name.length,result=new Uint8Array(localLength+centralLength+22),view=new DataView(result.buffer);
 const u16=(offset:number,n:number)=>view.setUint16(offset,n,true),u32=(offset:number,n:number)=>view.setUint32(offset,n,true);
 u32(0,0x04034b50);u16(4,20);u16(6,0x800);u32(14,crc);u32(18,data.length);u32(22,data.length);u16(26,name.length);result.set(name,30);result.set(data,30+name.length);
 const c=localLength;u32(c,0x02014b50);u16(c+4,20);u16(c+6,20);u16(c+8,0x800);u32(c+16,crc);u32(c+20,data.length);u32(c+24,data.length);u16(c+28,name.length);result.set(name,c+46);
 const e=c+centralLength;u32(e,0x06054b50);u16(e+8,1);u16(e+10,1);u32(e+12,centralLength);u32(e+16,c);return result;
}
