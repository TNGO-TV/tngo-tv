export type HomeImage = { src: string; alt: string; credit: string; creditUrl: string; license: string; licenseUrl: string };
export type HomeAction = { label: string; href: string };
export type HomeItem = {
  id: string; title: string; label: string; text: string; href: string; date: string; endDate: string;
  source: string; location: string; status: 'scheduled' | 'live' | 'replay' | 'cancelled';
  coverage: 'external' | 'tngo'; liveUntil: string; image: HomeImage;
};
export type HomeSection = {
  id: string; enabled: boolean; label: string; title: string; text: string; detail: string;
  image: HomeImage; actions: HomeAction[]; items: HomeItem[]; video: string; captions: string;
};
export type HomepageContent = { schemaVersion: 1; sections: HomeSection[] };
export const sectionNames: Record<string,string> = { hero:'Opening', explore:'Discovery links', news:'News', watch:'Featured film', events:'Live & upcoming events', 'shooting-sports':'Shooting Sports', academy:'Academy', 'coming-up':'Upcoming programming', creators:'Creators', brands:'Brands', charter:'Editorial commitments', footer:'Footer' };
export const emptyImage: HomeImage = {src:'',alt:'',credit:'',creditUrl:'',license:'',licenseUrl:''};
export const newItem = (values: Partial<HomeItem> = {}): HomeItem => ({id:values.id ?? crypto.randomUUID(),title:'New story',label:'',text:'',href:'',date:'',endDate:'',source:'',location:'',status:'scheduled',coverage:'external',liveUntil:'',image:{...emptyImage},...values});
const image = (src:string,alt:string,credit='',creditUrl='',license='',licenseUrl=''):HomeImage => ({src,alt,credit,creditUrl,license,licenseUrl});
const filmImage=image('/hardy/carbon-hunter-poster.jpg','A mountain journey from the film Carbon Hunter','From the official Hardy Rifles channel');
const section=(id:string,values:Partial<HomeSection>):HomeSection=>({id,enabled:true,label:'',title:'',text:'',detail:'',image:{...emptyImage},actions:[],items:[],video:'',captions:'',...values});
// Home v3.1: card wheel (hero), Films and Stories rows, Features (Brands, Academy, Creators, Events),
// News and Flares. Sections no longer drawn on the homepage stay in the edition, switched off.
export const defaultHomepage: HomepageContent = {schemaVersion:1,sections:[
 section('hero',{title:'TNGO TV',image:filmImage}),
 section('explore',{enabled:false}),
 section('news',{title:'News'}),
 section('watch',{label:'HARDY RIFLES',title:'Carbon Hunter',detail:'Carbon Hunter',image:filmImage,video:'/hardy/carbon-hunter.mp4',captions:'/hardy/carbon-hunter.vtt'}),
 section('events',{title:'Events'}),
 section('shooting-sports',{enabled:false}),
 section('academy',{title:'Academy',actions:[{label:'Learn',href:'/academy'}]}),
 section('coming-up',{enabled:false}),
 section('creators',{title:'Creators',actions:[{label:'Watch',href:'/creators'}]}),
 section('brands',{title:'Brands',image:image('/brands/pof/media/pof-compact-rifle-sunset.webp','POF USA rifle at sunset'),actions:[{label:'Watch',href:'/brands'}],items:[newItem({id:'pof',title:'POF USA',href:'/brands/pof-usa',image:image('/brands/pof/pof-horizontal-white.png','POF USA')}),newItem({id:'hardy',title:'Hardy Rifles',href:'/brands/hardy-rifles',image:image('/hardy/hardy-logo-white.png','Hardy Rifles')}),newItem({id:'archon',title:'Archon Firearms',href:'/brands/archon-firearms',image:image('/brands/archon/archon-wordmark-white-transparent.png','Archon Firearms')}),newItem({id:'grayboe',title:'Grayboe',href:'/brands/grayboe-rifle-stocks',image:image('/brands/grayboe/grayboe-wordmark-white.png','Grayboe')})]}),
 section('charter',{enabled:false}),
 section('footer',{detail:'© 2026 TNGO TV · 18+',image:image('/branding/tngo-icon.png','TNGO'),actions:[{label:'Privacy',href:'/legal/privacy'}]})
]};

export function displayDate(date:string) { return date ? new Date(date+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}) : 'Date to be announced'; }
export function eventState(item:HomeItem, now=Date.now()): string {
 if(item.status==='cancelled')return 'Cancelled';
 if(item.status==='replay')return item.coverage==='tngo'?'Watch replay':'Event recap';
 if(item.status==='live'&&item.coverage==='tngo'&&item.href&&Date.parse(item.liveUntil)>now&&item.date<=new Date(now).toISOString().slice(0,10))return 'Live now';
 if(item.status==='live'&&Date.parse(item.liveUntil)<=now)return 'Broadcast ended';
 if((item.endDate||item.date)&& (item.endDate||item.date)<new Date(now).toISOString().slice(0,10))return 'Past event';
 return item.coverage==='tngo'?'Scheduled broadcast':'Event listing';
}
