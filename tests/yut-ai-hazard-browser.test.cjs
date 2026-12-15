const assert=require('node:assert/strict');
const {readFileSync,existsSync,mkdirSync,writeFileSync}=require('node:fs');
const {createHash}=require('node:crypto');
const path=require('node:path');
const {test}=require('node:test');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const proof=process.env.YUT_AI_HAZARD_PROOF_DIR;
const trail=n=>Array.from({length:n},(_,index)=>index+1);
const finished=[...trail(19),0,29];
const action=(index,steps,shortcut=false)=>({type:'move',index,shortcut,steps});
const scenarios=[
  {name:'forward-single',own:[trail(1),trail(4)],tiles:{3:'home'},rolls:[2],expected:action(1,2),node:6},
  {name:'forward-stack-2',own:[trail(1),trail(1),trail(4)],tiles:{3:'home'},rolls:[2],expected:action(2,2),node:6},
  {name:'forward-stack-3',own:[trail(1),trail(1),trail(1),trail(4)],tiles:{3:'home'},rolls:[2],expected:action(3,2),node:6},
  {name:'backward-stack-2',own:[trail(6),trail(6),trail(3),trail(3)],tiles:{5:'home'},rolls:[-1],expected:action(2,-1),node:2},
  {name:'safe-outer-branch',own:[trail(5),finished],tiles:{22:'home'},rolls:[3],expected:action(0,3),node:8},
  {name:'safe-inner-branch',own:[trail(5),finished],tiles:{8:'home'},rolls:[3],expected:action(0,3,true),node:22},
  {name:'reserve-home-tie',own:[[],trail(1)],tiles:{1:'home',2:'back'},rolls:[1],expected:action(1,1),node:1},
  {name:'safe-capture',own:[trail(1),trail(4)],opponent:[trail(6),[]],tiles:{3:'home'},rolls:[2],expected:action(1,2),node:6,captured:1},
  {name:'safe-finish',own:[trail(1),[...trail(19),0]],tiles:{3:'home'},rolls:[2],expected:action(1,2),node:29,finished:1},
  {name:'safe-banked-result',own:[trail(1),finished],tiles:{5:'home'},rolls:[4,2],expected:action(0,2),node:3},
  {name:'forced-home-stack-2',own:[trail(1),trail(1)],tiles:{3:'home'},rolls:[2],expected:action(0,2),node:-1,homeLost:2},
  {name:'forced-home-stack-3',own:[trail(1),trail(1),trail(1)],tiles:{3:'home'},rolls:[2],expected:action(0,2),node:-1,homeLost:3},
  {name:'all-home-minimum-loss',own:[[...trail(5),20,21],[...trail(5),20,21],[...trail(10),25,26],finished],tiles:{22:'home'},rolls:[1],expected:action(2,1),node:-1,homeLost:1}
];

async function fixture(reduced,run){
  let browser,context;
  const errors=[];
  try{
    const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||(existsSync('/tmp/chromium')?'/tmp/chromium':null);
    browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(executablePath?{executablePath}:{})});
    context=await browser.newContext({viewport:{width:390,height:820},hasTouch:true,deviceScaleFactor:1,reducedMotion:reduced?'reduce':'no-preference'});
    await context.addInitScript(()=>{
      window.OjjudaGuestAccess={standalone:async()=>true,canPlay:()=>true,finished(){}};
      window.OjjudaAdminPreview={isEnabled:()=>true};
    });
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!=='https://fixture.test')return route.fulfill({status:200,body:''});
      const relative=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname,file=path.join(root,relative);
      if(!file.startsWith(root+path.sep)||!existsSync(file))return route.fulfill({status:404,body:''});
      if(relative==='/games/yut/index.html'){
        const html=readFileSync(file,'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,tag=>/play\.mjs|shared\/games\/game-results\.js/.test(tag)?tag:'');
        return route.fulfill({contentType:'text/html',body:html});
      }
      if(relative==='/games/yut/play.mjs'){
        let source=readFileSync(file,'utf8');
        const rules=source.match(/from\s+['"](\.\/rules\.mjs(?:\?[^'"]*)?)['"]/);
        assert.ok(rules,'the browser fixture must share the actual cached rules module');
        const decide='const action=computerAction(s);',commit='else{local=act(s,action);void showState(local);}';
        assert.equal(source.split(decide).length,2,'observe the real scheduled computer action');
        assert.equal(source.split(commit).length,2,'observe the real scheduled state commit');
        source=source.replace(decide,decide+"\n    if(window.__aiHazardProbe&&!window.__aiHazardProbe.action&&action?.type==='move')window.__aiHazardProbe.action=structuredClone(action);");
        source=source.replace(commit,"else{local=act(s,action);if(window.__aiHazardProbe&&!window.__aiHazardProbe.after&&action?.type==='move')window.__aiHazardProbe.after=structuredClone(local);void showState(local);}");
        const bridge=`
          window.__aiHazard={
            async prepare(input){
              clearTimeout(botTimer);closePanel();
              const {roll}=await import('${rules[1]}');
              const count=input.own.length;
              let state=newGame(2,12,input.mode,count,[0],[12,21],{boardTheme:'storybook'});
              state={...state,eventTiles:input.tiles,islandTiles:{},pawns:[input.own,input.opponent??Array.from({length:count},()=>[])]};
              for(const value of input.rolls){
                const faces=value===-1?[0,0,0,1]:Array.from({length:4},(_,index)=>+(value<5&&index<value));
                state=roll(state,faces);
              }
              if(state.phase!=='move'||!isComputerTurn(state))throw Error('The fixture must reach a real computer move turn');
              const candidates=[];
              for(const steps of new Set(pendingRolls(state)))for(const move of moves(state,steps)){
                const action={type:'move',index:move.index,shortcut:move.shortcut,steps};
                const result=act(state,action);
                candidates.push({action,lastMove:result.lastMove,positions:result.pawns[0].map(position)});
              }
              window.__aiHazardProbe={before:structuredClone(state),candidates,action:null,after:null};
              local=state;showTable();await showState(local,false);
              return structuredClone(window.__aiHazardProbe);
            },
            settled:()=>!!window.__aiHazardProbe?.after&&!busy&&!casting,
            reactionsSettled:()=>board.getReactionState().length===0,
            result(){
              const result=structuredClone(window.__aiHazardProbe);
              if(result.action)result.expectedCommit=act(result.before,result.action);
              return result;
            },
            stop(){clearTimeout(botTimer);}
          };`;
        return route.fulfill({contentType:'text/javascript',body:source+bridge});
      }
      return route.fulfill({path:file,contentType:/\.(mjs|js)$/.test(file)?'text/javascript':file.endsWith('.css')?'text/css':undefined});
    });
    const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
    await page.goto('https://fixture.test/games/yut/');await page.waitForFunction(()=>window.__aiHazard);
    await run(page,browser.version());
    assert.deepEqual(errors,[]);
  }finally{try{await context?.close();}finally{await browser?.close();}}
}

async function exercise(page,mode,scenario,capture=false){
  const input={...scenario,mode};
  const prepared=await page.evaluate(input=>__aiHazard.prepare(input),input);
  assert.ok(prepared.candidates.length>0,'at least one legal move exists');
  const dangerous=prepared.candidates.filter(candidate=>candidate.lastMove.event==='home');
  assert.ok(dangerous.length>0,'this case must contain an actual home-tile alternative');
  if(scenario.homeLost)assert.equal(dangerous.length,prepared.candidates.length,'all available moves really are dangerous');
  else assert.ok(dangerous.length<prepared.candidates.length,'the safe alternative must actually be legal');
  if(capture&&proof){
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await page.screenshot({path:path.join(proof,mode+'-'+scenario.name+'-before.png')});
  }
  await page.waitForFunction(()=>__aiHazard.settled(),null,{timeout:10000});
  const result=await page.evaluate(()=>{__aiHazard.stop();return __aiHazard.result();});
  assert.deepEqual(result.action,scenario.expected,mode+' / '+scenario.name+' chooses the intended legal alternative');
  assert.deepEqual(result.after,result.expectedCommit,'the scheduler commits the real rules result without replacing the outcome');
  assert.equal(result.after.revision,result.before.revision+1,'the computer advances the game exactly once');
  const move=result.after.lastMove;
  assert.equal(move.event==='home',!!scenario.homeLost,'a safe alternative must prevent a home-tile return');
  if(scenario.homeLost){
    assert.equal(move.indices.length,scenario.homeLost);
    assert.equal(result.after.phase,'roll');assert.equal(result.after.team,1,'a forced hazard still ends the computer turn');
  }
  for(const index of move.indices)assert.equal(result.after.pawns[0][index].at(-1)??-1,scenario.node,'every carried member follows the selected result');
  if(scenario.captured)assert.equal(move.captured,scenario.captured);
  if(scenario.finished)assert.equal(move.finished,scenario.finished);
  if(capture&&proof){
    await page.waitForFunction(()=>__aiHazard.reactionsSettled(),null,{timeout:5000});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await page.screenshot({path:path.join(proof,mode+'-'+scenario.name+'-after.png')});
  }
  return {scenario:scenario.name,mode,passed:true,...result};
}

function save(name,browser,cases,reduced){
  if(!proof)return;
  writeFileSync(path.join(proof,name+'.json'),JSON.stringify({
    release:JSON.parse(readFileSync(path.join(root,'game-release.json'),'utf8')),
    rulesSha256:createHash('sha256').update(readFileSync(path.join(root,'games/yut/rules.mjs'))).digest('hex'),
    environment:'Local Chromium 390x820. Real scheduleComputer timer, computerAction, act, showState and Canvas; observational probes only. No live service or Android session.',
    browser,reducedMotion:reduced,passed:true,cases
  },null,2)+'\n');
}

for(const mode of ['easy','island'])test('scheduled AI avoids legal home hazards and still acts when every move is dangerous ('+mode+')',async()=>{
  if(proof)mkdirSync(proof,{recursive:true});
  await fixture(true,async(page,browser)=>{
    const results=[];
    for(const scenario of scenarios)results.push(await exercise(page,mode,scenario));
    save('ai-hazard-'+mode,browser,results,true);
  });
});

test('normal motion visibly completes the safer stacked move and a forced home return',async()=>{
  if(proof)mkdirSync(proof,{recursive:true});
  await fixture(false,async(page,browser)=>{
    const results=[];
    for(const name of ['forward-stack-2','forced-home-stack-3'])results.push(await exercise(page,'island',scenarios.find(scenario=>scenario.name===name),true));
    save('ai-hazard-normal-motion',browser,results,false);
  });
});
