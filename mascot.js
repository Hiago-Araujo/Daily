/* Mascote do Daily — todas as horas em America/Sao_Paulo. */
(() => {
  'use strict';
  const scenes = {
    acordando: ['Bom dia!','Comece o dia no seu ritmo.','Capivara acordando'],
    escritorio: ['Hora de organizar.','Um bom café e prioridades claras.','Capivara no escritório'],
    area: ['Engenharia em campo.','Foco nas atividades que fazem a diferença.','Capivara inspecionando equipamentos'],
    livre: ['Tempo para você.','Respire e organize o restante do dia.','Capivara no tempo livre'],
    academia: ['Hora de se movimentar.','Cuide também de você.','Capivara malhando'],
    casa: ['Boa noite!','Desacelere e aproveite sua casa.','Capivara em casa'],
    dormindo: ['Hora de descansar.','Amanhã é um novo dia.','Capivara dormindo'],
    praia: ['Fim de semana!','Aproveite o sol e o descanso.','Capivara na praia']
  };
  const formatter = new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',weekday:'short',hour:'2-digit',hourCycle:'h23'});
  function sceneAt(date) {
    const parts=Object.fromEntries(formatter.formatToParts(date).map(p=>[p.type,p.value]));
    const h=Number(parts.hour), weekend=parts.weekday==='Sat'||parts.weekday==='Sun';
    if(h<5||h>=23)return 'dormindo';
    if(h<7)return 'acordando';
    if(weekend&&h<18)return 'praia';
    if(h<10)return 'escritorio';
    if(h<16)return 'area';
    if(h<18)return 'livre';
    if(h<20)return 'academia';
    return 'casa';
  }
  const crops={acordando:[.16,.06,.54],escritorio:[.20,.05,.46],area:[.23,.015,.43],livre:[.23,.0,.49],academia:[.23,.0,.49],casa:[.20,.0,.46],dormindo:[.16,.12,.55],praia:[.21,.10,.50]};
  let shown='',requested='';
  const icon=document.getElementById('dailyFavicon');
  const elements=['loginMascot','dashboardMascot'].map(id=>document.getElementById(id)).filter(Boolean);
  const defaultIcon=new Image();
  defaultIcon.onload=()=>{const header=document.getElementById('headerMascot');if(header){header.src='./mascote-icone.png';header.alt='Daily — capivara engenheira';header.hidden=false;}if(!shown&&icon){icon.type='image/png';icon.href='./mascote-icone.png'}};
  defaultIcon.src='./mascote-icone.png';
  function update(){
    const key=sceneAt(new Date());
    if(key===shown||key===requested)return;
    requested=key;
    const path='./mascote-'+key+'.webp', img=new Image();
    img.onload=()=>{
      if(requested!==key)return;
      requested='';shown=key;
      const [title,subtitle,alt]=scenes[key];
      elements.forEach(el=>{el.src=path;el.alt=alt;el.hidden=false;});
      const mark=document.querySelector('.login-mark');if(mark)mark.hidden=true;
      const greeting=document.getElementById('mascotGreeting');if(greeting){greeting.textContent=title;greeting.hidden=false;}
      const sub=document.getElementById('mascotMessage');if(sub){sub.textContent=subtitle;sub.hidden=false;}
      document.documentElement.dataset.mascot=key;
      if(icon){
        try{const canvas=document.createElement('canvas');canvas.width=64;canvas.height=64;const ctx=canvas.getContext('2d');const [x,y,w]=crops[key],size=Math.min(img.naturalWidth,img.naturalHeight);ctx.drawImage(img,x*size,y*size,w*size,w*size,0,0,64,64);icon.type='image/png';icon.href=canvas.toDataURL('image/png');}catch{icon.type='image/webp';icon.href=path;}
      }
    };
    img.onerror=()=>{if(requested===key)requested='';};
    img.src=path;
  }
  update();
  setInterval(update,60000);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')update();});
  window.addEventListener('pageshow',update);
})();
