(() => {
  'use strict';
  // Count people, excluding computer seats. Bang has separate solo and online modes.
  const players = {onecard:'1~5명', bang:'1명 / 4~7명', tank:'1~12명', yut:'1~8명', tour:'1~8명',
    ttang:'1~2명', janggi:'1~2명', chess:'1~2명', carom4:'1~2명', matgo:'1~2명', drinking:'2~12명'};
  const idOf = card => card.dataset.basicGame || (card.dataset.act === 'matgo-open' ? 'matgo' : card.dataset.v);
  const memory = new Map();
  let current;
  function read(key) {
    let data = memory.get(key);
    if (!data) try { data = JSON.parse(localStorage.getItem(key)); } catch {}
    const ids = field => Array.isArray(data?.[field]) ? [...new Set(data[field].filter(x=>typeof x==='string'))].slice(0,80) : [];
    return {cleared:data?.cleared===true,recent:ids('recent'), stars:ids('stars'), order:ids('order')};
  }
  function save({key,data}) {
    memory.set(key,data);
    try { localStorage.setItem(key,JSON.stringify(data)); } catch {}
  }
  function control(label,handler) {
    const button=document.createElement('button');
    button.type='button';
    button.textContent=label;
    button.onclick=handler;
    return button;
  }
  function recent(view) {
    const {bar,byId,data}=view;
    const ids=data.recent.filter(id=>{
      const card=byId.get(id)?.card;
      return card&&!card.hidden&&!card.disabled&&!card.hasAttribute('data-play-scope-blocked');
    }).slice(0,4);
    bar.hidden=!ids.length;
    bar.replaceChildren();
    for(const id of ids) {
      const {card,name}=byId.get(id);
      const item=control(name,()=>{if(card.isConnected && !card.hidden && !card.disabled)card.click();});
      const image=card.querySelector('img')?.cloneNode();
      if(image){image.alt='';item.prepend(image);}
      bar.append(item);
    }

  }
  function arrange(view) {
    const {grid,byId,data}=view;
    const defaults = [...byId.keys()].sort((a,b)=>byId.get(a).index-byId.get(b).index);
    const restore = grid.hasAttribute('data-custom-order');
    const order = [...new Set([...data.order,...defaults])].filter(id=>byId.has(id));
    order.sort((a,b)=>Number(data.stars.includes(b))-Number(data.stars.includes(a)));
    grid.toggleAttribute('data-custom-order',!!(data.order.length||data.stars.length));
    const focused=document.activeElement;
    order.forEach((id,index)=>{
      const {card}=byId.get(id);
      card.classList.toggle('arcade-pinned',data.stars.includes(id));
      if((restore || grid.hasAttribute('data-custom-order')) && grid.children[index]!==card)grid.insertBefore(card,grid.children[index]||null);
    });
    if(grid.contains(focused)&&focused!==document.activeElement)focused.focus({preventScroll:true});
  }
  function edit(view) {
    const {grid,byId,data}=view;
    const dialog=document.createElement('dialog');
    view.dialog=dialog;
    dialog.className='arcade-organize';
    dialog.setAttribute('aria-label','게임 순서와 즐겨찾기');
    dialog.innerHTML='<header><strong>게임 순서 편집</strong></header><p>별을 누르면 맨 위에 고정돼요.</p><div class="ao-rows"></div><footer></footer>';
    const list=dialog.querySelector('.ao-rows');
    const clear=document.createElement('input');
    clear.type='checkbox';
    if(data.recent.length){
      const label=document.createElement('label');
      label.style.cssText='display:flex;align-items:center;gap:8px;min-height:44px';
      label.append(clear,'저장할 때 최근 게임 목록 지우기');
      list.before(label);
    }
    const stars=new Set(data.stars);
    let ids=[...grid.children].map(idOf).filter(id=>byId.has(id));
    function paint(focusId,action) {
      list.replaceChildren();
      ids.forEach((id,i)=>{
        const name=byId.get(id).name, pinned=stars.has(id);
        const row=document.createElement('div'),title=document.createElement('span');
        title.textContent=name;
        const star=control(pinned?'★':'☆',()=>{
          if(pinned)stars.delete(id);else stars.add(id);
          ids.sort((a,b)=>Number(stars.has(b))-Number(stars.has(a)));
          paint(id,0);
        });
        star.setAttribute('aria-pressed',String(pinned));
        star.setAttribute('aria-label',name+' 즐겨찾기');
        row.append(star,title);
        for(const step of [-1,1]){
          const move=control(step<0?'↑':'↓',()=>{
            [ids[i],ids[i+step]]=[ids[i+step],ids[i]];
            paint(id,step<0?1:2);
          });
          move.disabled=!ids[i+step]||stars.has(ids[i+step])!==pinned;
          move.setAttribute('aria-label',name+(step<0?' 위로':' 아래로'));
          row.append(move);
        }
        list.append(row);
        if(id===focusId){
          const buttons=row.querySelectorAll('button');
          (buttons[action].disabled?buttons[0]:buttons[action]).focus({preventScroll:true});
          row.scrollIntoView({block:'nearest'});
        }
      });
    }
    const close=()=>dialog.close();
    dialog.querySelector('header').append(control('취소',close));
    dialog.querySelector('footer').append(control('기본 순서',()=>{
      ids=[...byId.keys()].sort((a,b)=>byId.get(a).index-byId.get(b).index);
      stars.clear();paint();
    }),control('저장',()=>{
      if(current===view&&grid.isConnected){
        data.order=ids.concat(data.order.filter(id=>!byId.has(id)));
        data.stars=[...stars];
        if(clear.checked){data.recent=[];data.cleared=true;recent(view);}
        save(view);arrange(view);
      }
      close();
    }));
    dialog.onclose=()=>{dialog.remove();view.dialog=null;};
    document.body.append(dialog);paint();dialog.showModal();
  }
  function sync(owner) {
    const grid=document.querySelector('[data-arcade-games="all"]');
    const key='ojjuda:arcade:menu:1:'+(owner||'guest');
    if(!grid){current?.dialog?.close();current=null;return;}
    const cards=[...grid.children].filter(c=>c.matches('.gbtn')&&idOf(c)&&!c.hidden);
    if(current?.key===key&&current.grid===grid&&cards.length===current.byId.size&&cards.every(c=>current.byId.get(idOf(c))?.card===c))return;
    current?.dialog?.close();
    const byId=new Map(),data=read(key);
    cards.forEach((card,index)=>{
      const id=idOf(card),label=card.lastElementChild;
      const name=label.firstChild.textContent.trim();
      const count=label.querySelector('small:not([class]),small.arcade-players')||document.createElement('small');
      count.textContent=card.dataset.basicGame?(id==='drinking'?players.drinking:'1명'):(players[id]||'1명');
      card.setAttribute('aria-label', [name,label.querySelector('.game-maintenance-badge')?.textContent,count.textContent].filter(Boolean).join(' · '));
      count.className='arcade-players';
      count.removeAttribute('style');
      label.append(count);
      card.dataset.catalogIndex??=String(index);
      byId.set(id,{card,name,index:Number(card.dataset.catalogIndex)});
    });
    const host=grid.parentElement;
    host.querySelector('.arcade-shortcuts')?.remove();
    const top=document.createElement('section');
    top.className='arcade-shortcuts';
    top.innerHTML='<div class="as-actions"><button type="button" data-arcade-action="available" hidden></button></div><div class="as-recent" aria-label="최근 게임"></div>';
    const bar=top.lastElementChild;
    const view=current={key,grid,byId,bar,data};
    top.firstElementChild.append(control('☆ 즐겨찾기 · 순서',()=>edit(view)));
    host.prepend(top);
    if(!data.cleared&&!data.recent.length&&owner)data.recent=[...new Set(window.OjjudaAgitHub?.recentGames?.(owner)||[])];
    arrange(view);recent(view);
  }
  document.addEventListener('click',event=>{
    const card=event.target.closest?.('[data-arcade-games="all"] > .gbtn');
    if(!card||card.disabled||card.hidden||!current?.grid.contains(card))return;
    const id=idOf(card);
    if(!current.byId.has(id))return;
    const {data}=current;
    data.recent=[id,...data.recent.filter(other=>other!==id)].slice(0,8);
    save(current);recent(current);
  },true);
  window.OjjudaArcadeMenu={sync};
})();
