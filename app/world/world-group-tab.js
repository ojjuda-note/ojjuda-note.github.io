// The board is mounted once per account inside the existing Agit document.
(() => {
  'use strict';
  const styles = [
    '/shared/viewport/mobile-viewport.css?v=20261106-source-folders1',
    '/groups/style.css?v=20261231-evening1',
    '/groups/composer.css?v=20261129-group-photos1',
    '/features/groups/appearance.css?v=20261226-evening3',
    '/shared/share/page-share.css?v=20261123-park-share1',
    '/groups/navigation.css?v=20261208-groupcover2',
    '/features/home/party-spaces.css?v=20261226-evening3',
    '/shared/brand/mobile.css?v=20261223-warm2',
    '/shared/brand/independent-ui.css?v=20270101-independent2'
  ];
  let host, owner, board, loading;
  const active = () => !!host && !host.hidden;
  function clear() {
    board?.destroy();
    board = null;
    loading = null;
    host?.remove();
    host = null;
    owner = null;
    document.documentElement.classList.remove('world-group-open');
  }
  async function load(element, account) {
    const root = element.shadowRoot;
    const content = root.querySelector('main');
    content.addEventListener('error',event=>{
      if(event.target.matches?.('.group-artwork'))event.target.setAttribute('data-failed','');
    },true);
    content.addEventListener('load',event=>{
      if(event.target.matches?.('.group-artwork'))event.target.removeAttribute('data-failed');
    },true);
    try {
      // Verify the current member while the board downloads. Its data reads still
      // wait for verification, and the board checks the local session after mount.
      const entry = account && window.OjjudaGetClient ? (async () => {
        const client = await window.OjjudaGetClient();
        const identity = await client.auth.getUser();
        return {client, identity, account};
      })().catch(error => ({error})) : null;
      await Promise.all([
        ...Array.from(root.querySelectorAll('link'),link => link.sheet || new Promise((resolve,reject)=>{
          link.onload=resolve;link.onerror=reject;
        })),
        import('/groups/activities.js?v=20261126-theme1'),
        import('/groups/composer.js?v=20261126-theme1'),
        import('/shared/art/cozy-scenes.js?v=20261118-cozy100-1'),
        import('/groups/app.js?v=20270101-independent2')
      ]);
      if (host === element) board = window.OjjudaGroups.mount(root,{
        play:(actor,id)=>{if(active()&&actor===owner)window.OjjudaAgitParty?.play(actor,id);},
        onlyMine:element.hasAttribute('data-open-mine'), openParty:element.hasAttribute('data-open-party'), entry
      });
    } catch {
      if (host !== element) return;
      content.innerHTML='<button type="button">그룹 다시 불러오기</button>';
      content.firstElementChild.onclick=()=>{
        const mine = element.hasAttribute('data-open-mine'), party = element.hasAttribute('data-open-party');
        clear();
        sync('group',account);
        if (party) void window.OjjudaGroupTab.openParty();
        else if (mine) void window.OjjudaGroupTab.openMine();
      };
    }
  }
  function sync(tab, account) {
    if (host && owner !== account) clear();
    const entering = tab === 'group' && !active();
    if (tab === 'group' && !host) {
      owner = account;
      host = document.createElement('section');
      host.id = 'world-group-tab';
      host.setAttribute('aria-label','그룹');
      host.dataset.worldSwipeSurface = '';
      const root = host.attachShadow({mode:'open'});
      root.innerHTML = styles.map(href=>'<link rel="stylesheet" href="'+href+'">').join('') +
        `<style>
          :host([data-group-room]) :is(agit-sky,.directory-actions,.directory-swipe-tip){display:none}
          .directory-swipe-tip{margin:4px auto;width:calc(100% - 32px);max-width:880px;color:#66564a;font-size:12px;line-height:1.4}
          .directory-actions{display:flex;gap:8px;margin:0 auto 8px;width:calc(100% - 32px);max-width:880px}
          .directory-actions button{flex:1;min-height:48px;padding:10px 4px;background:#eee1d0;color:#654625;border:1px solid #cbb69b;border-radius:16px;font:inherit;font-weight:700;cursor:pointer}
          :host(#world-group-tab) #app #directory>.group-card:only-child{grid-column:1/-1}
          .directory-loading{padding:14px;border-radius:16px;background:#fffaf2;color:#66564a;max-width:760px;margin:0 auto 12px}
          .directory-loading p{margin:0 0 12px;line-height:1.5}
          :host(#world-group-tab) #app .group-directory-hero{padding-block:12px;margin-block:0 8px}
          :host(#world-group-tab) #app .directory-toolbar{margin-bottom:10px}
          #directory>.empty .actions{justify-content:center;margin-top:12px}
          #directory>.empty .actions button{min-height:44px}
          :host(#world-group-tab) #app .group-directory-hero button.primary,
          :host(#world-group-tab) #app #directory .group-card{--accent:#d4b382;--on-accent:#292016}
          :host(#world-group-tab) #app .directory-sort button[aria-pressed=true],
          :host(#world-group-tab) #app .mine-toggle[aria-pressed=true]{--accent:#ead7bd;--on-accent:#654625}
          :host(#world-group-tab) #app .directory-sort{background:transparent;border:none}
          :host(#world-group-tab) #app .directory-sort button:not([aria-pressed=true]){background:transparent;border-color:transparent}
          :host(#world-group-tab) #app .group-directory-hero button.page-share{background:none;border:none}
          @media(min-width:660px){
            :host(#world-group-tab) #app #directory>.group-card:only-child .group-card-cover{min-height:142px}
            :host(#world-group-tab) #app #directory>.group-card:only-child .group-artwork{object-position:center 46%}
          }
        </style><agit-sky directory></agit-sky><p class="directory-swipe-tip">그룹 목록 · 왼쪽으로 밀면 오락실</p>${account?'<div class="directory-actions"><button class="directory-activities" type="button">미션·도장 <span aria-hidden="true">›</span></button><button class="directory-lobby" type="button">함께 게임하기</button></div>':''}` +
        '<main id="app"><div class="directory-loading"><p data-group-loading role="status">그룹을 불러오고 있어요…</p><div class="oj-skeleton" aria-hidden="true"><span></span><span></span><span></span></div></div></main><div id="toast" role="status" aria-live="polite"></div>';
      root.querySelector('.directory-lobby')?.addEventListener('click',()=>{if(active()&&owner===account)window.dispatchEvent(new Event('agit:party-lobby'));});
      root.querySelector('.directory-activities')?.addEventListener('click',()=>{if(active()&&owner===account)window.OjjudaAgitParty?.activities(account);});
      document.getElementById('app').after(host);
      loading = load(host, account);
    }
    if (active() && tab !== 'group') {
      host.removeAttribute('data-open-party');
      board?.suspend();
    }
    if (host) host.hidden = tab !== 'group';
    document.documentElement.classList.toggle('world-group-open', active());
    if (entering) { board?.resume(); host.scrollTop=0; window.scrollTo(0,0); }
  }
  document.addEventListener('click', event => {
    if (active() && event.target.closest?.('.topbar [data-share-page="groups"]') && board?.invite()) {
      event.preventDefault();event.stopImmediatePropagation();
    }
  },true);
  window.OjjudaGroupTab = Object.freeze({
    sync, clear,
    roomHash() { return board?.roomHash() || ''; },
    // Only the member shortcut asks for a room. Normal tab visits stay unchanged.
    async openParty() {
      if (!active() || !owner || /^(?:#room|#invite)=/.test(location.hash)) return;
      if (board) return board.openParty();
      host.setAttribute('data-open-party','');
      const status = host.shadowRoot.querySelector('[data-group-loading]');
      if (status) status.textContent = '내 그룹을 불러오고 있어요…';
      await loading;
    },
    async openMine() {
      const element = host;
      if (!element || !active()) return;
      element.setAttribute('data-open-mine','');
      const status = element.shadowRoot.querySelector('[data-group-loading]');
      if (status) status.textContent = '내 그룹을 불러오고 있어요…';
      await loading;
      if (element === host && active()) await board?.openMine();
    },
    async draftInvite(actor,number,valid,preferred,outing) {
      const element=host;
      await loading;
      if(element===host&&active()&&owner===actor)await board?.draftInvite(actor,number,valid,preferred,outing);
    },
    async openCreate() {
      const element=host;
      await loading;
      if(element===host&&active())await board?.openCreate?.();
    },
    async openDirectory(query) {
      const element=host;
      await loading;
      if(element===host&&active())await board?.openDirectory?.(query);
    },
    async openRoom(id) {
      const element = host;
      await loading;
      if (element === host && active()) await board?.openRoom(id);
    },
    // Tapping the current group menu again leaves an opened room for the list.
    returnHome() { return active() && board?.returnHome?.() === true; },
    back() { return active() && board?.back() === true; }
  });
})();
