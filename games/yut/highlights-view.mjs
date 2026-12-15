import {createBoard} from './board.mjs?v=20261216-yut-presentation1';
import {HOME,FINISH,position,animalForPawn,highlightReplay} from './rules.mjs?v=20261215-yut-quality1';

/** Replay an immutable recorded move on its own board. It cannot dispatch a game action. */
export function createHighlightReel(doc,state){
  const clip=highlightReplay(state);if(!clip)return null;
  const root=doc.createElement('section');root.className='yut-highlight';root.dataset.highlight=clip.kind;
  const heading=doc.createElement('h3');heading.textContent='이번 판 명장면';
  const title=doc.createElement('p');title.textContent=clip.title;
  const canvas=doc.createElement('canvas');canvas.setAttribute('role','img');canvas.setAttribute('aria-label',clip.title+' 다시 보기');
  const play=doc.createElement('button');play.type='button';play.className='highlight-play';play.textContent='명장면 다시 보기';
  root.append(heading,title,canvas,play);
  const board=createBoard(canvas),win=doc.defaultView;
  board.setTheme?.(clip.before.boardTheme||state.boardTheme||'storybook');board.setMoves([],null,false);
  let timer=0,dead=false,sequence=0;
  const layer=s=>s.pawns.flatMap((pawns,team)=>pawns.flatMap((trail,index)=>{
    const node=position(trail);return node===HOME||node===FINISH?[]:[{team,index,node,animal:animalForPawn(s,team,index)}];
  }));
  function paint(s,pieces=layer(s),snap=false){
    if(dead)return;
    const waiting=s.pawns.flatMap((pawns,team)=>pawns.flatMap((trail,index)=>position(trail)===HOME&&
      !pieces.some(p=>p.team===team&&p.index===index)?[{team,index,animal:animalForPawn(s,team,index)}]:[]));
    board.setState({pieces,waiting,eventTiles:s.eventTiles,islandTiles:s.islandTiles,mode:s.mode,activeTeam:null,snap});
  }
  function stop(){sequence++;win.clearTimeout(timer);timer=0;play.disabled=false;}
  function replay(){
    if(dead)return;
    stop();const token=sequence;paint(clip.before,undefined,true);play.disabled=true;
    const move=clip.after.lastMove;
    const base=layer(clip.before).filter(p=>p.team!==move.team||!move.indices.includes(p.index));
    const reduced=doc.documentElement.dataset.yutMotion==='reduced'||win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const steps=reduced?[]:move.frames;
    let index=0;
    function frame(){
      if(dead||sequence!==token)return;
      if(index>=steps.length){paint(clip.after,undefined,!!reduced);play.disabled=false;return;}
      const node=steps[index++];
      const pieces=[...base,...(node===HOME||node===FINISH?[]:move.indices.map(i=>({team:move.team,index:i,node,animal:animalForPawn(clip.before,move.team,i)})))];
      paint(clip.before,pieces);timer=win.setTimeout(frame,280);
    }
    timer=win.setTimeout(frame,650);
  }
  play.onclick=replay;paint(clip.before,undefined,true);
  timer=win.setTimeout(()=>{if(root.isConnected)replay();},180);
  return {element:root,replay,destroy(){if(dead)return;stop();dead=true;play.disabled=true;board.destroy();}};
}
