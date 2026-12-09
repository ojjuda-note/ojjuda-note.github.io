const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createRequire}=require('node:module');
const test=require('node:test');
const {JSDOM}=require('jsdom');

const feature=path.resolve(__dirname,'../features/pajang');
const localRequire=createRequire(path.join(feature,'package.json'));
const {transformSync}=localRequire('esbuild');
const {createElement}=localRequire('react');
const {renderToStaticMarkup}=localRequire('react-dom/server');
const source=fs.readFileSync(path.join(feature,'src/app/today-copy.tsx'),'utf8');
const compiled=transformSync(source,{loader:'tsx',format:'cjs',jsx:'automatic'}).code;
const compiledModule={exports:{}};
new Function('module','exports','require',compiled)(compiledModule,compiledModule.exports,localRequire);
const {splitQuestionCopy,splitChoiceCopy,QuestionCopy,ChoiceCopy}=compiledModule.exports;

test('the final independent question is separated while every original space is retained',()=>{
  const context='첫 데이트가 끝나고 상대가 커피값까지 딱 반으로 나눠서 보내 달래요.  \n';
  const title='어떤 기분이 들 것 같아요?';
  const text=context+title;
  assert.deepEqual(splitQuestionCopy(text),{context,title});
  const quoted='상대가 “왜 그래요? 괜찮아요.”라고 했어요. ';
  assert.deepEqual(splitQuestionCopy(quoted+'어떻게 답할까요?'),{context:quoted,title:'어떻게 답할까요?'});
});

test('multiple questions and ambiguous punctuation keep the complete heading',()=>{
  for(const text of [
    '어디로 가고 싶나요? 무엇을 먹을까요?',
    '늦은 밤에 전화가 오면 어떻게 하나요?',
    '상대가 웃어요... 어떤 기분일까요?',
    '상대가 “이유가 있어요. 어떻게 생각해요?',
    '상대가 말했어요. “어떻게 생각해요?”',
    '1. 어떤 생각이 드나요?',
  ])assert.deepEqual(splitQuestionCopy(text),{context:'',title:text});
});

test('answer leads ignore decimal points and quoted sentence endings',()=>{
  const cases=[
    ['저는 3.5점 정도예요.  이유도 함께 말해요.','저는 3.5점 정도예요.  ','이유도 함께 말해요.'],
    ['“괜찮아요. 기다릴게요?”라고 말해요.\n다음 이야기도 들어봐요.','“괜찮아요. 기다릴게요?”라고 말해요.\n','다음 이야기도 들어봐요.'],
    ['잠깐... 생각부터 해요. 말을 꺼내요.','잠깐... 생각부터 해요. ','말을 꺼내요.'],
    ['그건 아닌가요? 저는 다르게 생각해요.','그건 아닌가요? ','저는 다르게 생각해요.'],
  ];
  for(const [text,lead,detail] of cases){
    assert.deepEqual(splitChoiceCopy(text),{lead,detail});
    assert.equal(lead+detail,text);
  }
});

test('one-sentence answers and unclear boundaries remain intact',()=>{
  for(const text of [
    '마음이 정리된 뒤 이야기해요.',
    '잠깐... 생각해 볼게요.',
    '1. 먼저 들어요',
    '상대가 “좋아요. 다음에 만나요.',
    '상황(서로 바쁠 때. 여유가 없을 때)을 먼저 생각해요.',
    "I'd wait for Dr. Park.",
  ])assert.deepEqual(splitChoiceCopy(text),{lead:text,detail:''});
});

test('rendered headings and radio labels preserve full text and treat markup as text',t=>{
  const question='상대가 <b>괜찮다</b>고 했어요. 어떻게 답할까요?';
  const answer='먼저 들어요. <script>window.changed=true</script>도 그대로 글자로 보여요.';
  const html=renderToStaticMarkup(createElement('main',null,
    createElement('h1',null,createElement(QuestionCopy,{text:question})),
    createElement('label',null,createElement('input',{type:'radio',name:'sample',value:answer}),
      createElement('span',{className:'pj-visual-option-text'},createElement(ChoiceCopy,{text:answer})))));
  const dom=new JSDOM(html);
  t.after(()=>dom.window.close());
  const document=dom.window.document;
  assert.equal(document.querySelector('h1').textContent,question);
  assert.equal(document.querySelector('label').textContent,answer);
  assert.equal(document.querySelector('input').value,answer);
  assert.equal(document.querySelector('script,b'),null);
  assert.equal(document.querySelector('.pj-answer-copy-lead').textContent,'먼저 들어요. ');
  assert.equal(document.querySelectorAll('h1').length,1);
});
