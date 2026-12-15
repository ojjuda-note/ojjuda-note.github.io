const jarDrawing=`<svg viewBox="0 0 180 225" aria-hidden="true" focusable="false">
  <g class="jar-flag"><path d="M87 146V32" stroke="#603e24" stroke-width="6" stroke-linecap="round"/><path d="M90 35Q116 25 145 37L137 58 147 81Q119 70 90 81Z" fill="currentColor" stroke="#714e2e" stroke-width="2.5"/><text x="116" y="61" text-anchor="middle" dominant-baseline="middle"></text></g>
  <g class="jar-body" stroke="#583821" stroke-linejoin="round"><path d="M51 94Q42 112 35 134Q24 179 48 205Q89 220 132 205Q156 178 145 136Q140 115 129 94Z" fill="#925a34" stroke-width="3"/>
  <path d="M48 105Q29 157 49 198L62 202Q47 158 62 106" fill="#b7804a" stroke="none"/><path d="M123 109Q142 151 126 202L135 198Q151 159 136 118Z" fill="#74452c" stroke="none"/>
  <path d="M38 145Q88 156 143 145M35 164Q88 178 145 164M40 187Q87 201 139 186" fill="none" stroke="#6d432a" stroke-width="2" opacity=".75"/>
  <path d="M59 134q9-12 18 0t18 0t18 0" fill="none" stroke="#d7a15e" stroke-width="3" stroke-linecap="round"/><ellipse cx="90" cy="98" rx="41" ry="12" fill="#493221" stroke-width="3"/>
  <path d="M50 97Q87 111 129 97" fill="none" stroke="#c99a60" stroke-width="4"/>
  <path d="M48 117l3 4m2 38 3-1m68 22 4 2m-68 22 6 1m45-94 3 1m-13 75 4-1" fill="none" stroke="#d3a16c" stroke-width="2"/>
  </g><g class="jar-lid" stroke="#583821" stroke-linecap="round"><path d="M43 95Q47 78 90 77Q131 78 138 95Q94 111 43 95Z" fill="#a76b3c" stroke-width="3"/><path d="M51 91Q90 101 129 91" fill="none" stroke="#c99253" stroke-width="3"/><path d="M80 79Q77 68 90 68Q103 69 101 79" fill="#74482c" stroke-width="3"/></g>
</svg>`;

/** A visual draw only. The shared game state supplies the single authoritative result. */
export function createJarOpening(container,onPick){
  const doc=container.ownerDocument;
  container.className='first-seat jar-opening';
  const heading=doc.createElement('div');heading.className='jar-heading';
  const title=doc.createElement('strong');title.id='first-seat-heading';
  const note=doc.createElement('span');note.id='first-seat-order';note.setAttribute('role','status');heading.append(title,note);
  const grid=doc.createElement('div');grid.className='jar-grid';grid.setAttribute('role','group');grid.setAttribute('aria-label','선을 정할 항아리');
  const caption=doc.createElement('p');caption.className='jar-caption';container.replaceChildren(heading,grid,caption);
  let buttons=[],count=0,round=null,pickingAllowed=false,animationKey='';
  function render(state,{canChoose=false,revealed=false,unveiling=false,elapsed=0,suspenseMs=1500,revealDuration=700,sideName=side=>String(side+1)+'번 팀'}={}){
    const sides=state.pawns.length,ready=state.phase==='opening'&&state.firstSeatAt==null&&!state.firstSeatDraw;
    pickingAllowed=ready&&canChoose;
    if(count!==sides||round!==state.roundId){
      count=sides;round=state.roundId;grid.replaceChildren();buttons=[];animationKey='';
      container.dataset.jars=String(sides);
      const jarRound=round;
      for(let i=0;i<sides;i++){
        const b=doc.createElement('button');b.type='button';b.className='storybook-jar';b.dataset.jar=String(i);b.innerHTML=jarDrawing;
        const label=doc.createElement('span');label.className='jar-number';label.textContent=sides===2?(i?'오른쪽 항아리':'왼쪽 항아리'):(i+1)+'번 항아리';b.append(label);
        b.onclick=()=>{if(pickingAllowed&&round===jarRound)onPick(i);};grid.append(b);buttons.push(b);
      }
    }
    const first=state.firstSide??state.team,chosen=state.chosenJar??state.firstSeatDraw?.jar??0;
    const showResult=!ready&&(unveiling||revealed),suspense=!ready&&!showResult;
    const stage=ready?'ready':revealed?'resolved':showResult?'unveiling':'suspense';
    const key=state.roundId+':'+state.firstSeatAt+':'+stage;
    // A late arrival joins the current animation; routine HUD renders never rewind it.
    if(key!==animationKey){
      animationKey=key;
      container.style.setProperty('--jar-suspense-duration',Math.max(1,suspenseMs)+'ms');
      container.style.setProperty('--jar-suspense-delay',-Math.min(suspenseMs,Math.max(0,elapsed))+'ms');
      container.style.setProperty('--jar-reveal-duration',Math.max(1,revealDuration)+'ms');
      container.style.setProperty('--jar-reveal-delay',-Math.max(0,elapsed-suspenseMs)+'ms');
      container.style.setProperty('--jar-follow-delay',Math.min(100,revealDuration/5)+'ms');
    }
    container.hidden=false;container.classList.toggle('jar-suspense',suspense);
    container.classList.toggle('jar-drawn',showResult);container.classList.toggle('jar-unveiling',showResult&&!revealed);
    container.classList.toggle('resolved',!ready&&revealed);
    container.setAttribute('aria-busy',String(!ready&&!revealed));
    title.textContent=ready?'어느 항아리를 열까요?':revealed?sideName(first)+' 선공!':showResult?'깃발이 올라와요!':'두근두근…';
    note.textContent=ready?(canChoose?'마음에 드는 항아리 하나를 골라 주세요.':'방장이 항아리를 고르고 있어요.'):revealed?'선을 정했어요. 이제 윷놀이를 시작해요.':showResult?'선공과 후공을 확인해요.':'누가 먼저 시작할까요?';
    caption.textContent=ready?'항아리 속 순서는 매번 새로 섞어요.':!revealed?'항아리 속 깃발이 곧 나와요.':
      sides===2?sideName(first)+' 선공 · '+sideName(1-first)+' 후공':'먼저 '+sideName(first)+'부터 차례로 진행해요.';
    buttons.forEach((b,i)=>{
      const isChosen=i===chosen;
      const flag=sides===2?(state.firstSeatDraw?.flags?.[i]??(isChosen?(first===0?'선공':'후공'):(first===0?'후공':'선공'))):(isChosen?'선공':'후공');
      const assigned=state.firstSeatDraw?.jarSides?.[i];
      b.disabled=!pickingAllowed;b.classList.toggle('is-chosen',!ready&&isChosen);b.classList.toggle('is-first',showResult&&flag==='선공');
      b.querySelector('text').textContent=showResult?flag:'';
      b.setAttribute('aria-label',(i+1)+'번 항아리'+(showResult?(sides>2&&Number.isInteger(assigned)?' · '+sideName(assigned):'')+' · '+flag:''));
      b.setAttribute('aria-pressed',String(!ready&&isChosen));
    });
  }
  return {render,hide(){container.hidden=true;count=0;animationKey='';},focus(){buttons.find(b=>!b.disabled)?.focus({preventScroll:true});}};
}
