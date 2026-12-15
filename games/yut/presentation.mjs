import {ANIMAL_COUNT,drawCharacterPreview} from './zodiac.mjs?v=20261216-yut-presentation1';

const duration=760;
const events=Object.freeze({
  capture:{title:'잡았다!',pose:'cheer'},
  carry:{title:'업었다!',pose:'carry'},
  finish:{title:'골인!',pose:'cheer'}
});
const validAnimal=id=>Number.isInteger(id)&&id>=0&&id<ANIMAL_COUNT;
const teamName=team=>typeof team?.name==='string'&&team.name.trim()?team.name.trim()+' 팀':'우리 팀';
const teamColor=team=>/^#[0-9a-f]{6}$/i.test(team?.color??'')?team.color:'#24533b';

function element(doc,tag,className,text){
  const node=doc.createElement(tag);node.className=className;
  if(text!==undefined)node.textContent=text;
  return node;
}
function portrait(doc,animal,team,action,className,size){
  const canvas=element(doc,'canvas',className);
  const ratio=Math.max(1,Math.min(2,doc.defaultView?.devicePixelRatio||1));
  canvas.width=Math.round(size*ratio);canvas.height=Math.round(size*ratio);
  canvas.dataset.animal=String(animal);canvas.setAttribute('aria-hidden','true');
  const context=canvas.getContext('2d');
  if(context){
    context.setTransform(ratio,0,0,ratio,0,0);
    drawCharacterPreview(context,animal,teamColor(team),size,size,{action});
  }
  return canvas;
}

/** A short visual echo of an already committed game action. It never owns game state.
 * show('capture'|'carry'|'finish', {team, animal, count=1}) returns whether it was shown.
 * A later show replaces the previous one. clear/destroy cancel its lifetime immediately.
 */
export function createActionPresentation(scene,{reduced=()=>false}={}){
  const doc=scene?.ownerDocument,win=doc?.defaultView;
  if(!doc||!win)throw new TypeError('A scene element in a document is required.');
  const host=element(doc,'div','yut-action-presentation');
  host.hidden=true;host.setAttribute('aria-hidden','true');scene.append(host);
  let timer=null,generation=0,destroyed=false;

  function clear(){
    generation++;
    if(timer!==null)win.clearTimeout(timer);
    timer=null;host.hidden=true;host.replaceChildren();
  }
  function show(kind,{team,animal,count=1}={}){
    if(destroyed||doc.hidden||!Object.hasOwn(events,kind)||!validAnimal(animal)||!Number.isInteger(count)||count<1)return false;
    clear();
    const token=generation,event=events[kind];
    host.dataset.kind=kind;host.dataset.reduced=String(!!reduced());
    const card=element(doc,'div','yut-action-card');
    const actor=portrait(doc,animal,team,event.pose,'yut-action-portrait',100);
    const copy=element(doc,'div','yut-action-copy');
    const identity=element(doc,'span','yut-action-team',teamName(team));
    if(count>1)identity.append(element(doc,'span','yut-action-count',count+'말'));
    copy.append(identity,element(doc,'strong','yut-action-title',event.title));
    card.append(actor,copy);host.append(card);host.hidden=false;
    // The canvas is painted once. The two finite CSS animations require no RAF loop.
    timer=win.setTimeout(()=>{if(token===generation)clear();},duration);
    return true;
  }
  const visibility=()=>{if(doc.hidden)clear();};
  doc.addEventListener('visibilitychange',visibility);
  win.addEventListener('pagehide',clear);
  // A new board gesture immediately removes the visual panel without consuming input.
  scene.addEventListener('pointerdown',clear,{passive:true});
  function destroy(){
    if(destroyed)return;
    clear();destroyed=true;
    doc.removeEventListener('visibilitychange',visibility);
    win.removeEventListener('pagehide',clear);scene.removeEventListener('pointerdown',clear);host.remove();
  }
  return {show,clear,destroy};
}

/** A static, compact winner portrait strip. Pass the winning players' selected IDs.
 * Repeated IDs remain repeated; invalid IDs are omitted. No timers/listeners are created.
 */
export function createVictoryPortrait({team,animals=[],document:doc=globalThis.document}={}){
  if(!doc)throw new TypeError('A document is required.');
  const root=element(doc,'div','yut-victory-portrait');root.setAttribute('aria-hidden','true');
  const ids=Array.isArray(animals)?animals.filter(validAnimal):[];
  if(!ids.length){root.hidden=true;return root;}
  const copy=element(doc,'div','yut-victory-copy');
  copy.append(element(doc,'span','yut-victory-team',teamName(team)),element(doc,'strong','yut-victory-cheer','만세!'));
  const cast=element(doc,'div','yut-victory-cast');
  for(const id of ids)cast.append(portrait(doc,id,team,'cheer','yut-victory-animal',80));
  root.append(copy,cast);return root;
}
