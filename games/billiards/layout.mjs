// Each coordinate is an integer tenth of a table unit. The only supported
// input is a short, versioned list of numbers. No text, URLs, identity,
// player settings, recorded shot, or script is part of a challenge.
export const mouths=[[-25,-50],[25,-50],[-25,50],[25,50],[-25.6,0],[25.6,0]];
export const mouthNames=['왼쪽 위','오른쪽 위','왼쪽 아래','오른쪽 아래','왼쪽 가운데','오른쪽 가운데'];
export const initialLayout=()=>({pocket:5,power:0,balls:[[-4,0],[14,0],[5,-5],[5,5]]});
const onGrid=n=>Number.isFinite(n)&&Number.isSafeInteger(n*10);
export function layoutProblem(layout){
 const {pocket,power,balls}=layout||{};
 if(!Number.isInteger(pocket)||!mouths[pocket])return '목표 포켓을 골라 주세요.';
 if(!Number.isInteger(power)||power!==0&&(power<5||power>100))return '힘을 5%부터 100% 사이로 정하세요.';
 if(!Array.isArray(balls)||balls.length<2||balls.length>6)return '흰 공과 1번 공에 장애물을 네 개까지 놓을 수 있어요.';
 for(let j=0;j<balls.length;j++){
  const ball=balls[j];
  if(!Array.isArray(ball)||ball.length!==2||!onGrid(ball[0])||!onGrid(ball[1]))return '공의 위치를 확인하세요.';
  const [x,z]=ball;
  if(Math.abs(x)>23.8||Math.abs(z)>48.8)return '공을 쿠션 안쪽에 놓으세요.';
  if(mouths.some(([u,v])=>Math.hypot(x-u,z-v)<=3.04))return '공을 포켓에서 조금 떼어 주세요.';
  for(let i=0;i<j;i++)if(Math.hypot(x-balls[i][0],z-balls[i][1])<2.26)return '공이 겹쳐요. 간격을 조금 벌리세요.'
 }
 return ''
}
export function writeLayout(layout){
 if(layoutProblem(layout))return;
 return ['OJ1',layout.pocket,layout.power,...layout.balls.flat().map(v=>Math.round(v*10))].join('.')
}
export function readLayout(code){
 if(typeof code!=='string'||code.length>74||!/^OJ1(?:\.-?\d{1,3}){6,14}$/.test(code))return;
 const [pocket,power,...coords]=code.split('.').slice(1).map(Number),balls=[];
 if(coords.length%2)return;
 for(let i=0;i<coords.length;i+=2)balls.push([coords[i]/10,coords[i+1]/10]);
 const layout={pocket,power,balls};
 if(writeLayout(layout)===code)return layout
}
export function layoutStage(layout){
 if(layoutProblem(layout))return;
 const {balls:[cue,ball,...obstacles],power,pocket}=layout;
 return {title:'배치 도전',hint:'1번을 '+mouthNames[pocket]+' 포켓에 넣으세요.'+(power?' 힘 '+power+'% 고정.':''),
  pocket:[...mouths[pocket]],fixed:power||undefined,cue:[...cue],ball:[...ball],obstacles:obstacles.map(([x,z],i)=>({n:4+i,x,z}))}
}
export function layoutLink(current,layout){
 const code=writeLayout(layout);
 if(!code)return;
 const url=new URL(current);
 if(!['http:','https:'].includes(url.protocol)||url.hostname==='127.0.0.1'||url.hostname==='localhost'||url.hostname==='[::1]')return code;
 return url.origin+url.pathname+'?mission=1&course=layout#'+code
}
