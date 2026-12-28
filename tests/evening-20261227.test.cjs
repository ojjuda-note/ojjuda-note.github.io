const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const read=path=>fs.readFileSync(path,'utf8');
test('guide and sitemap do not link retired rooftop; both image links and current camera name are consistent',()=>{
 const guide=new JSDOM(read('guide.html')).window.document;
 const sitemap=new JSDOM(read('sitemap.html')).window.document;
 for(const doc of [guide,sitemap])assert.equal(doc.querySelectorAll('[href*="/agit2"]').length,0);
 const img=guide.querySelector('#together img');
 assert.ok(img.src.endsWith('/lounge-together-current.jpg') || img.getAttribute('src').endsWith('/lounge-together-current.jpg'));
 assert.equal(img.getAttribute('src'),img.closest('a').getAttribute('href'));
 assert.doesNotMatch(guide.body.textContent,/오쭈다포커스/);
 assert.match(guide.body.textContent,/오쭈다 카메라’ 앨범/);
});
test('guide navigation reflects actual session including sign-out and anonymous sessions',async t=>{
 const dom=new JSDOM('<a data-guide-account="primary" href="/signup/">회원가입</a><a data-guide-account="secondary" href="/login/">로그인</a>',{url:'https://ojjuda.test/',runScripts:'outside-only'});
 t.after(()=>dom.window.close());const w=dom.window;let change;let release;
 w.OJJUDA_CONFIG={supabaseUrl:'https://example.test',supabaseKey:'public'};
 w.supabase={createClient:()=>({auth:{onAuthStateChange(fn){change=fn;},getSession:()=>new Promise(resolve=>release=resolve)}})};
 w.eval(read('features/guide/account-links.js'));
 change('SIGNED_IN',{user:{id:'fixture'}});release({data:{session:null}});await Promise.resolve();
 assert.equal(w.document.querySelector('[data-guide-account=primary]').textContent,'앱 열기');
 assert.equal(w.document.querySelector('[data-guide-account=secondary]').getAttribute('href'),'/world.html?tab=my');
 change('SIGNED_OUT',null);assert.equal(w.document.querySelector('a').textContent,'회원가입');
 change('SIGNED_IN',{user:{id:'anon',is_anonymous:true}});assert.equal(w.document.querySelector('a').textContent,'회원가입');
});
test('group scroll is reset on room entry, member home redirects to groups, health label updated',()=>{
 const group=read('groups/app.js'),world=read('world.html');
 assert.match(group,/if\(changed\)resetRoomScroll\(\)/);
 assert.match(group,/integrated\?root\.host:document\.scrollingElement/);
 assert.match(world,/if\(action\?\.tab==='hub'&&!action\.party&&!worldRouteRestoring&&isAgitMember\(\)/);
 assert.match(world,/stampPartyVisit\(true\);void syncAgitParkMission\(\);\s+return sr\.tab\(\{tab:'group'\}\)/);
 assert.match(read('features/lifetime/health/dashboard-ui.mjs'),/opt\('clocksetup','clock','생일·수명 추정'/);
 assert.match(read('park/design.css'),/\[data-reaction="like"\] .action-count/);
 assert.match(read('star/night-weather.js'),/실제 관측 어려움/);
});
test('all six directory icons point to local files before monthly icons load',t=>{
 const {window:w}=new JSDOM('<ojjuda-directory current="star"></ojjuda-directory>',{url:'https://ojjuda.test/star/',runScripts:'outside-only'});
 t.after(()=>w.close());
 w.eval(read('shared/brand/app-directory.js'));
 const icons=w.document.querySelectorAll('ojjuda-directory img[data-monthly-app-icon]');
 assert.equal(icons.length,6);
 for(const img of icons){
  const src=img.getAttribute('src');
  assert.match(src,/^\/[^/]/);
  assert.ok(fs.statSync('.'+new URL(img.src).pathname,{throwIfNoEntry:false})?.isFile(),`${img.dataset.monthlyAppIcon} ${src}`);
 }
});
