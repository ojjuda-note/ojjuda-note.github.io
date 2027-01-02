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
        import('/groups/app.js?v=20270102-evening1')
      ]);
      if (host === element) board = window.OjjudaGroups.mount(root,{
        play:(actor,id)=>{if(active()&&actor===owner)window.OjjudaAgitParty?.play(actor,id);},
        guest:!account, entry
      });
    } catch {
      if (host !== element) return;
      content.innerHTML='<button type="button">그룹 다시 불러오기</button>';
      content.firstElementChild.onclick=()=>{
        clear();
        sync('group',account);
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
          :host([data-group-room]) :is(agit-sky,.directory-actions,.directory-action-label,.directory-swipe-tip){display:none}
          .directory-swipe-tip{margin:4px auto;width:calc(100% - 32px);max-width:880px;color:#66564a;font-size:12px;line-height:1.4}
          .directory-action-label{font-size:14px;font-weight:700;color:#654625;margin:8px auto 6px;width:calc(100% - 32px);max-width:880px}.directory-actions{display:flex;gap:8px;margin:0 auto 8px;width:calc(100% - 32px);max-width:880px}
          .directory-actions button{flex:1;min-height:48px;padding:10px 4px;background:#eee1d0;color:#654625;border:1px solid #cbb69b;border-radius:16px;font:inherit;font-weight:700;cursor:pointer}
          :host(#world-group-tab) #app #directory>.group-card:only-child{grid-column:1/-1}
          .directory-loading{padding:14px;border-radius:16px;background:#fffaf2;color:#66564a;max-width:760px;margin:0 auto 12px}
          .directory-loading p{margin:0 0 12px;line-height:1.5}.directory-loading .oj-skeleton{display:grid;gap:8px}.directory-loading .oj-skeleton span{display:block;min-height:22px;border-radius:8px;background:#e9dccc}.directory-loading .oj-skeleton span:last-child{width:68%}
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
        </style><agit-sky directory></agit-sky><p class="directory-swipe-tip">그룹 목록 · 왼쪽으로 밀면 오락실</p>${account?'<p class="directory-action-label">지금 참여하기</p><div class="directory-actions"><button class="directory-activities" type="button">미션·도장 <span aria-hidden="true">›</span></button><button class="directory-lobby" type="button">함께 게임하기</button></div>':''}` +
        '<main id="app"><div class="directory-loading"><p data-group-loading role="status">그룹 목록 준비 중</p><div class="oj-skeleton" aria-hidden="true"><span></span><span></span><span></span></div></div></main><div id="toast" role="status" aria-live="polite"></div>';
      root.querySelector('.directory-lobby')?.addEventListener('click',()=>{if(active()&&owner===account)window.dispatchEvent(new Event('agit:party-lobby'));});
      root.querySelector('.directory-activities')?.addEventListener('click',()=>{if(active()&&owner===account)window.OjjudaAgitParty?.activities(account);});
      document.getElementById('app').after(host);
      loading = load(host, account);
    }
    if (active() && tab !== 'group') board?.suspend();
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
    async draftInvite(actor,number,valid,preferred,outing) {
      const element=host;
      await loading;
      if(element===host&&active()&&owner===actor)await board?.draftInvite(actor,number,valid,preferred,outing);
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
