'use strict';
const app=document.querySelector('#app'),status=document.querySelector('#status'),mode=location.pathname.slice(1)||'home';
document.body.classList.add(mode);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const storageKey='abx-mission-'+mode;
let token=localStorage.getItem(storageKey)||'',state=null,last='',busy=false,timer;
const msg=x=>{document.querySelector('#toast').textContent=x;clearTimeout(timer);timer=setTimeout(()=>document.querySelector('#toast').textContent='',4500)};
async function api(path,body){const r=await fetch('/api/'+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},...(body===undefined?{}:{body:JSON.stringify(body)})});const d=await r.json();if(!r.ok)throw Error(d.error||'Помилка');return d;}
const setToken=t=>{token=t;localStorage.setItem(storageKey,t);last='';};
const button=(label,action,cls='',disabled=false)=>'<button class="'+cls+'" data-action="'+action+'" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>';
const pct=(x,n)=>n?Math.round(x/n*100):0;
function block(b){
 const ast=b.kind==='ast';
 return '<section class="block'+(ast?' ast-table':'')+'"><h3>'+esc(b.title)+'</h3><table>'+(ast?'<thead><tr><th>Антибіотик</th><th>S / I / R</th><th>МІК, мг/л</th></tr></thead>':'')+'<tbody>'+b.rows.map(([k,v,mic])=>'<tr><td>'+esc(k)+'</td><td>'+ (ast&&/^[SRI]\*?$/.test(v)?'<span class="ast-'+esc(v[0])+'">'+esc(v)+'</span>':esc(v))+'</td>'+(ast?'<td>'+esc(mic??'—')+'</td>':'')+'</tr>').join('')+'</tbody></table>'+(b.note?'<p class="hint">'+esc(b.note)+'</p>':'')+'</section>';
}
function options(s){
 const v=s.vote,counts=v?.counts,ans=s.answer;
 return '<div class="options">'+s.step.options.map((o,i)=>{
 const isSelected=v?.selected===i,correct=ans?.key===i,enabled=mode==='student'&&s.joined&&v?.open&&v.selected===undefined;
 const cls='option'+(isSelected?' selected':'')+(correct?' correct':'');
 const bar=counts?'<span class="bar" style="width:'+pct(counts[i],v.total)+'%"></span>':'';
 const rs=counts?'<span class="result">'+pct(counts[i],v.total)+'% · '+counts[i]+'</span>':'';
 return '<'+(enabled?'button':'div')+' class="'+cls+'" '+(enabled?'data-choice="'+i+'"':'')+'>'+bar+'<div class="row"><span class="letter">'+String.fromCharCode(65+i)+'</span><span class="optext">'+esc(o)+'</span>'+rs+(correct?'<span class="pill">✓</span>':'')+(isSelected?'<span class="pill">Ваш голос</span>':'')+'</div></'+(enabled?'button':'div')+'>';
 }).join('')+'</div>';
}
function comparison(s){if(s.history.length<2)return '';return '<section class="attempts"><h3>Порівняння голосувань</h3><table><thead><tr><th>Варіант</th>'+s.history.map(a=>'<th>№ '+a.number+' · '+a.total+' голосів</th>').join('')+'</tr></thead><tbody>'+s.step.options.map((o,i)=>'<tr><td>'+esc(o)+'</td>'+s.history.map(a=>'<td>'+pct(a.counts[i],a.total)+'%</td>').join('')+'</tr>').join('')+'</tbody></table></section>';}
function clinicalBody(s){
 if(!s.step.body)return '';
 if(s.si!==0)return '<p class="lead">'+esc(s.step.body)+'</p>';
 const [patient,...lines]=s.step.body.split('\n');
 return '<div class="history"><strong>'+esc(patient)+'</strong>'+lines.map(line=>{
 const i=line.indexOf(': ');
 return i<0?'<p>'+esc(line)+'</p>':'<p><strong>'+esc(line.slice(0,i+1))+'</strong> '+esc(line.slice(i+2))+'</p>';
 }).join('')+'</div>';
}
let tool='Огляд',toolPage='',clientResult='',resultPage='';
function screen(s){
 if(s.panel)return discussionView(s);
 if(s.finished)return '<div class="card complete"><strong>MISSION COMPLETE</strong><p class="lead">Дякуємо за участь!</p></div>';
 const q=s.step.type==='vote',v=s.vote;
 return '<article class="card"><div class="eyebrow"><span>Кейс '+(s.ci+1)+' / '+s.caseCount+'</span>'+(q&&v?'<span class="pill">'+(v.open?'Голосування відкрите':'Голосування завершене')+'</span>':'')+'</div><div class="progress"><span style="width:'+Math.round((s.si+1)/s.stepCount*100)+'%"></span></div><h1>'+esc(s.step.title)+'</h1>'+clinicalBody(s)+
 (q?options(s)+'<p class="hint">'+(v?(v.open?(mode==='student'?(v.selected===undefined?'Оберіть один варіант відповіді.':'Ваш голос враховано. Очікуйте.'):'Отримано голосів: '+v.total):'Голосів: '+v.total):'Очікуйте відкриття голосування.')+'</p>'+comparison(s):'')+
 (s.step.compact?compactData(s):s.step.blocks.length?'<div class="blocks">'+s.step.blocks.map(block).join('')+'</div>':'')+
 (s.answer?'<div class="note" style="margin-top:20px"><h3>Обговорення</h3>'+esc(s.answer.notes||'')+'</div>':'')+'</article>';
}
function rail(s){
 const v=s.vote,question=s.step.type==='vote';
 return '<aside class="rail stack"><section class="panel"><h2>Керування</h2><div class="row nav">'+button('← Назад','prev')+button('Далі →','next','primary',s.finished)+'</div><label class="hint" for="case-menu">Кейс</label><select class="menu" id="case-menu">'+s.menu.map((c,i)=>'<option value="'+i+'" '+(s.ci===i?'selected':'')+'>Кейс '+c.n+'</option>').join('')+'</select><label class="hint" for="step-menu">Екран '+(s.si+1)+' / '+s.stepCount+'</label><select class="menu" id="step-menu">'+s.menu[s.ci].steps.map((x,i)=>'<option value="'+i+'" '+(s.si===i?'selected':'')+'>'+(i+1)+'. '+esc(x.title)+'</option>').join('')+'</select><div class="divider"></div><div class="row spread"><span class="hint">Приєдналося</span><strong>'+s.audience+'</strong></div><div class="row" style="margin-top:10px"><a target="_blank" rel="noopener" href="/projector">Проєктор ↗</a><a target="_blank" rel="noopener" href="/student">Курсанти ↗</a></div>'+button('Статистика','stats','primary')+button('Скопіювати посилання','copy')+'</section>'+
 examControls(s)+
 (s.prompts?'<section class="panel stack"><h2>Клінічне обговорення</h2>'+s.prompts.map((_,i)=>button(['Тактика','Диференційна діагностика','Обстеження'][i],'phase:'+i,i===s.phase?'primary':'')).join('')+'</section>':'')+
 discussionControls(s)+
 (question?'<section class="panel"><h2>Голосування</h2><div class="stack">'+(!v?button('Відкрити голосування','open','primary'):v.open?button('Закрити й показати результати','close','primary'):button('Повторне голосування','revote','primary'))+'<span class="hint">'+(v?'Спроба '+v.number+' · '+v.total+' голосів':'Голосування ще не відкрито')+'</span></div></section>':'')+
 (s.blocks.some(b=>!b.always)?'<section class="panel"><h2>Результати обстежень</h2><div class="stack">'+s.blocks.map((b,i)=>b.always||b.stage?'':button((b.shown?'Приховати: ':'Відкрити: ')+b.title,(b.shown?'hide:':'reveal:')+i,b.shown?'':'primary')).join('')+'</div></section>':'')+
 '<section class="panel"><h2>Нотатки інструктора</h2><p class="hint">Не показуються курсантам без вашої дії.</p><div class="note">'+esc(s.notes||'')+'</div>'+(question&&Number.isInteger(s.key)?'<p style="margin-top:12px"><strong>Ключ:</strong> '+esc(s.step.options[s.key])+'</p>':question?'<p class="hint" style="margin-top:12px">Дискусійне запитання, без єдиного ключа.</p>':'')+'<div style="margin-top:10px">'+button(s.answer?'Приховати обговорення':'Показати обговорення','answer','',!!v?.open)+'</div></section><section class="panel"><h2>Сесія</h2><div class="stack">'+button('Експорт голосувань (CSV)','export')+button('Почати нову сесію','reset','danger')+'</div></section></aside>';
}
function render(s){
 if(mode==='instructor'&&!s.admin){app.innerHTML='<section class="card login"><h1>Кабінет інструктора</h1><p class="hint">Введіть ключ із налаштувань серверу.</p><form id="login"><input type="password" name="key" required placeholder="Ключ інструктора" autocomplete="current-password"><button class="primary">Увійти</button></form></section>';return;}
 if(mode==='student'&&!s.joined){app.innerHTML='<section class="card login"><h1>ABX: MISSION POSSIBLE</h1><p class="lead">Приєднайтесь до спільної клінічної дискусії та голосуйте зі свого пристрою.</p>'+button('Приєднатися','join','primary')+'</section>';return;}
 const navOpen=app.querySelector('.miniNav details')?.open;const prevScroll=app.querySelector('.toolsBody')?.scrollTop||0;
 app.innerHTML=mode==='instructor'?'<div class="grid">'+screen(s)+rail(s)+'</div>':screen(s);
 if(s.admin){tidyRail(s,prevScroll);if(navOpen)app.querySelector('.miniNav details').open=true;}

}
async function poll(){if(busy)return;try{const s=await api('state');state=s;status.textContent='На зв’язку'+(mode==='projector'?' · Проєктор':mode==='instructor'?' · Інструктор':'');status.className='status online';const sig=JSON.stringify(s);if(sig!==last){if(mode==='instructor'&&!s.admin&&document.querySelector('#login input:focus'))return;last=sig;render(s);}}catch(e){status.textContent='З’єднання втрачено · повторна спроба';status.className='status';}}
async function act(b){busy=true;try{state=await api('control',b);last=JSON.stringify(state);render(state);}catch(e){msg(e.message);}finally{busy=false;}}
document.addEventListener('submit',async e=>{if(e.target.id!=='login')return;e.preventDefault();busy=true;try{const d=await api('login',{key:new FormData(e.target).get('key')});setToken(d.token);msg('Вхід виконано');}catch(e){msg(e.message);}finally{busy=false;poll();}});
document.addEventListener('change',e=>{if(e.target.id==='phasePick'){act({action:'phase',index:Number(e.target.value),ci:state.ci,si:state.si});return;}if(e.target.id==='results'){chooseResult(e.target.value);return;}if(e.target.id==='case-menu')act({action:'goto',ci:Number(e.target.value),si:0});if(e.target.id==='step-menu')act({action:'goto',ci:state.ci,si:Number(e.target.value)});});
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b||b.disabled)return;
 if(b.dataset.choice!==undefined){busy=true;try{await api('vote',{ci:state.ci,si:state.si,number:state.vote.number,choice:Number(b.dataset.choice)});msg('Голос прийнято');}catch(e){msg(e.message);}finally{busy=false;poll();}return;}
 const a=b.dataset.action;if(!a)return;
 if(a.startsWith('tool:')){tool=a.slice(5);render(state);app.querySelector('.toolsBody').scrollTop=0;return;}
 if(a==='join'){busy=true;try{setToken((await api('join',{})).token);}catch(e){msg(e.message);}finally{busy=false;poll();}return;}
 if(a==='stats'){statistics().catch(e=>msg(e.message));return;}
 if(a==='copy'){const url=location.origin+'/student';try{await navigator.clipboard.writeText(url);msg('Посилання скопійовано');}catch{prompt('Посилання для курсантів',url);}return;}
 if(a==='export'){let rows=[['Кейс','Запитання','Спроба','Варіант','Голоси']];for(const q of state.report)for(const a of q.attempts)q.options.forEach((o,i)=>rows.push([q.case,q.question,a.number,o,a.counts[i]]));const csv='\uFEFF'+rows.map(r=>r.map(x=>'"'+String(x).replace(/"/g,'""')+'"').join(';')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const link=document.createElement('a');link.href=url;link.download='ABX_MISSION_votes.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return;}
 if(a==='reset'){if(confirm('Зберегти результати в архіві та почати нове заняття? Курсантам потрібно буде приєднатися знову.'))act({action:'reset',confirm:true});return;}
 const [action,index]=a.split(':');act({action,ci:state.ci,si:state.si,...(index!==undefined?{index:Number(index)}:{})});
});
if(mode==='home'){status.textContent='DAY 3';app.innerHTML='<section class="home"><span class="pill">ANTIBIOTICS MAKE IT EASY</span><h1>ABX: MISSION<br>POSSIBLE</h1><p class="lead">Клінічні рішення. Антибіотикограми. Спільне голосування.</p><div class="roles"><a class="role" href="/instructor"><strong>Інструктор</strong><small>Керування кейсами та голосуваннями.</small></a><a class="role" href="/projector"><strong>Проєктор</strong><small>Спільний екран аудиторії.</small></a><a class="role" href="/student"><strong>Курсант</strong><small>Приєднатися та голосувати.</small></a></div></section>';}else{poll();setInterval(poll,1200);}

const stamp=x=>x?new Date(x).toLocaleString('uk-UA',{timeZone:'Europe/Kyiv'}):'Без дати';
const rate=(x,n)=>n?(100*x/n).toLocaleString('uk-UA',{maximumFractionDigits:1})+'%':'—';
const delta=g=>g.an?((100*g.a/g.an-100*g.b/g.bn).toLocaleString('uk-UA',{maximumFractionDigits:1,signDisplay:'exceptZero'})+' в. п.'):'—';
async function statistics(i='0'){
 const d=await api('stats?i='+i);
 let box=document.querySelector('#stats');
 if(!box){
  box=document.createElement('dialog');box.id='stats';box.setAttribute('aria-label','Статистика');
  document.body.append(box);
 }
 const t=d.total;
 const metrics=[['Приєдналося',d.list.reduce((v,s)=>v+s.audience,0)],['Правильні з першої спроби',rate(t.right,t.n)],['До обговорення',rate(t.b,t.bn)],['Після обговорення',rate(t.a,t.an)],['Зміна',delta(t)]];
 box.innerHTML='<div class="row spread"><h2>Статистика</h2><button id="dismiss">Закрити</button></div>'+
 '<p class="hint">'+(d.mode==='PostgreSQL'?'Сховище PostgreSQL':'Локальний файл · на Render без постійного диска дані можуть зникнути. Збережіть звіт.')+'</p>'+
 '<div class="row"><select aria-label="Заняття" class="menu" id="period"><option value="all">Усі заняття</option>'+d.menu.map((date,k)=>'<option value="'+k+'">'+(k?'Архів · '+stamp(date):'Поточне заняття')+'</option>').join('')+'</select><button id="refresh">Оновити</button><button class="primary" id="xlsx">Завантажити Excel</button></div>'+
 '<div class="metrics">'+metrics.map(([label,v])=>'<div><strong>'+v+'</strong><span>'+label+'</span></div>').join('')+'</div>'+
 '<p class="hint">Рахуємо голоси в закритих опитуваннях із ключем. Для порівняння беремо першу й останню непорожні спроби одного запитання в межах заняття. Склад групи може змінюватися.</p>'+
 coveragePanel(d.coverage)+(t.n?'<h3>Найскладніші запитання</h3><div class="scroll"><table><thead><tr><th>Кейс · екран</th><th>Запитання</th><th>Правильні з першої спроби</th><th>До</th><th>Після</th><th>Зміна</th></tr></thead><tbody>'+d.rows.map(g=>'<tr><td>'+g.case+' · '+g.screen+'</td><td>'+esc(g.title)+'</td><td>'+rate(g.right,g.n)+' ('+g.right+'/'+g.n+')</td><td>'+rate(g.b,g.bn)+'</td><td>'+rate(g.a,g.an)+'</td><td>'+delta(g)+'</td></tr>').join('')+'</tbody></table></div>':'<p>Ще немає закритих голосувань із ключем та відповідями.</p>')+
 '<h3>Усі голосування</h3>'+d.list.map(s=>'<h4>'+(s.end?'Архів':'Поточне заняття')+' · '+stamp(s.start)+' · Приєдналося '+s.audience+'</h4>'+s.questions.map(q=>'<details><summary>'+q.case+'.'+q.screen+' · '+esc(q.title)+(q.key===null?' · Дискусія':'')+'</summary>'+q.attempts.map(a=>'<p>Спроба '+a.number+' · '+a.total+' голосів'+(a.open?' · Відкрите':'')+'</p>'+q.options.map((o,k)=>'<div class="result"><span>'+(k===q.key?'✓ ':'')+esc(o)+'</span><b>'+a.counts[k]+' · '+rate(a.counts[k],a.total)+'</b></div>').join('')).join('')+'</details>').join('')).join('')+'<p id="warning" role="alert"></p>';
 const select=box.querySelector('#period');select.value=i;
 const error=()=>box.querySelector('#warning').textContent='Не вдалося отримати звіт. Перевірте з’єднання та вхід у кабінет.';
 select.onchange=()=>statistics(select.value).catch(()=>{select.value=i;error()});
 box.querySelector('#refresh').onclick=()=>statistics(i).catch(error);
 box.querySelector('#dismiss').onclick=()=>box.close();
 box.querySelector('#xlsx').onclick=async()=>{
  try{
   const r=await fetch('/api/excel?i='+i,{headers:{Authorization:'Bearer '+token}});
   if(!r.ok)throw Error();
   const link=document.createElement('a');link.href=URL.createObjectURL(await r.blob());
   link.download='ABX_'+i+'_'+new Date().toISOString().slice(0,10)+'.xlsx';link.click();
   setTimeout(()=>URL.revokeObjectURL(link.href),3000);
  }catch{error()}
 };
 if(!box.open)box.showModal();
 box.scrollTop=0;
}

function coveragePanel(c){
 const metric=(yes,n)=>n?yes+'/'+n+' · '+rate(yes,n):'—';
 const row=(name,g)=>'<tr><td>'+name+'</td><td>'+metric(g.examYes,g.exam)+'</td><td>'+metric(g.exam-g.examYes,g.exam)+'</td><td>'+metric(g.testYes,g.test)+'</td><td>'+metric(g.test-g.testYes,g.test)+'</td></tr>';
 const text='<h3>Огляд і обстеження</h3><p class="hint">Відкриття блоку означає запит групи. Рахуємо лише пройдені екрани з даними на запит. Незапитані обстеження не обов’язково були клінічно показані.</p>';
 if(!c.items.length)return text+'<p>Даних ще немає. Підрахунок з’явиться після переходу з екрана огляду або обстежень. Давні архіви без цих даних не враховуються.</p>';
 return text+examReport(c.episodes,true)+'<div class="scroll"><table><thead><tr><th>Кейс</th><th>Огляд запитали</th><th>Огляд пропустили</th><th>Обстеження запитали</th><th>Обстеження пропустили</th></tr></thead><tbody>'+row('Разом',c.total)+Object.entries(c.byCase).map(([k,g])=>row(k,g)).join('')+'</tbody></table></div>'+
 Object.keys(c.byCase).map(k=>{
 const blocks=c.items.filter(x=>x.case===Number(k));
 return '<details><summary>Кейс '+k+' · Що пропустили ('+blocks.filter(x=>x.asked<x.n).length+')</summary>'+
 blocks.filter(x=>x.asked<x.n).map(x=>'<div class="result"><span>'+esc(x.day)+' · '+esc(x.title)+'</span><b>'+metric(x.n-x.asked,x.n)+'</b></div>').join('')+
 (blocks.every(x=>x.asked===x.n)?'<p>Група запитала всі доступні блоки.</p>':'')+'</details>';
 }).join('');
}

function discussionControls(s){
 if(!s.variants)return '';
 const p=s.panel;
 return '<section class="panel stack"><h2>Обговорення кейсу</h2>'+
 button('Що ми пропустили?','review',p?.kind==='review'?'primary':'')+
 '<strong>А що, якби…</strong>'+s.variants.map((v,i)=>button(v,'variant:'+i,p?.index===i?'primary':'')).join('')+
 (p?button('Повернутися до підсумку','summary'):'')+'</section>';
}
function discussionView(s){
 const p=s.panel;
 const start='<article class="card debrief"><div class="eyebrow">Кейс '+(s.ci+1)+' · Обговорення</div>';
 if(p.kind==='variant')return start+'<h1>А що, якби…</h1><p class="hint">Альтернативна умова</p><p class="lead">'+esc(p.condition)+'</p><h2>'+esc(p.prompt)+'</h2></article>';
 const g=p.coverage,t=p.results;
 const cell=(name,x,n)=>'<div><span>'+name+'</span><strong>'+(n?rate(x,n):'—')+'</strong><small>'+(n?x+' із '+n:'Немає даних')+'</small></div>';
 const groups=new Map();
 for(const b of p.missing){const day=b.day||'Екран '+b.screen;if(!groups.has(day))groups.set(day,[]);groups.get(day).push(b.title);}
 return start+'<h1>Що ми пропустили?</h1>'+examReport(p.episodes,false)+'<div class="scores">'+cell('Запитані огляди',g.examYes,g.exam)+cell('Запитані обстеження',g.testYes,g.test)+cell('Правильні відповіді до обговорення',t.b,t.bn)+cell('Правильні відповіді після обговорення',t.a,t.an)+'</div>'+
 '<p class="hint">Для порівняння взято лише запитання з ключем і повторним голосуванням. Усі перші спроби з ключем — '+(t.n?rate(t.right,t.n)+' ('+t.right+'/'+t.n+')':'немає даних')+'.</p>'+
 (groups.size?'<h2>Група не запитала</h2>'+[...groups].map(([day,items])=>'<p><strong>'+esc(day)+'</strong> · '+items.map(esc).join(', ')+'</p>').join('')+'<h2>Які з цих даних могли б змінити ваше рішення? Від яких обстежень ви свідомо відмовилися?</h2>':
 g.exam+g.test?'<p>На пройдених екранах група запитала всі доступні блоки.</p><h2>Яке обстеження найбільше вплинуло на вашу тактику?</h2>':'<p>Група ще не пройшла екранів з оглядом чи обстеженнями на запит.</p>')+'</article>';
}

function examControls(s){
 if(!s.prompts)return '';
 const parts=s.blocks.map((b,i)=>({...b,i})).filter(b=>b.stage);
 const seen=(s.requestOrder||[]).join('').length;
 return '<section class="panel stack exam"><h2>Огляд ABCDE</h2>'+
 parts.map(b=>button((b.shown?'✓ ':'')+b.title,(b.shown?'hide:':'reveal:')+b.i,b.shown?'primary':'')).join('')+
 button('Відкрити весь огляд ABCDE','fullExam','primary',parts.every(b=>b.shown))+
 '<span class="hint">Запитано '+seen+' з 5'+(seen?' · '+esc(s.requestOrder.join(' → ')):'')+'</span></section>';
}
function examReport(episodes,admin){
 if(!episodes?.length)return '';
 const n=episodes.reduce((sum,e)=>sum+e.yes,0);
 const html=episodes.map(e=>'<div class="examrow"><strong>'+(admin?'Кейс '+e.case+' · ':'')+esc(e.day)+'</strong><div class="letters">'+Array.from('ABCDE',l=>'<span class="'+(e.missed.includes(l)?'missed':'asked')+'">'+l+'</span>').join('')+'</div><b>'+e.yes+'/5 · '+(20*e.yes)+'%</b><small>'+(e.missed.length?'Не запитали '+e.missed.join(', '):'Запитали всі етапи')+'</small>'+(admin?'<small>'+esc(stamp(e.start))+' · '+esc(e.order||'Без запитів')+'</small>':'')+'</div>').join('');
 const title='Повнота огляду ABCDE · '+rate(n,episodes.length*5);
 return admin?'<details><summary>'+title+'</summary>'+html+'</details>':'<h2>'+title+'</h2>'+html;
}

function chooseResult(value){
 if(mode==='instructor'){
  const index=state.blocks.findIndex(x=>x.shown&&(value==='exam'?x.stage:x.title===value));
  if(index>=0)act({action:'focus',index,ci:state.ci,si:state.si});
 }else{clientResult=value;render(state);}
}
function compactData(s){
 const blocks=s.step.blocks,exam=blocks.filter(b=>b.stage),labs=blocks.filter(b=>!b.stage);
 const key=[s.ci,s.si,s.step.focusVersion,s.step.focus].join(':');
 if(key!==resultPage){resultPage=key;clientResult='';}
 if(!blocks.length)return '';
 const keys=[...(exam.length?['exam']:[]),...labs.map(b=>b.title)];
 const current=[clientResult,s.step.focus,...keys].find(x=>keys.includes(x));
 const pick=keys.length>1?'<div class="pick"><label for="results">Відкриті дані · '+keys.length+'</label><select id="results">'+keys.map(x=>'<option value="'+esc(x)+'" '+(x===current?'selected':'')+'>'+esc(x==='exam'?'Огляд ABCDE':x)+'</option>').join('')+'</select></div>':'';
 if(current!=='exam')return pick+'<div class="single">'+block(labs.find(x=>x.title===current))+'</div>';
 return pick+'<div class="examList">'+exam.map(b=>'<section class="examLine"><div class="initial">'+b.stage+'</div><div><h3>'+esc(b.title.slice(4))+'</h3><div>'+b.rows.map(([k,v])=>examValue(k,v)).join('')+'</div></div></section>').join('')+'</div>';
}
function tidyRail(s,scroll){
 const rail=app.querySelector('.rail'),main=rail.firstElementChild;
 const page=s.ci+':'+s.si;
 const same=page===toolPage;
 if(!same){tool='Огляд';toolPage=page;}
 const nav=main.querySelector('.nav'),stats=main.querySelector('[data-action=stats]');
 main.querySelector('h2').remove();
 const more=document.createElement('details');
 more.innerHTML='<summary>Навігація та сесія</summary>';
 nav.remove();stats.remove();
 while(main.firstChild)more.append(main.firstChild);
 more.append(rail.lastElementChild);
 main.append(nav,more,stats);
 main.classList.add('miniNav');
 const sections=[...rail.children].slice(1),notes=sections.pop();
 const exam=sections.find(x=>x.classList.contains('exam'));
 if(!exam){
  const d=document.createElement('details');d.className='panel';d.innerHTML='<summary>Нотатки інструктора</summary>';
  notes.querySelector('h2').remove();notes.replaceWith(d);d.append(notes);return;
 }
 const phase=exam.nextElementSibling,results=phase.nextElementSibling;
 phase.className='phaseBar';
 phase.innerHTML='<select id="phasePick" aria-label="Запитання">'+['Тактика','Диференційна діагностика','Обстеження'].map((x,i)=>'<option value="'+i+'" '+(i===s.phase?'selected':'')+'>'+(i+1)+' / 3 · '+x+'</option>').join('')+'</select>';
 main.after(phase);
 const panels={'Огляд':exam,'Обстеження':results,'Нотатки':notes};
 const tabs=document.createElement('div');tabs.className='toolTabs';
 tabs.innerHTML=Object.keys(panels).map(x=>button(x,'tool:'+x,tool===x?'primary':'')).join('');
 phase.after(tabs);
 if(s.prompts.length===1)phase.remove();
 const body=document.createElement('div');body.className='toolsBody';tabs.after(body);
 for(const [label,p] of Object.entries(panels)){
  p.hidden=label!==tool;
  p.querySelector('h2')?.remove();
  body.append(p);
 }
 for(const btn of results.querySelectorAll('button')){
  const [op,i]=btn.dataset.action.split(':');
  btn.textContent=s.blocks[i].title;
  btn.className='';
  if(op==='hide'){
   const wrap=document.createElement('div');wrap.className='shownRow';btn.replaceWith(wrap);
   const focus=document.createElement('button');focus.dataset.action='focus:'+i;
   focus.textContent='✓ '+s.blocks[i].title;
   if(s.step.focus===s.blocks[i].title)focus.className='primary';
   btn.setAttribute('aria-label','Приховати '+btn.textContent);btn.title='Приховати';btn.textContent='×';
   wrap.append(focus,btn);
  }
 }
 if(same)body.scrollTop=scroll;
}

function examValue(k,v){
 const [name,unit]=k.split(', ');
 const val=esc(String(v).replace(/(\d)\.(\d)/g,'$1,$2'));
 const label=['Дихальні шляхи','Дихання'].includes(name)?'':'<span>'+esc(name==='T'?'Температура':name)+' </span>';
 return '<span class="pair">'+label+'<b>'+val+'</b>'+(unit?'&nbsp;'+esc(unit):'')+'</span>';
}
