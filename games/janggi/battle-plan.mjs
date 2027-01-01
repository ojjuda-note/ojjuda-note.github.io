// Pure choreography is shared with the optional 2D ink animations.
// Importing this module never constructs a renderer, Worker, or GL context.
import {timing} from './cinema-time.mjs?v=20270102-jg28';
import {campaigns,captionFor} from './battle-scripts.mjs?v=20270102-jg28';
const {hypot}=Math;
export const duels=Object.freeze({
 CC:'두 포탄의 정면승부',CR:'차축을 꿰뚫은 포탄',CH:'포화 속의 도약',
 CE:'포탄을 걷어 올린 코',CA:'갈라지는 방패',CP:'포탄보다 빠르게',
 RC:'포대를 들이받다',RR:'두 전차의 결투',RH:'마지막 추월',
 RE:'상아와 수레바퀴',RA:'성문을 부순 전차',RP:'창벽을 돌파하다',
 HC:'포신을 뛰어넘다',HR:'끊어진 고삐',HH:'엇갈린 두 검',
 HE:'등 위로 날아오른 기수',HA:'방패를 넘는 일격',HP:'말발굽 앞의 창',
 EC:'발밑에 깔린 포대',ER:'전차를 들어 던지다',EH:'놀라서 일어선 군마',
 EE:'상아가 맞물리는 순간',EA:'방패를 낚아채다',EP:'흔들리는 대지',
 AC:'포구를 봉쇄하다',AR:'바퀴에 꽂힌 방패',AH:'말머리를 돌리다',
 AE:'상아를 흘려내다',AA:'쌍방패 대결',AP:'창끝을 되받다',
 PC:'도화선을 끊다',PR:'바퀴 틈으로',PH:'창대에 막힌 기병',
 PE:'상아 사이를 찌르다',PA:'방패의 빈틈',PP:'마지막 창싸움',
 KC:'왕명이 멎게 한 포성',KR:'왕의 검문',KH:'왕 앞에 멈춘 말',
 KE:'무릎 꿇은 거상',KA:'임금과 호위무사',KP:'내려놓은 창'
});
const names={C:'포',R:'차',H:'마',E:'상',A:'사',K:'궁',P:'졸',p:'병'};
export function matchup(attacker,victim){
 const a=attacker.toUpperCase(),b=victim.toUpperCase();
 return (names[attacker]||names[a])+' × '+(names[victim]||names[b])+'  ·  '+duels[a+b];
}

// Camera, material impact, haptics and audio use the same contact time.
// Only captures receive a miniature battle. Ordinary moves retain their
// existing distance-dependent travel time.
export const variants={
 reaction:['도주','방패 방어','회피','최후의 항전'],
 C:['직사 포격','곡사 포격','세 발 연사'],
 R:['전차 돌진','측면 선회','쌍마 돌파'],
 H:['도약 베기','회전 베기','기마창 돌격'],
 E:['앞발 돌파','코 휘두르기','발 구르기'],
 A:['방패 반격','회전 방패','수비 진형'],
 P:['장창 돌격','낮게 쓸기','도약 찌르기'],
 K:['옥새의 일격','회전 옥새','왕의 칙령'],
 check:['포위','십자 공격','화살비'],
 escape:['방패','회전 방벽','철벽 수비'],
 mate:['사라진 호위대','갈라진 대열','나 홀로 돌격']
};

// A shuffled bag per piece and per cue. No repeats at a bag boundary.
// Cosmetic history belongs to this match, never to the rules or the record.
export function takeNext(history,key,random=Math.random){
 if(!history)return 0;
 const bag=history[key]??={remaining:[],last:-1};
 if(!bag.remaining.length)bag.remaining=variants[key].map((_,i)=>i);
 const choices=bag.remaining.filter(i=>i!==bag.last);
 const next=choices[Math.floor(random()*choices.length)];
 bag.remaining.splice(bag.remaining.indexOf(next),1);bag.last=next;
 return next;
}

export function sequence(motion,status,history,pace='normal'){
 const type=motion.stone.toUpperCase(),target=motion.cap?.p.toUpperCase();
 // A relieving capture uses the short on-board hit. A close-up here
 // would hide the escape before the wide shield cue even starts.
 const defence=motion.escaped&&status.reason!=='checkmate';
 const shot=!!motion.cap&&!defence;
 const cues=[];
 if(defence)cues.push('escape');
 if(status.reason==='checkmate')cues.push('mate');
 else if(status.check)cues.push('check');
 if(!shot&&!cues.length)return null;
 const take=shot?takeNext(history,type):0;
 const reaction=shot?takeNext(history,'reaction'):0;
 const calls=cues.map(c=>takeNext(history,c));
 const move=motion.moves?.[0];
 const distance=type==='R'&&shot&&move?38*hypot(move.f%9-move.t%9,Math.floor(move.f/9)-Math.floor(move.t/9)):0;
 return {type,target,take,reaction,calls,shot,cues,distance,...timing(type,motion.duration,shot,cues,pace)};
}


// Story beats depend on played moves, not on a predicted result. A visual
// title never implies a material gain, a victory or a legal escape.
export function story(game,film,finish='oak'){
 const {cap,moves,stone}=game.anim;
 if(!cap)return '';
 const from=game.hist?.at(-1),prior=game.hist?.at(-2);
 const count=game.s.b.filter(Boolean).length;
 const reply=from?.last?.t===moves[0].t&&prior?.s.b[moves[0].t];
 const hero=stone===stone.toUpperCase()?'초':'한';
 const pawn=hero==='초'?'졸':'병';
 const type=cap.p.toUpperCase();
 const finale={flat:'마지막 한 획',plastic:'마지막 철수',cyber:'마지막 워프',classic:'닫히는 성문',jade:'사라진 다리'};
 const theme=game.st.reason==='checkmate'?(finale[finish]||'마지막 성문'):
  film.cues.includes('escape')?'궁성 구원':
  reply?'전우의 복수':
  film.cues.includes('check')?'왕을 겨눈 일격':
  film.type==='P'&&['R','C'].includes(type)?pawn+'의 반란':
  film.type==='K'?'임금의 친정':
  count===31?'첫 격돌':
  count<10?'남은 자들의 결전':
  ['후퇴하는 선봉','방패 너머','한 걸음 차이','최후의 항전'][film.reaction];
 const setting=campaigns[finish]||variants;
 return reply||film.cues.length||count===31?theme+'  ·  '+setting[film.type][film.take]:
  captionFor(finish,film,stone,cap.p)||matchup(stone,cap.p);
}
