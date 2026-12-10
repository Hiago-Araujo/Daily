import {PICKER_KEY,CLIENT_ID,PROJECT_NUMBER} from './config.js';
import {initFocus} from './focus.js?v=1.4.0';
const $=id=>document.getElementById(id);
const scope='https://www.googleapis.com/auth/drive.file';
let token='',expires=0,file='',demo=false,tab='today',tasks=[],suggestions=[],agenda=[],editing=null,busy=false;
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
function reset(){token='';expires=0;file='';demo=false;tasks=[];suggestions=[];agenda=[];editing=null;$('description').value='';$('view').replaceChildren();$('metrics').replaceChildren();$('editor').close();$('dashboard').hidden=true;$('tools').hidden=true;$('login').hidden=false}
function auth(){return new Promise((ok,fail)=>{if(!window.google?.accounts?.oauth2)return fail(Error('Google Identity indisponível.'));google.accounts.oauth2.initTokenClient({client_id:CLIENT_ID,scope,callback:r=>{if(r.error)return fail(Error(r.error));token=r.access_token;expires=Date.now()+Number(r.expires_in||3600)*1000;ok()},error_callback:()=>fail(Error('Autorização cancelada ou bloqueada.'))}).requestAccessToken({prompt:''})})}
function pick(){return new Promise((ok,fail)=>{if(!window.gapi)return fail(Error('Picker indisponível.'));gapi.load('picker',{callback:()=>{try{new google.picker.PickerBuilder().addView(new google.picker.DocsView(google.picker.ViewId.SPREADSHEETS)).setDeveloperKey(PICKER_KEY).setOAuthToken(token).setAppId(PROJECT_NUMBER).setOrigin(location.origin).setCallback(d=>{if(d.action===google.picker.Action.PICKED)ok(d.docs[0].id);if(d.action===google.picker.Action.CANCEL)fail(Error('Seleção cancelada.'))}).build().setVisible(true)}catch(e){fail(e)}},onerror:()=>fail(Error('Picker indisponível.')),timeout:15000,ontimeout:()=>fail(Error('Tempo limite do Picker.'))})})}
async function api(path,body,method='POST'){if(!token||Date.now()>=expires){reset();throw Error('Sessão expirada. Conecte novamente.')}const res=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(file)+path,{method:body===undefined?'GET':method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});if(res.status===401){reset();throw Error('Sessão expirada.')}if(!res.ok){const err=Error('Sheets: '+res.status+' '+((await res.json().catch(()=>({}))).error?.message||''));err.status=res.status;throw err;}return res.json()}
const ranges=["'Pendências'!A1:M","'Sugestões'!A1:J","'Agenda diária'!A1:J"];
const rows=v=>(v||[]).slice(1).map((a,i)=>({a,row:i+2})).filter(x=>x.a[0]);
async function load(){if(!demo){const d=await api('/values:batchGet?'+ranges.map(r=>'ranges='+encodeURIComponent(r)).join('&'));const v=d.valueRanges||[];if(v.length!==3||v[0].values?.[0]?.[0]!=='ID'||v[1].values?.[0]?.[0]!=='ID'||v[2].values?.[0]?.[0]!=='Data')throw Error('Estrutura da planilha incompatível.');[tasks,suggestions,agenda]=v.map(x=>rows(x.values))}render()}
function show(){$('login').hidden=true;$('dashboard').hidden=false;$('tools').hidden=false;render()}
async function connect(usePicker=false){try{if(!token||Date.now()>=expires)await auth();const address=parseAddress($('sheetAddress').value)||savedAddress();if(usePicker||!address){if(!usePicker){$('connectionSettings').open=true;throw Error('Informe o endereço da planilha ou autorize pelo Picker.');}if(PICKER_KEY==='COLE_A_CHAVE_AQUI')throw Error('Chave Picker não configurada.');file=await pick();}else file=address;const m=await api('?fields=properties(title)');if(m.properties.title!=='Gestor Pessoal — Trabalho e Vida')throw Error('Selecione somente a planilha do Daily.');await load();saveAddress(file);show();}catch(e){reset();if(e.status===403||e.status===404){$('connectionSettings').open=true;throw Error('A planilha não está acessível para esta conta/aplicação. Autorize pelo Picker em uma rede permitida ou consulte a TI.');}throw e;}}
$('connect').onclick=()=>run(()=>connect(false));
$('chooseSheet').onclick=()=>run(()=>connect(true));
$('demo').onclick=()=>run(()=>{demo=true;tasks=[{row:2,a:['T0001','Trabalho','Exemplo: revisar documento',today(),'','30','Alta','Pendente']},{row:3,a:['V0001','Vida','Exemplo: organizar compras',today(),'','20','Média','Pendente']}];suggestions=[{row:2,a:['S0001','Vida','Exemplo: confirmar compromisso',today(),'','10','Média','Demo','','Aguardando aprovação']}];agenda=[];show();note('Demonstração: dados fictícios.')});
$('logout').onclick=()=>{if(focusMode.hasUnsaved()){note('Encerre e salve a sessão de foco antes de sair.');return;}const t=token;reset();if(t)google.accounts.oauth2.revoke(t,()=>{});note('Sessão encerrada.')};
$('refresh').onclick=()=>run(load);$('compact').onclick=()=>document.body.classList.toggle('compact');
$('nav').onclick=e=>{if(e.target.dataset.tab){tab=e.target.dataset.tab;render()}};
const active=t=>!['Concluída','Cancelada'].includes(t.a[7]);
function deadline(value){const v=String(value||'').trim();let m=v.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}:\d{2})(?::\d{2})?)?/);if(m)return {day:m[1]+'-'+m[2]+'-'+m[3],time:m[4]||''};m=v.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}:\d{2}))?/);return m?{day:m[3]+'-'+m[2]+'-'+m[1],time:m[4]||''}:null}
function overdue(t){const d=deadline(t.a[4]);if(!active(t)||!d)return false;if(d.day<today())return true;if(d.day>today()||!d.time)return false;return d.time<new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date())}
function quick(t){const n=Number(t.a[5]);return active(t)&&Number.isFinite(n)&&n>0&&n<5&&t.a[7]!=='Aguardando terceiro'}
function filtered(t){const kind=$('deadlineFilter').value,cat=$('categoryFilter').value,d=deadline(t.a[4]);if(cat!=='all'&&t.a[1]!==cat)return false;if($('durationFilter').value==='quick'&&!quick(t))return false;if(kind==='late')return overdue(t);if(kind==='today')return d?.day===today();if(kind==='none')return !String(t.a[4]||'').trim();if(kind==='week'){const end=new Date(today()+'T12:00:00Z');end.setUTCDate(end.getUTCDate()+7);return !!d&&d.day>=today()&&d.day<=end.toISOString().slice(0,10)&&!overdue(t)}return true}
$('durationFilter').onchange=render;$('deadlineFilter').onchange=render;$('categoryFilter').onchange=render;
function showAgenda(v){v.append(node('h2','Agenda sugerida do dia'));const day=agenda.filter(t=>deadline(t.a[0])?.day===today());const latest=day.map(t=>t.a[8]||'').sort((a,b)=>(Date.parse(a)||0)-(Date.parse(b)||0)||a.localeCompare(b)).at(-1);const plan=day.filter(t=>(t.a[8]||'')===latest).sort((a,b)=>String(a.a[1]).localeCompare(String(b.a[1])));if(!plan.length){v.append(node('p','Nenhuma agenda sugerida publicada para hoje. O gestor diário gera os blocos na planilha; solicite replanejamento no ChatGPT se necessário.','empty'));return;}const list=node('div',null,'timeline');for(const t of plan){const a=t.a,c=card(a[3],[a[5],a[6],a[4],a[7]].filter(Boolean).join(' · '));c.classList.add('agenda-item');c.prepend(node('div',a[1]+' – '+a[2],'time-block'));list.append(c)}v.append(list);if(latest)v.append(node('p','Última versão: '+(Number.isFinite(Date.parse(latest))?new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(latest)):latest),'subtle'))}

function card(title,detail){const a=node('article'),d=node('div',null,'detail');d.append(node('strong',title),node('p',detail));a.append(d);return a}
function metric(label,value){const d=node('div',null,'metric');d.append(node('b',value),node('span',label));return d}
function taskCard(t){const a=t.a,c=card(a[2],[a[0],a[1],a[6],(a[5]||0)+' min',a[7],a[4]].filter(Boolean).join(' · '));if(overdue(t)){c.classList.add('late');c.firstChild.append(node('span','ATRASADA','late-label'))}if(active(t)){c.append(btn('Concluir',()=>status(t,'Concluída')),btn('Editar',()=>openEditor(t)));const s=node('select');s.setAttribute('aria-label','Status');for(const st of ['Pendente','Em andamento','Aguardando terceiro','Concluída','Cancelada']){const o=node('option',st);o.value=st;s.append(o)}s.value=a[7];s.onchange=()=>run(()=>status(t,s.value));c.append(s)}else c.append(btn('Reabrir',()=>status(t,'Pendente')));return c}
function render(){const open=tasks.filter(active),pending=suggestions.filter(t=>t.a[9]==='Aguardando aprovação');$('date').textContent=new Intl.DateTimeFormat('pt-BR',{dateStyle:'full',timeZone:'America/Sao_Paulo'}).format(new Date())+(demo?' · Demonstração':'');$('metrics').replaceChildren(metric('Pendentes',open.length),metric('Concluídas',tasks.filter(t=>t.a[7]==='Concluída').length),metric('Estimativa (min)',open.reduce((s,t)=>s+(Number(t.a[5])||0),0)),metric('Atrasadas',open.filter(overdue).length),metric('Em triagem',pending.length));document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));const v=$('view');v.replaceChildren();$('taskFilters').hidden=tab!=='tasks';if(tab==='today'){const late=open.filter(overdue);v.append(node('h2','Foco de hoje'));if(late.length){v.append(node('p',late.length+' pendência(s) atrasada(s)','late-label'),btn('Ver atrasadas',()=>{tab='tasks';$('deadlineFilter').value='late';$('durationFilter').value='all';$('categoryFilter').value='all';render()}))}v.append(btn('Ações rápidas ('+open.filter(quick).length+')',()=>{tab='tasks';$('deadlineFilter').value='all';$('categoryFilter').value='all';$('durationFilter').value='quick';render()}));v.append(btn('Abrir agenda sugerida',()=>{tab='agenda';render()}));v.append(node('h2','Prioridades'),...open.filter(t=>t.a[6]==='Alta'||overdue(t)).map(taskCard))}if(tab==='agenda')showAgenda(v);if(tab==='tasks')for(const cat of ['Trabalho','Vida']){if($('categoryFilter').value!=='all'&&$('categoryFilter').value!==cat)continue;const group=open.filter(t=>t.a[1]===cat&&filtered(t));v.append(node('h2',cat),...group.map(taskCard));if(!group.length)v.append(node('p','Nenhuma pendência neste filtro.','empty'))}if(tab==='history')v.append(node('h2','Histórico'),...tasks.filter(t=>!active(t)).map(taskCard));if(tab==='triage'){v.append(node('h2','Sugestões'));for(const t of pending){const c=card(t.a[2],[t.a[1],t.a[6],t.a[7]].join(' · '));c.append(btn('Aprovar',()=>decide(t,true)),btn('Rejeitar',()=>decide(t,false)));v.append(c)}if(!pending.length)v.append(node('p','Nenhuma sugestão aguardando decisão.'))}}
function id(cat){const p=cat==='Trabalho'?'T':'V';return p+String(Math.max(0,...tasks.map(t=>t.a[0]).filter(x=>new RegExp('^'+p+'[0-9]+$').test(x)).map(x=>Number(x.slice(1))))+1).padStart(4,'0')}
const batch=data=>api('/values:batchUpdate',{valueInputOption:'RAW',data});
async function append(a){if(demo){tasks.push({row:tasks.length+2,a});return}await api('/values/'+encodeURIComponent("'Pendências'!A:M")+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{values:[a]})}
async function status(t,st){if(!demo)await load();const x=tasks.find(a=>a.a[0]===t.a[0]);if(!x)throw Error('Tarefa não encontrada.');const date=stamp();if(demo){x.a[7]=st;x.a[10]=date;x.a[11]=st==='Concluída'?date:''}else await batch([{range:"'Pendências'!H"+x.row,values:[[st]]},{range:"'Pendências'!K"+x.row+':L'+x.row,values:[[date,st==='Concluída'?date:'']]}]);await load()}
function openEditor(t=null){editing=t;$('editTitle').textContent=t?'Editar tarefa':'Nova tarefa';$('description').value=t?.a[2]||'';$('category').value=t?.a[1]||'Trabalho';$('category').disabled=!!t;$('priority').value=t?.a[6]||'Média';$('minutes').value=t?.a[5]||30;const d=t?.a[4]||'';$('due').value=/^\d{4}-\d{2}-\d{2}/.test(d)?d.slice(0,10):/^\d{2}\/\d{2}\/\d{4}/.test(d)?d.slice(0,10).split('/').reverse().join('-'):'';$('clock').value=d.match(/\d{2}:\d{2}/)?.[0]||'';$('editor').showModal()}
$('add').onclick=()=>openEditor();$('close').onclick=()=>$('editor').close();
$('form').onsubmit=e=>{e.preventDefault();run(async()=>{const desc=$('description').value.trim(),cat=$('category').value,priority=$('priority').value,min=Number($('minutes').value),due=$('due').value+($('due').value&&$('clock').value?' '+$('clock').value:'');if(!desc)throw Error('Informe a descrição.');if(!demo)await load();if(editing){const t=tasks.find(x=>x.a[0]===editing.a[0]);if(!t)throw Error('Tarefa não encontrada.');if(demo)Object.assign(t.a,{2:desc,4:due,5:min,6:priority,10:stamp()});else await batch([{range:"'Pendências'!C"+t.row,values:[[desc]]},{range:"'Pendências'!E"+t.row+':G'+t.row,values:[[due,min,priority]]},{range:"'Pendências'!K"+t.row,values:[[stamp()]]}])}else await append([id(cat),cat,desc,stamp(),due,min,priority,'Pendente','Daily','',stamp(),'','']);$('editor').close();await load()})};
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
  if(s.demo)return;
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
