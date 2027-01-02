// Speech fits the same interval at every speed. Each optional audio bank
// contains three endings for the blue king, then three for the red king.
import {replyPosition,replyStart,replyMs,cueWindow} from './cinema-time.mjs?v=20270102-jg29';
import {envelopes} from './royal-envelope.mjs?v=20270102-jg28';
export const lines={
 cyber:['잠깐, 내 우주선은?','워프 좌표가… 나만 다르냐?','모함아, 나도 태워 다오!'],
 plastic:['잠깐! 나 아직 안 탔다!','본부, 여기는… 본부?','마지막 헬기였느냐?'],
 classic:['아니, 성문은 열어 두고!','내가 아직 성 밖인데…','빗장까지 걸었느냐?'],
 jade:['구름다리가 어디 갔지?','학아, 나도 데려가다오!','나만 물 위에 남았느냐?'],
 oak:['…다들 어디 갔느냐?','뒤를… 따르라니까?','나만 온 게냐?'],
 flat:['다들 그림 밖으로 갔느냐?','어허, 먹물만 남았구나!','잠깐, 내 병사들 돌려다오!']
};
const slot=(voice,take)=>(voice==='h'?3:0)+take;

export function reply(film,voice,material){
 const i=film.cues.indexOf('charge');
 if(i<0||!Object.hasOwn(lines,material))return null;
 const take=film.calls[i]||0;
 if(!lines[material][take])return null;
 const {start,span}=cueWindow(film,i);
 return {start:slot(voice,take)*3.2,length:replyMs/1000,delay:(start+replyStart(span))/1000};
}

// Linear interpolation of 40 ms syllable energies. A skipped frame, muted
// effects or an unavailable audio file cannot desynchronise the acting.
export function jaw(material,voice,take,pose){
 if(pose<.47||pose>.71)return 0;
 const peaks=envelopes[material]?.[slot(voice,take)];
 if(!peaks)return 0;
 const u=replyPosition(pose)/40-.5;
 const i=Math.floor(u);
 const at=k=>k<0||k>=peaks.length?0:parseInt(peaks[k],16)/15;
 return at(i)*(1-(u-i))+at(i+1)*(u-i);
}
