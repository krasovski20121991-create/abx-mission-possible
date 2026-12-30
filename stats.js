'use strict';
const cases=require('./cases');
function snapshot(state,end=null){
 const questions=[];
 for(const [id,r] of Object.entries(state.records)){
  if(!r.attempts.length)continue;
  const [ci,si]=id.split(':').map(Number),s=cases[ci].steps[si];
  const attempts=r.attempts.map(a=>{
   const counts=s.options.map(()=>0);
   for(const v of Object.values(a.votes))counts[v]++;
   return {number:a.number,counts,total:Object.keys(a.votes).length,open:a.open};
  });
  questions.push({id,case:ci+1,screen:si+1,title:s.title,options:s.options,key:s.key,attempts});
 }
 return {coverage:require("./coverage").capture(state),start:state.start,end,audience:state.participants?.length||0,questions};
}
function summary(sessions){
 const grouped=new Map();
 for(const s of sessions)for(const q of s.questions){
  const id=JSON.stringify([q.id,q.title,q.options,q.key]);
  if(!grouped.has(id))grouped.set(id,{case:q.case,screen:q.screen,title:q.title,n:0,right:0,b:0,bn:0,a:0,an:0});
  const g=grouped.get(id),votes=q.attempts.filter(t=>!t.open&&t.total);
  if(!votes.length||!Number.isInteger(q.key))continue;
  const first=votes[0],last=votes.at(-1);
  g.n+=first.total;g.right+=first.counts[q.key];
  if(votes.length>1){
   g.b+=first.counts[q.key];g.bn+=first.total;
   g.a+=last.counts[q.key];g.an+=last.total;
  }
 }
 const rows=[...grouped.values()].filter(g=>g.n).sort((x,y)=>x.right/x.n-y.right/y.n);
 const total={n:0,right:0,b:0,bn:0,a:0,an:0};
 for(const g of rows)for(const k of Object.keys(total))total[k]+=g[k];
 return {rows,total,coverage:require("./coverage").coverage(sessions)};
}
module.exports={snapshot,summary};
