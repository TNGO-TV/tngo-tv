import { SiteHeader } from "../site-header";
const destinations=[
  ["/","Home"], ["/watch","Watch"], ["/brands","Brands"],
  ["/academy","Academy"], ["/news","News"], ["/account","Account"]
] as const;
export function BrandsNavigation(){return <><SiteHeader foundations/><nav className="brandsBottomBar" aria-label="Primary navigation">
  {destinations.map(([href,name])=><a href={href} key={name} aria-current={name==="Brands"?"page":undefined} data-tv-focus=""><span className="foundationsIcon" style={{maskImage:`url(/branding/foundations/${name.toLowerCase()}.png)`}} aria-hidden="true"/>{name}</a>)}
</nav></>;}
