const assert=require('node:assert/strict');
const path=require('node:path');
const test=require('node:test');
const {JSDOM,VirtualConsole}=require('jsdom');
const {buildSync}=require('../features/pajang/node_modules/esbuild');

const program=buildSync({stdin:{resolveDir:path.resolve(__dirname,'../features/pajang'),loader:'tsx',contents:`
  import {createRoot} from 'react-dom/client';
  import {QuestionSuggestionForm} from './src/app/question-suggestion';
  const root=createRoot(document.getElementById('root'));
  window.renderSuggestion=period=>root.render(<QuestionSuggestionForm period={period}
    onBusyChange={window.suggestionBusy} onSaved={window.suggestionSaved}/>);
  window.closeSuggestion=()=>root.render(null);
  window.disposeSuggestion=()=>root.unmount();
`},bundle:true,write:false,format:'iife',target:'es2022',jsx:'automatic',
  define:{'process.env.NODE_ENV':'"production"'}}).outputFiles[0].text;

const clone=value=>JSON.parse(JSON.stringify(value));
const turn=()=>new Promise(resolve=>setTimeout(resolve,10));
const receipt='6a1f0e54-3e3e-4f5f-9d20-8d8c9a5b9d61';

// The real form and account helper use only these local auth/RPC fixtures.
async function fixture(t,{identity}={}){
  const errors=[],console=new VirtualConsole();console.on('jsdomError',error=>errors.push(error.message));
  const dom=new JSDOM('<!doctype html><div id="root"></div>',{
    url:'https://pajang.test/features/pajang/station.html',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:console});
  const w=dom.window,listeners=new Set();
  const state={reads:[],writes:[],busy:[],saved:0,authReads:0,
    session:{access_token:'owner-token',user:{id:'auth-owner',is_anonymous:false}}};
  state.changeUser=id=>{
    state.session=id?{access_token:id+'-token',user:{id,is_anonymous:false}}:null;
    for(const listener of listeners)listener(id?'SIGNED_IN':'SIGNED_OUT',clone(state.session));
  };
  w.suggestionBusy=value=>state.busy.push(value);
  w.suggestionSaved=()=>state.saved++;
  const db={auth:{
    async getSession(){
      const count=++state.authReads;
      return identity?identity(state,count):{data:{session:clone(state.session)},error:null};
    },
    onAuthStateChange(listener){listeners.add(listener);return {data:{subscription:{unsubscribe(){listeners.delete(listener);}}}};}
  },rpc(name){state.reads.push(name);throw Error('the suggestion form reads no private question any more');},
  schema(name){
    return {rpc(rpcName,args){
      let headers={},signal;
      const query={setHeader(key,value){headers[key]=value;return query;},
        abortSignal(value){signal=value;return query;},
        then(resolve,reject){return Promise.resolve().then(()=>{
          state.writes.push({schema:name,name:rpcName,args:clone(args),headers:clone(headers),signal});
          return {data:receipt,error:null};
        }).then(resolve,reject);}};
      return query;
    }};
  }};
  w.OjjudaGetClient=async()=>db;w.eval(program);
  const form=()=>w.document.querySelector('.question-suggestion-form');
  const textarea=()=>w.document.querySelector('#question-suggestion-body');
  const submit=()=>form()?.querySelector('button[type="submit"]');
  async function until(check,label='the form should settle'){
    for(let n=0;n<200;n++){if(check())return;await turn();}
    assert.fail(label+': '+w.document.body.textContent+'\n'+errors.join('\n'));
  }
  async function input(value){
    Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype,'value').set.call(textarea(),value);
    textarea().dispatchEvent(new w.InputEvent('input',{bubbles:true,inputType:'insertText'}));
    await turn();
  }
  t.after(()=>{w.disposeSuggestion();w.close();assert.deepEqual(errors,[]);});
  w.renderSuggestion('2026-12-01:am');
  await until(()=>textarea()&&listeners.size===1&&!form().querySelector('[role="status"]'));
  return {w,state,listeners,form,textarea,submit,until,input};
}

// A day holds one question, so the form no longer previews a next half-day slot.
test('the suggestion form opens with no next-question countdown or private read',async t=>{
  const f=await fixture(t);
  assert.equal(f.w.document.querySelector('.next-question-preview'),null);
  assert.equal(f.w.document.querySelector('section[aria-label="다음 질문"]'),null);
  assert.deepEqual(f.state.reads,[],'no next-question RPC is asked for');
  assert.equal(f.textarea().value,'');
  assert.equal(f.textarea().placeholder,'추천하고 싶은 질문을 적어 주세요.');
  assert.equal(f.submit().disabled,true);
  assert.deepEqual(f.state.writes,[]);
});

test('a changed session clears the draft and stops the form from sending',async t=>{
  const f=await fixture(t);
  await f.input('바뀐 계정으로 보내면 안 되는 질문');
  f.state.changeUser('other-account');
  await f.until(()=>f.form()?.querySelector('[role="alert"]'),'the account change is reported');
  assert.equal(f.textarea().value,'');
  assert.equal(f.submit().disabled,true);
  assert.match(f.form().querySelector('[role="alert"]').textContent,/계정이 바뀌었어요/);
  assert.deepEqual(f.state.writes,[]);
});

test('one reviewed question is sent once with the member token',async t=>{
  const f=await fixture(t);
  const draft='  오늘 하루를 되돌린다면 어디로?  ';
  await f.input(draft);
  assert.equal(f.textarea().value,draft,'the draft stays exactly as written');
  assert.equal(f.submit().disabled,false);
  f.submit().click();
  await f.until(()=>f.state.saved===1&&f.state.writes.length===1,'the question is sent');
  const sent=f.state.writes[0];
  assert.equal(sent.schema,'ojjuda_note');
  assert.equal(sent.name,'submit_inquiry');
  assert.equal(sent.args.p_app,'pajang');
  assert.match(sent.args.p_body,/^\[파장 · 오늘의 질문 제안\]\n오늘 하루를 되돌린다면 어디로\?$/);
  assert.equal(sent.headers.Authorization,'Bearer owner-token');
  assert.equal(f.textarea().value,'');
  assert.equal(f.submit().disabled,true);
});
