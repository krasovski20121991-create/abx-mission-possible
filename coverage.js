'use strict';
const cases=require('./cases');
function category(s,b){
 if(b.always||(s.type==='story'&&!b.hidden)||b.track===false||b.title==='Лист призначень')return null;
 return b.track||(/^Огляд /i.test(b.title)?'exam':'test');
}
function finish(state){
 const {ci,si}=state,s=cases[ci].steps[si],r=state.records[ci+':'+si];
 if(!r||!s.blocks?.some(b=>category(s,b)))return;
 r.completed=true;
 r.requested??=[...r.blocks];
}
function capture(state){
 const result=[];
 for(const [id,r] of Object.entries(state.records)){
  if(!r.completed)continue;
  const [ci,si]=id.split(':').map(Number),steps=cases[ci].steps,s=steps[si];
  const day=steps.slice(0,si+1).reverse().find(x=>/^(Доба |Через )/.test(x.title))?.title||'';
  s.blocks.forEach((b,i)=>{
   const kind=category(s,b);
   if(b.stage&&r.legacy&&!r.sequence?.length)return;
   if(kind)result.push({stage:b.stage,order:b.stage?(r.sequence||[]).join(' → '):undefined,case:ci+1,screen:si+1,day,kind,title:b.title,asked:r.requested.includes(i)});
  });
 }
 return result;
}
function coverage(list){
 const blank=()=>({exam:0,test:0,examYes:0,testYes:0});
 const total=blank(),byCase={},items=new Map();
 for(const session of list)for(const x of session.coverage||[]){
  const row=byCase[x.case]??=blank();
  for(const g of [row,total]){g[x.kind]++;if(x.asked)g[x.kind+'Yes']++;}
  const key=JSON.stringify([x.case,x.screen,x.kind,x.title]);
  if(!items.has(key))items.set(key,{...x,asked:0,n:0});
  const v=items.get(key);v.n++;if(x.asked)v.asked++;
 }
 const stages={};const episodes=[];
 for(const s of list){
  const groups=new Map();
  for(const x of s.coverage||[])if(x.stage){
   const count=stages[x.stage]??={yes:0,n:0};count.n++;if(x.asked)count.yes++;
   const k=x.case+':'+x.screen;
   if(!groups.has(k))groups.set(k,{case:x.case,day:x.day,order:x.order,missed:[],yes:0});
   const entry=groups.get(k);
   if(x.asked)entry.yes++;else entry.missed.push(x.stage);
  }
  for(const e of groups.values())episodes.push({...e,start:s.start});
 }
 return {stages,episodes,total,byCase,items:[...items.values()].sort((a,b)=>a.case-b.case||a.screen-b.screen)};
}
module.exports={finish,capture,coverage};
