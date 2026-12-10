import {PICKER_KEY,CLIENT_ID,PROJECT_NUMBER} from './config.js';
import {initFocus} from './focus.js?v=1.4.1';
const $=id=>document.getElementById(id);
const scope='https://www.googleapis.com/auth/drive.file';
let token='',expires=0,file='',demo=false,tab='tasks',taskView='list',taskFilter='today',tasks=[],suggestions=[],agenda=[],focusRows=null,editing=null,busy=false;
const addressKey='daily.sheet.address';
function savedAddress(){try{return localStorage.getItem(addressKey)||''}catch{return ''}}
function saveAddress(id){try{localStorage.setItem(addressKey,id)}catch{} $('sheetAddress').value=id;}
function parseAddress(value){const v=value.trim();const m=v.match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]+)/);return m?m[1]:/^[A-Za-z0-9_-]{20,}$/.test(v)?v:'';}
$('sheetAddress').value=savedAddress();
$('saveAddress').onclick=()=>run(()=>{const id=parseAddress($('sheetAddress').value);if(!id)throw Error('Informe um link ou ID de planilha válido.');saveAddress(id);note('Endereço salvo neste aparelho. Clique em Conectar com Google.');});
const stamp=()=>new Date().toISOString();
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
const note=x=>$('notice').textContent=x;
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
const btn=(text,fn)=>{const b=node('button',text);b.type='button';b.onclick=()=>run(fn);return b};
async function run(fn){if(busy)return;busy=true;try{note('');await fn()}catch(e){note(e.message||'Erro inesperado')}finally{busy=false}}
function reset(){token='';expires=0;file='';demo=false;tasks=[];suggestions=[];agenda=[];focusRows=null;editing=null;tab='tasks';taskView='list';taskFilter='today';$('appMenu').open=false;for(const k of ['deadlineFilter','categoryFilter','durationFilter'])$(k).value='all';$('description').value='';$('view').replaceChildren();$('metrics').replaceChildren();$('editor').close();$('dashboard').hidden=true;$('tools').hidden=true;$('login').hidden=false}
function auth(){return new Promise((ok,fail)=>{if(!window.google?.accounts?.oauth2)return fail(Error('Google Identity indisponível.'));google.accounts.oauth2.initTokenClient({client_id:CLIENT_ID,scope,callback:r=>{if(r.error)return fail(Error(r.error));token=r.access_token;expires=Date.now()+Number(r.expires_in||3600)*1000;ok()},error_callback:()=>fail(Error('Autorização cancelada ou bloqueada.'))}).requestAccessToken({prompt:''})})}
function pick(){return new Promise((ok,fail)=>{if(!window.gapi)return fail(Error('Picker indisponível.'));gapi.load('picker',{callback:()=>{try{new google.picker.PickerBuilder().addView(new google.picker.DocsView(google.picker.ViewId.SPREADSHEETS)).setDeveloperKey(PICKER_KEY).setOAuthToken(token).setAppId(PROJECT_NUMBER).setOrigin(location.origin).setCallback(d=>{if(d.action===google.picker.Action.PICKED)ok(d.docs[0].id);if(d.action===google.picker.Action.CANCEL)fail(Error('Seleção cancelada.'))}).build().setVisible(true)}catch(e){fail(e)}},onerror:()=>fail(Error('Picker indisponível.')),timeout:15000,ontimeout:()=>fail(Error('Tempo limite do Picker.'))})})}
async function api(path,body,method='POST'){if(!token||Date.now()>=expires){reset();throw Error('Sessão expirada. Conecte novamente.')}const res=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(file)+path,{method:body===undefined?'GET':method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});if(res.status===401){reset();throw Error('Sessão expirada.')}if(!res.ok){const err=Error('Sheets: '+res.status+' '+((await res.json().catch(()=>({}))).error?.message||''));err.status=res.status;throw err;}return res.json()}
const ranges=["'Pendências'!A1:M","'Sugestões'!A1:J","'Agenda diária'!A1:J"];
const rows=v=>(v||[]).slice(1).map((a,i)=>({a,row:i+2})).filter(x=>x.a[0]);
async function load(){if(!demo){const d=await api('/values:batchGet?'+ranges.map(r=>'ranges='+encodeURIComponent(r)).join('&'));const v=d.valueRanges||[];if(v.length!==3||v[0].values?.[0]?.[0]!=='ID'||v[1].values?.[0]?.[0]!=='ID'||v[2].values?.[0]?.[0]!=='Data')throw Error('Estrutura da planilha incompatível.');[tasks,suggestions,agenda]=v.map(x=>rows(x.values));focusRows=null;try{const f=await api('/values/'+encodeURIComponent("'Sessões de foco'!A1:P"));if(f.values?.[0]?.[0]==='ID sessão'&&f.values[0][8]==='Foco efetivo (min)')focusRows=rows(f.values);}catch(e){if(!token)throw e;}}render()}
function show(){$('login').hidden=true;$('dashboard').hidden=false;$('tools').hidden=false;render()}
async function connect(usePicker=false){try{if(!token||Date.now()>=expires)await auth();const address=parseAddress($('sheetAddress').value)||savedAddress();if(usePicker||!address){if(!usePicker){$('connectionSettings').open=true;throw Error('Informe o endereço da planilha ou autorize pelo Picker.');}if(PICKER_KEY==='COLE_A_CHAVE_AQUI')throw Error('Chave Picker não configurada.');file=await pick();}else file=address;const m=await api('?fields=properties(title)');if(m.properties.title!=='Gestor Pessoal — Trabalho e Vida')throw Error('Selecione somente a planilha do Daily.');await load();saveAddress(file);show();}catch(e){reset();if(e.status===403||e.status===404){$('connectionSettings').open=true;throw Error('A planilha não está acessível para esta conta/aplicação. Autorize pelo Picker em uma rede permitida ou consulte a TI.');}throw e;}}
$('connect').onclick=()=>run(()=>connect(false));
$('chooseSheet').onclick=()=>run(()=>connect(true));
$('demo').onclick=()=>run(()=>{demo=true;tasks=[{row:2,a:['T0001','Trabalho','Exemplo: revisar documento',today(),'','30','Alta','Pendente']},{row:3,a:['V0001','Vida','Exemplo: organizar compras',today(),'','20','Média','Pendente']}];suggestions=[{row:2,a:['S0001','Vida','Exemplo: confirmar compromisso',today(),'','10','Média','Demo','','Aguardando aprovação']}];const version=stamp();agenda=[{a:[today(),'09:00','09:30','Exemplo: revisar documento','T0001','Trabalho','Tarefa','Exemplo de planejamento',version,'Demo']},{a:[today(),'09:30','09:50','Exemplo: organizar compras','V0001','Vida','Tarefa','Exemplo de planejamento',version,'Demo']}];focusRows=[];show();note('Demonstração: dados fictícios.')});
$('logout').onclick=()=>{if(focusMode.hasUnsaved()){note('Encerre e salve a sessão de foco antes de sair.');return;}const t=token;reset();if(t)google.accounts.oauth2.revoke(t,()=>{});note('Sessão encerrada.')};
// Navigation and date/duration presentation.
$('refresh').onclick=()=>{$('appMenu').open=false;run(load)};
$('compact').onclick=()=>{const compact=document.body.classList.toggle('compact');$('compact').setAttribute('aria-pressed',String(compact));$('appMenu').open=false;};
$('nav').onclick=e=>{const b=e.target.closest('[data-tab]');if(b){tab=b.dataset.tab;render();}};
$('viewSwitch').onclick=e=>{const b=e.target.closest('[data-view]');if(b){taskView=b.dataset.view;render();}};
$('quickFilters').onclick=e=>{const b=e.target.closest('[data-filter]');if(b){taskFilter=b.dataset.filter;render();}};
$('clearFilters').onclick=()=>{for(const k of ['deadlineFilter','categoryFilter','durationFilter'])$(k).value='all';render()};
for(const k of ['deadlineFilter','categoryFilter','durationFilter'])$(k).onchange=render;
const active=t=>!['Concluída','Cancelada'].includes(t.a[7]);
const executable=t=>active(t)&&t.a[7]!=='Aguardando terceiro';
const zone='America/Sao_Paulo';
function localDate(ms){return new Intl.DateTimeFormat('sv-SE',{timeZone:zone}).format(new Date(ms))}
function localTime(ms){return new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(ms))}
function dateValue(value){
 const v=String(value??'').trim();if(!v)return null;
 let m=v.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/i);
 let y,mo,d,h,min,sec,z;
 if(m){[,y,mo,d,h,min,sec,z]=m}else{m=v.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/);if(!m)return null;[,d,mo,y,h,min,sec]=m}
 const day=y+'-'+mo+'-'+d,hasTime=h!==undefined;
 const validDay=new Date(day+'T12:00:00Z');if(!Number.isFinite(+validDay)||validDay.toISOString().slice(0,10)!==day||hasTime&&(Number(h)>23||Number(min)>59||Number(sec||0)>59))return null;
 const ms=z?Date.parse(v.replace(' ','T')):Date.parse(day+'T'+(hasTime?h+':'+min+':'+(sec||'00')+(v.match(/:\d{2}(\.\d+)$/)?.[1]||''):'00:00:00')+'-03:00');
 if(!Number.isFinite(ms))return null;
 return {ms,day:hasTime?localDate(ms):day,time:hasTime?localTime(ms):'',hasTime};
}
function deadline(value){return dateValue(value)}
function dateLabel(d){return d?d.day.split('-').reverse().join('/')+(d.hasTime?' às '+d.time:''):'Data não registrada'}
function overdue(t){const d=deadline(t.a[4]);return Boolean(active(t)&&d&&(d.day<today()||d.hasTime&&d.ms<Date.now()))}
function quick(t){const n=Number(t.a[5]);return executable(t)&&Number.isFinite(n)&&n>0&&n<5}
function estimate(v){const n=Number(v);return Number.isFinite(n)&&n>0?n:null}
function duration(v,zero=false){const n=estimate(v);if(n===null)return zero?'0min':'Não estimada';const m=Math.round(n);if(m===0)return 'Menos de 1min';return [Math.floor(m/60)?Math.floor(m/60)+'h':'',m%60?m%60+'min':''].filter(Boolean).join(' ')}
function planToday(){
 const day=agenda.filter(t=>deadline(t.a[0])?.day===today());
 const latest=day.map(t=>String(t.a[8]||'')).sort((a,b)=>(dateValue(a)?.ms||0)-(dateValue(b)?.ms||0)||a.localeCompare(b)).at(-1);
 const blocks=day.filter(t=>String(t.a[8]||'')===latest).sort((a,b)=>String(a.a[1]).localeCompare(String(b.a[1])));
 const ids=new Set(blocks.filter(t=>t.a[6]==='Tarefa').flatMap(t=>String(t.a[4]||'').split(',').map(x=>x.trim()).filter(Boolean)));
 return {blocks,ids,latest}
}
function isToday(t,plan){return plan.ids.has(t.a[0])||deadline(t.a[4])?.day===today()||overdue(t)}
function filtered(t,plan){
 const kind=$('deadlineFilter').value,cat=$('categoryFilter').value,d=deadline(t.a[4]);
 if(cat!=='all'&&t.a[1]!==cat)return false;
 if($('durationFilter').value==='quick'&&!quick(t))return false;
 if(taskFilter==='today'&&!isToday(t,plan))return false;
 if(taskFilter==='late'&&!overdue(t))return false;
 if(taskFilter==='quick'&&!quick(t))return false;
 if(kind==='today')return d?.day===today();
 if(kind==='none')return !String(t.a[4]||'').trim();
 if(kind==='week'){const end=new Date(today()+'T12:00:00Z');end.setUTCDate(end.getUTCDate()+7);return !!d&&d.day>=today()&&d.day<=end.toISOString().slice(0,10)&&!overdue(t)}
 return true;
}
const priorityRank={Alta:0,Média:1,Baixa:2};
function sortTasks(a,b){
 const late=Number(overdue(b))-Number(overdue(a));if(late)return late;
 const ad=deadline(a.a[4]),bd=deadline(b.a[4]);
 const todayRank=Number(bd?.day===today())-Number(ad?.day===today());if(todayRank)return todayRank;
 return (ad?.ms??Infinity)-(bd?.ms??Infinity)|| (priorityRank[a.a[6]]??3)-(priorityRank[b.a[6]]??3)||String(a.a[0]).localeCompare(String(b.a[0]));
}
function updated(t){return dateValue(t.a[10])||dateValue(t.a[11])||dateValue(t.a[3])}
function sortedHistory(list){return [...list].sort((a,b)=>(updated(b)?.ms??-Infinity)-(updated(a)?.ms??-Infinity)||String(b.a[0]).localeCompare(String(a.a[0])))}
function card(title,detail){const a=node('article',null,'task-card'),d=node('div',null,'detail');d.append(node('strong',title),node('p',detail));a.append(d);return a}
function metric(label,value,extra){const d=node('div',null,'day-stat');d.append(node('span',label),node('b',value));if(extra)d.append(node('small',extra));return d}
function renderSummary(plan,open){
 const box=$('metrics'),planned=tasks.filter(t=>plan.ids.has(t.a[0])&&t.a[7]!=='Cancelada'),done=planned.filter(t=>t.a[7]==='Concluída').length,scope=open.filter(t=>isToday(t,plan)&&executable(t)),unknown=scope.filter(t=>estimate(t.a[5])===null).length,total=scope.reduce((n,t)=>n+(estimate(t.a[5])||0),0);
 const progress=node('div',null,'day-progress');progress.append(node('span',plan.blocks.length&&planned.length?'Tarefas planejadas':'Concluídas hoje','day-label'));
 if(planned.length){progress.append(node('strong',done+' de '+planned.length+' concluídas'));const bar=node('div',null,'day-track'),fill=node('div');fill.style.width=(done/planned.length*100)+'%';bar.append(fill);bar.setAttribute('role','progressbar');bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax',String(planned.length));bar.setAttribute('aria-valuenow',String(done));bar.setAttribute('aria-label','Tarefas planejadas concluídas');progress.append(bar)}
 else{progress.append(node('strong',String(tasks.filter(t=>t.a[7]==='Concluída'&&dateValue(t.a[11])?.day===today()).length)));progress.append(node('small',plan.blocks.length?'Nenhuma tarefa vinculada à agenda de hoje.':'Agenda de hoje ainda não publicada.'))}
 const stats=node('div',null,'day-stats'),focus=focusRows===null?'—':duration(focusRows.filter(t=>dateValue(t.a[1])?.day===today()).reduce((n,t)=>n+(estimate(t.a[8])||0),0),true);
 stats.append(metric('Estimativa das pendências de hoje',scope.length&&total===0&&unknown?'Não estimada':duration(total,true),unknown?unknown+' sem estimativa':'Não é tempo restante medido'),metric('Atrasadas',String(open.filter(overdue).length),'Em todo o checklist'),metric('Foco realizado',focus,focusRows===null?'Dados indisponíveis':'Sessões registradas hoje'));
 box.replaceChildren(progress,stats)
}
function taskCard(t,history=false){
 const a=t.a,c=node('article',null,'task-card'+(overdue(t)?' late':'')+(history?' history-card':'')),d=node('div',null,'task-content');
 if(!history){
  const check=node('button','','task-check');check.type='button';check.setAttribute('aria-label','Concluir '+a[2]);check.onclick=()=>run(()=>status(t,'Concluída'));c.append(check);
 }else c.append(node('span',a[7]==='Concluída'?'✓':'×','history-icon '+(a[7]==='Concluída'?'completed':'cancelled')));
 const title=node('strong',a[2],'task-title');d.append(title);
 const meta=node('div',null,'task-meta');meta.append(node('span',a[0]+' · '+a[1]),node('span',duration(a[5])));
 if(!history){const dl=deadline(a[4]);meta.append(node('span',dl?'Prazo: '+dateLabel(dl):'Sem prazo',overdue(t)?'due-late':''));}
 d.append(meta);
 const tags=node('div',null,'task-tags');tags.append(node('span',a[7],a[7]==='Aguardando terceiro'?'tag waiting':'tag'));if(!history){if(overdue(t))tags.append(node('span','Atrasada','tag danger'));tags.append(node('span','Prioridade '+(a[6]||'não definida'),a[6]==='Alta'?'tag high':'tag neutral'))}
 d.append(tags);
 if(history){const actual=dateValue(a[10]),fallback=dateValue(a[11])||dateValue(a[3]);d.append(node('p',actual?'Atualizada em '+dateLabel(actual):fallback?'Última data disponível: '+dateLabel(fallback):'Atualização sem data registrada','history-date'));}
 c.append(d);
 const actions=node('details',null,'task-actions'),summary=node('summary','⋯');summary.setAttribute('aria-label','Ações para '+a[2]);actions.append(summary);const menu=node('div',null,'task-menu');
 if(history)menu.append(btn('Reabrir',()=>status(t,'Pendente')));else{
  menu.append(btn('Editar',()=>openEditor(t)));
  for(const st of ['Pendente','Em andamento','Aguardando terceiro','Cancelada'])if(st!==a[7])menu.append(btn(st==='Cancelada'?'Cancelar tarefa':'Marcar: '+st,()=>{if(st==='Cancelada'&&!window.confirm('Cancelar esta tarefa? Ela ficará no histórico.'))return;return status(t,st)}));
 }
 actions.append(menu);c.append(actions);return c
}
function groupTasks(v,label,group){if(!group.length)return;const heading=node('div',null,'group-heading');heading.append(node('h3',label),node('span',group.length+' '+(group.length===1?'atividade':'atividades')));v.append(heading,...group.map(t=>taskCard(t)))}
function showAgenda(v,plan,open){
 const intro=node('div',null,'agenda-caption');intro.append(node('h3','Agenda de hoje'),node('p','Horários sugeridos, compromissos e pausas. Não é uma confirmação de execução.','subtle'));v.append(intro);
 if(!plan.blocks.length){v.append(node('p','Nenhuma agenda sugerida publicada para hoje. Solicite um planejamento no ChatGPT.','empty'))}
 else{
  const list=node('div',null,'timeline');
  for(const t of plan.blocks){const a=t.a,c=card(a[3],[a[6],a[5],a[4]].filter(Boolean).join(' · '));c.classList.add('agenda-item');c.prepend(node('div',a[1]+' – '+a[2],'time-block'));const linked=String(a[4]||'').split(',').map(x=>x.trim()).filter(Boolean).map(id=>tasks.find(t=>t.a[0]===id)).filter(Boolean);if(linked.length){const statusLine=node('p',linked.map(t=>t.a[0]+': '+t.a[7]).join(' · '),'agenda-status');c.querySelector('.detail').append(statusLine)}if(a[7])c.querySelector('.detail').append(node('p',a[7],'agenda-reason'));list.append(c)}
  v.append(list);if(plan.latest)v.append(node('p','Planejamento gerado: '+dateLabel(dateValue(plan.latest)),'subtle'));
 }
 const unscheduled=open.filter(t=>isToday(t,plan)&&!plan.ids.has(t.a[0])).sort(sortTasks);groupTasks(v,'De hoje, sem horário na agenda',unscheduled)
}
function render(){
 const open=tasks.filter(active),pending=suggestions.filter(t=>t.a[9]==='Aguardando aprovação'),plan=planToday();
 $('date').textContent=new Intl.DateTimeFormat('pt-BR',{dateStyle:'full',timeZone:zone}).format(new Date())+(demo?' · Demonstração':'');
 $('triageCount').hidden=!pending.length;$('triageCount').textContent=String(pending.length);
 $('dailySummary').hidden=tab!=='tasks';$('taskControls').hidden=tab!=='tasks';$('taskFilters').hidden=tab!=='tasks'||taskView==='agenda';
 document.querySelectorAll('[data-tab]').forEach(b=>{const selected=b.dataset.tab===tab;b.classList.toggle('active',selected);if(selected)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
 document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===taskView)));
 document.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===taskFilter)));
 const v=$('view');v.replaceChildren();
 if(tab==='tasks'){
  renderSummary(plan,open);
  $('taskSubtitle').textContent=taskView==='agenda'?'Planejamento de hoje, independente dos filtros da lista.':'Hoje inclui o planejamento, vencimentos de hoje e atrasos.';
  if(taskView==='agenda'){showAgenda(v,plan,open);return;}
  const visible=open.filter(t=>filtered(t,plan)).sort(sortTasks);
  for(const cat of ['Trabalho','Vida'])groupTasks(v,cat,visible.filter(t=>t.a[1]===cat&&executable(t)));
  groupTasks(v,'Aguardando terceiros',visible.filter(t=>!executable(t)));
  if(!visible.length)v.append(node('p',taskFilter==='today'?'Nenhuma pendência para hoje neste filtro. Consulte Todas para ver o restante.':'Nenhuma pendência neste filtro.','empty'));
 }else if(tab==='history'){
  v.append(node('h2','Histórico'),node('p','Concluídas e canceladas · atualização mais recente primeiro.','subtle'));const list=sortedHistory(tasks.filter(t=>!active(t)));let last=null;
  for(const t of list){const day=updated(t)?.day||'unknown';if(day!==last){v.append(node('h3',day==='unknown'?'Sem data registrada':day===today()?'Hoje · '+day.split('-').reverse().join('/'):day.split('-').reverse().join('/'),'history-group'));last=day;}v.append(taskCard(t,true))}
  if(!list.length)v.append(node('p','Nenhuma atividade no histórico.','empty'));
 }else{
  v.append(node('h2','Triagem'),node('p','Revise as sugestões antes de adicioná-las às tarefas.','subtle'));
  for(const t of pending){const a=t.a,c=card(a[2],[a[0],a[1],'Prioridade '+(a[6]||'não definida'),duration(a[5]),a[4]?'Prazo: '+(dateValue(a[4])?dateLabel(dateValue(a[4])):a[4]):'Sem prazo'].join(' · '));c.querySelector('.detail').append(node('p','Origem: '+(a[7]||'Não informada'),'subtle'));c.append(btn('Aprovar',()=>decide(t,true)),btn('Rejeitar',()=>decide(t,false)));v.append(c)}
  if(!pending.length)v.append(node('p','Nenhuma sugestão aguardando decisão.','empty'));
 }
}
function id(cat){const p=cat==='Trabalho'?'T':'V';return p+String(Math.max(0,...tasks.map(t=>t.a[0]).filter(x=>new RegExp('^'+p+'[0-9]+$').test(x)).map(x=>Number(x.slice(1))))+1).padStart(4,'0')}
const batch=data=>api('/values:batchUpdate',{valueInputOption:'RAW',data});
async function append(a){if(demo){tasks.push({row:tasks.length+2,a});return}await api('/values/'+encodeURIComponent("'Pendências'!A:M")+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{values:[a]})}
async function status(t,st){if(!demo)await load();const x=tasks.find(a=>a.a[0]===t.a[0]);if(!x)throw Error('Tarefa não encontrada.');const date=stamp();if(demo){x.a[7]=st;x.a[10]=date;x.a[11]=st==='Concluída'?date:''}else await batch([{range:"'Pendências'!H"+x.row,values:[[st]]},{range:"'Pendências'!K"+x.row+':L'+x.row,values:[[date,st==='Concluída'?date:'']]}]);await load()}
function setEstimate(n){const value=estimate(n);$('estimateHours').value=value===null?'':String(Math.floor(value/60));$('estimateMinutes').value=value===null?'':String(value%60);syncPresets()}
function editorEstimate(){const h=$('estimateHours').value,m=$('estimateMinutes').value;if(h===''&&m==='')return '';const hours=Number(h||0),mins=Number(m||0),n=hours*60+mins;if(!Number.isInteger(hours)||!Number.isInteger(mins)||hours<0||hours>168||mins<0||mins>59||n>10080)throw Error('Informe uma estimativa válida de até 168h.');return n||''}
function syncPresets(){let n;try{n=editorEstimate()}catch{n=''}document.querySelectorAll('[data-estimate]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.estimate)===n)))}
$('estimatePresets').onclick=e=>{const b=e.target.closest('[data-estimate]');if(b)setEstimate(Number(b.dataset.estimate))};$('estimateHours').oninput=syncPresets;$('estimateMinutes').oninput=syncPresets;
function openEditor(t=null){editing=t;$('editTitle').textContent=t?'Editar tarefa':'Nova tarefa';$('description').value=t?.a[2]||'';$('category').value=t?.a[1]||'Trabalho';$('category').disabled=!!t;$('priority').value=t?.a[6]||'Média';setEstimate(t?.a[5]||'');const d=deadline(t?.a[4]);$('due').value=d?.day||'';$('clock').value=d?.time||'';$('editorError').hidden=true;$('editor').showModal()}
$('add').onclick=()=>openEditor();$('close').onclick=()=>$('editor').close();
$('form').onsubmit=e=>{e.preventDefault();if(busy)return;busy=true;const save=$('saveTask');save.disabled=true;$('editorError').hidden=true;(async()=>{try{const desc=$('description').value.trim(),cat=$('category').value,priority=$('priority').value,min=editorEstimate(),due=$('due').value+($('due').value&&$('clock').value?' '+$('clock').value:'');if(!desc)throw Error('Informe a descrição.');if($('clock').value&&!$('due').value)throw Error('Informe a data do prazo ou remova a hora.');if(!demo)await load();if(editing){const t=tasks.find(x=>x.a[0]===editing.a[0]);if(!t)throw Error('Tarefa não encontrada.');if(demo)Object.assign(t.a,{2:desc,4:due,5:min,6:priority,10:stamp()});else await batch([{range:"'Pendências'!C"+t.row,values:[[desc]]},{range:"'Pendências'!E"+t.row+':G'+t.row,values:[[due,min,priority]]},{range:"'Pendências'!K"+t.row,values:[[stamp()]]}])}else await append([id(cat),cat,desc,stamp(),due,min,priority,'Pendente','Daily','',stamp(),'','']);await load();$('editor').close();note('Tarefa salva.');}catch(e){$('editorError').textContent=e.message||'Não foi possível salvar.';$('editorError').hidden=false;}finally{busy=false;save.disabled=false}})()};
async function decide(t,approve){if(!demo)await load();const s=suggestions.find(x=>x.a[0]===t.a[0]);if(!s||s.a[9]!=='Aguardando aprovação')throw Error('Sugestão já processada.');if(approve&&!tasks.some(x=>x.a[9]===s.a[0]))await append([id(s.a[1]),s.a[1],s.a[2],stamp(),s.a[4]||'',s.a[5]||'',s.a[6]||'Média','Pendente','Sugestão',s.a[0],stamp(),'','']);if(demo)s.a[9]=approve?'Aprovada':'Rejeitada';else await batch([{range:"'Sugestões'!J"+s.row,values:[[approve?'Aprovada':'Rejeitada']]}]);await load()}
// A suspensão da tela não encerra a sessão. Tokens permanecem apenas em memória.
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&!demo&&token){if(Date.now()>=expires){reset();note('Sessão expirada. Conecte novamente.')}else render();}});
window.addEventListener('pageshow',()=>{if(!demo&&token&&Date.now()>=expires){reset();note('Sessão expirada. Conecte novamente.')}});

/* Focus persistence — all writes target the currently authorized private spreadsheet. */
async function focusAccess(s){
  if(s.demo)return;
  if(!s.file||(file&&file!==s.file))throw Error('A planilha da sessão não corresponde à conexão atual.');
  const reconnect=!token||Date.now()>=expires||!file;
  if(!token||Date.now()>=expires)await auth();
  file=s.file;demo=false;
  const m=await api('?fields=properties(title),sheets(properties(sheetId,title))');
  if(m.properties?.title!=='Gestor Pessoal — Trabalho e Vida')throw Error('Planilha incompatível.');
  if(reconnect){await load();show();}
  return m;
}
const focusTables=[
  {name:'Sessões de foco',last:'P',header:['ID sessão','Data','ID pendência','Atividade','Resultado esperado','Início','Fim','Planejado (min)','Foco efetivo (min)','Pausa (min)','Interrupções','Resultado','Ponto de retomada','Preparação','Encerramento','Origem']},
  {name:'Estacionamento',last:'G',header:['ID pensamento','ID sessão','Registrado em','Pensamento','Status','Referência','Origem']}
];
async function focusRead(){
  const q=focusTables.map(t=>'ranges='+encodeURIComponent("'"+t.name+"'!A1:"+t.last)).join('&');
  const d=await api('/values:batchGet?valueRenderOption=UNFORMATTED_VALUE&'+q);
  const v=d.valueRanges||[];
  if(v.length!==2||focusTables.some((t,i)=>JSON.stringify(v[i].values?.[0])!==JSON.stringify(t.header)))throw Error('Estrutura das abas de foco incompatível.');
  return v.map(r=>r.values.slice(1));
}
function equalFocusRow(actual,wanted,thought=false){
  return wanted.every((v,i)=>thought&&(i===4||i===5)?true:String(actual[i]??'')===String(v??''));
}
function focusRowData(row){return {values:row.map(v=>v===''?{}:{userEnteredValue:typeof v==='number'?{numberValue:v}:{stringValue:String(v)}})};}
async function focusSave(s,row,thoughts){
  if(s.demo){focusRows=[...(focusRows||[]),{a:row}];render();return;}
  const m=await focusAccess(s);
  const data=await focusRead(), expected=[[row],thoughts], requests=[];
  for(let i=0;i<2;i++){
    const sheet=m.sheets?.find(sh=>sh.properties?.title===focusTables[i].name)?.properties;
    if(!sheet)throw Error('Aba de foco não encontrada.');
    const missing=[];
    for(const r of expected[i]){
      const found=data[i].filter(x=>x[0]===r[0]);
      if(found.length>1||found.length===1&&!equalFocusRow(found[0],r,i===1))throw Error('Conflito no registro '+r[0]+'. Não vou duplicar.');
      if(!found.length)missing.push(r);
    }
    if(missing.length)requests.push({appendCells:{sheetId:sheet.sheetId,rows:missing.map(focusRowData),fields:'userEnteredValue'}});
  }
  if(requests.length)await api(':batchUpdate',{requests});
  const check=await focusRead();
  if(expected.some((list,i)=>list.some(r=>{const hits=check[i].filter(x=>x[0]===r[0]);return hits.length!==1||!equalFocusRow(hits[0],r,i===1)})))throw Error('Não foi possível verificar todos os registros de foco.');
  focusRows=check[0].map(a=>({a}));render();
}
async function focusComplete(s){
  if(!s.taskId)throw Error('Nenhuma pendência associada.');
  if(!s.demo)await focusAccess(s);
  if(!s.demo)await load();
  const x=tasks.find(t=>t.a[0]===s.taskId);
  if(!x)throw Error('Pendência não encontrada.');
  if(x.a[7]==='Cancelada')throw Error('A pendência foi cancelada. Consulte o checklist.');
  if(x.a[7]!=='Concluída')await status(x,'Concluída');
  const check=tasks.find(t=>t.a[0]===s.taskId);
  if(check?.a[7]!=='Concluída')throw Error('Não foi possível verificar a conclusão.');
}
const focusMode=initFocus({context:()=>({file,demo,tasks,agenda}),save:focusSave,complete:focusComplete});

if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
