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
const sportImage=image('/editorial/ipsc-rifle-world-shoot-2017.jpg','An Open division competitor at the 2017 IPSC Rifle World Shoot in Russia','Archive: 2017 IPSC Rifle World Shoot. Vadim Grishankin / Mil.ru. Image unchanged.','https://commons.wikimedia.org/wiki/File:Open_division_competitor_at_the_2017_IPSC_Rifle_World_Shoot.jpg','CC BY 4.0','https://creativecommons.org/licenses/by/4.0/');
const section=(id:string,values:Partial<HomeSection>):HomeSection=>({id,enabled:true,label:'',title:'',text:'',detail:'',image:{...emptyImage},actions:[],items:[],video:'',captions:'',...values});
export const defaultHomepage: HomepageContent = {schemaVersion:1,sections:[
 section('hero',{label:'TNGO TV',title:'THE STORIES.\nTHE PEOPLE.\nTHE SPORT.',detail:'Carbon Hunter',image:filmImage,actions:[{label:'Watch now',href:'#watch'},{label:'Explore',href:'#explore'}]}),
 section('explore',{items:[newItem({id:'watch',label:'WATCH',title:'Find your next film.',href:'/watch'}),newItem({id:'follow',label:'FOLLOW',title:'Inside the sport.',href:'/shooting-sports'}),newItem({id:'learn',label:'LEARN',title:'Take your knowledge further.',href:'/academy'})]}),
 section('news',{label:'NEWS',title:'IN THE NEWS.'}),
 section('watch',{label:'HARDY RIFLES',title:'Watch Carbon Hunter.',detail:'Carbon Hunter',image:filmImage,video:'/hardy/carbon-hunter.mp4',captions:'/hardy/carbon-hunter.vtt'}),
 section('events',{label:'EVENTS',title:'LIVE & UPCOMING.',items:[
 newItem({id:'doha',title:'ISSF World Championship',label:'RIFLE · PISTOL · SHOTGUN',date:'2026-11-01',endDate:'2026-11-14',location:'Doha, Qatar',source:'ISSF',href:'https://www.issf-sports.org/news/5192'})]}),
 section('shooting-sports',{label:'SHOOTING SPORTS',title:'BEYOND\nTHE SCORE.',image:sportImage,actions:[{label:'Shooting Sports',href:'/shooting-sports'}]}),
 section('academy',{label:'TNGO ACADEMY',title:'KNOWLEDGE\nWORTH KEEPING.',actions:[{label:'Academy',href:'/academy'}],items:[newItem({id:'firearms-101',title:'Firearms 101',href:'/academy/upcoming/firearms-101'}),newItem({id:'get-prs-ready',title:'Get PRS Ready',href:'/academy/upcoming/get-prs-ready'}),newItem({id:'reloading-beginner',title:'Reloading – Beginner',href:'/academy/upcoming/reloading-beginner'})]}),
 section('coming-up',{label:'TNGO ORIGINALS',title:'THE NEXT CHAPTER.',items:[newItem({id:'tngo-origin',label:'TNGO ORIGIN',title:'Our lens. Original stories.'}),newItem({id:'hunting-the-world',label:'HUNTING THE WORLD',title:'Out there, a story awaits.'})]}),
 section('creators',{label:'TNGO CREATORS',title:'THE NEXT STORY\nCOULD BE YOURS.',actions:[{label:'Creators',href:'/creators'},{label:'Studio',href:'/creators#studio'}]}),
 section('brands',{label:'BRANDS',title:'BEHIND THE BRANDS.',actions:[{label:'Brands',href:'/brands'}],items:[newItem({id:'hardy',title:'Hardy Rifles',image:image('/hardy/hardy-logo-white.png','Hardy Rifles')}),newItem({id:'pof',title:'POF USA',image:image('/brands/pof/pof-horizontal-white.png','POF USA')}),newItem({id:'archon',title:'Archon Firearms',image:image('/brands/archon/archon-wordmark-white-transparent.png','Archon Firearms')}),newItem({id:'grayboe',title:'Grayboe',image:image('/brands/grayboe/grayboe-wordmark-white.png','Grayboe')})]}),
 section('charter',{enabled:false}),
 section('footer',{title:'Built for Freedom. Built for Independence. Built for Shooters.',text:'We champion the Second Amendment in the United States and advocate for responsible, lawful ownership worldwide.',detail:'© 2026 TNGO TV · 18+',image:image('/branding/tngo-icon.png','TNGO'),actions:[{label:'Contact',href:'mailto:hello@tngotv.com'}]})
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
