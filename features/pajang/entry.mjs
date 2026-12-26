import {call, client, sameMember, requireMember, showGate} from './member.mjs?v=20261220-signup2';
import {enhanceGuestGate} from './entry-design.mjs?v=20261129-public-paint1';
import {interests} from './questions.mjs?v=20261120-question-copy1';
import {textInputMaxLength} from '../../shared/content/text-length.mjs';

const $ = id => document.getElementById(id);
const form = $('participation-form');
const status = $('participation-status');
const submit = form.querySelector('[type=submit]');
// The public /pajang/ entry can outlive its generated HTML in a browser cache.
// Member navigation must not depend on that document's relative base URL.
const main = new URL('/features/pajang/station.html', location.origin);
const feed = new URL('/features/pajang/station.html#answers', location.origin);
const params = new URL(location.href).searchParams;
const view = params.get('view');
const next = params.get('next');
const destinations = {radar:'레이더',inbox:'마음함',chat:'마음함',profile:'내 오쭈다 소개팅'};
if (Object.hasOwn(destinations,next)) {
  feed.hash='';
  feed.searchParams.set('tab',next);
}

// Keep the same document and masthead when a member finishes the entry step.
let handoff;
let program;
let openProgram;
const loadStation=()=>import('./load-station.mjs?v=20261220-signup2');
let leaveEntry=()=>{};
function enterMain(destination = main, savedStation) {
  if (window.top !== window) {
    if(!window.frameElement?.isConnected && params.get('embed')==='1')return;
    leaveEntry();
    window.top.location.assign(destination.href);return;
  }
  if (handoff) return handoff;
  openProgram?.();
  for(const template of document.querySelectorAll('template[data-pajang-member-asset]')) {
    template.replaceWith(template.content);
  }
  leaveEntry();
  $('welcome').hidden=true;
  $('gate').hidden=false;
  window.scrollTo(0,0);
  handoff=(async()=>{
    const style=document.createElement('link');
    style.rel='stylesheet';
    style.dataset.pajangStationStyle='main';
    style.media='print';
    style.href='/features/pajang/station.css?v=20261201-cleanup1';
    const styled=new Promise((resolve,reject)=>{style.onload=resolve;style.onerror=reject;});
    document.querySelector('link[href*="shell.css"]').before(style);
    // station.html loads the v3 member sheet itself; the same-document handoff
    // stays on index.html, so it has to bring the sheet and its body scope here.
    const v3=document.createElement('link');
    v3.rel='stylesheet';
    v3.dataset.pajangStationStyle='member';
    v3.onerror=()=>{v3.dataset.pajangStyleError='true';};
    v3.href='/features/pajang/member-v3.css?v=20261208-harmony2';
    const v3Anchor=document.querySelector('link[href*="entry-design.css"]');
    if(v3Anchor)v3Anchor.after(v3);else document.head.append(v3);
    document.body.classList.add('pj3');
    const {mountStation}=await loadStation();
    await Promise.all([styled,mountStation(async()=>{
      await styled;
      document.getElementById('entry-style').disabled=true;
      style.media='all';
      history.replaceState(history.state,'',destination.href);
      window.scrollTo(0,0);
    },savedStation,program)]);
  })().catch(()=>location.replace(destination.href));
  return handoff;
}

function setupProfile(entry,signal,isCurrent) {
  const {province, city, interest} = form.elements;
  const name = form.elements.namedItem('name');
  name.value = entry.nickname || '';
  name.oninput = () => { name.maxLength = textInputMaxLength(name.value,12); };
  name.oninput();
  for (const item of interests) interest.add(new Option(item.name, item.key));
  // Region is optional; the form stays usable if the catalog is unavailable.
  fetch('/features/pajang/regions.json?v=rounds1',{signal}).then(response => {
    if (!response.ok) throw Error();
    return response.json();
  }).then(catalog => {
    if(!isCurrent())return;
    for (const name of Object.keys(catalog)) province.add(new Option(name, name));
    province.onchange = () => {
      const places = catalog[province.value] || [];
      city.replaceChildren(new Option('시·도만 공개', ''));
      for (const place of places) city.add(new Option(place, place));
      $('city-field').hidden = !places.length;
    };
  }).catch(() => { if(isCurrent())province.disabled = true; });
}

async function start(firstEntry) {
  const destination=view==='feed'?feed:main;
  if(firstEntry.joined)return enterMain(destination);
  const db=await client();
  if(!await sameMember(db)){
    showGate('회원 정보를 다시 확인해 주세요.');return;
  }
  let active=true,saving=false;
  const controller=new AbortController();
  const fields=$('join-fields');
  const current=()=>active&&!handoff;
  function update(){
    fields.disabled=saving;
    submit.disabled=saving||!form.elements.consent.checked;
    form.setAttribute('aria-busy',String(saving));
  }
  function dispose(){
    if(!active)return;
    active=false;controller.abort();
    form.onsubmit=null;fields.disabled=true;submit.disabled=true;
    window.removeEventListener('pagehide',dispose);
  }
  function accountChanged(){
    dispose();form.reset();status.textContent='';
    showGate('회원 정보를 다시 확인해 주세요.');
  }
  leaveEntry=dispose;
  window.addEventListener('pagehide',dispose,{once:true});
  setupProfile(firstEntry,controller.signal,current);
  const gender=['male','female'].includes(firstEntry.accountGender)?firstEntry.accountGender:'';
  fields.dataset.genderTone=gender;
  $('entry-profile-legend').setAttribute('aria-label',gender
    ? '오쭈다 소개팅 첫 참여, 가입 성별 '+(gender==='male'?'남성':'여성') : '오쭈다 소개팅 첫 참여');
  form.elements.consent.onchange=update;
  form.hidden=false;
  $('gate').hidden=true;
  $('welcome').hidden=false;
  $('welcome').dataset.memberEntry='direct';
  update();
  form.onsubmit=async event=>{
    event.preventDefault();
    if(!current()||saving||!form.reportValidity())return;
    if(!form.elements.consent.checked)return;
    const {province,city,interest,consent}=form.elements;
    const data={name:form.elements.namedItem('name').value.trim(),
      region:[province.value,city.value].filter(Boolean).join(' '),
      interest:interest.value,consent:consent.checked};
    saving=true;update();
    status.textContent='참여 정보를 확인하고 있어요.';
    try{
      if(!await sameMember(db)){
        if(current())accountChanged();return;
      }
      if(!current())return;
      const saved=await call('participate',data);
      if(!current())return;
      if(!await sameMember(db)){
        if(current())accountChanged();return;
      }
      if(!current())return;
      if(!saved?.authenticated||!saved?.me?.id)throw Error('참여 결과를 확인하지 못했어요. 다시 시도해 주세요.');
      await enterMain(destination,saved);
    }catch(error){
      if(current()&&error.code==='account_changed'){accountChanged();return;}
      if(current())status.textContent=error.message||'저장하지 못했어요. 다시 시도해 주세요.';
    }finally{
      if(current()){saving=false;update();}
    }
  };
}

async function confirmPublicVisit() {
  const loading = $('pajang-initial-loading');
  if (!loading) return false;
  try {
    const db = await client();
    const {data, error} = await db.auth.getSession();
    if (!error && data && (data.session === null || data.session?.user?.is_anonymous === true)) {
      loading.remove();
      return true;
    }
  } catch { /* The normal identity check also handles recovery and its error screen. */ }
  $('gate').replaceChildren(loading.content);
  return false;
}

let entry = await confirmPublicVisit() ? null : await requireMember('state', db=>{
  // Warm the private program once the server authorizes this account.
  const ready=new Promise(resolve=>{openProgram=resolve;});
  for(const template of document.querySelectorAll('template[data-pajang-member-asset]')) {
    template.replaceWith(template.content);
  }
  program=ready.then(loadStation).then(({prepareProgram})=>prepareProgram(db));
  program.catch(()=>{program=undefined;});
}, result=>{
  // The station is the member screen itself; today's question waits inside it.
  if(result?.authenticated)openProgram?.();
});
if (entry) {
  try {
    // One question a day is answered in the station, not at the door: a member
    // enters and reads every board whether today's question is answered or not.
    if (entry.authenticated) {
      await enterMain(view==='feed'?feed:main,entry);
    } else {
      // A first visit still needs the nickname and consent form.
      await start(await call('entry'));
    }
  }
  catch { showGate('참여 정보를 불러오지 못했어요.',false,{retry:true}); }
} else {
  enhanceGuestGate();
  // 비로그인 첫 화면: 지금 올라온 질문과 맛보기만 보여 준다. 회원 경로는 이 모듈을 받지 않는다.
  import('./public-landing.mjs?v=20261222-speed2')
    .then(({startPublicLanding}) => startPublicLanding())
    .catch(() => {
      const start = document.querySelector('#gate > .pajang-invitation:not([data-pajang-notice]) [data-pajang-taste="now"]');
      if (!start) return;
      start.disabled = false;
      start.removeAttribute('aria-busy');
      start.querySelector('span').textContent = '질문 다시 불러오기';
      start.addEventListener('click', () => location.reload(), { once: true });
    });
}

