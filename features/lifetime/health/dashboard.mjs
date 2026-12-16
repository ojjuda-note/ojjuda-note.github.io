// Upgrade only after the existing forms, storage, styles and all essential modules are ready.
const get=id=>document.getElementById(id);
const legacy=get('classicClock');
const extras=get('dailyExtras');
const goals=get('daily-goal'), tips=get('health-tips'), sources=legacy.querySelector('details.more');
const banners=legacy.querySelector('.service-banners'),share=legacy.querySelector('[data-share-page]');
// The clock page owns the original lifetime features. Every other tab is the new dashboard only.
export function showExtras(tab){
  const clock=tab===5;
  extras.hidden=!clock;
  goals.hidden=!clock;
  tips.hidden=!clock;
  sources.hidden=!clock;
  if(banners)banners.hidden=tab!==4;
}
function ready(style){
  if(style.sheet)return Promise.resolve();
  return new Promise((ok,fail)=>{
    style.addEventListener('load',ok,{once:true});
    style.addEventListener('error',fail,{once:true});
    setTimeout(()=>style.sheet?ok():fail(Error('stylesheet unavailable')),8000);
  });
}
export async function mount(panel,render){
  const face=get('faceStyle'),theme=get('healthStyle'),main=get('healthDashboard');
  await Promise.all([ready(theme),ready(face)]);
  render();
  const host=get('originalClock'), instrument=legacy.querySelector('.instrument');
  const birth=get('birth-settings'),slot=get('birth-edit-position'), open=get('open-conditions');
  const dialog=get('condition-dialog'),feedback=get('save-feedback');
  const digital=get('life-time'),dial=instrument.querySelector('.dial');
  const root=host.attachShadow({mode:'open'});
  const actions=document.createElement('div');
  actions.className='clock-actions';
  const ticks=instrument.querySelector('.dial-ticks');
  for(let n=0;n<60;n++){
    const mark=document.createElement('i');mark.style.transform='rotate('+n*6+'deg)';ticks.append(mark);
  }
  const horizon=document.createElement('span');
  horizon.id='horizon';horizon.setAttribute('aria-hidden','true');
  instrument.querySelector('.life-reading').prepend(horizon);
  dial.before(digital);
  slot.append(birth);actions.append(slot,open);
  // The legacy canvas is not repainted while hidden. The 2.0 horizon follows the dial's phase.
  const style=document.createElement('style');
  style.textContent=Array.from(face.sheet.cssRules,r=>r.cssText).join('\n').replaceAll('./horizon.svg','/features/lifetime/health/horizon.svg');
  root.append(style,instrument,actions,feedback,dialog);
  panel.mount(root);
  if(share)get('healthFooter').prepend(share);
  extras.append(goals,tips,sources);
  const bannerHost=get('serviceBanners');
  if(banners)(bannerHost||extras).append(banners);
  get('classicTheme').disabled=true;
  theme.media='all';get('mapStyle').media='all';
  legacy.hidden=true;main.hidden=false;
  get('classicClock').remove();
  panel.sync();
  root.addEventListener('submit',()=>{
    if(document.querySelector('#nav [data-do="nav5"].on'))queueMicrotask(render);
  });
  document.documentElement.dataset.lifetimeVersion='2.0.0';
}
