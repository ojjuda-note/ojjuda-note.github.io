/* General popularity uses saved play records; adult picks are explicitly designated.
 * Release dates never change with patch versions. */
(() => {
 'use strict';
 const releases = Object.freeze({
  onecard:'2026-11-20T00:00:00+09:00',
  yut:'2026-11-16T17:58:43+09:00',
  chacha_rush:'2026-11-08T00:00:00+09:00',
  solitaire:'2026-11-06T00:00:00+09:00',
  archery:'2026-11-03T00:00:00+09:00',
  mole:'2026-09-27T00:00:00+09:00',runner:'2026-09-27T00:00:00+09:00',stacker:'2026-09-27T00:00:00+09:00',breakout:'2026-09-27T00:00:00+09:00',screw:'2026-09-27T00:00:00+09:00',
  janggi:'2026-09-27T00:00:00+09:00',chess:'2026-09-27T00:00:00+09:00',billiards:'2026-09-27T00:00:00+09:00',
  spot:'2026-10-03T05:03:34+09:00',matgo:'2026-10-03T05:21:43+09:00',ttang:'2026-10-05T15:10:58+09:00',photo_ttang:'2026-10-05T21:58:56+09:00',
  tour:'2026-10-11T20:26:33+09:00',saetbyeol:'2026-10-13T00:41:20+09:00',mines:'2026-10-13T01:25:19+09:00',
  tank:'2026-10-18T15:21:54+09:00',sacheonseong:'2026-10-28T18:44:38+09:00',
  ant:'2026-12-09T00:00:00+09:00'
 });
 const adultPopular = Object.freeze(['matgo']);
 const canonical = key => ['carom4','carom3','pool8'].includes(key)?'billiards':key;
 const keyOf = button => canonical(button.dataset.act === 'matgo-open'?'matgo':button.dataset.v);
 const month = 30*24*60*60*1000, ttl = 5*60*1000, minReadInterval = 60000;
 let counts = new Map(), received = 0, attempted = 0, serverTime = 0, client, pending;
 let recordsChanged = false, menuCounts = null, menuTime = 0;
 const now = () => serverTime ? serverTime + Math.max(0,Date.now()-received) : Date.now();
 function apply() {
  const lists = document.querySelectorAll('[data-arcade-games]');
  if (!lists.length) { menuCounts=null; return; }
  // Freeze ordering for this visit. Badges can still reflect a newer server response.
  if (!menuCounts) { menuCounts=counts; menuTime=now(); }
  for (const list of lists) {
   const allButtons = [...list.children].filter(el => el.matches('.gbtn'));
   for (let i=0;i<allButtons.length;i++) if (!allButtons[i].dataset.arcadeOrder) allButtons[i].dataset.arcadeOrder=String(i+1);
   const buttons = allButtons.filter(b=>!b.hidden&&getComputedStyle(b).display!=='none'&&getComputedStyle(b).visibility!=='hidden');
   const original = button => Number(button.dataset.arcadeOrder);
   const current = now();
   const fresh = (key,at=current) => { const date=Date.parse(releases[key]);return Number.isFinite(date)&&date<=at&&at-date<month; };
   const designated = list.dataset.arcadeGames === 'adult';
   const topGames = (plays,at) => designated
    ? adultPopular.map(key=>buttons.find(button=>keyOf(button)===key)).filter(Boolean)
    : buttons.filter(b => !fresh(keyOf(b),at)&&(plays.get(keyOf(b))||0)>0).sort((a,b)=>(plays.get(keyOf(b))||0)-(plays.get(keyOf(a))||0)||original(a)-original(b)).slice(0,3);
   const ranking = (plays,at) => new Map(topGames(plays,at).map((button,i)=>[keyOf(button),i+1]));
   const rank = ranking(counts,current), entryRank = ranking(menuCounts,menuTime);
   for (const button of allButtons) {
    const key=keyOf(button), place=rank.get(key), isNew=!place&&fresh(key), signature=`${designated?'adult':'records'}:${place||0}:${isNew}`;
    if (button.dataset.arcadeBadge === signature) continue;
    button.dataset.arcadeBadge=signature;
    button.querySelector('.arcade-badges')?.remove();
    const labels=[];
    if (place || isNew) {
     const badges=document.createElement('span');badges.className='arcade-badges';badges.setAttribute('aria-hidden','true');
     // A designated adult pick keeps its single popular badge during its new period.
     const badge=document.createElement('span');
     badge.className=`arcade-badge ${isNew?'new':'popular'}`;badge.textContent=isNew?'신규':'인기';badges.append(badge);
     labels.push(isNew?'출시 후 30일 이내 신규 게임':designated?'어른들 플레이 인기 지정 게임':`최근 30일 인기 ${place}위 · 저장된 플레이 기록 기준`);
     button.querySelector('.ge')?.append(badges);
    }
    if (labels.length) button.setAttribute('aria-description',labels.join('. ')); else button.removeAttribute('aria-description');
   }
   const order=buttons.slice().sort((a,b)=>{
    const x=keyOf(a),y=keyOf(b),ra=entryRank.get(x),rb=entryRank.get(y);
    if (ra || rb) return (ra||99)-(rb||99);
    if (fresh(x,menuTime)!==fresh(y,menuTime)) return fresh(x,menuTime)?-1:1;
    if (fresh(x,menuTime)) return Date.parse(releases[y])-Date.parse(releases[x])||original(a)-original(b);
    return original(a)-original(b);
   });
   if (!list.hasAttribute("data-custom-order") && order.some((button,i)=>button!==buttons[i])) {
    const focused=document.activeElement; order.forEach(button=>list.append(button));
    if (list.contains(focused)) focused.focus({preventScroll:true});
   }
  }
 }
 function catalogChanged(records) {
  for (const record of records) {
   if (record.type === 'attributes') {
    if (record.target.matches?.('[data-arcade-games] > .gbtn')) return true;
    continue;
   }
   if (record.target.matches?.('[data-arcade-games]')) return true;
   for (const node of [...record.addedNodes,...record.removedNodes]) {
    if (node.nodeType === 1 && (node.matches?.('[data-arcade-games]') || node.querySelector?.('[data-arcade-games]'))) return true;
   }
  }
  return false;
 }
 function refresh(force=false) {
  if (pending || document.hidden || navigator.onLine === false || !document.querySelector('[data-arcade-games]')) return pending;
  const time = Date.now();
  if (!force && ((attempted && time-attempted < minReadInterval) || (!recordsChanged && received && time-received < ttl))) return;
  const config=window.OJJUDA_CONFIG;
  if (!config?.supabaseUrl || !config.supabaseKey || !window.supabase?.createClient) return;
  attempted=time; recordsChanged=false;
  pending=readCounts(config).finally(()=>{ pending=null; });
  return pending;
 }
 async function readCounts(config) {
   const controller = new AbortController();
   const timeout = setTimeout(()=>controller.abort(),10000);
   try {
    client ||= window.supabase.createClient(config.supabaseUrl,config.supabaseKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'ojjuda-popularity-api'}});
    const {data,error}=await client.rpc('arcade_popularity').abortSignal(controller.signal);
    if (error || !Array.isArray(data?.games) || !Number.isFinite(Date.parse(data.generated_at))) throw Error('unavailable');
    counts=new Map(data.games.filter(row=>typeof row.game==='string'&&Number.isSafeInteger(row.plays)&&row.plays>=0).map(row=>[canonical(row.game),row.plays]));
    received=Date.now();serverTime=Date.parse(data.generated_at);apply();
   } catch { recordsChanged=true; if (received && Date.now()-received>3*ttl) { counts=new Map();apply(); } }
   finally { clearTimeout(timeout); }
 }
 window.OjjudaArcadePromotions=Object.freeze({refresh});
 function start() {
  // Mutation delivery precedes paint. Order each new catalog here so input never targets
  // a frame of unsorted cards; unrelated chat and ranking mutations are ignored.
  new MutationObserver(records=>{if(catalogChanged(records)){apply();void refresh();}}).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','class','style']});
  apply();void refresh();
  setInterval(()=>{if(!document.hidden){apply();void refresh();}},60000);
 }
 addEventListener('ojjuda:game-record-saved',()=>{ recordsChanged=true; void refresh(); });
 addEventListener('online',()=>void refresh());
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){apply();void refresh();}});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
