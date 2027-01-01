// Each diagram is a detached exercise. Moves and the final result are
// checked by the same rules object as a match. No account, worker or hint RPC.
export const studies=[
 ['포의 다리','포로 상대 차를 잡아 보세요.',{13:'k',76:'K',54:'C',56:'P',59:'r',64:'h'},
  '파란 졸 하나를 사이에 둔 포를 찾아보세요.','포는 포가 아닌 말 하나를 다리로 삼아서 건너가요.',54,59],
 ['장군 풀기','장군을 건 말을 차로 잡아 궁을 지키세요.',{13:'k',49:'r',76:'K',48:'R',54:'P',35:'p'},
  '장군을 건 차 바로 왼쪽에 내 차가 있어요.','차로 장군을 막으면서 상대 궁에 맞장군을 불렀어요.',48,49],
 ['외통 한 수','한 수로 외통을 만드세요.',{4:'k',22:'P',36:'R',44:'R',76:'K',27:'p',33:'p'},
  '가장 오른쪽 차로 상대 궁이 있는 줄을 공격해 보세요.','차가 윗줄을 막고 졸이 궁의 탈출로를 지켜요.',44,8,'mate'],
 ['마의 길','길이 열린 마로 상대 차를 잡으세요.',{13:'k',76:'K',47:'H',49:'H',40:'P',30:'r',35:'p'},
  '마가 먼저 갈 한 칸에 다른 말이 있으면 갈 수 없어요.','왼쪽 마가 앞으로 한 칸, 대각선 한 칸을 가며 차를 잡고 장군을 불렀어요.',47,30],
 ['상의 길','상으로 상대 포를 잡으세요.',{13:'k',76:'K',54:'E',58:'E',49:'P',29:'c',40:'p'},
  '상은 곧게 한 칸, 그다음 대각선으로 두 칸 가요.','왼쪽 상은 지나가는 두 칸이 모두 비어 있어 포를 잡을 수 있어요.',54,29],
 ['궁성의 졸','졸로 상대 궁성 안의 차를 잡으세요.',{4:'k',76:'K',21:'P',13:'r',40:'P',35:'p'},
  '상대 궁성 안에서는 앞으로 그어진 빗금도 따라갈 수 있어요.','졸이 궁성의 대각선을 따라 전진해 차를 잡고 장군을 불렀어요.',21,13],
 ['궁을 지키는 사','궁을 옮기지 말고 사로 장군을 푸세요.',{13:'k',77:'K',66:'A',76:'r',40:'P',35:'p'},
  '궁성의 왼쪽 위 모서리에서 가운데로 이어지는 빗금을 따라가세요.','사가 궁성 안에서 대각선 한 칸을 움직여 차를 잡았어요.',66,76],
 ['차의 지름길','내 궁성에서 차로 상대 차를 잡으세요.',{13:'k',75:'K',66:'R',86:'r',40:'P',35:'p'},
  '우리 궁성 한가운데가 비어 있어요.','차는 궁성의 빗금이 이어져 있으면 맞은편 모서리까지 갈 수 있어요.',66,86],
 ['마로 끝내기','차로 장군을 불러 궁을 몰고, 마로 외통을 만드세요.',{5:'k',18:'H',24:'R',32:'p',38:'P',40:'P',76:'K'},
  '차를 왼쪽으로 한 칸 옮기면 상대 궁은 윗줄 가운데로만 피할 수 있어요.',
  '차가 세로 길을 잡고 마가 장군을 부르면서 도망갈 칸이 없어졌어요.',24,23,'force',
  [5,4,18,11,'파란 마가 오른쪽으로 두 칸, 위로 한 칸 떨어진 자리에 서면 장군이에요.']],
 ['유인과 외통','두 번의 장군으로 상대 차를 유인하고 외통을 만드세요.',{14:'k',16:'H',36:'P',37:'R',38:'r',40:'P',76:'K',35:'p'},
  '파란 차를 상대 궁과 같은 가로줄에 놓으면 빨간 차만 길을 막을 수 있어요.',
  '상대 차가 막은 자리를 다시 차로 치면 마가 탈출로를 지켜 외통이에요.',37,10,'force',
  [38,11,10,11,'앞을 가로막은 빨간 차를 잡아 보세요.']]
];

export function position(index){
 const pieces=studies[index][2];
 return {b:Object.assign(Array(90).fill(''),pieces),n:0,t:'c',passes:0};
}
export function solve(rules,index,stage,state,move){
 const [,,,,,from,to,goal,reply]=studies[index];
 const legal=rules.status(state).moves?.find(m=>!m.pass&&m.f===move.f&&m.t===move.t);
 if(!legal)return null;
 const next=rules.apply(state,legal),status=rules.status(next);
 if(goal==='mate'||stage===2)return status.reason==='checkmate'?{next,done:true}:null;
 if(legal.f!==from||legal.t!==to)return null;
 if(goal!=='force')return {next,done:true};
 if(!status.check||status.moves.length!==1)return null;
 const answer=status.moves[0];
 return answer.f===reply[0]&&answer.t===reply[1]?{next,answer,done:false}:null;
}

export function lessons({rules,diagram,project,play}){
 const dialog=document.createElement('dialog');
 dialog.className='jg-lesson jg-course';
 dialog.setAttribute('aria-label','장기 묘수 풀이');
 dialog.innerHTML=`<div class="jg-course-head"><strong></strong><button type="button" class="btn" data-close>닫기</button></div>
  <select aria-label="학습할 문제">${studies.map(([name],i)=>'<option value="'+i+'">'+(i+1)+'. '+name+'</option>').join('')}</select>
  <p class="jg-question"></p>
  <div class="jg-position"></div>
  <p role="status"></p>
  <div class="jg-course-acts"><button class="btn" data-reset>다시 풀기</button><button class="btn" data-help>도움말</button><button class="btn" data-next>다음 문제</button></div>`;
 document.body.append(dialog);
 dialog.onclose=()=>dialog.remove();
 const field=dialog.querySelector('.jg-position'),message=dialog.querySelector('[role=status]');
 const menu=dialog.querySelector('select'),next=dialog.querySelector('[data-next]'),help=dialog.querySelector('[data-help]');
 const focus=sq=>field.querySelector('[data-i="'+sq+'"]');
 let index,state,stage,selected,reply,done,last;
 function paint(cursor){
  const st=rules.status(state);
  const targets=(st.moves||[]).filter(m=>m.f===selected).map(m=>m.t);
  field.innerHTML=diagram({s:state,sel:selected,st,targets,last,over:done?st:null},false)
   .replaceAll('data-act="bd-sq"','data-lesson').replaceAll('tabindex="0"','tabindex="-1"');
  const active=focus(cursor??state.b.findIndex(key=>key&&key===key.toUpperCase()));
  if(active){
   active.setAttribute('tabindex','0');
   if(cursor!=null)active.focus({preventScroll:true});
  }
  project(field.querySelector('svg'));
  help.disabled=done||!!reply;
  next.textContent=reply?'응수 보기':index===studies.length-1?'처음 문제':'다음 문제';
 }
 function start(n){
  index=n;state=position(n);stage=0;done=false;reply=null;selected=-1;last=null;
  menu.value=String(n);
  dialog.querySelector('strong').textContent='묘수 풀이 · '+(index+1)+' / '+studies.length;
  dialog.querySelector('.jg-question').textContent=studies[index][1];
  message.textContent='파란 말을 고른 뒤 이동할 곳을 눌러요.';
  dialog.classList.remove('jg-solved');
  paint();
 }
 function choose(square,keyboard=false){
  if(done||reply)return;
  const key=state.b[square];
  const cursor=keyboard?square:null;
  if(key&&key===key.toUpperCase()){
   selected=selected===square?-1:square;
   if(selected<0)message.textContent='선택을 풀었어요. 다른 말을 눌러 보세요.';
   else message.textContent=rules.status(state).moves.some(m=>m.f===selected)?
    '표시된 자리 중 한 곳을 골라 보세요.':'이 말은 지금 움직일 수 없어요. 다른 말을 골라 보세요.';
   paint(cursor);
   return;
  }
  const move={f:selected,t:square};
  if(!rules.status(state).moves.some(m=>m.f===selected&&m.t===square)){
   message.textContent=selected<0?'먼저 내 파란 말을 선택하세요.':'이동할 수 있는 표시를 확인하세요.';
   return;
  }
  const result=solve(rules,index,stage,state,move);
  if(!result){
   message.textContent=stage===2||index===2?'아직 궁이 피할 수 있어요. 다른 길을 찾아보세요.':
    '둘 수 있는 수예요. 문제의 목표에 맞는 다른 수도 찾아보세요.';
   return;
  }
  play('place',{stone:state.b[selected],capture:!!key,check:!result.done});
  last=move;state=result.next;selected=-1;reply=result.answer;done=result.done;
  if(reply)stage=1;
  message.textContent=done?'정답! '+studies[index][4]:'장군! 상대에게는 한 수만 남았어요. 응수를 확인해 보세요.';
  dialog.classList.toggle('jg-solved',done);
  paint();
  if(keyboard)next.focus();
 }
 field.onclick=e=>{
  const hit=e.target.closest('[data-lesson]');
  if(hit)choose(Number(hit.dataset.i));
 };
 field.onkeydown=e=>{
  const tile=e.target.closest('[data-lesson]');
  if(!tile)return;
  const sq=Number(tile.dataset.i);
  const x=sq%9,y=Math.floor(sq/9);
  const delta={ArrowLeft:x?-1:0,ArrowRight:x<8?1:0,ArrowUp:y?-9:0,ArrowDown:y<9?9:0};
  if(!Object.hasOwn(delta,e.key)&&e.key!=='Enter'&&e.key!==' ')return;
  e.preventDefault();e.stopPropagation();
  if(e.repeat&&(e.key===' '||e.key==='Enter'))return;
  if(!Object.hasOwn(delta,e.key))choose(sq,true);
  else{
   tile.setAttribute('tabindex','-1');
   const to=focus(sq+delta[e.key]);
   to.setAttribute('tabindex','0');to.focus();
  }
 };
 help.onclick=()=>{message.textContent=stage===2?studies[index][8][4]:studies[index][3]};
 menu.onchange=()=>start(Number(menu.value));
 next.onclick=()=>{
  if(!reply){start((index+1)%studies.length);return}
  play('place',{stone:state.b[reply.f],capture:!!state.b[reply.t],escaped:true});
  state=rules.apply(state,reply);last=reply;reply=null;stage=2;
  message.textContent='상대가 장군을 풀었어요. 이제 한 수로 외통을 만드세요.';
  paint();
 };
 dialog.querySelector('[data-reset]').onclick=()=>start(index);
 dialog.querySelector('[data-close]').onclick=()=>dialog.close();
 dialog.showModal();start(0);
}
