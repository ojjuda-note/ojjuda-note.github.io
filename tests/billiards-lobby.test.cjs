const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');

test('every public billiards shortcut resolves without scripting, including practice and return',()=>{
 const {window:w}=new JSDOM(read('games/billiards/index.html'),{url:'https://example.test/games/billiards/index.html'});
 try{
  const urls=[...w.document.querySelectorAll('a')].map(a=>new URL(a.href));
  assert(urls.every(u=>u.origin==='https://example.test'));
  const to=file=>urls.filter(u=>u.pathname===file).map(u=>u.searchParams);
  const arcade=to('/world.html');
  assert(arcade.some(q=>q.get('tab')==='arcade'));
  assert.deepEqual(arcade.map(q=>q.get('game')).filter(Boolean),['carom4','carom3','billiards']);
  const standalone=to('/games/billiards/club.html');
  assert.equal(standalone.length,4);
  assert(standalone.some(q=>q.get('rule')==='9'&&q.get('level')==='2'));
  assert(standalone.some(q=>q.get('tour')==='1'));
  assert.deepEqual(standalone.filter(q=>q.get('mission')==='1').map(q=>q.get('course')),[null,'daily']);
  assert(w.document.querySelector('details a[href="/guide.html"]'))
 }finally{w.close()}
});
test('all table art is local and the board menu theme cannot select another game',()=>{
 const sheet=read('shared/games/multiplayer-entry.css').split('/* Billiards only.')[1];
 assert(sheet);
 const {window:w}=new JSDOM('<style></style>');
 try{
  w.document.querySelector('style').textContent=sheet;
  let count=0;
  function inspect(rules){
   for(const rule of rules){
    if(rule.cssRules){inspect(rule.cssRules);continue}
    assert.match(rule.selectorText,/#bd-menu/);
    assert.match(rule.selectorText,/\[data-entry-key=billiards\]/);
    count++
   }
  }
  inspect(w.document.styleSheets[0].cssRules);assert(count>20)
 }finally{w.close()}
 const gallery=read('games/billiards/lobby.css');
 for(const name of ['lobby-3.webp','lobby-4.webp','lobby-8.webp','lobby-9.webp','racks.svg']){
  assert(sheet.includes('/games/billiards/'+name+'?v='));
  assert(gallery.includes('./'+name+'?v='));
  const bytes=fs.statSync(path.join(root,'games/billiards',name)).size;
  assert(bytes>100&&bytes<210000)
 }
})
