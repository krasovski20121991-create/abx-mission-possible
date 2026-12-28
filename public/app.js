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
function screen(s){
 if(s.finished)return '<div class="card complete"><strong>MISSION COMPLETE</strong><p class="lead">Дякуємо за участь!</p></div>';
 const q=s.step.type==='vote',v=s.vote;
 return '<article class="card"><div class="eyebrow"><span>Кейс '+(s.ci+1)+' / '+s.caseCount+'</span>'+(q&&v?'<span class="pill">'+(v.open?'Голосування відкрите':'Голосування завершене')+'</span>':'')+'</div><div class="progress"><span style="width:'+Math.round((s.si+1)/s.stepCount*100)+'%"></span></div><h1>'+esc(s.step.title)+'</h1>'+(s.step.body?'<p class="lead">'+esc(s.step.body)+'</p>':'')+
 (q?options(s)+'<p class="hint">'+(v?(v.open?(mode==='student'?(v.selected===undefined?'Оберіть один варіант відповіді.':'Ваш голос враховано. Очікуйте.'):'Отримано голосів: '+v.total):'Голосів: '+v.total):'Очікуйте відкриття голосування.')+'</p>'+comparison(s):'')+
 (s.step.blocks.length?'<div class="blocks">'+s.step.blocks.map(block).join('')+'</div>':'')+
 (s.answer?'<div class="note" style="margin-top:20px"><h3>Обговорення</h3>'+esc(s.answer.notes||'')+'</div>':'')+'</article>';
}
function rail(s){
 const v=s.vote,question=s.step.type==='vote';
 return '<aside class="rail stack"><section class="panel"><h2>Керування</h2><div class="row nav">'+button('← Назад','prev')+button('Далі →','next','primary',s.finished)+'</div><label class="hint" for="case-menu">Кейс</label><select class="menu" id="case-menu">'+s.menu.map((c,i)=>'<option value="'+i+'" '+(s.ci===i?'selected':'')+'>Кейс '+c.n+'</option>').join('')+'</select><label class="hint" for="step-menu">Екран '+(s.si+1)+' / '+s.stepCount+'</label><select class="menu" id="step-menu">'+s.menu[s.ci].steps.map((x,i)=>'<option value="'+i+'" '+(s.si===i?'selected':'')+'>'+(i+1)+'. '+esc(x.title)+'</option>').join('')+'</select><div class="divider"></div><div class="row spread"><span class="hint">Приєдналося</span><strong>'+s.audience+'</strong></div><div class="row" style="margin-top:10px"><a target="_blank" rel="noopener" href="/projector">Проєктор ↗</a><a target="_blank" rel="noopener" href="/student">Курсанти ↗</a></div>'+button('Скопіювати посилання','copy')+'</section>'+
 (question?'<section class="panel"><h2>Голосування</h2><div class="stack">'+(!v?button('Відкрити голосування','open','primary'):v.open?button('Закрити й показати результати','close','primary'):button('Повторне голосування','revote','primary'))+'<span class="hint">'+(v?'Спроба '+v.number+' · '+v.total+' голосів':'Голосування ще не відкрито')+'</span></div></section>':'')+
 (s.blocks.some(b=>!b.always)?'<section class="panel"><h2>Результати обстежень</h2><div class="stack">'+s.blocks.map((b,i)=>b.always?'':button((b.shown?'Приховати: ':'Відкрити: ')+b.title,(b.shown?'hide:':'reveal:')+i,b.shown?'':'primary')).join('')+'</div></section>':'')+
 '<section class="panel"><h2>Нотатки інструктора</h2><p class="hint">Не показуються курсантам без вашої дії.</p><div class="note">'+esc(s.notes||'')+'</div>'+(question&&Number.isInteger(s.key)?'<p style="margin-top:12px"><strong>Ключ:</strong> '+esc(s.step.options[s.key])+'</p>':question?'<p class="hint" style="margin-top:12px">Дискусійне запитання, без єдиного ключа.</p>':'')+'<div style="margin-top:10px">'+button(s.answer?'Приховати обговорення':'Показати обговорення','answer','',!!v?.open)+'</div></section><section class="panel"><h2>Сесія</h2><div class="stack">'+button('Експорт голосувань (CSV)','export')+button('Почати нову сесію','reset','danger')+'</div></section></aside>';
}
function render(s){
 if(mode==='instructor'&&!s.admin){app.innerHTML='<section class="card login"><h1>Кабінет інструктора</h1><p class="hint">Введіть ключ із налаштувань серверу.</p><form id="login"><input type="password" name="key" required placeholder="Ключ інструктора" autocomplete="current-password"><button class="primary">Увійти</button></form></section>';return;}
 if(mode==='student'&&!s.joined){app.innerHTML='<section class="card login"><h1>ABX: MISSION POSSIBLE</h1><p class="lead">Приєднайтесь до спільної клінічної дискусії та голосуйте зі свого пристрою.</p>'+button('Приєднатися','join','primary')+'</section>';return;}
 app.innerHTML=mode==='instructor'?'<div class="grid">'+screen(s)+rail(s)+'</div>':screen(s);
}
async function poll(){if(busy)return;try{const s=await api('state');state=s;status.textContent='На зв’язку'+(mode==='projector'?' · Проєктор':mode==='instructor'?' · Інструктор':'');status.className='status online';const sig=JSON.stringify(s);if(sig!==last){if(mode==='instructor'&&!s.admin&&document.querySelector('#login input:focus'))return;last=sig;render(s);}}catch(e){status.textContent='З’єднання втрачено · повторна спроба';status.className='status';}}
async function act(b){busy=true;try{state=await api('control',b);last=JSON.stringify(state);render(state);}catch(e){msg(e.message);}finally{busy=false;}}
document.addEventListener('submit',async e=>{if(e.target.id!=='login')return;e.preventDefault();busy=true;try{const d=await api('login',{key:new FormData(e.target).get('key')});setToken(d.token);msg('Вхід виконано');}catch(e){msg(e.message);}finally{busy=false;poll();}});
document.addEventListener('change',e=>{if(e.target.id==='case-menu')act({action:'goto',ci:Number(e.target.value),si:0});if(e.target.id==='step-menu')act({action:'goto',ci:state.ci,si:Number(e.target.value)});});
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b||b.disabled)return;
 if(b.dataset.choice!==undefined){busy=true;try{await api('vote',{ci:state.ci,si:state.si,number:state.vote.number,choice:Number(b.dataset.choice)});msg('Голос прийнято');}catch(e){msg(e.message);}finally{busy=false;poll();}return;}
 const a=b.dataset.action;if(!a)return;
 if(a==='join'){busy=true;try{setToken((await api('join',{})).token);}catch(e){msg(e.message);}finally{busy=false;poll();}return;}
 if(a==='copy'){const url=location.origin+'/student';try{await navigator.clipboard.writeText(url);msg('Посилання скопійовано');}catch{prompt('Посилання для курсантів',url);}return;}
 if(a==='export'){let rows=[['Кейс','Запитання','Спроба','Варіант','Голоси']];for(const q of state.report)for(const a of q.attempts)q.options.forEach((o,i)=>rows.push([q.case,q.question,a.number,o,a.counts[i]]));const csv='\uFEFF'+rows.map(r=>r.map(x=>'"'+String(x).replace(/"/g,'""')+'"').join(';')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const link=document.createElement('a');link.href=url;link.download='ABX_MISSION_votes.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return;}
 if(a==='reset'){if(confirm('Видалити всі голосування та почати з першого кейсу?'))act({action:'reset',confirm:true});return;}
 const [action,index]=a.split(':');act({action,...(index!==undefined?{index:Number(index)}:{})});
});
if(mode==='home'){status.textContent='DAY 3';app.innerHTML='<section class="home"><span class="pill">ANTIBIOTICS MAKE IT EASY</span><h1>ABX: MISSION<br>POSSIBLE</h1><p class="lead">Клінічні рішення. Антибіотикограми. Спільне голосування.</p><div class="roles"><a class="role" href="/instructor"><strong>Інструктор</strong><small>Керування кейсами та голосуваннями.</small></a><a class="role" href="/projector"><strong>Проєктор</strong><small>Спільний екран аудиторії.</small></a><a class="role" href="/student"><strong>Курсант</strong><small>Приєднатися та голосувати.</small></a></div></section>';}else{poll();setInterval(poll,1200);}
