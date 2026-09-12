export const academySubjects = [
  {slug:"firearms-101",name:"Firearms 101"},
  {slug:"range-days",name:"Range Days"},
  {slug:"precision-rifle",name:"Precision Rifle"},
  {slug:"reloading",name:"Reloading"},
  {slug:"tactical-training",name:"Tactical Training"},
] as const;
export const academyBannerSlots = [
  {id:"academy_feature",label:"Academy · feature banner",width:1600,height:500},
  {id:"academy_sponsor",label:"Academy · advertising banner",width:1600,height:400},
  ...academySubjects.map(s=>({id:`${s.slug}_feature`,label:`${s.name} · feature banner`,width:1600,height:500})),
];
export const academyMediaTemplates = {cover:{width:1920,height:1080,label:"Course cover"},video:{width:1920,height:1080,label:"Trailer / lesson video"}};
