// The public entrance and the member station must read as one pastel palette.
// This guard keeps the two sheets on the same tokens and keeps the rose accent
// readable on white, so a later tweak to one screen cannot leave the other on an
// older colour. Layout rules stay in the layout tests; this one is colour only.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');

const root=path.resolve(__dirname,'..');
const memberCss=fs.readFileSync(path.join(root,'features/pajang/member-v3.css'),'utf8');
const entryCss=fs.readFileSync(path.join(root,'features/pajang/entry-design.css'),'utf8');

const SHARED=['paper','card','ink','body','sub','faint','line','line2','warm','accent','accent-strong','accent-ink','tint'];

function tokens(source,startPattern){
  const block=source.match(startPattern);
  assert.ok(block,'a palette block is declared: '+startPattern);
  const map={};
  for(const row of block[0].matchAll(/--pj-([a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g))map[row[1]]=row[2].toUpperCase();
  return map;
}
const member=tokens(memberCss,/^\.pj3 \{[^}]*\}/m);
const entry=tokens(entryCss,/#gate:has\(>\.pajang-invitation\) \{[^}]*\}/);

function luminance(hex){
  const channels=[1,3,5].map(index=>parseInt(hex.slice(index,index+2),16)/255)
    .map(value=>value<=0.03928?value/12.92:Math.pow((value+0.055)/1.055,2.4));
  return 0.2126*channels[0]+0.7152*channels[1]+0.0722*channels[2];
}
function contrast(a,b){
  const [light,dark]=[luminance(a),luminance(b)].sort((x,y)=>y-x);
  return (light+0.05)/(dark+0.05);
}
const rgb=hex=>[1,3,5].map(index=>parseInt(hex.slice(index,index+2),16));

test('the entrance and the member station share one palette',()=>{
  for(const name of SHARED){
    assert.ok(member[name],'member-v3.css declares --pj-'+name);
    assert.ok(entry[name],'entry-design.css declares --pj-'+name);
    assert.equal(entry[name],member[name],'--pj-'+name+' matches on both screens');
  }
});

test('the ground and the cards stay a pale pastel pair',()=>{
  const paper=luminance(member.paper), card=luminance(member.card);
  assert.ok(paper>0.85,'the page ground is pale: '+member.paper);
  assert.ok(card>paper,'the cards read brighter than the ground');
  const [r,g,b]=rgb(member.paper);
  assert.ok(b>g&&r>g,'the ground leans rose-lavender, not green: '+member.paper);
});

test('the rose accent stays readable as a filled button',()=>{
  // The CTA text is 15–16px, so bold weight does not make it large text.
  // Keep the decorative rose pastel and give normal-sized white text its own ink.
  const button=contrast(member['accent-strong'],member.card);
  assert.ok(button>=4.5,'white CTA text clears 4.5:1: '+button.toFixed(2));
  assert.ok(contrast(member['accent-ink'],member.card)>=4.5,'accent ink reaches AA on a card');
  assert.ok(contrast(member.ink,member.tint)>=10,'ink on the rose tint still reads');
  const [r,g,b]=rgb(member.accent);
  assert.ok(r>g&&r>b,'the accent is a rose, not a grey: '+member.accent);
  assert.ok(luminance(member.accent)>0.2,'the decorative rose stays light');
});

test('body text keeps a deep plum ink',()=>{
  assert.ok(contrast(member.ink,member.card)>=10,'headings reach AAA on a card');
  assert.ok(contrast(member.body,member.card)>=7,'body text reaches AAA on a card');
  assert.ok(contrast(member.sub,member.card)>=4.5,'secondary text reaches AA on a card');
});

test('secondary and quiet text stay readable on cards and every season tint',()=>{
  const themesCss=fs.readFileSync(path.join(root,'app/world/world-themes.css'),'utf8');
  const seasonTints=[...themesCss.matchAll(/--season-soft:\s*(#[0-9a-fA-F]{6})/g)].map(row=>row[1]);
  assert.ok(seasonTints.length>=19,'calendar and weather tints are available');
  const mix=(a,b,weight)=>'#'+rgb(a).map((value,index)=>Math.round(value*weight+rgb(b)[index]*(1-weight)).toString(16).padStart(2,'0')).join('');
  const surfaces=[member.paper,member.card,member.warm,member.tint,'#E9E1FC','#FBE3EE'];
  for(const tint of seasonTints){
    surfaces.push(mix(tint,'#FFF0F7',.22),mix(tint,'#F7F3FE',.16),mix(tint,'#FFFBFE',.09));
  }
  for(const ink of ['sub','faint','accent-ink']){
    for(const surface of surfaces){
      const ratio=contrast(member[ink],surface);
      assert.ok(ratio>=4.5,ink+' on '+surface+' clears 4.5:1: '+ratio.toFixed(2));
    }
  }
});

test('the pastel points stay four soft tints, never neon',()=>{
  for(const name of ['rose','lavender','sky','mint','peach','butter']){
    const value=member[name];
    assert.ok(value,'--pj-'+name+' is declared');
    const light=luminance(value);
    assert.ok(light>0.42&&light<0.85,'--pj-'+name+' is a pastel tint: '+value+' ('+light.toFixed(2)+')');
  }
  const hues=new Set(['rose','lavender','sky','mint','peach','butter'].map(name=>member[name]));
  assert.equal(hues.size,6,'the six pastel points stay distinct colours');
});

test('the pastel layer adds no gradient and no drop shadow',()=>{
  const block=memberCss.slice(memberCss.indexOf('파스텔 톤 포인트'));
  assert.ok(block.length>1000,'the pastel layer is present');
  assert.doesNotMatch(block,/gradient\(/,'flat colour only');
  assert.doesNotMatch(block,/box-shadow:\s*(?!none|0 0 0 2px)/,'no drop shadows on the pastel layer');
});

test('card corners are the pastel radii, not the old paper ones',()=>{
  const sizes=[...memberCss.matchAll(/border-radius:(\d+)px/g)].map(row=>Number(row[1]));
  const counts=new Map();
  for(const size of sizes)counts.set(size,(counts.get(size)??0)+1);
  assert.ok((counts.get(18)??0)>=6,'answer and panel cards use the 18px corner');
  assert.ok((counts.get(22)??0)>=2,'the three today boxes use the 22px corner');
});
