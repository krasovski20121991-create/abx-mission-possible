'use strict';
const http=require('node:http'), fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const cases=require('./cases');
const root=path.join(__dirname,'public');
const secret=process.env.ADMIN_KEY||crypto.randomBytes(6).toString('hex');
const adminTokens=new Set(), voters=new Map();
const blank=()=>({ci:0,si:0,finished:false,records:{}});
const file=process.env.STATE_FILE||path.join(__dirname,'data','state.json');
let state=blank();
try {const saved=JSON.parse(fs.readFileSync(file,'utf8')); if(cases[saved.ci]?.steps[saved.si]&&saved.records)state=saved;}catch{}
for(const t of state.participants||[])voters.set(t,t);
let revision=0;
const newToken=()=>crypto.randomBytes(24).toString('hex');
const id=()=>state.ci+':'+state.si;
const step=()=>cases[state.ci].steps[state.si];
const record=()=>state.records[id()]??={blocks:[],answer:false,attempts:[]};
const attempt=()=>record().attempts.at(-1);
const totals=a=>{const counts=step().options.map(()=>0);for(const vote of Object.values(a.votes))counts[vote]++;return {counts,total:counts.reduce((x,y)=>x+y,0),number:a.number,open:a.open};};
function persist(){try{state.participants=[...voters.keys()];fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify(state));fs.renameSync(file+'.tmp',file);}catch(e){console.error('State not saved:',e.message);}}
function getView(admin,token){
 const current=step(),r=record(),a=attempt();
 const out={rev:revision,ci:state.ci,si:state.si,caseCount:cases.length,stepCount:cases[state.ci].steps.length,finished:state.finished,joined:voters.has(token),audience:voters.size,step:{type:current.type,title:current.title,body:current.body,options:current.options,blocks:(current.blocks||[]).filter((_,i)=>(current.type==='story'&&!current.blocks[i].hidden)||current.blocks[i].always||r.blocks.includes(i))},vote:a?{number:a.number,open:a.open,selected:a.votes[voters.get(token)],total:Object.keys(a.votes).length,...((admin||!a.open)?{counts:totals(a).counts}:{} )}:null,history:r.attempts.filter(a=>!a.open||admin).map(totals),answer:r.answer?{key:current.key,notes:current.notes}:null};
 if(admin){out.admin=true;out.notes=current.notes;out.key=current.key;out.blocks=(current.blocks||[]).map((b,i)=>({title:b.title,always:!!b.always||(current.type==='story'&&!b.hidden),shown:(current.type==='story'&&!b.hidden)||!!b.always||r.blocks.includes(i)}));out.menu=cases.map(c=>({n:c.n,steps:c.steps.map(x=>({title:x.title,type:x.type}))}));out.report=Object.entries(state.records).filter(([k,r])=>r.attempts.length).map(([k,r])=>{let [ci,si]=k.split(':').map(Number);let opts=cases[ci].steps[si].options;return{case:ci+1,question:cases[ci].steps[si].title,options:opts,attempts:r.attempts.map(a=>({number:a.number,counts:opts.map((_,i)=>Object.values(a.votes).filter(x=>x===i).length)}))};});}
 return out;
}
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}
async function read(req){let b='';for await(const chunk of req){b+=chunk;if(b.length>16000)throw Error('Завеликий запит');}return JSON.parse(b||'{}');}
function same(a,b){const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return x.length===y.length&&crypto.timingSafeEqual(x,y);}
function close(){const a=attempt();if(a)a.open=false;}
function navigate(ci,si){if(!cases[ci]?.steps[si])throw Error('Невірний екран');close();state.ci=ci;state.si=si;state.finished=false;}
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost'), token=(req.headers.authorization||'').replace(/^Bearer /,'');
 const admin=adminTokens.has(token);
 try{
 if(url.pathname==='/api/state'&&req.method==='GET')return json(res,200,getView(admin,token));
 if(url.pathname==='/api/login'&&req.method==='POST'){const b=await read(req);if(!same(b.key,secret))return json(res,403,{error:'Невірний ключ'});const tok=newToken();adminTokens.add(tok);return json(res,200,{token:tok});}
 if(url.pathname==='/api/join'&&req.method==='POST'){if(voters.has(token))return json(res,200,{token});if(voters.size>=500)return json(res,429,{error:'Досягнуто ліміт 500 учасників'});const tok=newToken();voters.set(tok,tok);revision++;persist();return json(res,200,{token:tok});}
 if(url.pathname==='/api/vote'&&req.method==='POST'){
  if(!voters.has(token))return json(res,403,{error:'Спочатку приєднайтеся'});const b=await read(req),a=attempt();
  if(!a?.open||step().type!=='vote'||b.ci!==state.ci||b.si!==state.si||b.number!==a.number)return json(res,409,{error:'Голосування завершене або змінилося'});
  if(!Number.isInteger(b.choice)||b.choice<0||b.choice>=step().options.length)return json(res,400,{error:'Невірний варіант'});
  if(Object.hasOwn(a.votes,voters.get(token)))return json(res,409,{error:'Голос уже прийнято'});
  a.votes[voters.get(token)]=b.choice;revision++;persist();return json(res,200,{ok:true});
 }
 if(url.pathname==='/api/control'&&req.method==='POST'){
  if(!admin)return json(res,403,{error:'Потрібні права інструктора'});const b=await read(req),r=record(),a=attempt();switch(b.action){
   case 'goto':navigate(b.ci,b.si);break;
   case 'next':if(state.si+1<cases[state.ci].steps.length)navigate(state.ci,state.si+1);else if(state.ci+1<cases.length)navigate(state.ci+1,0);else{close();state.finished=true;}break;
   case 'prev':if(state.finished)state.finished=false;else if(state.si>0)navigate(state.ci,state.si-1);else if(state.ci>0)navigate(state.ci-1,cases[state.ci-1].steps.length-1);break;
   case 'reveal':if(!Number.isInteger(b.index)||!step().blocks?.[b.index])throw Error('Невірний результат');if(!r.blocks.includes(b.index))r.blocks.push(b.index);break;
   case 'hide':r.blocks=r.blocks.filter(i=>i!==b.index);break;
   case 'open':if(step().type!=='vote'||a?.open||a)throw Error('Використайте повторне голосування');r.answer=false;r.attempts.push({number:1,open:true,votes:{}});break;
   case 'close':if(!a?.open)throw Error('Голосування не відкрите');close();break;
   case 'revote':if(step().type!=='vote'||!a||a.open)throw Error('Спочатку завершіть голосування');r.answer=false;r.attempts.push({number:a.number+1,open:true,votes:{}});break;
   case 'answer':if(a?.open)throw Error('Спочатку завершіть голосування');r.answer=!r.answer;break;
   case 'reset':if(b.confirm!==true)throw Error('Потрібне підтвердження');state=blank();break;
   default:throw Error('Невідома дія');
  }revision++;persist();return json(res,200,getView(true,token));
 }
 if(req.method!=='GET')return json(res,405,{error:'Метод не підтримується'});
 const assets={'/':'index.html','/instructor':'index.html','/projector':'index.html','/student':'index.html','/style.css':'style.css','/app.js':'app.js'};
 const name=assets[url.pathname];if(!name)return json(res,404,{error:'Не знайдено'});
 const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'};
 res.writeHead(200,{'Content-Type':types[path.extname(name)],'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"});fs.createReadStream(path.join(root,name)).pipe(res);
 }catch(e){return json(res,400,{error:e.message||'Помилка'});}
});
server.listen(Number(process.env.PORT)||3000,'0.0.0.0',()=>{console.log('ABX: MISSION POSSIBLE · порт '+server.address().port);console.log('Ключ інструктора: '+secret);console.log('Кабінет: /instructor · Проєктор: /projector · Курсанти: /student');});
