const assert=require('node:assert/strict'),{spawn}=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const cases=require('./cases');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'abx-test-'));
const port=32197,base='http://127.0.0.1:'+port;
let p;
function launch(){p=spawn(process.execPath,['server.js'],{env:{...process.env,DATABASE_URL:process.env.ABX_TEST_DB||"",PORT:String(port),ADMIN_KEY:'test-secret',STATE_FILE:path.join(dir,'s.json')},stdio:'ignore'});}
async function api(route,body,token){const r=await fetch(base+'/api/'+route,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(token||'')},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,data:await r.json()};}
async function ready(){for(let i=0;i<70;i++){try{await api('state');return;}catch{await new Promise(r=>setTimeout(r,60));}}throw Error('server did not start');}
async function stop(){if(p){await new Promise(r=>{p.once('exit',r);p.kill();});p=null;}}
let count=0;
function check(label,fn){fn();count++;console.log('PASS '+label);}
(async()=>{try{
 launch();await ready();
 check('6 cases / 106 screens / answer integrity',()=>{assert.equal(cases.length,6);assert.equal(cases.reduce((n,c)=>n+c.steps.length,0),106);for(const c of cases)for(const s of c.steps)if(s.type==='vote'){assert.ok(s.options.length>=2);assert.ok(s.key===null||(s.key>=0&&s.key<s.options.length));}});
 let r=await api('control',{action:'next'});check('unauthorized controls blocked',()=>assert.equal(r.status,403));
 r=await api('login',{key:'wrong'});check('invalid login blocked',()=>assert.equal(r.status,403));
 let admin=(await api('login',{key:'test-secret'})).data.token;
 const c=async b=>{const r=await api('control',b,admin);assert.equal(r.status,200,JSON.stringify(r.data));return r.data;};
 let students=await Promise.all(Array.from({length:20},()=>api('join',{}).then(x=>x.data.token)));
 check('20 anonymous participants',()=>assert.equal(new Set(students).size,20));
 let s=await c({action:'goto',ci:0,si:1});let pub=(await api('state')).data;
 check('hidden investigations, notes and case menu private',()=>{assert.equal(pub.step.blocks.length,0);assert.ok(!Object.hasOwn(pub,'notes'));assert.ok(!Object.hasOwn(pub,'menu'));assert.ok(s.blocks.length>0);});
 await c({action:'reveal',index:1});pub=(await api('state')).data;check('selective reveal synchronized',()=>assert.equal(pub.step.blocks.length,1));
 await c({action:'reveal',index:0});await c({action:'hide',index:0});await c({action:'reveal',index:1});
 const coverage=async()=> (await api('stats',undefined,admin)).data.coverage;
 let g=await coverage();check('ongoing step excluded',()=>assert.equal(g.items.length,0));
 await c({action:'goto',ci:0,si:7});
 g=await coverage();check('hidden exam counts once and skipped steps excluded',()=>assert.deepEqual(g.total,{exam:5,examYes:1,test:10,testYes:1}));pub=(await api('state')).data;check('antibiogram visible on interpretation question, answer remains private',()=>{assert.equal(pub.step.blocks.length,1);assert.equal(pub.step.blocks[0].kind,'ast');assert.equal(pub.answer,null);});
 await c({action:'goto',ci:2,si:12});pub=(await api('state')).data;check('late physical exam hidden until instructor reveal',()=>{assert.ok(!pub.step.blocks.some(b=>b.title==='Огляд пацієнта'));});await c({action:'reveal',index:0});pub=(await api('state')).data;check('late exam reveal works',()=>assert.ok(pub.step.blocks.some(b=>b.title==='Огляд пацієнта')));
 await c({action:'goto',ci:5,si:7});pub=(await api('state')).data;check('classic VRE antibiogram captions and MIC values',()=>{const r=pub.step.blocks.find(x=>x.kind==='ast').rows;assert.deepEqual(r.find(x=>x[0]==='Даптоміцин'),['Даптоміцин','IE','2']);assert.deepEqual(r.find(x=>x[0]==='Тигециклін'),['Тигециклін','S','0,125']);assert.deepEqual(r.find(x=>x[0]==='Гентаміцин (HLAR)'),['Гентаміцин (HLAR)','R','—']);});
 check('all antibiograms omit unreported drugs',()=>{for(const c of cases)for(const s of c.steps)for(const b of s.blocks||[])if(b.kind==='ast')assert.ok(b.rows.every(x=>x[1]!=='Не наведено'));});
 check('case 1 eGFR and hidden meropenem dose',()=>{const c=cases[0];assert.deepEqual([1,6,14].map(i=>c.steps[i].blocks.find(b=>b.title==='Біохімія крові').rows.find(r=>r[0].startsWith('рШКФ'))[1]),[29,25,63]);assert.ok(c.steps[6].blocks.find(b=>b.title==='Лист призначень').rows.some(r=>r[1]==='1 г кожні 12 годин'));});
 check('first case documented infusion change, no amikacin prescription, discussion vote',()=>{const s=cases[0].steps;assert.match(s[10].body,/пролонговані інфузії/);assert.match(s[10].body,/Амікацин не призначали/);assert.equal(s[12].type,'vote');assert.equal(s[12].key,null);});
 check('clinical outcome separate from learning summary',()=>{assert.equal(cases[0].steps.at(-2).title,'Результат лікування');assert.ok(!cases[0].steps.at(-1).body.includes('виписано'));});
 await c({action:'goto',ci:0,si:2});await c({action:'open'});
 let v=await Promise.all(students.map((t,i)=>api('vote',{ci:0,si:2,number:1,choice:i%3},t)));
 check('20 votes accepted',()=>assert.ok(v.every(x=>x.status===200)));
 r=await api('vote',{ci:0,si:2,number:1,choice:1},students[0]);check('duplicate refused',()=>assert.equal(r.status,409));
 pub=(await api('state',undefined,students[0])).data;check('public results and key hidden until close',()=>{assert.equal(pub.vote.selected,0);assert.equal(pub.vote.counts,undefined);assert.equal(pub.answer,null);});
 s=await c({action:'close'});pub=(await api('state')).data;check('aggregate 7/7/6',()=>assert.deepEqual(pub.vote.counts,[7,7,6]));
 await c({action:'answer'});pub=(await api('state')).data;check('answer separately revealed',()=>assert.equal(pub.answer.key,1));
 await c({action:'revote'});r=await api('vote',{ci:0,si:2,number:1,choice:1},students[0]);check('stale attempt blocked',()=>assert.equal(r.status,409));
 await Promise.all(students.map(t=>api('vote',{ci:0,si:2,number:2,choice:1},t)));
 s=await c({action:'close'});check('revote preserved both attempts',()=>{assert.deepEqual(s.history[0].counts,[7,7,6]);assert.deepEqual(s.history[1].counts,[0,20,0]);});
 await c({action:'prev'});pub=(await api('state')).data;check('reveal retained on return',()=>assert.equal(pub.step.blocks.length,1));
 await c({action:'next'});s=(await api('state',undefined,admin)).data;check('back retains results',()=>assert.equal(s.history.length,2));
 await stop();launch();await ready();pub=(await api('state',undefined,students[0])).data;
 check('restart restores session and voter identity',()=>{assert.equal(pub.history.length,2);assert.equal(pub.joined,true);assert.equal(pub.vote.selected,1);});
 admin=(await api('login',{key:'test-secret'})).data.token;
 const before=(await api('stats',undefined,admin)).data;
 assert.equal((await api('control',{action:'review',ci:0},admin)).status,400);
 for(let ci=0;ci<6;ci++){
  s=await c({action:'goto',ci,si:cases[ci].steps.length-1});
  const hidden=(await api('state')).data;
  assert(!hidden.panel&&!hidden.variants);
  const choices=s.variants;
  await c({action:'review',ci});
  const view=(await api('state')).data.panel;
  assert.equal(view.kind,'review');
  if(ci===0){assert.equal(view.missing.length,13);assert.equal(view.results.a,20);assert.equal(view.results.b,7);}
  if(ci===1)assert.equal(view.coverage.test,0);
  for(let index=0;index<choices.length;index++){
   await c({action:'variant',ci,index});
   const student=(await api('state',undefined,students[0])).data;
   assert.equal(student.panel.condition,choices[index]);assert(!student.variants);
  }
  await c({action:'summary',ci});assert(!(await api('state')).data.panel);
  check('discussion '+(ci+1),()=>assert(choices.length>=2));
 }
 const after=(await api('stats',undefined,admin)).data;
 check('statistics unchanged',()=>assert.deepEqual(after,before));
 await c({action:'variant',ci:5,index:0});
 s=await c({action:'next'});assert(!s.panel);check('mission completion',()=>assert.equal(s.finished,true));
 s=await c({action:'reset',confirm:true});check('new group',()=>{assert.equal(s.ci,0);assert.equal(s.si,0);assert.equal(s.audience,0);assert.equal(s.report.length,0);});
 await stop();launch();await ready();
 admin=(await api('login',{key:'test-secret'})).data.token;
 const stats=(await api('stats?i=all',undefined,admin)).data;
 check('archive, first and last, anonymous',()=>{
 assert.equal(stats.list[0].audience,20);assert.equal(stats.total.bn,20);assert.equal(stats.total.b,7);assert.equal(stats.total.a,20);
 assert(!JSON.stringify(stats).includes(students[0]));});
 for(const name of ['stats','excel'])assert.equal((await api(name,undefined,students[0])).status,403);
 check('private reports',()=>{});
 check('coverage restored from archive',()=>{assert.equal(stats.coverage.total.examYes,2);assert.equal(stats.coverage.total.test,10);assert.equal(stats.coverage.total.testYes,1);});
 const {capture,coverage:aggregate}=require('./coverage');
 const records={};cases.forEach((c,i)=>c.steps.forEach((s,j)=>{if(s.blocks)records[i+':'+j]={completed:true,requested:[]};}));
 const all=aggregate([{coverage:capture({records})}]);
 check('six cases, no automatic data or prescriptions',()=>{assert.equal(Object.keys(all.byCase).length,6);assert.ok(!all.items.some(x=>['Лист призначень','Показники'].includes(x.title)));assert.equal(all.total.testYes,0);});
 check('old archive has no coverage data',()=>assert.equal(aggregate([{}]).items.length,0));
 const file=await fetch(base+'/api/excel?i=all',{headers:{Authorization:'Bearer '+admin}});
 const book=new (require('exceljs').Workbook)();await book.xlsx.load(await file.arrayBuffer());
 check('xlsx coverage',()=>assert.equal(book.worksheets[3].getCell('H2').value,90));
 check('xlsx results',()=>{assert.equal(book.worksheets.length,6);assert.equal(book.worksheets[0].getCell('H2').value,65);});
 for(const p of ['/','/student','/instructor','/projector','/app.js','/style.css'])assert.equal((await fetch(base+p)).status,200);
 check('all public pages and assets served',()=>{});
 r=await fetch(base+'/cases.js');check('case dataset not exposed directly',()=>assert.equal(r.status,404));
 await c({action:'goto',ci:0,si:4});
 const firstDay=(await api('state')).data.step;
 check('immediate therapy and 24h results',()=>{assert.match(firstDay.body,/Одразу після госпіталізації/);assert.equal(firstDay.blocks[0].rows.length,3);});
 await c({action:'next'});
 const decline=(await api('state')).data.step;
 check('no automatic day 3 findings',()=>{assert.equal(decline.title,'Доба 3');assert.equal(decline.blocks.length,0);});
 const available=await c({action:'next'});
 const index=available.blocks.findIndex(b=>b.stage==='B');
 assert.equal((await api('state')).data.step.blocks.length,0);
 await c({action:'reveal',index});
 const shown=(await api('state')).data.step.blocks;check('day 3 clinical findings on request',()=>assert.deepEqual(cases[0].steps[6].blocks[index].rows,shown[0].rows));
 for(let ci=0;ci<6;ci++){
  await c({action:'goto',ci,si:0});
  const intro=(await api('state')).data;
  assert.equal(intro.step.blocks.length,0);
  const start=await c({action:'next'});
  assert.equal(start.phase,0);
  assert(start.blocks.some(b=>b.stage==='B'));
  await c({action:'reveal',index:0});
  for(const phase of [1,2]){
   const screen=await c({action:'next'});
   assert.equal(screen.phase,phase);
   const view=(await api('state')).data;
   assert.equal(view.step.blocks.length,1);assert(!view.prompts&&!view.step.options);
  }
  await c({action:'next'});
  const back=await c({action:'prev'});
  check('case '+(ci+1)+' shares requests across questions',()=>{assert.equal(back.phase,2);assert.equal(back.step.blocks.length,1);});
 }
 await c({action:'reset',confirm:true});
 for(const [ci,cs] of cases.entries())for(const [si,ep] of cs.steps.entries()){
  if(!ep.prompts)continue;
  const start=await c({action:'goto',ci,si});
  const stages=start.blocks.filter(b=>b.stage);
  assert.equal(stages.map(b=>b.stage).join(''),'ABCDE');
  assert.equal(start.step.blocks.length,0);
  const index=start.blocks.findIndex(b=>b.stage==='B');
  await c({action:'reveal',index});await c({action:'hide',index});await c({action:'reveal',index});
  await c({action:'reveal',index:0});
  const full=await c({action:'fullExam',ci,si});
  assert.deepEqual(full.requestOrder,['B','A','CDE']);
  const v=(await api('state')).data;
  assert.equal(v.step.blocks.map(b=>b.stage).join(''),'ABCDE');
  assert(v.step.blocks.every(b=>b.stage&&b.rows.length));
  assert(!v.requestOrder);
  assert(!JSON.stringify(v.step.blocks).match(/Глюкоза|катетеризації периферичної|Встановлено 10 діб/));
  const sugar=start.blocks.findIndex(b=>b.title==='Глікемія');
  if(sugar>=0){
   await c({action:'reveal',index:sugar});
   const bio=await c({action:'reveal',index:start.blocks.findIndex(b=>b.title==='Біохімія крові')});
   assert.equal(bio.step.blocks.flatMap(b=>b.rows).filter(x=>x[0].startsWith('Глюкоза')).length,1);
  }
  check('ABCDE '+(ci+1)+'/'+si,()=>assert.equal(full.step.blocks.length,5));
 }
 await c({action:'goto',ci:5,si:cases[5].steps.length-1});
 const completed=await coverage();
 check('65 unique stage requests',()=>{assert.equal(completed.episodes.length,13);assert(completed.episodes.every(e=>e.yes===5&&e.order==='B → A → CDE'))});
 const reviewPanel=await c({action:'review',ci:5});
 check('review and personal data protection',()=>{assert.equal(reviewPanel.panel.episodes[0].yes,5);});
 await c({action:'reset',confirm:true});
 let repeats=0;
 for(const [ci,cs] of cases.entries())for(const [si,ep] of cs.steps.entries()){
  if(!ep.prompts||si===1)continue;
  repeats++;
  const start=await c({action:'goto',ci,si});
  const screen=(await api('state')).data.step;
  assert.equal(screen.title,'Які ваші подальші дії?');
  assert(!screen.body&&!screen.options&&!screen.blocks.length);
  assert.equal(start.prompts.length,1);
  const index=start.blocks.findIndex(x=>x.title==='Лист призначень');
  assert(index>=0);
  await c({action:'reveal',index});
  const next=await c({action:'next'});
  assert.equal(next.si,si+1);
  const back=await c({action:'prev'});
  check('single prompt '+ci+'-'+si,()=>{assert.equal(back.phase,0);assert.equal(back.step.blocks[0].title,'Лист призначень');});
 }
 assert.equal(repeats,7);
 console.log(count+' checks passed');
 }finally{await stop();fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
