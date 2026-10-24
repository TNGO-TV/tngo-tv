"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { BrandMediaTile } from "../../lib/domain/brand-presentation";
export type CarouselBrand = { slug: string; name: string; logo: string; logoSrcSet?: string; href: string; still?: BrandMediaTile };
export function BrandCarousel({ brands }: { brands: CarouselBrand[] }) {
  const [active, setActive] = useState(0);
  const root = useRef<HTMLElement>(null);
  const start = useRef<{x:number;y:number}|null>(null), suppressClick=useRef(false);
  useEffect(()=>{
    if(root.current?.contains(document.activeElement)&&document.activeElement?.classList.contains("brandsCarouselTile"))
      root.current.querySelector<HTMLAnchorElement>('[data-position="0"]')?.focus({preventScroll:true});
  },[active]);
  if(!brands.length) return null;
  const move=(by:number)=>setActive(index=>(index+by+brands.length)%brands.length);
  return <section ref={root} className="brandsCarousel" aria-roledescription="carousel" aria-label="Brands" onKeyDown={event=>{
    if(event.key==="ArrowLeft"||event.key==="ArrowRight"){event.preventDefault();move(event.key==="ArrowRight"?1:-1);}
  }}>
    <h1>Brands</h1>
    <div className="brandsCarouselStage" onTouchStart={event=>{const p=event.touches[0];start.current={x:p.clientX,y:p.clientY};suppressClick.current=false;}}
      onTouchEnd={event=>{const p=event.changedTouches[0],from=start.current;start.current=null;
        if(from&&Math.abs(p.clientX-from.x)>45&&Math.abs(p.clientX-from.x)>Math.abs(p.clientY-from.y)){suppressClick.current=true;move(p.clientX<from.x?1:-1);}}}
      onClickCapture={event=>{if(suppressClick.current){event.preventDefault();suppressClick.current=false;}}}>
      {brands.map((brand,index)=>{
        let offset=(index-active+brands.length)%brands.length;if(offset>brands.length/2)offset-=brands.length;
        return <a key={brand.slug} href={brand.href} aria-label={brand.name} className="brandsCarouselTile" data-position={Math.abs(offset)>2?"hidden":offset} tabIndex={offset===0?0:-1} aria-hidden={offset!==0} data-tv-focus={offset===0?"":undefined} style={{"--offset":offset} as CSSProperties}>
          {brand.still&&<img className="brandsCarouselPhoto" src={brand.still.image} srcSet={brand.still.srcSet} sizes="(max-width:767px) 300px, (min-width:1920px) 960px, 640px" alt="" width="2560" height="1440" loading={offset===0?"eager":"lazy"} fetchPriority={offset===0?"high":"auto"}/>}
          <img className="brandsCarouselLogo" src={brand.logo} srcSet={brand.logoSrcSet} sizes="(max-width:767px) 120px, (min-width:1920px) 360px, 240px" alt="" width="240" height="80" loading={offset===0?"eager":"lazy"}/>
        </a>;
      })}
    </div>
    <p className="brandsCarouselName" aria-live="polite" aria-atomic="true">{brands[active]?.name}</p>
    {brands.length>1&&<div className="brandsCarouselControls">
      <button type="button" onClick={()=>move(-1)} aria-label="Previous brand" data-tv-focus="">‹</button>
      <div className="brandsCarouselProgress" role="progressbar" aria-label="Brand" aria-valuemin={1} aria-valuemax={brands.length} aria-valuenow={active+1}><span style={{width:`${100/brands.length}%`,transform:`translateX(${active*100}%)`}}/></div>
      <button type="button" onClick={()=>move(1)} aria-label="Next brand" data-tv-focus="">›</button>
    </div>}
  </section>;
}
