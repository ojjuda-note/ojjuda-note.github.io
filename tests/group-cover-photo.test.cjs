const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const root=path.join(__dirname,'..');
const userId='00000000-0000-4000-8000-000000000001',roomId='10000000-0000-4000-8000-000000000001',plainId='10000000-0000-4000-8000-000000000002';
const cover=`${userId}/${roomId}/cover/30000000-0000-4000-8000-000000000001.webp`;
const tick=(ms=20)=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check,timeout=2000){const started=Date.now();while(!check()){if(Date.now()-started>timeout)throw Error('expected cover state did not arrive');await tick(10);}}

function fixture({owner=true,coverFor=roomId,download,upload,coverReply,measure}={}){
 const dom=new JSDOM('<main id="app"></main><div id="toast"></div>',{url:'https://ojjuda.kr/groups/',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window;
 const calls=[],downloads=[],uploads=[],removed=[];let covers=coverFor?{[coverFor]:cover}:{};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 w.HTMLDialogElement.prototype.close=function(){if(!this.open)return;this.open=false;w.setTimeout(()=>this.dispatchEvent(new w.Event('close')),0);};
 w.IntersectionObserver=class{observe(){}unobserve(){}disconnect(){}};
 w.URL.createObjectURL=()=> 'blob:picked-cover';
 w.URL.revokeObjectURL=()=>{};
 const drawn=[];
 if(measure){
  // jsdom decodes no pixels, so the crop gets the same numbers a real phone reports.
  w.createImageBitmap=async()=>({width:measure.width||1600,height:measure.height||900,close(){}});
  w.HTMLCanvasElement.prototype.getContext=function(){return {drawImage(...args){drawn.push(args);}};};
  w.HTMLCanvasElement.prototype.toBlob=function(callback,type){callback(new w.Blob([new Uint8Array(measure.bytes||64)],{type:type||'image/webp'}));};
 }
 w.OJJUDA_CONFIG={supabaseUrl:'https://example.supabase.co',supabaseKey:'public'};
 const rooms=[{id:roomId,name:'사진 모임',description:'',owner_id:owner?userId:'50000000-0000-4000-8000-000000000009',member_count:2,created_at:'2026-12-01T00:00:00Z'},
  {id:plainId,name:'그림 모임',description:'',owner_id:'50000000-0000-4000-8000-000000000009',member_count:1,created_at:'2026-12-02T00:00:00Z'}];
 const client={
  auth:{getUser:async()=>({data:{user:{id:userId}}}),getSession:async()=>({data:{session:{access_token:'test-session',user:{id:userId}}}}),onAuthStateChange:()=>({})},
  from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{value:''}})})})}),
  storage:{from:()=>({
   download:async key=>{downloads.push(key);return download?download(key,w):{data:new w.Blob(['cover'],{type:'image/webp'})};},
   upload:async (key,blob,options)=>{uploads.push({path:key,blob,options});return upload?upload(key,blob,options):{data:{path:key}};},
   remove:async keys=>{removed.push(...keys);return {data:{}};}
  })},
  rpc:async(name,args)=>{
   if(name==='group_covers')return {data:covers};
   if(name==='group_cover'){
    calls.push({name,payload:args});
    if(coverReply?.error)return {error:coverReply.error};
    const before=Object.prototype.hasOwnProperty.call(covers,args.p_room_id)?covers[args.p_room_id]:null;
    covers={...covers};if(args.p_path)covers[args.p_room_id]=args.p_path;else delete covers[args.p_room_id];
    return {data:{ok:true,cover_path:args.p_path||null,previous:before}};
   }
   if(name==='group_home_sorted'){calls.push({name});return {data:{rooms,directory:rooms.map(r=>({...r,is_member:true})),invitations:[]}};}
   if(name!=='group_board'){calls.push({name,payload:args});return {data:[]};}
   const action=args.p_action,payload=args.p_payload||{};calls.push({name,action,payload});
   let data=[];
   if(action==='rooms')data=rooms;
   if(action==='create_room')data={id:payload.id||roomId};
   if(action==='members')data=[{user_id:userId,nickname:'방장'}];
   if(action==='requests')data=[];
   if(action==='feed')data=[];
   return {data};
  }
 };
 w.supabase={createClient:()=>client};
 w.eval(fs.readFileSync(path.join(root,'shared/art/cozy-scenes.js'),'utf8'));
 w.eval(fs.readFileSync(path.join(root,'groups/activities.js'),'utf8'));
 w.eval(fs.readFileSync(path.join(root,'groups/composer.js'),'utf8'));
 w.eval(fs.readFileSync(path.join(root,'groups/app.js'),'utf8'));
 async function settleDialogs(){
  for(let i=0;i<100;i++){
   await tick();
   const dialogs=[...w.document.querySelectorAll('dialog')],open=dialogs.filter(d=>d.open),marker=w.history.state?.ojjudaGroupDialog;
   if(dialogs.length===open.length&&(!marker||Number(open.at(-1)?.dataset.groupDialog)===marker))return;
  }
  throw Error('Group dialog history did not settle');
 }
 async function pick(dialog,file){
  const input=dialog.querySelector('[data-cover-input]');
  Object.defineProperty(input,'files',{value:[file],configurable:true});
  input.dispatchEvent(new w.Event('change',{bubbles:true}));
 }
 return {dom,w,calls,downloads,uploads,removed,rooms,settleDialogs,pick,drawn};
}
const picture=(f,index=0)=>f.w.OjjudaCozyArt.forGroup(f.rooms[index]);

test('a group cover photo fills the list card and the room header while the other group keeps its illustration',async()=>{
 const f=fixture();try{
  const d=f.w.document;
  await until(()=>d.querySelector(`[data-group="${roomId}"]`));
  await until(()=>d.querySelector(`[data-group="${roomId}"][data-cover-ready] img[data-cover-path]`));
  const covered=d.querySelector(`[data-group="${roomId}"]`),plain=d.querySelector(`[data-group="${plainId}"]`);
  assert.equal(covered.hasAttribute('data-cover'),true,'the owner-chosen picture replaces the illustration');
  assert.equal(covered.querySelector('.group-artwork').getAttribute('src'),'blob:picked-cover');
  assert.equal(plain.hasAttribute('data-cover'),false,'a group without a cover keeps the illustration');
  assert.equal(plain.querySelector('.group-artwork').getAttribute('src'),picture(f,1).src);
  assert.ok(fs.existsSync(path.join(root,picture(f).src)),'the fallback illustration stays a shipped asset');
  assert.deepEqual(f.downloads,[cover],'only the room with a cover downloads a picture');
  assert.equal(d.querySelector(`[data-group="${roomId}"] .group-card-heading h3`).textContent,'사진 모임');

  covered.querySelector('[data-room]').click();
  await until(()=>d.querySelector('.group-room-hero[data-cover-ready]'));
  const hero=d.querySelector('.group-room-hero');
  assert.equal(hero.querySelector('.group-artwork').getAttribute('src'),'blob:picked-cover');
  assert.equal(hero.hasAttribute('data-cover'),true);
 }finally{f.dom.window.close();}
});

test('an unreachable cover photo falls back to the illustrated card',async()=>{
 const f=fixture({download:()=>({error:{message:'사진을 불러오지 못했어요.'}})});try{
  const d=f.w.document;
  await until(()=>d.querySelector(`[data-group="${roomId}"]`));
  await until(()=>d.querySelector(`[data-group="${roomId}"] .group-artwork[data-cover-state="failed"]`));
  const card=d.querySelector(`[data-group="${roomId}"]`);
  assert.equal(card.hasAttribute('data-cover'),false,'a missing picture leaves the illustration layout');
  assert.equal(card.querySelector('.group-artwork').getAttribute('src'),picture(f).src);
 }finally{f.dom.window.close();}
});

test('the create screen previews a chosen cover and saves it after the group exists',async()=>{
 const f=fixture();try{
  const d=f.w.document;
  await until(()=>d.querySelector('#directory'));
  d.querySelector('[data-action=create]').click();
  const form=d.querySelector('#room-form'),editor=form.querySelector('[data-cover-editor]');
  assert.ok(editor,'the create screen offers a cover');
  assert.equal(editor.querySelector('[data-cover-clear]').hidden,true,'nothing to remove before a picture is chosen');
  form.elements.name.value='사진 모임';
  await f.pick(editor,new f.w.File([new Uint8Array([1,2,3])],'바다.webp',{type:'image/webp'}));
  await until(()=>editor.querySelector('[data-cover-preview] img'));
  assert.equal(editor.querySelector('[data-cover-preview] img').getAttribute('src'),'blob:picked-cover','the chosen picture is previewed before saving');
  assert.equal(editor.querySelector('[data-cover-clear]').hidden,false);
  assert.equal(f.uploads.length,0,'nothing uploads until the group is created');
  form.dispatchEvent(new f.w.Event('submit',{bubbles:true,cancelable:true}));
  await until(()=>f.calls.some(call=>call.name==='group_cover'));
  const created=f.calls.find(call=>call.action==='create_room').payload.id;
  const upload=f.uploads[0];
  assert.ok(upload.path.startsWith(`${userId}/${created}/cover/`),'the cover lives in the new room folder');
  assert.equal(upload.path.endsWith('.webp'),true);
  const saved=f.calls.find(call=>call.name==='group_cover');
  assert.equal(saved.payload.p_room_id,created);
  assert.equal(saved.payload.p_path,upload.path);
  await until(()=>!d.querySelector('#room-form'));
  assert.match(d.querySelector('#toast').textContent,/그룹을 만들었어요/);
 }finally{f.dom.window.close();}
});

test('a failed cover upload still keeps the new group and asks for the picture in settings',async()=>{
 const f=fixture({upload:()=>({error:{message:'저장 공간이 가득 찼어요.'}})});try{
  const d=f.w.document;
  await until(()=>d.querySelector('#directory'));
  d.querySelector('[data-action=create]').click();
  const form=d.querySelector('#room-form');
  form.elements.name.value='사진 못 올린 모임';
  await f.pick(form.querySelector('[data-cover-editor]'),new f.w.File([new Uint8Array([1])],'a.png',{type:'image/png'}));
  form.dispatchEvent(new f.w.Event('submit',{bubbles:true,cancelable:true}));
  await until(()=>!d.querySelector('#room-form'));
  assert.equal(f.calls.some(call=>call.name==='group_cover'),false);
  assert.match(d.querySelector('#toast').textContent,/그룹을 만들었어요/);
  assert.match(d.querySelector('#toast').textContent,/대표사진/);
 }finally{f.dom.window.close();}
});

test('the owner replaces and clears the picture from the group settings',async()=>{
 const f=fixture();let released=null;
 try{
  const d=f.w.document;
  await until(()=>d.querySelector(`[data-group="${roomId}"]`));
  d.querySelector(`[data-group="${roomId}"] [data-room]`).click();
  await until(()=>d.querySelector('.group-room-hero'));
  d.querySelector('[data-action=manage]').click();
  await until(()=>d.querySelector('[data-cover-editor]'));
  const editor=d.querySelector('[data-cover-editor]');
  await until(()=>editor.querySelector('[data-cover-preview] img'),'the current picture is shown in settings');
  assert.equal(editor.querySelector('[data-cover-clear]').hidden,false);
  await f.pick(editor,new f.w.File([new Uint8Array([9,9])],'새 사진.webp',{type:'image/webp'}));
  await until(()=>f.calls.some(call=>call.name==='group_cover'));
  const upload=f.uploads[0];
  released=f.calls.find(call=>call.name==='group_cover').payload.p_path;
  assert.equal(released,upload.path);
  assert.deepEqual(f.removed,[cover],'the replaced picture is deleted right away');
  editor.querySelector('[data-cover-clear]').click();
  await until(()=>f.calls.filter(call=>call.name==='group_cover').length===2);
  assert.equal(f.calls.filter(call=>call.name==='group_cover')[1].payload.p_path,null,'removing the picture returns to the illustration');
  await until(()=>f.removed.includes(released));
  assert.equal(editor.querySelector('[data-cover-clear]').hidden,true);
  assert.match(editor.textContent,/자동으로 올라가요/);
 }finally{f.dom.window.close();}
});

test('a member without owner rights sees no cover settings',async()=>{
 const f=fixture({owner:false});try{
  const d=f.w.document;
  await until(()=>d.querySelector(`[data-group="${roomId}"]`));
  d.querySelector(`[data-group="${roomId}"] [data-room]`).click();
  await until(()=>d.querySelector('[data-action=manage]'));
  d.querySelector('[data-action=manage]').click();
  await until(()=>d.querySelector('dialog'));
  assert.equal(d.querySelector('[data-cover-editor]'),null);
  assert.equal(d.querySelector('[data-rename-form]'),null);
 }finally{f.dom.window.close();}
});

test('picking a cover opens a frame the owner drags, and only the framed part is uploaded',async()=>{
 const f=fixture({measure:{width:1600,height:900}});try{
  const d=f.w.document;
  await until(()=>d.querySelector('#directory'));
  d.querySelector('[data-action=create]').click();
  const form=d.querySelector('#room-form'),editor=form.querySelector('[data-cover-editor]');
  form.elements.name.value='사진 모임';
  await f.pick(editor,new f.w.File([new Uint8Array(64)],'바다.webp',{type:'image/webp'}));
  await until(()=>!editor.querySelector('[data-cover-crop]').hidden);
  assert.equal(editor.querySelector('[data-cover-preview]').hidden,true,'the plain preview steps aside for the frame');
  assert.equal(editor.querySelector('[data-cover-actions]').hidden,true,'the picker waits while the frame is open');
  assert.equal(f.uploads.length,0,'nothing uploads before the owner picks a part');
  const frame=editor.querySelector('[data-cover-frame]');
  frame.dispatchEvent(new f.w.MouseEvent('pointerdown',{clientX:10,clientY:30,bubbles:true,cancelable:true}));
  frame.dispatchEvent(new f.w.MouseEvent('pointermove',{clientX:10,clientY:50,bubbles:true}));
  assert.equal(frame.dataset.dragging,'1','the frame follows the finger while it is held');
  frame.dispatchEvent(new f.w.MouseEvent('pointerup',{clientX:10,clientY:50,bubbles:true}));
  assert.equal(frame.dataset.dragging,undefined);
  editor.querySelector('[data-cover-zoom]').value='100';
  editor.querySelector('[data-cover-apply]').click();
  await until(()=>editor.querySelector('[data-cover-preview] img'));
  assert.equal(editor.querySelector('[data-cover-crop]').hidden,true,'the frame closes once its part is chosen');
  assert.equal(editor.querySelector('[data-cover-preview] img').getAttribute('src'),'blob:picked-cover');
  const cut=f.drawn[0].slice(1).map(value=>Math.round(value)+0);
  assert.deepEqual(cut,[0,100,1600,500,0,0,1280,400],'the dragged spot is cut at 1280×400');
  form.dispatchEvent(new f.w.Event('submit',{bubbles:true,cancelable:true}));
  await until(()=>f.uploads.length);
  assert.equal(f.uploads[0].blob.type,'image/webp');
  assert.equal(f.uploads[0].blob.size,64);
  assert.equal(f.uploads[0].blob.name,'대표사진.webp');
  assert.equal(f.calls.find(call=>call.name==='group_cover').payload.p_path,f.uploads[0].path);
 }finally{f.dom.window.close();}
});

test('the zoom slider keeps the middle of the photo in the frame',async()=>{
 const f=fixture({measure:{width:1600,height:900}});try{
  const d=f.w.document;
  await until(()=>d.querySelector('#directory'));
  d.querySelector('[data-action=create]').click();
  const editor=d.querySelector('#room-form').querySelector('[data-cover-editor]');
  await f.pick(editor,new f.w.File([new Uint8Array(64)],'바다.webp',{type:'image/webp'}));
  await until(()=>!editor.querySelector('[data-cover-crop]').hidden);
  const zoom=editor.querySelector('[data-cover-zoom]');
  zoom.value='200';zoom.dispatchEvent(new f.w.Event('input',{bubbles:true}));
  editor.querySelector('[data-cover-apply]').click();
  await until(()=>editor.querySelector('[data-cover-preview] img'));
  await until(()=>f.drawn.length);
  const [,sx,sy,sw,sh]=f.drawn[0].map?f.drawn[0]:f.drawn[0];
  assert.equal(Math.round(sw)+0,800,'doubling the zoom halves the part of the photo that travels');
  assert.equal(Math.round(sh)+0,250);
  assert.ok(Math.abs(sx-400)<1&&Math.abs(sy-325)<1,'the same middle of the photo stays framed');
 }finally{f.dom.window.close();}
});

test('cancelling the frame leaves the picture the group already shows',async()=>{
 const f=fixture({measure:{}});try{
  const d=f.w.document;
  await until(()=>d.querySelector(`[data-group="${roomId}"]`));
  d.querySelector(`[data-group="${roomId}"] [data-room]`).click();
  await until(()=>d.querySelector('.group-room-hero'));
  d.querySelector('[data-action=manage]').click();
  await until(()=>d.querySelector('[data-cover-editor] [data-cover-preview] img'));
  const editor=d.querySelector('[data-cover-editor]');
  const before=editor.querySelector('[data-cover-preview] img').getAttribute('src');
  await f.pick(editor,new f.w.File([new Uint8Array(9)],'새 사진.webp',{type:'image/webp'}));
  await until(()=>!editor.querySelector('[data-cover-crop]').hidden);
  editor.querySelector('[data-cover-cancel]').click();
  await until(()=>editor.querySelector('[data-cover-crop]').hidden);
  await until(()=>editor.querySelector('[data-cover-preview] img'));
  assert.equal(editor.querySelector('[data-cover-preview] img').getAttribute('src'),before,'cancelling puts the saved picture back');
  assert.equal(editor.querySelector('[data-cover-actions]').hidden,false);
  assert.equal(f.uploads.length,0,'a cancelled frame uploads nothing');
  assert.equal(f.calls.some(call=>call.name==='group_cover'),false,'and saves no cover');
 }finally{f.dom.window.close();}
});

test('submitting the create form cuts the frame the owner is looking at',async()=>{
 const f=fixture({measure:{width:1600,height:900}});try{
  const d=f.w.document;
  await until(()=>d.querySelector('#directory'));
  d.querySelector('[data-action=create]').click();
  const form=d.querySelector('#room-form'),editor=form.querySelector('[data-cover-editor]');
  form.elements.name.value='바로 만든 모임';
  await f.pick(editor,new f.w.File([new Uint8Array(64)],'바다.webp',{type:'image/webp'}));
  await until(()=>!editor.querySelector('[data-cover-crop]').hidden);
  form.dispatchEvent(new f.w.Event('submit',{bubbles:true,cancelable:true}));
  await until(()=>f.uploads.length);
  assert.equal(f.drawn.length>=1,true,'the visible framing is cut before the group is saved');
  assert.equal(f.uploads[0].blob.size,64);
  await until(()=>!d.querySelector('#room-form'));
  assert.match(d.querySelector('#toast').textContent,/그룹을 만들었어요/);
 }finally{f.dom.window.close();}
});
