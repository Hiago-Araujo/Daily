// CapiDaily — sessão de foco, independente das abas de tarefas.
export function initFocus(bridge) {
  const $=id=>document.getElementById(id);
  const dialog=$('focusDialog'), button=$('focusOpen');
  let session=null, interval=null, saving=false, audio=null, wake=null, wakePending=false, saved=false, completing=false;
  const fmtDay=t=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date(t));
  const fmtTime=t=>new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(t));
  const uuid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  const make=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n};
  function message(text,kind='info'){const el=$('focusNotice');el.textContent=text||'';el.dataset.kind=kind;}
  function stage(name){for(const k of ['Setup','Running','Review'])$('focus'+k).hidden=k.toLowerCase()!==name;dialog.dataset.stage=name;$('focusPhase').textContent={setup:'Preparação',running:'Em sessão',review:'Encerramento'}[name];dialog.scrollTop=0;}
  let attempted=false, reviewAttempted=false;
  const fieldIds=['focusTask','focusCustom','focusGoal','focusMinutes'];
  function fieldError(id,text,show){
    const input=$(id), error=$(id+'Error');
    input.setAttribute('aria-invalid',String(Boolean(text&&show)));
    error.textContent=show?text||'':'';
    error.hidden=!text||!show;
  }
  function validate(reveal=false){
    const val=$('focusTask').value, custom=val==='custom', n=Number($('focusMinutes').value);
    const taskValid=custom||bridge.context().tasks.some(t=>t.a[0]===val&&!['Concluída','Cancelada','Aguardando terceiro'].includes(t.a[7]));
    const errors={focusTask:!taskValid?'Selecione uma atividade.':'',focusCustom:custom&&!$('focusCustom').value.trim()?'Descreva a atividade.':'',focusGoal:!$('focusGoal').value.trim()?'Escreva o resultado esperado.':'',focusMinutes:!Number.isInteger(n)||n<1||n>45?'Escolha um número inteiro de 1 a 45.':''};
    const labels={focusTask:'atividade',focusCustom:'descrição da atividade',focusGoal:'resultado esperado',focusMinutes:'tempo de foco'};
    const invalid=fieldIds.filter(id=>errors[id]);
    for(const id of fieldIds)fieldError(id,errors[id],reveal||attempted);
    const status=$('focusStartStatus');
    const text=invalid.length?'Falta: '+invalid.map(id=>labels[id]).join(', ')+'.':'Tudo pronto! Sua sessão terá '+n+' min.';
    if(status.textContent!==text)status.textContent=text;
    status.dataset.ready=String(!invalid.length);
    $('focusStart').textContent=Number.isInteger(n)&&n>=1&&n<=45?'Iniciar foco · '+n+' min':'Iniciar foco';
    if(reveal&&invalid.length){const first=$(invalid[0]);first.focus({preventScroll:true});first.scrollIntoView({block:'center',behavior:'auto'});}
    return !invalid.length;
  }
  function prepCount(){
    const inputs=Array.from($('focusPrep').querySelectorAll('input[type=checkbox]'));
    const count=inputs.filter(x=>x.checked).length;
    $('focusPrepCount').textContent=count+' de '+inputs.length+' verificações';
    $('focusPrepProgress').style.width=(100*count/inputs.length)+'%';
  }
  function validateReview(reveal=false){
    const valid=Boolean($('focusOutcome').value);
    fieldError('focusOutcome',valid?'':'Selecione o resultado da sessão.',reveal||reviewAttempted);
    $('focusReviewStatus').textContent=valid?'Tudo pronto para salvar.':'Falta informar o resultado.';
    $('focusReviewStatus').dataset.ready=String(valid);
    if(reveal&&!valid)$('focusOutcome').focus();
    return valid;
  }
  function setup() {
    if(session){if(!dialog.open)dialog.showModal();return;}
    const ctx=bridge.context(), select=$('focusTask');
    select.replaceChildren(new Option('Escolha uma pendência…',''),new Option('Outra atividade (sem pendência)','custom'));
    for(const t of ctx.tasks.filter(t=>!['Concluída','Cancelada','Aguardando terceiro'].includes(t.a[7])))select.append(new Option(t.a[0]+' — '+t.a[2],t.a[0]));
    const next=ctx.agenda.filter(t=>t.a[0]===fmtDay(Date.now())).map(t=>t.a[8]||'').sort().at(-1);
    const planned=ctx.agenda.find(t=>t.a[0]===fmtDay(Date.now())&&t.a[8]===next&&t.a[6]==='Tarefa'&&t.a[1]<=fmtTime(Date.now())&&t.a[2]>fmtTime(Date.now()));
    const suggested=String(planned?.a[4]||'').split(',').map(x=>x.trim()).find(id=>Array.from(select.options).some(o=>o.value===id));
    select.value=suggested||'';$('focusCustom').value='';$('focusCustomWrap').hidden=true;$('focusCustom').required=false;$('focusGoal').value='';$('focusMinutes').value='25';$('focusSound').checked=true;$('focusKeepAwake').checked=true;
    $('focusPrep').querySelectorAll('input[type=checkbox]').forEach(x=>x.checked=false);
    attempted=false;reviewAttempted=false;message('');stage('setup');showDuration();prepCount();validate();if(!dialog.open)dialog.showModal();dialog.scrollTop=0;
  }
  function showDuration(){
    const n=Number($('focusMinutes').value);
    $('focusDurationPresets').querySelectorAll('button').forEach(b=>{const a=Number(b.dataset.minutes)===n;b.classList.toggle('selected',a);b.setAttribute('aria-pressed',String(a));});
    $('focusWarning').textContent=conflict(n)||'';validate();
  }
  function conflict(n){
    if(!Number.isInteger(n)||n<1||n>45)return '';
    const now=Date.now(), day=fmtDay(now), end=now+n*60000, ctx=bridge.context();
    const todayRows=ctx.agenda.filter(t=>t.a[0]===day||t.a[0]===day.split('-').reverse().join('/'));
    const latest=todayRows.map(t=>t.a[8]||'').sort((a,b)=>(Date.parse(a)||0)-(Date.parse(b)||0)||a.localeCompare(b)).at(-1);
    const event=todayRows.filter(t=>t.a[8]===latest&&t.a[6]==='Compromisso').map(t=>({a:t.a,start:Date.parse(day+'T'+String(t.a[1]).slice(0,5)+':00-03:00'),end:Date.parse(day+'T'+String(t.a[2]).slice(0,5)+':00-03:00')})).find(t=>t.start<end&&t.end>now);
    return event?'Atenção: a sessão coincide com '+event.a[3]+' ('+event.a[1]+'–'+event.a[2]+'). Ajuste o tempo ou confirme que pode continuar.':'';
  }
  function remain(now=Date.now()){return session?Math.max(0,session.running?session.deadline-now:session.remaining):0;}
  function elapsed(now=Date.now()){return session?Math.max(0,session.duration-remain(now)):0;}
  const asClock=ms=>{const sec=Math.ceil(ms/1000);return String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0');};
  function draw(){
    if(!session||session.ended)return;
    const left=remain();$('focusClock').textContent=asClock(left);
    $('focusRing').setAttribute('stroke-dashoffset',String(540.354*(1-left/session.duration)));
    $('focusState').textContent=session.running?'EM FOCO':'EM PAUSA';dialog.dataset.paused=String(!session.running);$('focusClock').parentElement.setAttribute('aria-label','Tempo restante: '+asClock(left));
    $('focusToggle').textContent=session.running?'Pausar':'Retomar';
    if(left===0&&session.running)end('Tempo esgotado');
  }
  function prepareAudio(){
    if(!$('focusSound').checked)return;
    try{const C=window.AudioContext||window.webkitAudioContext;if(C){audio=new C();audio.resume().catch(()=>{});}}catch{}
  }
  function beep(){if(!session?.sound||!audio)return;try{if(audio.state!=='running')return;for(let i=0;i<3;i++){const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+i*.25;o.frequency.value=i===2?784:523;g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(.12,t+.02);g.gain.exponentialRampToValueAtTime(.001,t+.19);o.connect(g);g.connect(audio.destination);o.start(t);o.stop(t+.2);}}catch{}}
  function wantsWake(){return Boolean(session?.keepAwake&&!session.ended&&dialog.open&&document.visibilityState==='visible');}
  async function acquireWake(){
    if(!wantsWake()||wake||wakePending)return;
    if(!navigator.wakeLock){message('Este navegador não permite manter a tela ligada automaticamente.');return;}
    const owner=session;wakePending=true;
    try{
      const w=await navigator.wakeLock.request('screen');
      if(session!==owner||!wantsWake()){await w.release();return;}
      wake=w;message('Tela mantida ligada durante a sessão.');
      w.addEventListener('release',()=>{if(wake===w){wake=null;if(wantsWake())message('Proteção de tela suspensa pelo dispositivo. Será tentada novamente ao retornar.');}});
    }catch{if(session===owner&&wantsWake())message('Não foi possível manter a tela ligada. Confira as configurações de bateria.');}
    finally{wakePending=false;if(session!==owner&&wantsWake())acquireWake();}
  }
  function releaseWake(){const w=wake;wake=null;if(w)w.release().catch(()=>{});}
  function start(){
    const ctx=bridge.context(), val=$('focusTask').value, minutes=Number($('focusMinutes').value);
    const task=ctx.tasks.find(t=>t.a[0]===val);
    const activity=val==='custom'?$('focusCustom').value.trim():task?.a[2];
    attempted=true;if(!validate(true))return;
    const goal=$('focusGoal').value.trim();
    const warning=conflict(minutes);if(warning&&!window.confirm(warning+' Continuar mesmo assim?'))return;
    const prep=Array.from($('focusPrep').querySelectorAll('input[type=checkbox]')).map(x=>({name:x.dataset.label,checked:x.checked}));
    prepareAudio();const now=Date.now();
    session={id:'F-'+uuid(),file:ctx.file,demo:ctx.demo,taskId:task?.a[0]||'',activity,goal,prep,started:now,duration:minutes*60000,remaining:minutes*60000,deadline:now+minutes*60000,running:true,pauseStarted:null,pauseMs:0,interruptions:0,thoughts:[],sound:$('focusSound').checked,keepAwake:$('focusKeepAwake').checked,ended:false};
    saved=false;message('');$('focusActivity').textContent=activity;$('focusTarget').textContent=goal;$('focusThoughtCount').textContent='';$('focusThought').value='';$('focusParking').hidden=true;$('focusCapture').setAttribute('aria-expanded','false');stage('running');draw();interval=setInterval(draw,250);acquireWake();
  }
  function toggle(){
    if(!session||session.ended)return;
    const now=Date.now();if(session.running){const r=remain(now);if(!r){end('Tempo esgotado');return;}session.remaining=r;session.running=false;session.pauseStarted=now;session.interruptions++;acquireWake();}else{session.pauseMs+=Math.max(0,now-session.pauseStarted);session.pauseStarted=null;session.running=true;session.deadline=now+session.remaining;acquireWake();}
    draw();
  }
  function park(){
    const text=$('focusThought').value.trim();if(!text||!session||session.ended)return;
    session.thoughts.push({id:'P-'+uuid(),at:new Date().toISOString(),text});$('focusThought').value='';$('focusParking').hidden=true;$('focusCapture').setAttribute('aria-expanded','false');$('focusThoughtCount').textContent=session.thoughts.length+' pensamento(s) guardado(s) nesta sessão. Sincroniza ao encerrar.'; $('focusCapture').focus();
  }
  function end(reason){
    if(!session||session.ended)return;const now=Date.now();
    // Usa a hora limite real, e não a hora de retomada do navegador.
    const finished=session.running?Math.min(now,session.deadline):now;
    session.remaining=remain(finished);
    if(!session.running&&session.pauseStarted!==null)session.pauseMs+=Math.max(0,finished-session.pauseStarted);
    session.running=false;session.ended=true;session.finished=finished;session.reason=reason;
    clearInterval(interval);interval=null;releaseWake();if(reason==='Tempo esgotado')beep();
    const draft=$('focusThought').value.trim();if(draft){session.thoughts.push({id:'P-'+uuid(),at:new Date().toISOString(),text:draft});$('focusThought').value='';}
    $('focusSummary').textContent=session.activity;
    $('focusResultTime').textContent=asClock(elapsed());
    $('focusResultThoughts').textContent=session.thoughts.length+' pensamento(s) estacionado(s)';
    $('focusOutcome').value='';$('focusResume').value='';$('focusSave').hidden=false;$('focusSave').disabled=false;$('focusSave').textContent='Salvar sessão';$('focusDone').hidden=true;$('focusCompleteTask').hidden=true;$('focusCompleteTask').disabled=false;$('focusReviewFields').hidden=false;
    stage('review');message('');reviewAttempted=false;$('focusReviewStatus').hidden=false;validateReview();
  }
  async function save(){
    if(!session?.ended||saving||saved)return;
    reviewAttempted=true;if(!validateReview(true))return;const outcome=$('focusOutcome').value;
    saving=true;$('focusSave').disabled=true;message('Salvando…');
    const round=ms=>Math.round(ms/6000)/10;
    const row=[session.id,fmtDay(session.started),session.taskId,session.activity,session.goal,new Date(session.started).toISOString(),new Date(session.finished).toISOString(),session.duration/60000,round(elapsed()),round(session.pauseMs),session.interruptions,outcome,$('focusResume').value.trim(),session.prep.map(p=>p.name+': '+(p.checked?'Sim':'Não')).join('; '),session.reason,'CapiDaily'];
    const thoughts=session.thoughts.map(t=>[t.id,session.id,t.at,t.text,'Aguardando análise','','CapiDaily']);
    try{
      await bridge.save(session,row,thoughts);
      saved=true;$('focusReviewStatus').hidden=true;$('focusSave').hidden=true;$('focusReviewFields').hidden=true;$('focusDone').hidden=false;$('focusCompleteTask').hidden=!session.taskId;
      message(session.demo?'Sessão de demonstração: nenhum dado gravado.':'Sessão salva e conferida na planilha.'); 
    }catch(e){message('Não consegui confirmar a gravação. Os dados continuam nesta tela; tente salvar novamente. '+(e?.message||''),'error');dialog.scrollTop=0;}
    finally{saving=false;$('focusSave').disabled=false;}
  }
  async function completeTask(){
    if(!saved||!session?.taskId||completing)return;
    completing=true;$('focusCompleteTask').disabled=true;
    try{await bridge.complete(session);$('focusCompleteTask').hidden=true;message(session.demo?'Pendência de demonstração concluída.':'Pendência concluída e conferida na planilha.');}catch(e){message('Sessão já salva. Não foi possível confirmar a conclusão da pendência. '+(e?.message||''),'error');dialog.scrollTop=0;$('focusCompleteTask').disabled=false;}finally{completing=false;}
  }
  function close(){if(saving||completing)return;if(session&&!saved&&!window.confirm('Sair sem salvar esta sessão e seus pensamentos?'))return;clearInterval(interval);interval=null;releaseWake();if(audio){audio.close().catch(()=>{});audio=null;}session=null;saved=false;dialog.close();message('');}
  button.addEventListener('click',setup);
  $('focusCancel').addEventListener('click',close);
  $('focusTask').addEventListener('change',()=>{const custom=$('focusTask').value==='custom';$('focusCustomWrap').hidden=!custom;$('focusCustom').required=custom;validate();});
  for(const id of ['focusCustom','focusGoal'])$(id).addEventListener('input',()=>validate());
  $('focusPrep').addEventListener('change',prepCount);
  $('focusOutcome').addEventListener('change',()=>validateReview());
  $('focusMinutes').addEventListener('input',showDuration);
  $('focusDurationPresets').addEventListener('click',e=>{const b=e.target.closest('button[data-minutes]');if(b){$('focusMinutes').value=b.dataset.minutes;showDuration();}});
  $('focusStart').addEventListener('click',start);
  $('focusToggle').addEventListener('click',toggle);
  $('focusEnd').addEventListener('click',()=>{if(window.confirm('Encerrar a sessão agora? O tempo dedicado será registrado.'))end('Encerrada manualmente');});
  $('focusCapture').addEventListener('click',()=>{$('focusParking').hidden=!$('focusParking').hidden;$('focusCapture').setAttribute('aria-expanded',String(!$('focusParking').hidden));if(!$('focusParking').hidden)$('focusThought').focus();});
  $('focusPark').addEventListener('click',park);
  $('focusSave').addEventListener('click',save);
  $('focusCompleteTask').addEventListener('click',completeTask);
  $('focusDone').addEventListener('click',close);
  $('focusDiscard').addEventListener('click',close);
  dialog.addEventListener('cancel',e=>{e.preventDefault();if(!session)close();});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&session&&!session.ended){draw();acquireWake();}});
  window.addEventListener('pageshow',()=>{if(session&&!session.ended){draw();acquireWake();}});
  window.addEventListener('beforeunload',e=>{if(session&&!saved){e.preventDefault();e.returnValue='';}});
  return {hasUnsaved:()=>Boolean(session&&!saved),isOpen:()=>dialog.open};
}
