(() => {
  'use strict';
  const button = (text,run) => {
    const b=document.createElement('button');
    b.type='button'; b.textContent=text; b.addEventListener('click',run);
    return b;
  };
  function switcher(label, choices, change) {
    const row=document.createElement('div');
    row.className='space-switch';
    row.setAttribute('role','group');
    row.setAttribute('aria-label',label);
    const select=i=>{
      Array.from(row.children).forEach((el,n)=>el.setAttribute('aria-pressed',String(n===i)));
      change(i);
    };
    choices.forEach((s,i)=>row.append(button(s,()=>select(i))));
    return {row,select};
  }
  function search(label,run) {
    const field=document.createElement('input');
    field.className='space-search'; field.type='search'; field.placeholder=label;
    field.setAttribute('aria-label',label);
    field.enterKeyHint='search';
    field.addEventListener('keydown',event=>{
      if(event.isComposing)return;
      if(event.key==='Enter'){
        event.preventDefault();
        field.blur();
      }else if(event.key==='Escape'&&field.value){
        event.preventDefault();
        event.stopPropagation();
        field.value='';
        field.dispatchEvent(new Event('input',{bubbles:true}));
      }
    });
    field.addEventListener('input',()=>run(field.value));
    return field;
  }
  const norm=s=>s.normalize('NFC').replace(/\s+/g,'').toLowerCase();
  const initials='ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  function matcher(value){
    const word=norm(value);
    const byInitial=word && [...word].every(c=>initials.includes(c));
    return text=>{
      const label=norm(text);
      return label.includes(word)||!!byInitial&&label.replace(/[가-힣]/g,c=>
        initials[Math.floor((c.charCodeAt(0)-0xac00)/588)]).includes(word);
    };
  }
  function empty(text) {
    const msg=document.createElement('p');
    msg.className='space-empty';msg.setAttribute('role','status');msg.hidden=true;
    msg.textContent=text;return msg;
  }
  function arcade(root) {
    const grid=root.querySelector('[data-arcade-games="all"]');
    if(!grid || !root.querySelector('.arcade-card'))return;
    if(root.refreshGames){root.refreshGames();return;}
    const box=root.querySelector('.arcade-card');
    const room=root.querySelector('.arcade-social [data-arcade-rooms]');
    const rank=root.querySelector('.arcade-ranking-entry');
    const nav=document.createElement('div');
    nav.className='space-nav';
    const mode=switcher('오락실 보기',room?['게임','대전방']:['게임'],i=>{
      root.classList.toggle('space-playing',i===1);
    });
    nav.append(mode.row);
    if(rank){
      const link=document.createElement('a');
      link.href=rank.href; link.textContent='게임 순위';
      nav.append(link);
    }
    root.prepend(nav);
    root.classList.add('space-arcade');
    const msg=empty('일치하는 게임이 없어요.');
    const field=search('게임 이름 검색',filter);
    const tools=document.createElement('div');
    tools.className='space-tools';
    tools.append(field);
    const star=button('★ 즐겨찾기',()=>{
      star.setAttribute('aria-pressed',String(star.getAttribute('aria-pressed')!=='true'));
      filter();
    });
    star.setAttribute('aria-pressed','false');
    tools.append(star);
    grid.before(tools,msg);
    const edit=box.querySelector('.as-actions button:last-child:not([data-arcade-action])');
    if(edit)edit.textContent='순서 편집';
    // Keep the index local to this grid. A replaced label invalidates its entry.
    const labels=new WeakMap();
    function filter() {
      const word=norm(field.value);
      const pinned=star.getAttribute('aria-pressed')==='true';
      const initialOnly=word&&[...word].every(c=>initials.includes(c));
      box.classList.toggle('space-filtering',!!word||pinned);
      let found=false;
      for(const card of grid.querySelectorAll('.gbtn')){
        let entry=labels.get(card);
        if(!entry||!card.contains(entry.label)||entry.raw!==entry.label.firstChild?.textContent){
          const label=card.querySelector('.game-name, :scope > span:not(.ge)');
          const raw=label?.firstChild?.textContent;
          const name=norm(raw||'');
          entry={label,raw,name,initial:name.replace(/[가-힣]/g,c=>initials[Math.floor((c.charCodeAt(0)-0xac00)/588)])};
          if(label)labels.set(card,entry);
        }
        const show=(!pinned||card.classList.contains('arcade-pinned'))&&
          (entry.name.includes(word)||(initialOnly&&entry.initial.includes(word)));
        card.classList.toggle('space-omit',!show);
        if(show&&!card.hidden)found=true;
      }
      msg.hidden=found;
      msg.textContent=pinned&&!word?'순서 편집에서 별을 눌러 보세요.':'일치하는 게임이 없어요.';
    }
    root.refreshGames=filter;
    const observer=new MutationObserver(filter);
    observer.observe(grid,{childList:true});
    box.addEventListener('click',e=>{
      if(room&&e.target.closest('[data-arcade-action="available"]'))mode.select(1);
    },true);
    if(room){
      let mine=false;
      function check(){
        const now=!!room.querySelector('.arcade-room-card.mine');
        if(!mine&&now&&!field.value)mode.select(1);
        mine=now;
      }
      new MutationObserver(check).observe(room,{childList:true,subtree:true});
      check();
    }
    mode.select(room?.querySelector('.mine')?1:0);
    filter();
  }
  function account(root){
    if(root.querySelector('.space-search'))return;
    const groups=[...root.querySelectorAll('.ojjuda-settings-group')];
    if(!groups.length)return;
    const msg=empty('일치하는 설정이 없어요.');
    const rows=groups.map(group=>{
      const heading=group.querySelector('.ojjuda-settings-heading');
      const list=group.querySelector('.ojjuda-settings-list');
      if(!heading||!list)return null;
      const title=heading.textContent.trim();
      let expanded;
      const toggle=button(title,()=>set(!expanded));
      function set(open){
        expanded=open;
        toggle.setAttribute('aria-expanded',String(open||toggle.disabled));
        list.classList.toggle('space-omit',!open&&!toggle.disabled);
      }
      heading.replaceChildren(toggle);
      set(title==='이용 설정'||!!list.querySelector('details[open]'));
      list.addEventListener('toggle',e=>{if(e.target.open)set(true);},true);
      group.classList.toggle('space-usage',title==='이용 설정');
      return {group,title,toggle,list,refresh:()=>set(expanded)};
    }).filter(Boolean);
    // Match static controls inside collapsed panels, never member names or field values.
    const controlLabels='label[for="p-bio"],label[for="n-friend"],.profile-photo-entry > span:last-child,.ojjuda-guide-entry > a';
    const field=search('설정 검색',value=>{
      let count=0;
      const word=norm(value);
      const matches=matcher(word);
      for(const {group,title,toggle,list,refresh} of rows){
        let match=false;
        for(const child of list.children){
          const label=child.querySelector('.ojjuda-settings-label')?.textContent||child.textContent;
          const ok=matches(title+label) || (child.matches('details') &&
            Array.from(child.querySelectorAll(controlLabels)).some(el=>matches(el.textContent)));
          child.classList.toggle('space-omit',!ok);
          if(ok)match=true;
        }
        if(match)count++;
        group.classList.toggle('space-omit',!match);
        toggle.disabled=!!word;
        refresh();
      }
      const directory=root.querySelector('ojjuda-directory[current="agit"][data-ready]');
      if(directory){
        let found=false;
        for(const section of directory.querySelectorAll('.od-grid,.od-info')){
          const heading=section.previousElementSibling;
          const all=matches(heading?.textContent||'');
          let visible=false;
          for(const item of section.children){
            const show=all||matches(item.textContent);
            item.classList.toggle('space-omit',!show);
            if(show)visible=true;
          }
          heading?.classList.toggle('space-omit',!visible);
          section.classList.toggle('space-omit',!visible);
          if(visible)found=true;
        }
        directory.classList.toggle('space-omit',!found);
        if(found)count++;
      }
      msg.hidden=!!count;
    });
    groups[0].parentElement.before(field,msg);
    root.classList.add('space-account');
  }
  function sync(){
    const games=document.querySelector('.main .arcade-home');
    if(games)arcade(games);
    const settings=document.querySelector('.main .world-settings-page');
    if(settings)account(settings);
  }
  document.addEventListener('close',event=>{
    if(event.target.matches?.('.arcade-organize'))document.querySelector('.space-arcade')?.refreshGames?.();
  },true);
  window.OjjudaPartySpaces={sync};
  if(document.documentElement.classList.contains('agit-map-panel')){
    const surface=document.querySelector('.surface');
    const offline=document.getElementById('offline');
    if(!surface||!offline)return;
    const mode=switcher('나들이 보기',['지도','목록'],i=>{
      surface.classList.toggle('space-list',i===1);
      window.dispatchEvent(new Event('resize'));
    });
    mode.row.classList.add('space-map');
    document.querySelector('.map-heading').append(mode.row);
    mode.select(offline.hidden?0:1);
    const fallback=new MutationObserver(()=>{
      if(!offline.hidden){mode.select(1);fallback.disconnect();}
    });
    if(offline.hidden)fallback.observe(offline,{attributes:true,attributeFilter:['hidden']});
    mode.row.addEventListener('click',()=>fallback.disconnect(),{once:true});
  }
})();
