const Excel=require('exceljs');
const {summary}=require('./stats');
module.exports=async sessions=>{
 const book=new Excel.Workbook();
 function sheet(name,headers,widths){
  const ws=book.addWorksheet(name,{views:[{state:'frozen',ySplit:1}]});
  ws.columns=headers.map((header,i)=>({header,width:widths[i]}));
  const row=ws.getRow(1);
  row.height=32;
  row.eachCell(c=>{c.font={bold:true,color:{argb:'FFFFFFFF'}};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF11665E'}};});
  ws.autoFilter={from:{row:1,column:1},to:{row:1,column:headers.length}};
  return ws;
 }
 const stat=sheet('Результати',['Заняття · Київ','Приєдналося','Перші відповіді','Правильні','Правильні, %','До, %','Після, %','Зміна, в. п.'],[31,18,21,16,19,15,15,17]);
 const questions=sheet('Складність',['Заняття · Київ','Кейс','Екран','Запитання','Перші відповіді','Правильні','Правильні, %','До, %','Після, %','Зміна, в. п.'],[31,10,10,65,21,16,19,15,15,16]);
 const votes=sheet('Голоси',['Заняття · Київ','Кейс','Екран','Запитання','Спроба','Стан','Варіант','Голосів','Частка, %','Ключ'],[31,10,10,60,12,16,55,12,15,15]);
 const overview=sheet('Огляд і обстеження',['Заняття · Київ','Кейс','Оглядів доступно','Запитано оглядів','Пропущено оглядів, %','Обстежень доступно','Запитано обстежень','Пропущено обстежень, %'],[30,12,20,20,26,25,24,30]);
 const detail=sheet('Запити групи',['Заняття · Київ','Кейс','Доба','Екран','Категорія','Блок','Запитали'],[30,10,14,10,20,62,15]);
 const abcde=sheet('ABCDE',['Заняття · Київ','Кейс','Етап сценарію','Порядок запитів','Запитано з 5','Повнота, %','Не запитали'],[32,10,21,34,18,17,24]);
 const pct=(x,n)=>n?Math.round(x/n*1000)/10:null;
 function values(t){return [t.n,t.right,pct(t.right,t.n),pct(t.b,t.bn),pct(t.a,t.an),t.an?Math.round(1000*(t.a/t.an-t.b/t.bn))/10:null];}
 function add(label,list){
  const {rows,total,coverage}=summary(list);
  if(coverage.items.length)for(const [k,g] of [['Разом',coverage.total],...Object.entries(coverage.byCase)])overview.addRow([label,k,g.exam,g.examYes,pct(g.exam-g.examYes,g.exam),g.test,g.testYes,pct(g.test-g.testYes,g.test)]);
  else overview.addRow([label,'—',null,null,null,null,null,null]);
  stat.addRow([label,list.reduce((a,s)=>a+s.audience,0),...values(total)]);
  for(const q of rows)questions.addRow([label,q.case,q.screen,q.title,...values(q)]);
 }
 if(sessions.length>1)add('Усі заняття',sessions);
 for(const s of sessions){
  const label=s.start?new Date(s.start).toLocaleString('uk-UA',{timeZone:'Europe/Kyiv'}):'Без дати';
  add(label,[s]);
  for(const e of summary([s]).coverage.episodes)abcde.addRow([label,e.case,e.day,e.order||'—',e.yes,e.yes*20,e.missed.join(', ')||'—']);
  for(const x of s.coverage||[])detail.addRow([label,x.case,x.day,x.screen,x.kind==='exam'?'Огляд':'Обстеження',x.title,x.asked?'Так':'Ні']);
  for(const q of s.questions)for(const a of q.attempts)a.counts.forEach((n,i)=>votes.addRow([label,q.case,q.screen,q.title,a.number,a.open?'Відкрите':'Закрите',q.options[i],n,pct(n,a.total),q.key===null?'Дискусія':q.key===i?'Так':'']));
 }
 for(const ws of book.worksheets)ws.eachRow(r=>{r.alignment={wrapText:true,vertical:'middle'};if(r.number>1&&ws!==stat)r.height=54;});
 return book.xlsx.writeBuffer();
};
