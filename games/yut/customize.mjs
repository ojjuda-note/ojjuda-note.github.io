import {ANIMALS,drawZodiac} from './zodiac.mjs?v=20261216-yut-presentation1';
import {THEMES,drawThemePreview,onThemeArtReady} from './themes.mjs?v=20261216-yut-presentation1';

const key='ojjuda.yut.storybook.v1';
export function preferences(storage){
  let saved={};try{saved=JSON.parse((storage??globalThis.localStorage)?.getItem(key)||'{}')||{};}catch{}
  return {animal:Number.isInteger(saved.animal)&&ANIMALS[saved.animal]?saved.animal:11,
    boardTheme:THEMES.some(t=>t.id===saved.boardTheme)?saved.boardTheme:'storybook'};
}
export function rememberPreference(patch,storage){
  try{(storage??globalThis.localStorage)?.setItem(key,JSON.stringify({...preferences(storage),...patch}));}catch{}
}
export function characterIcon(doc,animal,color='#b96538'){
  const canvas=doc.createElement('canvas');canvas.className='character-portrait';canvas.width=120;canvas.height=104;canvas.setAttribute('aria-hidden','true');
  const ctx=canvas.getContext('2d');
  const project=([x,y,z])=>[60+(x*.966+z*.259)*68,88+(-x*.259+z*.966)*34-y*58];
  if(ctx)drawZodiac(ctx,project,0,0,0,1,animal,color);
  return canvas;
}
export function characterPicker(doc,{value=11,label='캐릭터',onChange=()=>{},disabled=false}={}){
  const box=doc.createElement('details');box.className='picture-picker character-picker';
  const summary=doc.createElement('summary'),preview=doc.createElement('span'),copy=doc.createElement('span');
  const title=doc.createElement('small');title.textContent=label;
  const name=doc.createElement('strong');copy.append(title,name);summary.append(preview,copy);box.append(summary);
  const grid=doc.createElement('div');grid.className='character-grid';grid.setAttribute('role','group');grid.setAttribute('aria-label',label+' 고르기');box.append(grid);
  let current=value,built=false;
  function update(){
    preview.replaceChildren(characterIcon(doc,current));name.textContent=ANIMALS[current];
    for(const item of grid.children)item.setAttribute('aria-pressed',String(Number(item.dataset.characterChoice)===current));
  }
  function build(){
    if(built)return;built=true;
    ANIMALS.forEach((name,index)=>{
      const button=doc.createElement('button');button.type='button';button.className='picture-choice';button.dataset.characterChoice=String(index);
      const caption=doc.createElement('span');caption.textContent=name;button.append(characterIcon(doc,index),caption);
      button.setAttribute('aria-label',name+' 선택');button.disabled=disabled;
      button.onclick=()=>{current=index;update();box.open=false;onChange(index);};grid.append(button);
    });update();
  }
  box.addEventListener('toggle',()=>{if(box.open)build();});
  summary.addEventListener('click',event=>{if(disabled)event.preventDefault();else build();});
  update();return {element:box,get value(){return current;},set value(next){if(ANIMALS[next]){current=next;update();}}};
}
export function themePicker(doc,{value='storybook',onChange=()=>{}}={}){
  const box=doc.createElement('details');box.className='picture-picker theme-picker';
  const summary=doc.createElement('summary'),canvas=doc.createElement('canvas'),copy=doc.createElement('span');canvas.width=160;canvas.height=96;canvas.setAttribute('aria-hidden','true');
  const label=doc.createElement('small');label.textContent='게임판';const name=doc.createElement('strong');copy.append(label,name);summary.append(canvas,copy);box.append(summary);
  const grid=doc.createElement('div');grid.className='theme-grid';grid.setAttribute('role','group');grid.setAttribute('aria-label','게임판 디자인 고르기');box.append(grid);
  let current=THEMES.some(t=>t.id===value)?value:'storybook',built=false,dead=false;
  const previews=[];
  function paint(target,id){const ctx=target.getContext('2d');if(ctx)drawThemePreview(ctx,id,target.width,target.height);}
  function update(){if(dead)return;paint(canvas,current);name.textContent=THEMES.find(t=>t.id===current).name;for(const item of grid.children)item.setAttribute('aria-pressed',String(item.dataset.themeChoice===current));}
  function build(){if(built||dead)return;built=true;for(const theme of THEMES){
    const button=doc.createElement('button');button.type='button';button.className='picture-choice';button.dataset.themeChoice=theme.id;
    const image=doc.createElement('canvas');image.width=240;image.height=144;image.setAttribute('aria-hidden','true');paint(image,theme.id);previews.push({image,id:theme.id});
    const caption=doc.createElement('span');caption.textContent=theme.name;button.append(image,caption);
    button.setAttribute('aria-label',theme.name+' 게임판 선택');button.onclick=()=>{current=theme.id;update();box.open=false;onChange(current);};grid.append(button);
  }update();}
  const toggle=()=>{if(box.open)build();};
  box.addEventListener('toggle',toggle);summary.addEventListener('click',build);update();
  const stopArt=onThemeArtReady(()=>{if(dead)return;update();for(const {image,id} of previews)paint(image,id);});
  return {element:box,get value(){return current;},destroy(){
    if(dead)return;dead=true;stopArt();previews.length=0;
    box.removeEventListener('toggle',toggle);summary.removeEventListener('click',build);
    for(const item of grid.children)item.onclick=null;
  }};
}
export function choiceField(doc,{id,label,choices,value,onChange=()=>{}}){
  const box=doc.createElement('fieldset');box.className='yut-choice-field';box.dataset.choiceField=id;
  const legend=doc.createElement('legend');legend.textContent=label;box.append(legend);
  const row=doc.createElement('div');row.className='yut-choice-row';row.setAttribute('role','group');row.setAttribute('aria-label',label);box.append(row);
  let current=value;
  for(const [key,text] of choices){const b=doc.createElement('button');b.type='button';b.dataset.choice=key;b.textContent=text;b.onclick=()=>{current=key;update();onChange(key);};row.append(b);}
  function update(){for(const b of row.children)b.setAttribute('aria-pressed',String(b.dataset.choice===current));}
  update();return {element:box,get value(){return current;},set value(next){current=next;update();},disable(key,disabled){row.querySelector('[data-choice="'+key+'"]').disabled=disabled;}};
}
