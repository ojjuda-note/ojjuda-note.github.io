const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('independent administrators mount the authorized service controller and clear its content on sign-out', async () => {
  const {mountWorkspace} = await import('../admin/service-workspace.mjs');
  for (const [service, tab, rpcName] of [['park','cards','admin_cards'],['park','users','admin_list_member_accounts'],['pajang','users','admin_list_member_accounts'],['pajang','pajang-answers','admin_pajang_answers_with_choices'],['pajang','pajang-chats','admin_pajang_chats'],['pajang','pajang-questions','admin_pajang_question_suggestions'],['pajang','pajang-characters',null]]) {
    const dom = new JSDOM(read('admin/index.html'),{url:'https://ojjuda.test/admin/?from='+service+'&admin='+tab,runScripts:'outside-only'});
    const {window} = dom, {document} = window;
    window.requestAnimationFrame = fn => setTimeout(fn, 0);
    window.HTMLElement.prototype.scrollIntoView = () => {};
    const globals = {window, document, location:window.location};
    for(const key of Object.keys(globals)) global[key]=globals[key];
    try {
      for(const file of ['admin/service-scope.js','admin/navigation.js','admin/accounts.js','note/admin.js','admin/pajang-moderation.js','note/operations.js']) window.eval(read(file));
      const calls = [], owner = '11111111-1111-4111-8111-111111111111';
      const rpc = async name => {calls.push(name);return {data:name==='is_note_moderator'?true:name==='admin_pajang_answers_with_choices'||name==='admin_pajang_chats'?{items:[],total_count:0}:[]};};
      const client = {rpc, schema:()=>({rpc}),auth:{getSession:async()=>({data:{session:{user:{id:owner}}}}),
        onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}};
      let galleryCleanup=0;
      window.OjjudaAdminAssets={async mountCharacterGallery(container,current){
        assert.ok(current());
        container.textContent='캐릭터 도감';
        return {destroy(){galleryCleanup++;}};
      }};
      const controller = mountWorkspace({client, service, tab, owner, getAdminId:()=>owner});
      await new Promise(setImmediate);
      const content = document.getElementById('admin-panel');
      if(rpcName) assert.ok(calls.includes(rpcName),tab+': '+calls.join(','));
      else {
        assert.deepEqual(calls,[],'the gallery needs no reads or writes to member records');
        assert.equal(content.textContent,'캐릭터 도감');
      }
      assert.equal(document.querySelectorAll('#workspace a[href^="/world.html"]').length,0);
      assert.equal(document.querySelector('[data-act="adm-open"][data-v="'+(service==='park'?'pajang-answers':'cards')+'"]'),null);
      if (tab === 'users') {
        const guardian = content.querySelector('a[href="/admin/park-guardian/"]');
        assert.equal(Boolean(guardian), service === 'park');
        if (guardian) {
          const panel = new JSDOM(read('admin/park-guardian/index.html'),{url:guardian.href});
          assert.equal(panel.window.document.querySelector('a').getAttribute('href'),'/admin/?from=park');
          panel.window.close();
        }
      }
      assert.ok(content.textContent.trim(),tab);
      controller.destroy();
      assert.equal(galleryCleanup,tab==='pajang-characters'?1:0);
      assert.equal(content.textContent,'');
      assert.equal(document.getElementById('service-menu').textContent,'');
    } finally {
      for (const key of Object.keys(globals)) delete global[key];
      dom.window.close();
    }
  }
});

test('old Park and Pajang library and user ZU addresses open the scoped workspace', async () => {
  for (const [service,query,tab] of [
    ['park','admin=assets&area=library','cards'],
    ['pajang','admin=assets&area=library','pajang-answers'],
    ['park','area=payment&v=users','users'],
    ['pajang','admin=users&area=payment','users']
  ]) {
    const dom = new JSDOM(read('admin/index.html'), {
      url:`https://ojjuda.test/admin/?from=${service}&${query}`,runScripts:'outside-only'
    });
    try {
      const w=dom.window,owner='11111111-1111-4111-8111-111111111111',loaded=[],mounted=[];
      const client={
        auth:{async getUser(){return {data:{user:{id:owner}}};},onAuthStateChange(){}},
        from(table){
          assert.equal(table,'app_admins');
          return {select:()=>({eq:()=>({maybeSingle:async()=>({data:{user_id:owner}})})})};
        }
      };
      w.OJJUDA_CONFIG={supabaseUrl:'https://fixture.test',supabaseKey:'fixture'};
      w.supabase={createClient:()=>client};
      w.OjjudaAdminAssets={async loadWorkspace(tab){
        loaded.push(tab);
        return {mountWorkspace(options){mounted.push(options);return {destroy(){}};}};
      }};
      w.eval(read('admin/service-scope.js'));
      w.eval(read('admin/app.js'));
      await new Promise(setImmediate);
      assert.deepEqual(loaded,[tab]);
      assert.equal(mounted.length,1);
      assert.equal(mounted[0].service,service);
      assert.equal(mounted[0].tab,tab);
      assert.equal(w.document.getElementById('workspace').hidden,false);
      assert.equal(w.document.getElementById('error').hidden,true);
    } finally {dom.window.close();}
  }
});
