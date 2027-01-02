'use strict';
const names=['Прохідність дихальних шляхів','Дихання','Кровообіг','Неврологічний статус','Повний огляд'];
function prepare(cases){
 for(const c of cases)c.steps.forEach((s,i)=>{
  if(!s.prompts)return;
  const bs=s.blocks;
  const added=bs.at(-1)?.title==='Лист призначень'?bs.pop():null;
  const vi=bs.findIndex(b=>b.title==='Вітальні показники');
  const rows=Object.fromEntries(names.map((_,j)=>['ABCDE'[j],[]]));
  const add=(k,label,val)=>rows[k].push([label,val]);
  const extra=(title,data)=>bs.push({title,rows:data,track:false});
  const tube=c.n===2&&i!==16,trach=c.n===5;
  add('A','Дихальні шляхи',tube?'Трахея інтубована. Ендотрахеальна трубка прохідна.':trach?'Трахеостомічна канюля прохідна.':'Прохідні. Ознак обструкції немає.');
  if(tube)add('B','Респіраторна підтримка',i===1?'ШВЛ у режимі PCV+':'ШВЛ');
  else if(!trach)add('B','Дихання',c.n===6?'Самостійне, без кисневої підтримки':'Самостійне');
  if(vi>=0)for(const [k,v] of bs[vi].rows){
   if(k.startsWith('ШКГ'))continue;
   if(k==='Додатково'){
    const [oxygen,urine]=v.split('; ');
    add('B','FiO₂',oxygen.replace('FiO₂ ',''));
    add('C','Діурез',urine.replace('діурез ',''));
   }else add(/^АТ|^ЧСС|^Діурез/.test(k)?'C':/^T,|^Температура/.test(k)?'E':'B',k,v);
  }
  const access=[];
  for(const [k,v] of bs[0].rows){
   if(k==='Катетеризація сечового міхура'){extra(k,[['Результат',v]]);continue;}
   if(/Місце встановлення|Ліве передпліччя/.test(k)){access.push([k,v]);continue;}
   if(k==='Шкіра'&&v.includes('передпліччя'))continue;
   const key=/Свідомість|Неврологічний/.test(k)?'D':/Дихання|Аускультація/.test(k)?'B':/наповнення|Діурез/.test(k)||k==='Шкіра'&&/Тепла|холодна/.test(v)?'C':'E';
   add(key,k,v);
  }
  if(access.length){
   const catheter=bs.find(b=>b.title==='Венозний доступ');
   if(catheter)catheter.rows.push(...access);
   else extra('Огляд місця венозного доступу',access);
  }
  if(c.n===6)add('B','Аускультація легень','Дихання везикулярне');
  if(c.n===2&&i===9){
   add('C','Периферичний пульс','Пальпується на обох променевих артеріях');
   s.notes+=' Пальпований пульс — змодельована ознака. Повторні значення АТ і ЧСС у сценарії відсутні. Попросіть учасників уточнити, які показники потрібні для оцінки перфузії.';
  }
  const glucose=bs.find(b=>b.title==='Біохімія крові')?.rows.find(r=>r[0].startsWith('Глюкоза'));
  if(glucose)extra('Глікемія',[glucose]);
  const parts=names.map((name,j)=>({title:'ABCDE'[j]+' — '+name,stage:'ABCDE'[j],track:'exam',rows:rows['ABCDE'[j]]}));
  bs[0]=parts[0];
  if(vi>=0)bs[vi]=parts[1];else bs.push(parts[1]);
  bs.push(...parts.slice(2));
  if(added)bs.push(added);
  s.notes+=' Опис прохідності дихальних шляхів є навчальним доповненням. Повний огляд ABCDE не відкриває окремі процедури, венозний доступ чи глікемію.';
 });
 return cases;
}
module.exports=prepare;
