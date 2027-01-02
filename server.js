'use strict';
const http=require('node:http'), fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const cases=require('./cases');
const root=path.join(__dirname,'public');
const secret=process.env.ADMIN_KEY||crypto.randomBytes(6).toString('hex');
const adminTokens=new Set(), voters=new Map();
const blank=()=>({layout:3,phase:0,start:null,ci:0,si:0,finished:false,records:{}});
const {variants,review}=require('./discussion');
const atSummary=()=>!state.finished&&state.si===cases[state.ci].steps.length-1;
const {finish}=require('./coverage');
const store=require('./store'),{snapshot,summary}=require('./stats');
let state=blank(),archive=[],queue=Promise.resolve();
function sessions(){return [snapshot(state),...archive];}
async function init(){
 const saved=await store.load();
 if(saved){
  state=saved.active||saved;
  archive=saved.archive||[];
  if(!state.layout){
   for(const i of [0,1]){
    const a=i+':1',b=i+':2',one=state.records[a],two=state.records[b];
    delete state.records[a];delete state.records[b];
    if(one)state.records[b]=one;
    if(two)state.records[a]=two;
   }
   if(state.ci<2&&[1,2].includes(state.si))state.si=3-state.si;
   state.layout=2;state.phase=0;
  }
  if(state.layout===2){
   for(const [id,r] of Object.entries(state.records)){
    const [ci,si]=id.split(':').map(Number),s=cases[ci].steps[si];
    if(!s.prompts)continue;
    r.legacy=true;
    r.blocks=r.blocks.filter(i=>!s.blocks[i]?.stage);
    r.requested=(r.requested||r.blocks).filter(i=>!s.blocks[i]?.stage);
   }
   state.layout=3;
  }
  if(!cases[state.ci]?.steps[state.si]||!state.records)throw Error('Invalid state');
  if(cases[state.ci].steps[state.si].prompts?.length===1)state.phase=0;
  for(const t of state.participants||[])voters.set(t,t);
 }
}
let revision=0;
const newToken=()=>crypto.randomBytes(24).toString('hex');
const id=()=>state.ci+':'+state.si;
const step=()=>cases[state.ci].steps[state.si];
const record=()=>state.records[id()]??={blocks:[],answer:false,attempts:[]};
const attempt=()=>record().attempts.at(-1);
const totals=a=>{const counts=step().options.map(()=>0);for(const vote of Object.values(a.votes))counts[vote]++;return {counts,total:counts.reduce((x,y)=>x+y,0),number:a.number,open:a.open};};
async function persist(){
 state.start??=new Date().toISOString();
 state.participants=[...voters.keys()];
 try{await store.save({active:state,archive});}
 catch(e){console.error('Storage error',e.code||e.message);throw Error('Не вдалося зберегти дані. Повторіть дію.');}
}
function getView(admin,token){
 const current=step(),r=record(),a=attempt();
 const out={rev:revision,ci:state.ci,si:state.si,caseCount:cases.length,stepCount:cases[state.ci].steps.length,finished:state.finished,joined:voters.has(token),audience:voters.size,step:{type:current.type,title:current.title,body:current.body,options:current.options,blocks:(current.blocks||[]).filter((_,i)=>(current.type==='story'&&!current.blocks[i].hidden)||current.blocks[i].always||r.blocks.includes(i))},vote:a?{number:a.number,open:a.open,selected:a.votes[voters.get(token)],total:Object.keys(a.votes).length,...((admin||!a.open)?{counts:totals(a).counts}:{} )}:null,history:r.attempts.filter(a=>!a.open||admin).map(totals),answer:r.answer?{key:current.key,notes:current.notes}:null};
 if(admin){out.admin=true;out.notes=current.notes;out.key=current.key;out.blocks=(current.blocks||[]).map((b,i)=>({stage:b.stage,title:b.title,always:!!b.always||(current.type==='story'&&!b.hidden),shown:(current.type==='story'&&!b.hidden)||!!b.always||r.blocks.includes(i)}));out.menu=cases.map(c=>({n:c.n,steps:c.steps.map(x=>({title:x.title,type:x.type}))}));out.report=Object.entries(state.records).filter(([k,r])=>r.attempts.length).map(([k,r])=>{let [ci,si]=k.split(':').map(Number);let opts=cases[ci].steps[si].options;return{case:ci+1,question:cases[ci].steps[si].title,options:opts,attempts:r.attempts.map(a=>({number:a.number,counts:opts.map((_,i)=>Object.values(a.votes).filter(x=>x===i).length)}))};});}
 if(current.prompts){
  out.step.compact=true;
  const visible=r.blocks.includes(r.focus)?r.focus:r.blocks.at(-1);
  out.step.focus=current.blocks[visible]?.stage?'exam':current.blocks[visible]?.title;
  out.step.focusVersion=r.focusVersion||0;
  out.step.blocks.sort((x,y)=>(x.stage||'Z').localeCompare(y.stage||'Z'));
  if(out.step.blocks.some(b=>b.title==='Глікемія'))out.step.blocks=out.step.blocks.map(b=>b.title==='Біохімія крові'?{...b,rows:b.rows.filter(r=>!r[0].startsWith('Глюкоза'))}:b);
  if(admin)out.requestOrder=r.sequence||[];
  out.step.title=current.prompts[state.phase];
  if(admin){out.phase=state.phase;out.prompts=current.prompts;}
 }
 if(atSummary()){
  if(admin)out.variants=variants[state.ci].map(x=>x[0]);
  if(state.panel==='review')out.panel=review(state);
  else if(Number.isInteger(state.panel)&&variants[state.ci][state.panel]){
   const [condition,prompt]=variants[state.ci][state.panel];
   out.panel={kind:'variant',index:state.panel,condition,prompt};
  }
 }
 return out;
}
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}
async function read(req){let b='';for await(const chunk of req){b+=chunk;if(b.length>16000)throw Error('Завеликий запит');}return JSON.parse(b||'{}');}
function same(a,b){const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return x.length===y.length&&crypto.timingSafeEqual(x,y);}
function close(){const a=attempt();if(a)a.open=false;}
function navigate(ci,si){if(!cases[ci]?.steps[si])throw Error('Невірний екран');if(ci!==state.ci||si!==state.si)finish(state);close();delete state.panel;state.phase=0;state.ci=ci;state.si=si;state.finished=false;}
async function handle(req,res,body){
 const url=new URL(req.url,'http://localhost'), token=(req.headers.authorization||'').replace(/^Bearer /,'');
 const admin=adminTokens.has(token);
 try{
 if(['/api/stats','/api/excel'].includes(url.pathname)){
  if(!admin)return json(res,403,{error:'Потрібні права інструктора'});
  const all=sessions(),i=url.searchParams.get('i')||'0';
  const list=i==='all'?all.filter(s=>s.audience||s.questions.length||s.coverage?.length):[all[Number(i)]];
  if(list.includes(undefined))return json(res,400,{error:'Оберіть заняття'});
  if(url.pathname==='/api/excel'){
   const data=await require('./excel')(list);
   res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Cache-Control':'no-store'});
   return res.end(data);
  }
  return json(res,200,{mode:store.mode,menu:all.map(s=>s.start),list,...summary(list)});
 }
 if(url.pathname==='/api/state'&&req.method==='GET')return json(res,200,getView(admin,token));
 if(url.pathname==='/api/login'&&req.method==='POST'){const b=body;if(!same(b.key,secret))return json(res,403,{error:'Невірний ключ'});const tok=newToken();adminTokens.add(tok);return json(res,200,{token:tok});}
 if(url.pathname==='/api/join'&&req.method==='POST'){if(voters.has(token))return json(res,200,{token});if(voters.size>=500)return json(res,429,{error:'Досягнуто ліміт 500 учасників'});const tok=newToken();voters.set(tok,tok);revision++;await persist();return json(res,200,{token:tok});}
 if(url.pathname==='/api/vote'&&req.method==='POST'){
  if(!voters.has(token))return json(res,403,{error:'Спочатку приєднайтеся'});const b=body,a=attempt();
  if(!a?.open||step().type!=='vote'||b.ci!==state.ci||b.si!==state.si||b.number!==a.number)return json(res,409,{error:'Голосування завершене або змінилося'});
  if(!Number.isInteger(b.choice)||b.choice<0||b.choice>=step().options.length)return json(res,400,{error:'Невірний варіант'});
  if(Object.hasOwn(a.votes,voters.get(token)))return json(res,409,{error:'Голос уже прийнято'});
  a.votes[voters.get(token)]=b.choice;revision++;await persist();return json(res,200,{ok:true});
 }
 if(url.pathname==='/api/control'&&req.method==='POST'){
  if(!admin)return json(res,403,{error:'Потрібні права інструктора'});const b=body,r=record(),a=attempt();switch(b.action){
   case 'review':case 'variant':case 'summary':
    if(!atSummary()||b.ci!==state.ci)throw Error('Перейдіть до підсумку відповідного кейсу.');
    if(b.action==='variant'&&(!Number.isInteger(b.index)||!variants[state.ci][b.index]))throw Error('Невідома умова');
    state.panel=b.action==='variant'?b.index:b.action==='review'?'review':null;
    break;
   case 'goto':navigate(b.ci,b.si);break;
   case 'phase':
    if(!step().prompts?.[b.index]||!Number.isInteger(b.index)||b.ci!==state.ci||b.si!==state.si)throw Error('Невірне запитання');
    state.phase=b.index;r.answer=false;break;
   case 'next':if(step().prompts?.[state.phase+1]){state.phase++;r.answer=false;break;}if(state.si+1<cases[state.ci].steps.length)navigate(state.ci,state.si+1);else if(state.ci+1<cases.length)navigate(state.ci+1,0);else{finish(state);close();delete state.panel;state.finished=true;}break;
   case 'prev':if(state.phase>0){state.phase--;r.answer=false;}else if(state.finished)state.finished=false;else if(state.si>0){navigate(state.ci,state.si-1);state.phase=(step().prompts?.length||1)-1;}else if(state.ci>0)navigate(state.ci-1,cases[state.ci-1].steps.length-1);break;
   case 'focus':{
    if(!step().prompts||b.ci!==state.ci||b.si!==state.si||!r.blocks.includes(b.index))throw Error('Результат недоступний');
    r.focus=b.index;r.focusVersion=(r.focusVersion||0)+1;break;
   }
   case 'fullExam':{
    if(!step().prompts||b.ci!==state.ci||b.si!==state.si)throw Error('Оберіть епізод огляду');
    r.requested??=[...r.blocks];r.sequence??=[];
    const added=[];
    step().blocks.forEach((block,i)=>{
     if(!block.stage)return;
     if(!r.blocks.includes(i))r.blocks.push(i);
     if(!r.requested.includes(i)){r.requested.push(i);added.push(block.stage);}
    });
    r.focus=step().blocks.findIndex(x=>x.stage);r.focusVersion=(r.focusVersion||0)+1;
    if(added.length)r.sequence.push(added.join(''));
    break;
   }
   case 'reveal':if(!Number.isInteger(b.index)||!step().blocks?.[b.index])throw Error('Невірний результат');r.requested??=[...r.blocks];
    r.focus=b.index;r.focusVersion=(r.focusVersion||0)+1;
    if(!r.blocks.includes(b.index))r.blocks.push(b.index);
    if(!r.requested.includes(b.index)){
     r.requested.push(b.index);
     const stage=step().blocks[b.index].stage;
     if(stage)(r.sequence??=[]).push(stage);
    }break;
   case 'hide':r.requested??=[...r.blocks];r.blocks=r.blocks.filter(i=>i!==b.index);break;
   case 'open':if(step().type!=='vote'||a?.open||a)throw Error('Використайте повторне голосування');r.answer=false;r.attempts.push({number:1,open:true,votes:{}});break;
   case 'close':if(!a?.open)throw Error('Голосування не відкрите');close();break;
   case 'revote':if(step().type!=='vote'||!a||a.open)throw Error('Спочатку завершіть голосування');r.answer=false;r.attempts.push({number:a.number+1,open:true,votes:{}});break;
   case 'answer':if(a?.open)throw Error('Спочатку завершіть голосування');r.answer=!r.answer;break;
   case 'reset':if(b.confirm!==true)throw Error('Потрібне підтвердження');close();
   finish(state);if(voters.size||Object.values(state.records).some(r=>r.completed||r.attempts.length))archive=[snapshot(state,new Date().toISOString()),...archive];
   voters.clear();state=blank();break;
   default:throw Error('Невідома дія');
  }revision++;await persist();return json(res,200,getView(true,token));
 }
 if(req.method!=='GET')return json(res,405,{error:'Метод не підтримується'});
 const assets={'/':'index.html','/instructor':'index.html','/projector':'index.html','/student':'index.html','/style.css':'style.css','/app.js':'app.js'};
 const name=assets[url.pathname];if(!name)return json(res,404,{error:'Не знайдено'});
 const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'};
 res.writeHead(200,{'Content-Type':types[path.extname(name)],'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"});fs.createReadStream(path.join(root,name)).pipe(res);
 }catch(e){throw e;}
}
const server=http.createServer(async(req,res)=>{
 let body;
 try{if(req.method==='POST')body=await read(req);}catch{return json(res,400,{error:'Некоректні дані'});}
 queue=queue.then(async()=>{
  const write=req.method==='POST';
  const old=write&&[structuredClone(state),archive,new Map(voters),revision];
  try{await handle(req,res,body);}
  catch(e){
   if(write){[state,archive,,revision]=old;voters.clear();for(const t of old[2].keys())voters.set(t,t);}
   if(!res.headersSent)json(res,400,{error:e.message});
  }
 });
});
init().then(()=>server.listen(Number(process.env.PORT)||3000,'0.0.0.0',()=>{console.log('ABX: MISSION POSSIBLE · порт '+server.address().port);if(!process.env.ADMIN_KEY)console.log('Ключ інструктора: '+secret);console.log('Кабінет: /instructor · Проєктор: /projector · Курсанти: /student');})).catch(e=>{console.error('Помилка запуску сховища',e.code||'');process.exit(1);});
