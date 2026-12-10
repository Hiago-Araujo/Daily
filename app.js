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
const dayFormatter=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}),timeFormatter=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}),headerFormatter=new Intl.DateTimeFormat('pt-BR',{dateStyle:'full',timeZone:'America/Sao_Paulo'});
const today=()=>dayFormatter.format(new Date());
const note=x=>$('notice').textContent=x;
let undoRecord=null,undoTimer=null,feedbackTimer=null;
const pendingOps=new Map();let syncTimer=null,flushing=false,syncUncertain=false,refreshing=false,lastSync=0,sessionVersion=0,mutationVersion=0,syncConfirmedUntil=0,syncSuccessTimer=null;const selectedSuggestions=new Set();const searches={tasks:'',history:'',triage:''};
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
const btn=(text,fn,label)=>{const b=node('button',text);b.type='button';b.onclick=()=>run(fn,label);return b};
function feedback(kind,text,auto=false){clearTimeout(feedbackTimer);const box=$('operationFeedback');box.hidden=!text;box.dataset.kind=kind;$('operationMessage').textContent=text;$('operationSpinner').hidden=kind!=='loading';$('operationDismiss').hidden=kind==='loading';if(auto&&text)feedbackTimer=setTimeout(()=>{if(!busy)box.hidden=true},5500)}
function syncUI(){
 const count=pendingOps.size,el=$('syncState'),confirmed=Date.now()<syncConfirmedUntil;el.hidden=!count&&!syncUncertain&&!confirmed;el.dataset.kind=syncUncertain?'error':count?'pending':'success';
 el.textContent=syncUncertain?'Revisar sincronização':count?'Sincronizando '+count+'…':confirmed?'Sincronizado':'';
 for(const id of ['add','focusOpen'])$(id).disabled=busy||count>0||syncUncertain;
 $('logout').disabled=busy||count>0;
 $('refresh').disabled=busy||count>0;
 $('undoComplete').disabled=busy||syncUncertain;
}
function setBusy(value){
 if(value&&!busy)mutationVersion++;busy=value;document.body.classList.toggle('operation-busy',value);$('view').setAttribute('aria-busy',String(value));
 for(const id of ['connect','chooseSheet','demo','saveAddress','saveTask','close'])$(id).disabled=value;
 for(const b of document.querySelectorAll('#view button,#view input[type="checkbox"]')){
  const completion=b.classList.contains('task-check');
  b.disabled=value||b.dataset.disabled==='true'||(syncUncertain||pendingOps.size>0)&&!completion||completion&&(syncUncertain||pendingOps.has(b.dataset.taskId));
 }
 syncUI()
}
async function run(fn,label='Processando…',success=''){
 if(busy)return;
 if(pendingOps.size){feedback('info','Aguarde a sincronização das conclusões para realizar esta ação.');return}
 if(syncUncertain&&fn!==load){feedback('error','Atualize os dados antes de realizar novas alterações.');return}
 setBusy(true);try{note('');feedback('loading',label);const result=await fn();if(success)feedback('success',success,true);else if($('operationFeedback').dataset.kind==='loading')feedback('info','');return result}catch(e){feedback('error',e.message||'Não foi possível concluir.');}finally{setBusy(false)}
}
$('operationDismiss').onclick=()=>feedback('info','');
function clearUndo(){clearTimeout(undoTimer);undoRecord=null;$('undoBar').hidden=true}
function offerUndo(record){clearUndo();undoRecord=record;updateUndoLabel();$('undoBar').hidden=false;undoTimer=setTimeout(clearUndo,30000)}
function updateUndoLabel(){if(undoRecord)$('undoMessage').textContent=(pendingOps.has(undoRecord.id)?'Conclusão pendente de sincronização: ':'Tarefa concluída: ')+undoRecord.title}
$('undoDismiss').onclick=clearUndo;
$('undoComplete').onclick=()=>{if(!busy&&!syncUncertain)undoCompletion().catch(e=>feedback('error',e.message||'Não foi possível desfazer.'))};

function reset(){sessionVersion++;syncConfirmedUntil=0;clearTimeout(syncSuccessTimer);clearTimeout(syncTimer);syncTimer=null;pendingOps.clear();syncUncertain=false;lastSync=0;clearUndo();syncUI();selectedSuggestions.clear();for(const k of Object.keys(searches))searches[k]='';$('taskSearch').value='';token='';expires=0;file='';demo=false;tasks=[];suggestions=[];agenda=[];focusRows=null;editing=null;tab='tasks';taskView='list';taskFilter='today';$('appMenu').open=false;for(const k of ['deadlineFilter','categoryFilter','durationFilter'])$(k).value='all';$('description').value='';$('view').replaceChildren();$('metrics').replaceChildren();$('editor').close();$('dashboard').hidden=true;$('tools').hidden=true;$('login').hidden=false}
function auth(){return new Promise((ok,fail)=>{if(!window.google?.accounts?.oauth2)return fail(Error('Google Identity indisponível.'));google.accounts.oauth2.initTokenClient({client_id:CLIENT_ID,scope,callback:r=>{if(r.error)return fail(Error(r.error));token=r.access_token;expires=Date.now()+Number(r.expires_in||3600)*1000;ok()},error_callback:()=>fail(Error('Autorização cancelada ou bloqueada.'))}).requestAccessToken({prompt:''})})}
function pick(){return new Promise((ok,fail)=>{if(!window.gapi)return fail(Error('Picker indisponível.'));gapi.load('picker',{callback:()=>{try{new google.picker.PickerBuilder().addView(new google.picker.DocsView(google.picker.ViewId.SPREADSHEETS)).setDeveloperKey(PICKER_KEY).setOAuthToken(token).setAppId(PROJECT_NUMBER).setOrigin(location.origin).setCallback(d=>{if(d.action===google.picker.Action.PICKED)ok(d.docs[0].id);if(d.action===google.picker.Action.CANCEL)fail(Error('Seleção cancelada.'))}).build().setVisible(true)}catch(e){fail(e)}},onerror:()=>fail(Error('Picker indisponível.')),timeout:15000,ontimeout:()=>fail(Error('Tempo limite do Picker.'))})})}
async function api(path,body,method='POST'){if(!token||Date.now()>=expires){reset();throw Error('Sessão expirada. Conecte novamente.')}const res=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(file)+path,{method:body===undefined?'GET':method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});if(res.status===401){reset();throw Error('Sessão expirada.')}if(!res.ok){const err=Error('Sheets: '+res.status+' '+((await res.json().catch(()=>({}))).error?.message||''));err.status=res.status;throw err;}return res.json()}
const ranges=["'Pendências'!A1:M","'Sugestões'!A1:J","'Agenda diária'!A1:J"];
const rows=v=>(v||[]).slice(1).map((a,i)=>({a,row:i+2})).filter(x=>x.a[0]);
async function snapshot(request=api){
 const get=rs=>request('/values:batchGet?'+rs.map(r=>'ranges='+encodeURIComponent(r)).join('&'));
 let d,withFocus=true;try{d=await get([...ranges,"'Sessões de foco'!A1:P"])}catch(e){if(e.status!==400&&e.status!==404)throw e;withFocus=false;d=await get(ranges)}
 const v=d.valueRanges||[];if(v.length!==(withFocus?4:3)||v[0].values?.[0]?.[0]!=='ID'||v[1].values?.[0]?.[0]!=='ID'||v[2].values?.[0]?.[0]!=='Data')throw Error('Estrutura da planilha incompatível.');
 const [t,s,a]=v.slice(0,3).map(x=>rows(x.values)),f=withFocus&&v[3].values?.[0]?.[0]==='ID sessão'&&v[3].values[0][8]==='Foco efetivo (min)'?rows(v[3].values):null;
 return {tasks:t,suggestions:s,agenda:a,focusRows:f};
}
function adoptSnapshot(s){const changed=JSON.stringify([tasks,suggestions,agenda,focusRows])!==JSON.stringify([s.tasks,s.suggestions,s.agenda,s.focusRows]);({tasks,suggestions,agenda,focusRows}=s);lastSync=Date.now();return changed}
async function load(){if(!demo){if(pendingOps.size)throw Error('Sincronização em andamento.');adoptSnapshot(await snapshot());syncUncertain=false;}render()}

function show(){$('login').hidden=true;$('dashboard').hidden=false;$('tools').hidden=false;render()}
async function connect(usePicker=false){try{if(!token||Date.now()>=expires)await auth();const address=parseAddress($('sheetAddress').value)||savedAddress();if(usePicker||!address){if(!usePicker){$('connectionSettings').open=true;throw Error('Informe o endereço da planilha ou autorize pelo Picker.');}if(PICKER_KEY==='COLE_A_CHAVE_AQUI')throw Error('Chave Picker não configurada.');file=await pick();}else file=address;const m=await api('?fields=properties(title)');if(m.properties.title!=='Gestor Pessoal — Trabalho e Vida')throw Error('Selecione somente a planilha do Daily.');await load();saveAddress(file);show();}catch(e){reset();if(e.status===403||e.status===404){$('connectionSettings').open=true;throw Error('A planilha não está acessível para esta conta/aplicação. Autorize pelo Picker em uma rede permitida ou consulte a TI.');}throw e;}}
$('connect').onclick=()=>run(()=>connect(false),'Conectando ao Google…','Conexão realizada.')
$('chooseSheet').onclick=()=>run(()=>connect(true),'Autorizando planilha…','Planilha conectada.')
$('demo').onclick=()=>run(()=>{demo=true;tasks=[{row:2,a:['T0001','Trabalho','Exemplo: revisar documento',today(),'','30','Alta','Pendente']},{row:3,a:['V0001','Vida','Exemplo: organizar compras',today(),'','20','Média','Pendente']}];suggestions=[{row:2,a:['S0001','Vida','Exemplo: confirmar compromisso',today(),'','10','Média','Demo','','Aguardando aprovação']}];const version=stamp();agenda=[{a:[today(),'09:00','09:30','Exemplo: revisar documento','T0001','Trabalho','Tarefa','Exemplo de planejamento',version,'Demo']},{a:[today(),'09:30','09:50','Exemplo: organizar compras','V0001','Vida','Tarefa','Exemplo de planejamento',version,'Demo']}];focusRows=[];show();note('Demonstração: dados fictícios.')});
$('logout').onclick=()=>{if(pendingOps.size){feedback('info','Aguarde a sincronização antes de sair.');return;}if(focusMode.hasUnsaved()){note('Encerre e salve a sessão de foco antes de sair.');return;}const t=token;reset();if(t)google.accounts.oauth2.revoke(t,()=>{});note('Sessão encerrada.')};
// Navigation and date/duration presentation.
$('refresh').onclick=()=>{$('appMenu').open=false;run(load,'Atualizando dados…','Dados atualizados.')};
$('compact').onclick=()=>{const compact=document.body.classList.toggle('compact');$('compact').setAttribute('aria-pressed',String(compact));$('appMenu').open=false;};
$('nav').onclick=e=>{const b=e.target.closest('[data-tab]');if(b){tab=b.dataset.tab;$('taskSearch').value=searches[tab]||'';render();}};
$('viewSwitch').onclick=e=>{const b=e.target.closest('[data-view]');if(b){taskView=b.dataset.view;render();}};
$('quickFilters').onclick=e=>{const b=e.target.closest('[data-filter]');if(b){taskFilter=b.dataset.filter;render();}};
$('clearFilters').onclick=()=>{for(const k of ['deadlineFilter','categoryFilter','durationFilter'])$(k).value='all';render()};
for(const k of ['deadlineFilter','categoryFilter','durationFilter'])$(k).onchange=render;
function normalized(s){return String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()}
function matchesSearch(t,query){const words=normalized(query).split(/\s+/).filter(Boolean);const hay=normalized([t.a[0],t.a[2]].join(' '));return words.every(word=>hay.includes(word))}
function clearAllFilters(){taskFilter='all';for(const k of ['deadlineFilter','categoryFilter','durationFilter'])$(k).value='all';searches[tab]='';$('taskSearch').value='';render()}
$('taskSearch').oninput=()=>{searches[tab]=$('taskSearch').value;render()};
$('clearSearch').onclick=()=>{searches[tab]='';$('taskSearch').value='';render();$('taskSearch').focus()};
$('clearAllFilters').onclick=clearAllFilters;
function filterState(){
 const out=[],labels={today:'Hoje',late:'Atrasadas',quick:'Rápidas'};
 if(taskFilter!=='all')out.push({label:labels[taskFilter],clear:()=>{taskFilter='all'}});
 const names={deadlineFilter:{today:'Vencem hoje',week:'Próximos 7 dias',none:'Sem prazo'},categoryFilter:{Trabalho:'Trabalho',Vida:'Vida'},durationFilter:{quick:'Menos de 5min'}};
 for(const id of Object.keys(names)){const val=$(id).value;if(val!=='all')out.push({label:names[id][val]||val,clear:()=>{$(id).value='all'}})}
 return out;
}
function renderFilterSummary(){
 const searchVisible=tab!=='tasks'||taskView==='list';$('searchPanel').hidden=!searchVisible;$('clearSearch').hidden=!searches[tab];$('resultCount').textContent='';
 const filters=tab==='tasks'&&taskView==='list'?filterState():[];
 $('filterSummary').hidden=!filters.length;$('activeFilters').replaceChildren(...filters.map(f=>{const b=node('button',f.label+' ×','filter-remove');b.type='button';b.setAttribute('aria-label','Remover filtro '+f.label);b.onclick=()=>{f.clear();render()};return b}));
 const extra=filters.filter(f=>!['Hoje','Atrasadas','Rápidas'].includes(f.label)).length;const summary=$('extraFilters').querySelector('summary');if(summary)summary.textContent='Mais filtros'+(extra?' ('+extra+')':'');
}
function countResults(n,total){$('resultCount').textContent=n+' de '+total+' '+(tab==='triage'?'sugestões':'atividades')}

const active=t=>!['Concluída','Cancelada'].includes(t.a[7]);
const executable=t=>active(t)&&t.a[7]!=='Aguardando terceiro';
const zone='America/Sao_Paulo';
function localDate(ms){return dayFormatter.format(new Date(ms))}
function localTime(ms){return timeFormatter.format(new Date(ms))}
const dateCache=new Map();
function dateValue(value){const key=String(value??'');if(dateCache.has(key))return dateCache.get(key);const parsed=parseDateValue(value);if(dateCache.size>=3000)dateCache.clear();dateCache.set(key,parsed);return parsed}
function parseDateValue(value){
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
// Daily progress counts today's deadlines and undated tasks completed today.
function dailyProgress(list,day=today()){
 let dueToday=0,doneDueToday=0,doneWithoutDue=0;
 for(const t of list){
  const a=t.a;if(a[7]==='Cancelada')continue;
  const due=String(a[4]??'').trim(),completedToday=a[7]==='Concluída'&&dateValue(a[11])?.day===day;
  if(deadline(due)?.day===day){dueToday++;if(completedToday)doneDueToday++;}
  else if(!due&&completedToday)doneWithoutDue++;
 }
 return {done:doneDueToday+doneWithoutDue,total:dueToday+doneWithoutDue,dueToday,doneDueToday,doneWithoutDue};
}
function renderSummary(plan,open){
 const box=$('metrics'),{done,total:dayTotal,doneWithoutDue}=dailyProgress(tasks),scope=open.filter(t=>isToday(t,plan)&&executable(t)),unknown=scope.filter(t=>estimate(t.a[5])===null).length,total=scope.reduce((n,t)=>n+(estimate(t.a[5])||0),0);
 const progress=node('div',null,'day-progress');progress.append(node('span','Progresso de hoje','day-label'));
 if(dayTotal>0){
  progress.append(node('strong',done+' de '+dayTotal+' concluídas'));
  const bar=node('div',null,'day-track'),fill=node('div');fill.style.width=(done/dayTotal*100)+'%';bar.append(fill);bar.setAttribute('role','progressbar');bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax',String(dayTotal));bar.setAttribute('aria-valuenow',String(done));bar.setAttribute('aria-label','Progresso de hoje: prazos de hoje e tarefas sem prazo concluídas hoje');progress.append(bar);
  progress.append(node('small','Prazos de hoje + sem prazo feitas hoje'+(doneWithoutDue?' ('+doneWithoutDue+' sem prazo)':'')));
 }else{progress.append(node('strong','0 concluídas'),node('small','Nenhuma tarefa com prazo hoje ou sem prazo concluída hoje.'))}
 const stats=node('div',null,'day-stats'),focus=focusRows===null?'—':duration(focusRows.filter(t=>dateValue(t.a[1])?.day===today()).reduce((n,t)=>n+(estimate(t.a[8])||0),0),true);
 stats.append(metric('Estimativa das pendências de hoje',scope.length&&total===0&&unknown?'Não estimada':duration(total,true),unknown?unknown+' sem estimativa':'Não é tempo restante medido'),metric('Atrasadas',String(open.filter(overdue).length),'Em todo o checklist'),metric('Foco realizado',focus,focusRows===null?'Dados indisponíveis':'Sessões registradas hoje'));
 box.replaceChildren(progress,stats)
}
function taskCard(t,history=false){
 const a=t.a,c=node('article',null,'task-card'+(overdue(t)?' late':'')+(history?' history-card':'')),d=node('div',null,'task-content');
 if(!history){
  const check=node('button','','task-check');check.type='button';check.dataset.taskId=a[0];check.setAttribute('aria-label','Concluir '+a[2]);check.onclick=()=>completeWithUndo(t);c.append(check);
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
 if(history)menu.append(btn('Reabrir',async()=>{await status(t,'Pendente');feedback('success','Tarefa reaberta.',true)}));else{
  menu.append(btn('Editar',()=>openEditor(t)));
  for(const st of ['Pendente','Em andamento','Aguardando terceiro','Cancelada'])if(st!==a[7])menu.append(btn(st==='Cancelada'?'Cancelar tarefa':'Marcar: '+st,()=>{if(st==='Cancelada'&&!window.confirm('Cancelar esta tarefa? Ela ficará no histórico.'))return;return status(t,st).then(()=>feedback('success','Status atualizado.',true))}));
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
 try{
 const open=tasks.filter(active),pending=suggestions.filter(t=>t.a[9]==='Aguardando aprovação'),plan=planToday();
 $('date').textContent=headerFormatter.format(new Date())+(demo?' · Demonstração':'');
 $('triageCount').hidden=!pending.length;$('triageCount').textContent=String(pending.length);
 $('dailySummary').hidden=tab!=='tasks';$('taskControls').hidden=tab!=='tasks';$('taskFilters').hidden=tab!=='tasks'||taskView==='agenda';
 document.querySelectorAll('[data-tab]').forEach(b=>{const selected=b.dataset.tab===tab;b.classList.toggle('active',selected);if(selected)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
 document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===taskView)));
 document.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===taskFilter)));
 const v=$('view');v.replaceChildren();renderFilterSummary();
 if(tab==='tasks'){
  renderSummary(plan,open);
  $('taskSubtitle').textContent=taskView==='agenda'?'Planejamento de hoje, independente dos filtros da lista.':'Hoje inclui o planejamento, vencimentos de hoje e atrasos.';
  if(taskView==='agenda'){showAgenda(v,plan,open);return;}
  const visible=open.filter(t=>filtered(t,plan)&&matchesSearch(t,searches.tasks)).sort(sortTasks);countResults(visible.length,open.length);
  for(const cat of ['Trabalho','Vida'])groupTasks(v,cat,visible.filter(t=>t.a[1]===cat&&executable(t)));
  groupTasks(v,'Aguardando terceiros',visible.filter(t=>!executable(t)));
  if(!visible.length){const empty=node('div',null,'empty');empty.append(node('p',searches.tasks?'Nenhuma atividade encontrada com esta pesquisa e filtros.':taskFilter==='today'?'Nenhuma pendência para hoje neste filtro. Consulte Todas para ver o restante.':'Nenhuma pendência neste filtro.'),(()=>{const b=node('button','Limpar pesquisa e filtros');b.type='button';b.onclick=clearAllFilters;return b})());v.append(empty)}
 }else if(tab==='history'){
  v.append(node('h2','Histórico'),node('p','Concluídas e canceladas · atualização mais recente primeiro.','subtle'));const history=tasks.filter(t=>!active(t)),list=sortedHistory(history.filter(t=>matchesSearch(t,searches.history)));countResults(list.length,history.length);let last=null;
  for(const t of list){const day=updated(t)?.day||'unknown';if(day!==last){v.append(node('h3',day==='unknown'?'Sem data registrada':day===today()?'Hoje · '+day.split('-').reverse().join('/'):day.split('-').reverse().join('/'),'history-group'));last=day;}v.append(taskCard(t,true))}
  if(!list.length)v.append(node('p',searches.history?'Nenhuma atividade corresponde à pesquisa.':'Nenhuma atividade no histórico.','empty'));
 }else{
  renderTriage(v,pending);

 }
 }finally{setBusy(busy)}
}
function renderTriage(v,pending){
 const currentIds=new Set(pending.map(t=>t.a[0]));for(const id of selectedSuggestions)if(!currentIds.has(id))selectedSuggestions.delete(id);
 const visible=pending.filter(t=>matchesSearch(t,searches.triage));countResults(visible.length,pending.length);
 v.append(node('h2','Triagem'),node('p','Revise o contexto das sugestões antes de decidir. Aprovar adiciona ao checklist; rejeitar mantém apenas o registro da sugestão.','subtle'));
 if(!pending.length){v.append(node('p','Nenhuma sugestão aguardando decisão.','empty'));return;}
 const toolbar=node('div',null,'triage-toolbar'),selection=node('label',null,'triage-select-all'),all=node('input');all.type='checkbox';all.setAttribute('aria-label','Selecionar sugestões visíveis');selection.append(all,node('span','Selecionar visíveis'));const count=node('span','','triage-selection-count'),actions=node('div',null,'triage-batch-actions'),approve=btn('Aprovar selecionadas',()=>decideMany([...selectedSuggestions],true),'Aprovando sugestões…'),reject=btn('Rejeitar selecionadas',()=>decideMany([...selectedSuggestions],false),'Rejeitando sugestões…'),clear=node('button','Limpar seleção','text-action');clear.type='button';reject.className='secondary';
 actions.append(approve,reject,clear);toolbar.append(selection,count,actions);v.append(toolbar);
 const boxes=[];
 function updateSelection(){const selectedVisible=visible.filter(t=>selectedSuggestions.has(t.a[0])).length;all.checked=visible.length>0&&selectedVisible===visible.length;all.indeterminate=selectedVisible>0&&selectedVisible<visible.length;all.disabled=busy||!visible.length;all.dataset.disabled=String(!visible.length);count.textContent=selectedSuggestions.size+' selecionada(s)'+(selectedSuggestions.size>selectedVisible?' · '+(selectedSuggestions.size-selectedVisible)+' fora da pesquisa':'');for(const [id,b] of boxes)b.checked=selectedSuggestions.has(id);for(const b of [approve,reject,clear]){b.dataset.disabled=String(!selectedSuggestions.size);b.disabled=busy||!selectedSuggestions.size}}
 all.onchange=()=>{for(const t of visible){if(all.checked)selectedSuggestions.add(t.a[0]);else selectedSuggestions.delete(t.a[0])}updateSelection()};
 clear.onclick=()=>{selectedSuggestions.clear();updateSelection()};
 for(const t of visible){
  const a=t.a,c=node('article',null,'task-card triage-card'),check=node('input'),label=node('label',null,'triage-checkbox');check.type='checkbox';check.setAttribute('aria-label','Selecionar '+a[0]+': '+a[2]);check.onchange=()=>{if(check.checked)selectedSuggestions.add(a[0]);else selectedSuggestions.delete(a[0]);updateSelection()};boxes.push([a[0],check]);label.append(check);
  const content=node('div',null,'triage-content'),meta=node('div',null,'task-meta'),tags=node('div',null,'task-tags');
  content.append(node('strong',a[2],'task-title'));meta.append(node('span',a[0]+' · '+a[1]),node('span',duration(a[5])));content.append(meta);tags.append(node('span','Prioridade '+(a[6]||'não definida'),a[6]==='Alta'?'tag high':'tag neutral'));content.append(tags);
  const details=node('dl',null,'triage-context');for(const [key,val] of [['Prazo',a[4]?(dateValue(a[4])?dateLabel(dateValue(a[4])):a[4]):'Sem prazo'],['Identificada',a[3]?(dateValue(a[3])?dateLabel(dateValue(a[3])):a[3]):'Não informada'],['Origem',a[7]||'Não informada'],['Referência',a[8]||'Não informada']]){details.append(node('dt',key),node('dd',val))}content.append(details);
  const reference=String(a[8]||'').match(/\b[TV]\d{4,}\b/g)||[],related=tasks.filter(t=>reference.includes(t.a[0]));if(related.length)content.append(node('p','Possível relação com '+related.map(t=>t.a[0]+' ('+t.a[7]+')').join(', ')+'. Confira antes de aprovar como nova tarefa.','triage-warning'));
  const buttons=node('div',null,'triage-card-actions');const ap=btn('Aprovar',()=>decideMany([a[0]],true),'Aprovando sugestão…'),re=btn('Rejeitar',()=>decideMany([a[0]],false),'Rejeitando sugestão…');re.className='secondary';buttons.append(ap,re);content.append(buttons);c.append(label,content);v.append(c)
 }
 if(!visible.length)v.append(node('p','Nenhuma sugestão corresponde à pesquisa.','empty'));updateSelection();
}
function id(cat){const p=cat==='Trabalho'?'T':'V';return p+String(Math.max(0,...tasks.map(t=>t.a[0]).filter(x=>new RegExp('^'+p+'[0-9]+$').test(x)).map(x=>Number(x.slice(1))))+1).padStart(4,'0')}
const batch=data=>api('/values:batchUpdate',{valueInputOption:'RAW',data});
async function append(a){if(demo){tasks.push({row:tasks.length+2,a});return}await api('/values/'+encodeURIComponent("'Pendências'!A:M")+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{values:[a]})}
async function status(t,st){
 if(!demo)await load();const x=tasks.find(a=>a.a[0]===t.a[0]);if(!x)throw Error('Tarefa não encontrada.');
 const prior={id:x.a[0],title:x.a[2],state:x.a[7],completed:x.a[11]||'',file,demo};if(prior.state===st)return null;
 if(st==='Concluída'&&!active(x))throw Error('Esta tarefa já foi encerrada. Atualize a lista.');
 const date=stamp(),completed=st==='Concluída'?date:'';
 await writeStatus(x,st,date,completed);const checked=tasks.find(t=>t.a[0]===prior.id);
 if(checked?.a[7]!==st||String(checked.a[10]||'')!==date||String(checked.a[11]||'')!==completed)throw Error('Não foi possível confirmar a atualização. Atualize os dados antes de tentar novamente.');
 return {...prior,after:date};
}
async function writeStatus(t,state,date,completed){if(demo){t.a[7]=state;t.a[10]=date;t.a[11]=completed}else await batch([{range:"'Pendências'!H"+t.row,values:[[state]]},{range:"'Pendências'!K"+t.row+':L'+t.row,values:[[date,completed]]}]);await load()}
// Optimistic completion queue. Only the H, K and L cells are written.
function stateOf(a){return [String(a[7]??''),String(a[10]??''),String(a[11]??'')]}
function sameState(a,b){return a.every((v,i)=>v===b[i])}
function applyState(t,state){[t.a[7],t.a[10],t.a[11]]=state}
function taskFor(id){return tasks.find(t=>t.a[0]===id)}
function scopeNow(){return {file,token,demo,version:sessionVersion}}
function sameSession(s){return s.version===sessionVersion&&s.file===file&&s.demo===demo}
async function scopedApi(s,path,body){
 if(!sameSession(s)||!s.token||s.token!==token||Date.now()>=expires)throw Error('Autorização expirada. Atualize os dados após reconectar.');
 const res=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(s.file)+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+s.token,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 if(!res.ok){const err=Error('Sheets: '+res.status);err.status=res.status;throw err}return res.json()
}
function repaintOptimistic(){
 // Recalculate the affected view locally, without reading the server.
 render();updateUndoLabel();
}
function scheduleFlush(){if(flushing||syncTimer!==null||!pendingOps.size)return;syncTimer=setTimeout(()=>{syncTimer=null;flushQueue().catch(e=>{syncUncertain=true;feedback('error',e.message||'Falha na sincronização. Atualize os dados.');setBusy(busy)})},40)}
function completeWithUndo(t){
 if(busy||syncUncertain||pendingOps.has(t.a[0]))return;
 const x=taskFor(t.a[0]);if(!x||!active(x))return;
 const before=stateOf(x.a),time=stamp(),after=['Concluída',time,time];
 const op={id:x.a[0],title:x.a[2],row:x.row,before,after,scope:scopeNow(),phase:'queued',undoRequested:false,undo:false};
 mutationVersion++;syncConfirmedUntil=0;pendingOps.set(op.id,op);applyState(x,after);offerUndo({id:op.id,title:op.title,prior:before,after:time,scope:op.scope});repaintOptimistic();scheduleFlush();
}
async function undoCompletion(){
 const u=undoRecord;if(!u)throw Error('O prazo para desfazer terminou. Use Reabrir no histórico.');
 if(!sameSession(u.scope)){clearUndo();throw Error('A sessão mudou. Use o histórico.')}
 const x=taskFor(u.id),op=pendingOps.get(u.id);
 if(!x||x.a[7]!=='Concluída'||String(x.a[10]||'')!==u.after){clearUndo();throw Error('A tarefa foi alterada. Atualize os dados.')}
 mutationVersion++;
 if(op){
  if(op.phase==='queued'){pendingOps.delete(op.id);applyState(x,op.before);clearUndo();repaintOptimistic();feedback('success','Conclusão desfeita antes da gravação.',true);return}
  op.undoRequested=true;op.undoAfter=[u.prior[0],stamp(),u.prior[2]];applyState(x,op.undoAfter);clearUndo();repaintOptimistic();return;
 }
 const reverse={id:u.id,title:u.title,row:x.row,before:stateOf(x.a),after:[u.prior[0],stamp(),u.prior[2]],scope:scopeNow(),phase:'queued',undoRequested:false,undo:true};
 pendingOps.set(reverse.id,reverse);applyState(x,reverse.after);clearUndo();repaintOptimistic();scheduleFlush()
}
async function readOpRows(s,ops){
 const query=ops.map(op=>'ranges='+encodeURIComponent("'Pendências'!A"+op.row+':M'+op.row)).join('&');
 const d=await scopedApi(s,'/values:batchGet?'+query),v=d.valueRanges||[];if(v.length!==ops.length)throw Error('Não foi possível verificar as linhas.');
 return v.map(r=>r.values?.[0]||[])
}
function echoMatches(response,ops){
 const r=response.responses||[];if(r.length!==ops.length*2)return false;
 return ops.every((op,i)=>{
  const h=r[i*2]?.updatedData,k=r[i*2+1]?.updatedData;
  return h?.values?.[0]?.[0]===op.after[0]&&String(k?.values?.[0]?.[0]??'')===op.after[1]&&String(k?.values?.[0]?.[1]??'')===op.after[2]
 })
}
function successOp(op){
 if(pendingOps.get(op.id)!==op)return;
 pendingOps.delete(op.id);
 if(op.undoRequested){const x=taskFor(op.id);if(x){const inverse={...op,before:op.after,after:op.undoAfter,phase:'queued',undoRequested:false,undo:true};pendingOps.set(op.id,inverse)}}
}
function failOp(op,remote,uncertain=false){
 if(pendingOps.get(op.id)!==op)return;pendingOps.delete(op.id);
 const x=taskFor(op.id);if(x){if(remote?.[0]===op.id)x.a=remote.slice();else applyState(x,op.before)}
 if(undoRecord?.id===op.id)clearUndo();
 if(uncertain)syncUncertain=true;
}
async function flushQueue(){
 if(flushing||!pendingOps.size)return;flushing=true;
 const batchOps=[...pendingOps.values()].filter(o=>o.phase==='queued').slice(0,40),s=batchOps[0]?.scope;let failures=[],successes=0,changed=false;
 try{
  if(!s||!sameSession(s))return;
  batchOps.forEach(op=>op.phase='inflight');
  if(s.demo){for(const op of batchOps){successOp(op);successes++}return}
  let remote;
  try{remote=await readOpRows(s,batchOps)}catch(e){if(!sameSession(s))return;for(const op of batchOps){failOp(op,null,true);failures.push(op.id)}changed=true;return}
  if(!sameSession(s))return;
  const eligible=[];
  for(let i=0;i<batchOps.length;i++){
   const op=batchOps[i],a=remote[i];
   if(a[0]!==op.id||!sameState(stateOf(a),op.before)){failOp(op,a,a[0]!==op.id);failures.push(op.id);changed=true;continue}
   eligible.push(op)
  }
  if(!eligible.length)return;
  const data=eligible.flatMap(op=>[{range:"'Pendências'!H"+op.row,values:[[op.after[0]]]},{range:"'Pendências'!K"+op.row+':L'+op.row,values:[[op.after[1],op.after[2]]]}]);
  let response;
  try{response=await scopedApi(s,'/values:batchUpdate',{valueInputOption:'RAW',includeValuesInResponse:true,responseValueRenderOption:'FORMATTED_VALUE',data})}catch{}
  if(!sameSession(s))return;
  if(response&&echoMatches(response,eligible)){for(const op of eligible){successOp(op);successes++}return}
  // Unknown write result: read affected rows, never blindly retry.
  let check;
  try{check=await readOpRows(s,eligible)}catch{}
  if(!sameSession(s))return;
  for(let i=0;i<eligible.length;i++){
   const op=eligible[i],a=check?.[i];
   if(a?.[0]===op.id&&sameState(stateOf(a),op.after)){successOp(op);successes++}
   else{failOp(op,a,!a||a[0]!==op.id);failures.push(op.id);changed=true}
  }
 }finally{
  flushing=false;
  if(s&&sameSession(s)){
   if(syncUncertain){for(const op of [...pendingOps.values()]){failOp(op,null,true);failures.push(op.id)}changed=true}
   if(changed)repaintOptimistic();else{updateUndoLabel();setBusy(busy)}
   if(failures.length)feedback('error','Não confirmei a atualização de '+failures.join(', ')+'. '+(syncUncertain?'Atualize os dados antes de continuar.':'As tarefas foram reconciliadas com a planilha.'));
   else if(successes&&!pendingOps.size){syncConfirmedUntil=Date.now()+2200;clearTimeout(syncSuccessTimer);syncUI();syncSuccessTimer=setTimeout(syncUI,2250)}
   if(pendingOps.size)scheduleFlush()
  }
 }
}
async function backgroundRefresh(force=false){
 if(demo||!token||busy||pendingOps.size||flushing||refreshing||syncUncertain||$('editor').open||$('focusDialog').open||document.visibilityState!=='visible')return;
 if(Date.now()>=expires||!force&&Date.now()-lastSync<60000)return;
 refreshing=true;const s=scopeNow(),revision=mutationVersion;
 try{const fresh=await snapshot((p,b)=>scopedApi(s,p,b));if(!sameSession(s)||revision!==mutationVersion||busy||pendingOps.size||flushing||$('editor').open||$('focusDialog').open)return;if(adoptSnapshot(fresh))render()}
 catch(e){if(sameSession(s)&&revision===mutationVersion&&!busy&&!pendingOps.size){feedback('info','Não consegui atualizar em segundo plano. Seus dados locais foram mantidos.');}}
 finally{refreshing=false}
}
function setEstimate(n){const value=estimate(n);$('estimateHours').value=value===null?'':String(Math.floor(value/60));$('estimateMinutes').value=value===null?'':String(value%60);syncPresets()}
function editorEstimate(){const h=$('estimateHours').value,m=$('estimateMinutes').value;if(h===''&&m==='')return '';const hours=Number(h||0),mins=Number(m||0),n=hours*60+mins;if(!Number.isInteger(hours)||!Number.isInteger(mins)||hours<0||hours>168||mins<0||mins>59||n>10080)throw Error('Informe uma estimativa válida de até 168h.');return n||''}
function syncPresets(){let n;try{n=editorEstimate()}catch{n=''}document.querySelectorAll('[data-estimate]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.estimate)===n)))}
$('estimatePresets').onclick=e=>{const b=e.target.closest('[data-estimate]');if(b)setEstimate(Number(b.dataset.estimate))};$('estimateHours').oninput=syncPresets;$('estimateMinutes').oninput=syncPresets;
function openEditor(t=null){editing=t;$('editTitle').textContent=t?'Editar tarefa':'Nova tarefa';$('description').value=t?.a[2]||'';$('category').value=t?.a[1]||'Trabalho';$('category').disabled=!!t;$('priority').value=t?.a[6]||'Média';setEstimate(t?.a[5]||'');const d=deadline(t?.a[4]);$('due').value=d?.day||'';$('clock').value=d?.time||'';$('editorError').hidden=true;$('editor').showModal()}
$('add').onclick=()=>openEditor();$('close').onclick=()=>{if(!busy)$('editor').close()};$('editor').addEventListener('cancel',e=>{if(busy)e.preventDefault()});
$('form').onsubmit=e=>{e.preventDefault();if(busy||pendingOps.size||syncUncertain)return;setBusy(true);const save=$('saveTask');save.textContent='Salvando…';$('editorError').hidden=true;(async()=>{try{
 const desc=$('description').value.trim(),cat=$('category').value,priority=$('priority').value,min=editorEstimate(),due=$('due').value+($('due').value&&$('clock').value?' '+$('clock').value:'');if(!desc)throw Error('Informe a descrição.');if($('clock').value&&!$('due').value)throw Error('Informe a data do prazo ou remova a hora.');
 if(!demo)await load();let taskId;
 if(editing){const t=tasks.find(x=>x.a[0]===editing.a[0]);if(!t)throw Error('Tarefa não encontrada.');taskId=t.a[0];if(demo)Object.assign(t.a,{2:desc,4:due,5:min,6:priority,10:stamp()});else await batch([{range:"'Pendências'!C"+t.row,values:[[desc]]},{range:"'Pendências'!E"+t.row+':G'+t.row,values:[[due,min,priority]]},{range:"'Pendências'!K"+t.row,values:[[stamp()]]}])}
 else{taskId=id(cat);await append([taskId,cat,desc,stamp(),due,min,priority,'Pendente','Daily','',stamp(),'',''])}
 await load();const saved=tasks.filter(t=>t.a[0]===taskId);if(saved.length!==1||saved[0].a[2]!==desc||saved[0].a[4]!==due&&String(saved[0].a[4]||'')!==due||String(saved[0].a[5]||'')!==String(min)||saved[0].a[6]!==priority)throw Error('Não foi possível confirmar o salvamento. Atualize os dados antes de repetir.');
 $('editor').close();feedback('success','Tarefa salva e conferida.',true)
 }catch(e){$('editorError').textContent=e.message||'Não foi possível salvar.';$('editorError').hidden=false;feedback('error','Não foi possível confirmar o salvamento.');}finally{save.textContent='Salvar tarefa';setBusy(false)}})()};
async function decideMany(ids,approve){
 const requested=[...new Set(ids)];if(!requested.length)return;
 if(!demo)await load();
 const pending=requested.map(id=>suggestions.find(s=>s.a[0]===id&&s.a[9]==='Aguardando aprovação'));
 if(pending.some(s=>!s))throw Error('Uma ou mais sugestões já foram processadas. Revise a seleção atualizada.');
 const linkedById=new Map(), related=[];
 for(const s of pending){
  const linked=tasks.filter(t=>t.a[9]===s.a[0]);if(linked.length>1)throw Error('Há mais de uma tarefa vinculada a '+s.a[0]+'. Revise no ChatGPT antes de aprovar.');
  if(!approve&&linked.length)throw Error(s.a[0]+' já possui tarefa vinculada. Revise a situação antes de rejeitar.');
  linkedById.set(s.a[0],linked[0]);
  if(approve&&!linked.length){
   const refs=String(s.a[8]||'').match(/\b[TV]\d{4,}\b/g)||[];
   const similar=tasks.filter(t=>refs.includes(t.a[0])||normalized(t.a[2])===normalized(s.a[2])&&t.a[1]===s.a[1]);
   if(similar.length)related.push(s.a[0]+': '+similar.map(t=>t.a[0]+' ('+t.a[7]+')').join(', '));
  }
 }
 const within=new Map();if(approve)for(const s of pending){if(linkedById.get(s.a[0]))continue;const key=normalized(s.a[1])+'|'+normalized(s.a[2]);if(within.has(key))related.push(s.a[0]+' e '+within.get(key)+': descrições iguais');else within.set(key,s.a[0])}
 if(related.length&&!window.confirm('Possível duplicidade:\n'+related.join('\n')+'\n\nAprovar como tarefas separadas?')){feedback('info','Nenhuma sugestão alterada.');return}
 if(!approve&&!window.confirm('Rejeitar '+pending.length+' sugestão(ões)? Elas permanecerão registradas.')){feedback('info','Nenhuma sugestão alterada.');return}
 if(approve&&pending.length>1&&!window.confirm('Aprovar '+pending.length+' sugestões selecionadas?')){feedback('info','Nenhuma sugestão alterada.');return}
 const timestamp=stamp(),newRows=[],expected=new Map(),next={T:0,V:0};
 for(const t of tasks){const m=String(t.a[0]).match(/^([TV])(\d+)$/);if(m)next[m[1]]=Math.max(next[m[1]],Number(m[2]))}
 for(const s of pending){
  if(!approve)continue;const linked=linkedById.get(s.a[0]);if(linked){expected.set(s.a[0],linked.a[0]);continue}
  if(!['Trabalho','Vida'].includes(s.a[1])||!String(s.a[2]||'').trim())throw Error('Categoria ou descrição inválida em '+s.a[0]+'.');
  const prefix=s.a[1]==='Trabalho'?'T':'V',newId=prefix+String(++next[prefix]).padStart(4,'0');expected.set(s.a[0],newId);
  newRows.push([newId,s.a[1],s.a[2],timestamp,s.a[4]||'',s.a[5]||'',s.a[6]||'Média','Pendente','Sugestão',s.a[0],timestamp,'',''])
 }
 const decision=approve?'Aprovada':'Rejeitada';
 if(demo){for(const row of newRows)await append(row);for(const s of pending)s.a[9]=decision}
 else{
  const m=await api('?fields=sheets(properties(sheetId,title))');const taskId=m.sheets?.find(s=>s.properties?.title==='Pendências')?.properties?.sheetId,suggestionId=m.sheets?.find(s=>s.properties?.title==='Sugestões')?.properties?.sheetId;
  if(taskId==null||suggestionId==null)throw Error('Abas de tarefas ou sugestões não encontradas.');
  const requests=[];if(newRows.length)requests.push({appendCells:{sheetId:taskId,rows:newRows.map(focusRowData),fields:'userEnteredValue'}});
  for(const s of pending)requests.push({updateCells:{start:{sheetId:suggestionId,rowIndex:s.row-1,columnIndex:9},rows:[{values:[{userEnteredValue:{stringValue:decision}}]}],fields:'userEnteredValue'}});
  await api(':batchUpdate',{requests});
 }
 await load();for(const id of requested){const s=suggestions.find(t=>t.a[0]===id);if(s?.a[9]!==decision)throw Error('Não consegui confirmar a decisão de '+id+'. Atualize os dados.');if(approve){const linked=tasks.filter(t=>t.a[9]===id);if(linked.length!==1||linked[0].a[0]!==expected.get(id))throw Error('Não consegui confirmar a tarefa vinculada a '+id+'. Revise a planilha antes de repetir.')}}
 for(const id of requested)selectedSuggestions.delete(id);render();feedback('success',requested.length+' sugestão(ões) '+(approve?'aprovada(s)':'rejeitada(s)')+' e conferida(s).',true);
}
// Synchronize changes made by ChatGPT while the app is visible and idle.
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&!demo&&token){if(Date.now()>=expires){if(pendingOps.size||flushing){syncUncertain=true;setBusy(busy)}else{reset();note('Sessão expirada. Conecte novamente.')}}else backgroundRefresh()}});
window.addEventListener('pageshow',()=>{if(!demo&&token&&Date.now()>=expires){if(pendingOps.size||flushing){syncUncertain=true;setBusy(busy)}else{reset();note('Sessão expirada. Conecte novamente.')}}else backgroundRefresh()});
window.addEventListener('online',()=>backgroundRefresh(true));
window.addEventListener('beforeunload',e=>{if(pendingOps.size||flushing){e.preventDefault();e.returnValue=''}});
setInterval(()=>backgroundRefresh(),60000);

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
  mutationVersion++;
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
  mutationVersion++;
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
