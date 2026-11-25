// Deterministic derivatives of the owner-supplied TNGO ICON.png (Drive source and hash recorded in branding evidence); no new artwork.
import sharp from 'sharp';
import {mkdir} from 'node:fs/promises';
await mkdir('public/icons',{recursive:true});
for (const [target,size] of [
 ['public/icons/install-192.png',192],['public/icons/install-512.png',512],
 ['public/icons/maskable-512.png',512],['public/icons/apple-touch-icon.png',180],
 ['mobile/assets/icon.png',1024],
]) {
 const logo=await sharp('public/branding/tngo-icon.png').resize({width:Math.floor(size*.68),height:Math.floor(size*.68),fit:'inside'}).toBuffer();
 await sharp({create:{width:size,height:size,channels:4,background:'#0b0c0d'}}).composite([{input:logo,gravity:'center'}]).png().toFile(target);
}
