// Read-only positions. Forbidden pairings are detached poses in this viewer,
// never a call to the arbiter, the move handler, storage or a game service.
import {matchup} from './duels.mjs?v=20270102-fx2';
import {project,sequence,variants} from './board-3d.mjs?v=20270102-fx2';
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
 ['외통','궁의 마지막 수',44,8,{4:'k',22:'P',36:'R',44:'R',76:'K',27:'p'}]
];

export const targets='CRHEAP';
const guards={C:18,R:18,H:38,E:36,P:30};
export function sample(rules,side,index,take=0,reaction=0,target='',pace='normal'){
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
 const motion={stone:b[f],moves:[move],cap:b[t]?{sq:t,p:b[t]}:null,escaped:!!st.check,duration:550};
 motion.film=sequence(motion,after,undefined,pace);
 const film=motion.film;
 film.take=take;film.reaction=reaction;
 film.calls=film.cues.map(()=>take);
 if(film.shot)film.title=matchup(b[f],b[t]);
 motion.duration=motion.film.total;
 return {name,virtual,label:side==='h'&&label==='졸'?'병':label,prior,s,motion,after,move};
}

export function preview({diagram,rules,material,sound,silence,paceControl}){
 const dialog=document.createElement('dialog');
 dialog.className='jg-lesson jg-demo';
 dialog.setAttribute('aria-label','장기 전투 연출');
 dialog.innerHTML=`<div class="jg-demo-head"><strong>전투 연출</strong>${paceControl?.()||''}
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
  <select aria-label="상대 반응" data-reaction>${variants.reaction.map((name,i)=>'<option value="'+i+'">'+name+'</option>').join('')}</select></div>
  <button type="button" class="btn pri" data-play>다시 보기</button>`;
 document.body.append(dialog);
 dialog.showModal();
 const board=dialog.querySelector('.jg-position'),note=dialog.querySelector('p');
 const attack=dialog.querySelector('[data-take]'),reaction=dialog.querySelector('[data-reaction]');
 let side='c',current=0,sequenceId=0,victim='R';
 async function play(){
  silence();
  const id=++sequenceId;
  dialog.querySelectorAll('[data-side]').forEach(b=>{
   b.setAttribute('aria-pressed',b.dataset.side===side);
   b.textContent=(b.dataset.side==='c'?'파랑 · 초':'빨강 · 한')+(current===9?' 승리':'');
  });
  dialog.querySelectorAll('[data-scene]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.scene===current));
  dialog.querySelector('[data-scene="5"]').textContent=side==='c'?'졸':'병';
  const key=['C','R','H','E','A','P','K','check','escape','mate'][current];
  if(attack.dataset.variant!==key){
   attack.dataset.variant=key;
   attack.innerHTML=variants[key].map((text,i)=>'<option value="'+i+'">'+text+'</option>').join('');
  }
  const selected=current<7?victim:'';
  dialog.querySelector('.jg-demo-target').hidden=!selected;
  dialog.querySelector('[data-victim="P"]').textContent=side==='c'?'병':'졸';
  dialog.querySelectorAll('[data-victim]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.victim===selected));
  dialog.dataset.faction=side;
  const {s,prior,move,motion,label,after,virtual}=sample(rules,side,current,Number(attack.value),Number(reaction.value),selected,dialog.querySelector('.jg-pace')?.value);
  const rule=virtual?(key==='C'?'포는 포를 잡지 못해요.':'서로의 궁성을 벗어날 수 없어요.'):'';
  dialog.classList.toggle('jg-imaginary',virtual);
  reaction.hidden=!motion.cap;
  note.textContent=virtual?'가상 결투 · '+rule:selected?motion.film.title:label+' · '+variants[key][attack.selectedIndex];
  function paint(state,last,anim){
   board.innerHTML=diagram({s:state,st:virtual?{}:rules.status(state),last,sel:-1,targets:[]},false)
    .replaceAll('data-act="bd-sq"','data-demo').replaceAll('tabindex="0"','tabindex="-1"');
   const svg=board.querySelector('svg');
   svg.dataset.surface=material;
   svg.addEventListener('jg-projection-lost',()=>{
    if(id!==sequenceId||!dialog.open)return;
    silence();note.textContent='입체 표시가 중단됐어요. 다시 보기를 눌러 주세요.';
   });
   return project(svg,anim);
  }
  const started=await paint(prior,null,null);
  if(!dialog.open||id!==sequenceId)return;
  if(!started){
   note.textContent='이 기기에서는 3D 연출을 지원하지 않아요.';
   return;
  }
  setTimeout(()=>{
   if(!dialog.open||id!==sequenceId)return;
   motion.endsAt=performance.now()+motion.duration;
   function resetVirtual(){
    if(virtual&&dialog.open&&id===sequenceId)paint(prior,null,null);
   }
   motion.skip=()=>{silence();resetVirtual()};
   if(virtual)setTimeout(resetVirtual,motion.duration+48);
   if(!paint(s,move,motion)){
    note.textContent='이 기기에서는 3D 연출을 지원하지 않아요.';return;
   }
   sound('place',{film:motion.film,material,stone:motion.stone,delay:motion.film.contact/1000,
    capture:!!motion.cap,check:after.check,escaped:motion.escaped});
  },220);
 }
 dialog.onchange=play;
 dialog.onclose=()=>{++sequenceId;silence();dialog.remove()};
 dialog.onclick=event=>{
  const b=event.target.closest('button');
  if(!b)return;
  if(b.hasAttribute('data-close')){dialog.close();return}
  if(b.dataset.side)side=b.dataset.side;
  else if(b.dataset.scene)current=+b.dataset.scene;
  else if(b.dataset.victim)victim=b.dataset.victim;
  else if(!b.hasAttribute('data-play'))return;
  play();
 };
 play();
}
