const key='ojjuda.billiards.rivals.v1';
export const rivals=['지우','태민','유라','도현','세린'];
const ranks=['루키','도전자','실력자','마스터','챔피언'];
const replies=['한 수 배웠어요. 다음엔 꼭 이길게요.','좋은 샷이었어. 다음 상대는 더 강할걸.','그 각도를 봤어요? 대단한데요.','이제 결승이군. 끝까지 침착하게.','오늘의 챔피언은 당신이에요.'];
const cues=['메이플','청옥','자수정','챔피언 골드'];
const count=x=>Number.isSafeInteger(x)&&x>0?x:0;
export function makeTour(storage){
 let raw={};
 try{raw=JSON.parse(storage.getItem(key))||{}}catch{}
 const record={stage:count(raw.stage)%5,titles:count(raw.titles),streak:count(raw.streak),best:count(raw.best),
  scores:rivals.map((_,i)=>count(raw.scores?.[i])),cue:count(raw.cue)};
 const unlocked=()=>record.titles?3:record.stage>=3?2:record.stage>=1?1:0;
 record.cue=Math.min(record.cue,unlocked());
 let i=record.stage,finished=false,reward='',saved=true;
 function save(){try{storage.setItem(key,JSON.stringify(record));saved=true}catch{saved=false}}
 return {
  record,get name(){return rivals[i]},get index(){return i},
  begin(){finished=false;reward='';i=record.stage;return i},
  finish(win,shots){
   if(finished)return;
   finished=true;
   const old=unlocked();
   if(win){
    record.streak++;record.best=Math.max(record.streak,record.best);
    record.scores[i]=Math.min(record.scores[i]||Infinity,shots);
    record.stage=(i+1)%5;if(!record.stage)record.titles++;
    if(old<unlocked()){record.cue=unlocked();reward='\n'+cues[record.cue]+' 큐 획득'}
   }else record.streak=0;
   save()
  },
  show($,winner,table){
   const won=winner===0,active=winner===null,final=i===4;
   $('title').textContent=active?'9볼 투어 · '+ranks[i]+' '+rivals[i]:won?final?'9볼 투어 우승!':rivals[i]+'전 승리':'아쉬운 패배';
   $('guide').textContent=active?'가장 낮은 번호의 공부터 맞혀 9번을 넣으세요. 승리하면 다음 상대가 열려요.':won?rivals[i]+' “'+replies[i]+'”'+reward:'같은 상대에게 다시 도전할 수 있어요.';
   $('new').textContent=active?'경기 다시 시작':won?final?'새 시즌 시작':rivals[i+1]+'에게 도전':'다시 도전';
   $('resume').textContent=active?'계속하기':'당구대 보기';
   $('new').classList.toggle('gold',!active);$('resume').classList.toggle('gold',active);
   $('tourCard').hidden=false;
   $('lineup').replaceChildren(...rivals.map((name,j)=>{
    const tile=document.createElement('div');
    tile.className=i===j?'current':j>i?'waiting':'';
    tile.style.setProperty('--portrait',j*25+'%');
    tile.textContent=(j<i||j===i&&won?'✓ ':'')+name;
    return tile
   }));
   $('results').textContent='우승 '+record.titles+'회 · '+record.streak+'연승 · 최고 '+record.best+'연승'+(record.scores[i]?' · 최단 '+record.scores[i]+'샷':'')+(saved?'':' · 저장 불가');
   const pick=$('cueFinish');
   pick.hidden=!unlocked();
   pick.replaceChildren(...cues.slice(0,unlocked()+1).map((name,j)=>new Option('큐 · '+name,j)));
   pick.value=String(record.cue);
   pick.onchange=()=>{record.cue=+pick.value;save();table.finishCue?.(record.cue)};
   table.finishCue?.(record.cue)
  }
 }
}
