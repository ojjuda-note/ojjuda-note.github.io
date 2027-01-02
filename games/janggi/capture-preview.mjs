// Read-only positions. Forbidden pairings are detached poses in this viewer,
// never a call to the arbiter, the move handler, storage or a game service.
import {campaigns,captionFor} from './battle-scripts.mjs?v=20270102-jg29';
import {matchup,moveSignal,sequence,variants} from './battle-plan.mjs?v=20270102-jg29';
const pieces={13:'k',76:'K',31:'p',62:'P'};
export const examples=[
 ['포','다리를 넘어 포격',54,59,{...pieces,54:'C',56:'P',59:'p'}],
 ['차','전차 돌진',54,59,{...pieces,54:'R',59:'p'}],
 ['마','기마 도약',47,40,{...pieces,47:'H',40:'h'}],
 ['상','코끼리 돌파',46,31,{...pieces,46:'E',31:'h',52:'p'}],
 ['사','방패 반격',66,67,{...pieces,66:'A',67:'h'}],
 ['졸','장창 돌격',48,49,{...pieces,48:'P',49:'h'}],
 ['궁','옥새의 일격',76,67,{...pieces,67:'h'}],
 ['장군','궁을 겨눈 칼날',36,40,{13:'k',76:'K',27:'p',36:'R',62:'P'}],
 ['멍군','공격을 막는 방패',48,49,{...pieces,48:'R',49:'r'}],
 ['외통','왕을 사방에서 포위',44,8,{4:'k',22:'P',36:'R',44:'R',76:'K',27:'p'}]
];

export const targets='CRHEAP';
const guards={C:18,R:18,H:38,E:36,P:30};
export function sample(rules,side,index,take=0,reaction=0,target='',pace='normal',material='oak'){
 let [label,name,start,end,position]=examples[index];
 const attacker='CRHEAPK'[index];
 const key=attacker+target;
 const virtual=key==='CC'||key==='AA'||key==='KA';
 if(attacker&&targets.includes(target)&&target){
  if(key==='CC'){
   start=54;end=56;position={...pieces,54:'C',55:'P',56:'c'};
  }else if(target==='A'&&!virtual){
   start=guards[attacker];end=21;
   position={...pieces,[start]:attacker,21:'a'};
   if(attacker==='C')position[19]='P';
   if(key==='RA'||key==='PA'){delete position[13];position[14]='k'}
  }else position={...position,[end]:target.toLowerCase()};
 }
 const indexOf=s=>side==='c'?Number(s):89-s;
 const b=Array(90).fill('');
 for(const [i,v] of Object.entries(position)){
  b[indexOf(i)]=side==='c'?v:v===v.toUpperCase()?v.toLowerCase():v.toUpperCase();
 }
 const prior={b,n:0,t:side,passes:0},f=indexOf(start),t=indexOf(end);
 const st=virtual?{}:rules.status(prior);
 const move=virtual?{f,t}:st.moves.find(m=>m.f===f&&m.t===t);
 if(!move)throw Error('Invalid Janggi example '+key);
 let s,after;
 if(virtual){
  const art=b.slice();art[t]=b[f];art[f]='';
  s={...prior,b:art};after={};
 }else{
  s=rules.apply(prior,move);after=rules.status(s);
 }
 // A duel preview always shows the chosen pairing. Only the dedicated
 // defence example demonstrates the short on-board parry.
 const motion={stone:b[f],moves:[move],cap:b[t]?{sq:t,p:b[t]}:null,escaped:index===8&&!!st.check,duration:550};
 motion.film=sequence(motion,after,undefined,pace);
 const film=motion.film;
 film.take=take;film.reaction=reaction;
 film.calls=film.cues.map(()=>take);
 if(film.shot)film.title=captionFor(material,film,b[f],b[t])||matchup(b[f],b[t]);
 motion.duration=motion.film.total;
 return {name,virtual,label:side==='h'&&label==='졸'?'병':label,prior,s,motion,after,move};
}

// Rebuild only the verified transition. No hypothetical opponent move,
// score entry, animation history or promoted grade belongs to the viewer.
export function replayCut(rules,prior,input){
 if(!prior||!input||input.pass)return null;
 const move=rules.moves(prior,true).find(m=>m.f===input.f&&m.t===input.t);
 if(!move||move.pass)return null;
 const {f,t}=move,stone=prior.b[f],p=prior.b[t],side=prior.t;
 const before=rules.status(prior);
 if(before.over)return null;
 const s=rules.apply(prior,move),after=rules.status(s);
 const cue=moveSignal(after,before.check);
 const index=cue?{mate:9,check:7,escape:8}[cue]:p?'CRHEAPK'.indexOf(stone.toUpperCase()):-1;
 if(index<0)return null;
 return {prior,s,move,after,index,side,target:p?.toUpperCase()||'',
  shot(take,reaction,pace,material){
   const distance=Math.hypot(f%9-t%9,Math.floor(f/9)-Math.floor(t/9));
   const motion={stone,moves:[move],escaped:!!before.check,cap:p?{sq:t,p}:null,
    duration:Math.min(820,460+60*distance)};
   const film=motion.film=sequence(motion,after,undefined,pace);
   film.calls=film.cues.map(()=>take);
   film.take=take;film.reaction=reaction;
   if(film.shot)film.title=captionFor(material,film,stone,p)||matchup(stone,p);
   motion.duration=film.total;
   return motion;
  }
 };
}

export function preview({diagram,rules,material,sound,silence,paceControl,record,flipped=false,onClose}){
 const dialog=document.createElement('dialog');
 dialog.className='jg-lesson jg-demo';
 dialog.setAttribute('aria-label',record?'기보의 이 수 연출':'장기 전투 연출');
 const list={flat:'2D · 수묵극',oak:'원목 · 무장전',jade:'옥석 · 수호신전',cyber:'사이버 · 우주전',classic:'고전 · 공성전',plastic:'플라스틱 · 현대전'};
 if(!Object.hasOwn(list,material))material='oak';
 const choices=Object.entries(list).map(([key,name])=>
  '<option value="'+key+'"'+(key===material?' selected':'')+'>'+name+'</option>').join('');
 dialog.innerHTML=`<div class="jg-demo-head"><select data-era aria-label="연출 미리보기 테마">${choices}</select>${paceControl?.()||''}
  <button class="btn sm" type="button" data-close>닫기</button></div>
  <div class="jg-demo-sides" role="group" aria-label="진영">
   <button type="button" data-side="c">파랑 · 초</button>
   <button type="button" data-side="h">빨강 · 한</button>
  </div>
  <div class="jg-position"></div>
  <p role="status"></p>
  <div class="jg-reels" role="group" aria-label="공격 기물 또는 특수 장면">
  ${examples.map(([name],i)=>'<button type="button" data-scene="'+i+'">'+name+'</button>').join('')}
  </div>
  <div class="jg-demo-target"><span>상대 말</span>
   <div class="jg-enemy" role="group" aria-label="잡히는 상대 말">
    ${[...targets].map((v,i)=>'<button type="button" data-victim="'+v+'">'+examples[i][0]+'</button>').join('')}
   </div>
  </div>
  <div class="jg-democuts"><select aria-label="공격 또는 장군 연출" data-take></select>
  <select aria-label="상대 반응" data-reaction></select></div>
  <div class="jg-demo-actions">
   <button type="button" data-enlarge aria-expanded="false">크게 보기</button>
   <button type="button" class="btn pri" data-play>다시 보기</button>
   <button type="button" data-advance title="세 장면을 보면 다음 장기판으로 넘어갑니다" hidden>다음 연출 ›</button>
  </div>`;
 if(record){
  dialog.classList.add('jg-enlarged','jg-recorded');
  for(const el of dialog.querySelectorAll('.jg-reels,.jg-demo-sides,.jg-demo-target'))el.remove();
  dialog.querySelector('[data-enlarge]').hidden=true;
  dialog.querySelector('[data-advance]').hidden=false;
 }
 document.body.append(dialog);
 dialog.showModal();
 const board=dialog.querySelector('.jg-position'),note=dialog.querySelector('p');
 const era=dialog.querySelector('[data-era]');
 const attack=dialog.querySelector('[data-take]'),reaction=dialog.querySelector('[data-reaction]');
 const options=names=>names.map((text,i)=>'<option value="'+i+'">'+text+'</option>').join('');
 const enlarge=dialog.querySelector('[data-enlarge]'),advance=dialog.querySelector('[data-advance]');
 let spinner;
 function busy(on){
  clearTimeout(spinner);
  board.removeAttribute('aria-busy');
  if(on)spinner=setTimeout(()=>board.setAttribute('aria-busy','true'),320);
 }
 let side=record?.side||'c',current=record?.index??0,sequenceId=0,victim=record?.target||'R',timer,loading=false;
 function focusMode(wide){
  dialog.classList.toggle('jg-enlarged',wide);
  dialog.scrollTop=0;
  enlarge.setAttribute('aria-expanded',String(wide));
  enlarge.textContent=wide?'작게 보기':'크게 보기';
  advance.hidden=!wide;
  enlarge.focus({preventScroll:true});
  // Draw a fresh first frame at the new pixel density. Never transfer
  // the enlarged view or its chosen material to the playing board.
  play();
 }
 function nextCut(){
  if(advance.hidden)return;
  const take=(attack.selectedIndex+1)%attack.length;
  attack.selectedIndex=take;
  if(!take)era.selectedIndex=(era.selectedIndex+1)%era.length;
  play();
 }
 dialog.oncancel=event=>{
  if(!record&&!advance.hidden){event.preventDefault();focusMode(false)}
 };
 // Audio clocks can outlive a hidden tab. Discard the interrupted take,
 // including work awaiting a module or a first frame. A return to the page
 // must never start the battle or a delayed order by itself.
 function interrupt(){
  if(!dialog.open)return;
  const skip=board.querySelector('.jg-skip');
  skip?.click();
  ++sequenceId;clearTimeout(timer);silence();
  if(loading||skip)note.textContent='연출을 멈췄어요. 다시 보기를 눌러 주세요.';
  loading=false;busy(false);
 }
 function visibility(){if(document.hidden)interrupt()}
 document.addEventListener('visibilitychange',visibility);
 window.addEventListener('pagehide',interrupt);
 async function play(){
  // Finish the outgoing take before changing its label or awaiting an
  // import. During a cold switch the old skip button would otherwise act
  // on the wrong shot and could cancel the next shot's start timer.
  const id=++sequenceId;
  board.querySelector('.jg-skip')?.click();
  clearTimeout(timer);silence();loading=true;
  material=era.value;
  const variantsFor=campaigns[material]||variants;
  const change=dialog.dataset.finish!==material;
  if(change){
   const selected=reaction.value;
   dialog.dataset.finish=material;
   reaction.innerHTML=options(variantsFor.reaction);
   if(selected)reaction.value=selected;
  }
  dialog.querySelectorAll('[data-side]').forEach(b=>{
   b.setAttribute('aria-pressed',b.dataset.side===side);
   b.textContent=(b.dataset.side==='c'?'파랑 · 초':'빨강 · 한')+(current===9?' 승리':'');
  });
  dialog.querySelectorAll('[data-scene]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.scene===current));
  if(!record)dialog.querySelector('[data-scene="5"]').textContent=side==='c'?'졸':'병';
  const key=['C','R','H','E','A','P','K','check','escape','mate'][current];
  if(change||attack.dataset.variant!==key){
   const selected=attack.dataset.variant===key?attack.value:'0';
   attack.dataset.variant=key;
   attack.innerHTML=options(variantsFor[key]);
   attack.value=selected;
  }
  const selected=current<7?victim:'';
  if(!record){
   dialog.querySelector('.jg-demo-target').hidden=!selected;
   dialog.querySelector('[data-victim="P"]').textContent=side==='c'?'병':'졸';
  }
  dialog.querySelectorAll('[data-victim]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.victim===selected));
  dialog.dataset.faction=side;
  const take=Number(attack.value),reply=Number(reaction.value),pace=dialog.querySelector('.jg-pace')?.value;
  const {s,prior,move,motion,label,after,virtual}=record?
   {...record,label:examples[current][0],motion:record.shot(take,reply,pace,material)}:
   sample(rules,side,current,take,reply,selected,pace,material);
  const rule=virtual?(key==='C'?'포는 포를 잡지 못해요.':'서로의 궁성을 벗어날 수 없어요.'):'';
  dialog.classList.toggle('jg-imaginary',virtual);
  reaction.hidden=record?!motion.film.shot:!selected;
  const faction=side==='c'?'초':'한',defeated=side==='c'?'한':'초';
  const signal=current===9?'외통 · '+defeated+'의 궁 포위':faction+'의 '+label;
  note.textContent=virtual?'가상 결투 · '+rule:selected?motion.film.title:
   signal+' · '+(attack.selectedIndex+1)+' / '+attack.length;
  if(record)note.textContent=s.n+'수 · '+note.textContent;
  if(document.hidden){interrupt();return}
  busy(true);
  let renderer;
  try{
   renderer=material==='flat'?await import('./ink-battle.mjs?v=20270102-jg29'):await import('./board-3d.mjs?v=20270102-jg29');
  }catch{
   if(id===sequenceId&&dialog.open){
    busy(false);loading=false;
    note.textContent='연출을 불러오지 못했어요. 다시 보기를 눌러 주세요.';
   }
   return;
  }
  if(!dialog.open||id!==sequenceId)return;
  function paint(state,last,anim){
   board.innerHTML=diagram({s:state,st:virtual?{}:rules.status(state),last,sel:-1,targets:[]},flipped)
    .replaceAll('data-act="bd-sq"','data-demo').replaceAll('tabindex="0"','tabindex="-1"');
   const svg=board.querySelector('svg');
   svg.dataset.surface=material;
   svg.addEventListener('jg-projection-lost',()=>{
    if(id!==sequenceId||!dialog.open)return;
    silence();note.textContent='입체 표시가 중단됐어요. 다시 보기를 눌러 주세요.';
   });
   try{return renderer.project(svg,anim,!anim&&'preview')}catch{return false}
  }
  const started=await paint(prior,null,null);
  if(!dialog.open||id!==sequenceId)return;
  const unavailable=material==='flat'?'수묵극을 표시할 수 없어요.':'이 기기에서는 3D 연출을 지원하지 않아요. 2D 수묵극을 선택해 보세요.';
  busy(false);
  if(!started){
   loading=false;note.textContent=unavailable;return;
  }
  timer=setTimeout(()=>{
   if(!dialog.open||id!==sequenceId)return;
   if(document.hidden){interrupt();return}
   loading=false;
   motion.endsAt=performance.now()+motion.duration;
   function resetVirtual(){
    if(virtual&&dialog.open&&id===sequenceId)paint(prior,null,null);
   }
   motion.skip=()=>{
    if(id!==sequenceId||!dialog.open)return;
    clearTimeout(timer);silence();resetVirtual();
   };
   if(virtual)timer=setTimeout(resetVirtual,motion.duration+48);
   if(!paint(s,move,motion)){
    note.textContent=unavailable;return;
   }
   sound('place',{film:motion.film,material,stone:motion.stone,delay:motion.film.contact/1000,
    capture:!!motion.cap,check:after.check,escaped:motion.escaped});
  },220);
 }
 dialog.onchange=play;
 function close(){
  if(!dialog.isConnected)return;
  ++sequenceId;clearTimeout(timer);silence();busy(false);
  document.removeEventListener('visibilitychange',visibility);
  window.removeEventListener('pagehide',interrupt);
  dialog.onclose=null;
  if(dialog.open)dialog.close();
  dialog.remove();
  onClose?.();
 }
 dialog.onclose=close;
 dialog.onclick=event=>{
  const b=event.target.closest('button');
  if(!b)return;
  if(b.hasAttribute('data-close')){close();return}
  if(b===advance){nextCut();return}
  if(record&&b!==dialog.querySelector('[data-play]'))return;
  if(b===enlarge){focusMode(advance.hidden);return}
  if(b.dataset.side)side=b.dataset.side;
  else if(b.dataset.scene)current=+b.dataset.scene;
  else if(b.dataset.victim)victim=b.dataset.victim;
  else if(!b.hasAttribute('data-play'))return;
  play();
 };
 play();
}
