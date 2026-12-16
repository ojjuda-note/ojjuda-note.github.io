/* The incoming link is a friendly target only. Standings always come from the server. */
(() => {
  'use strict';
  const params = new URL(location.href).searchParams;
  const raw = params.get('floors');
  const target = params.getAll('floors').length === 1 && params.getAll('stackWeek').length === 1 &&
    /^[1-9]\d{0,5}$/.test(raw || '') ? Number(raw) : 0;
  let active, pending, cache, entry, lastRead;
  function week() {
    const d = new Date(Date.now() + 9 * 3600000);
    d.setUTCDate(d.getUTCDate() - (d.getUTCDay()+6)%7);
    return d.toISOString().slice(0,10);
  }
  function valid(data) {
    return data && data.week === week() && [data.top,data.best,data.players].every(n=>Number.isSafeInteger(n)&&n>=0)
      && data.top>=data.best && (data.best ? Number.isInteger(data.place)&&data.place>0&&data.place<=data.players : data.place===null);
  }
  function report(error) {
    // Keep the database reason for diagnosis without logging account or score data.
    const message = typeof error?.message === 'string' ? error.message.slice(0, 200) : '';
    console.warn('agit_stack_week', error?.code || error?.name || 'unknown', message);
  }
  function mount(owner, read, current, force=false) {
    queueMicrotask(async () => {
      const card = document.querySelector('[data-stack-week]');
      if (!card || !owner || !current()) return;
      const state = {card,owner,read,current};
      active = state;
      entry = null;
      const status = card.querySelector('[role=status]');
      const share = card.querySelector('[data-week-share]');
      const retry = card.querySelector('[data-week-refresh]');
      const notice = card.querySelector('[data-week-target]');
      const weeklyGoal = [10,15,20,12][Math.floor(Date.parse(week())/604800000)%4];
      const monday = week();
      const sunday = new Date(Date.parse(monday)+6*86400000).toISOString().slice(0,10);
      card.querySelector('header span').textContent = '주간 대회 · '+monday.slice(5).replace('-','/')+' – '+sunday.slice(5).replace('-','/');
      const goal = params.get('stackWeek')===week() ? target : 0;
      notice.textContent = goal ? '친구의 목표 '+goal+'층' : target ? '지난 대회 링크예요. 이번 주에 새로 도전해 보세요.' : '이번 주 목표 '+weeklyGoal+'층';
      retry.disabled = true;
      share.hidden = true;
      card.querySelector('input').hidden = true;
      status.textContent = '이번 주 기록 확인 중…';
      const fresh = () => active===state && card.isConnected && current();
      try {
        const cached = !force && cache?.owner===owner && Date.now()-cache.time<10000 && valid(cache.data);
        if (!cached && (!pending || pending.owner!==owner)) {
          const request = {owner};
          pending = request;
          request.promise = Promise.resolve().then(read).finally(()=>{if(pending===request)pending=null;});
        }
        const {data,error} = cached ? cache : await pending.promise;
        if (!fresh()) return;
        if (error) throw error;
        if (!valid(data)) throw Error('invalid_week_response');
        if (!cached) cache = {owner,data,time:Date.now()};
        const {best,place,top,players} = data;
        globalThis.OjjudaAgitHub?.competitionMark?.(card,data);
        if (!goal && !target && best>=weeklyGoal) notice.textContent += ' · 달성했어요!';
        status.textContent = players ? players+'명 참여 · 선두 '+top+'층' : '첫 기록을 남겨 보세요.';
        card.querySelector('[data-week-best]').textContent = best ? best+'층 · '+place+'위' : '도전 전';
        if (goal) notice.textContent += best>goal ? ' · 내가 '+(best-goal)+'층 앞서요!' :
          best===goal ? ' · 동점이에요!' : ' · '+(goal+1-best)+'층 더 쌓으면 역전!';
        share.hidden = !best;
        share.onclick = async () => {
          if (!fresh() || !best) return;
          if (week()!==data.week) return mount(owner,read,current);
          const url = new URL('/world.html','https://ojjuda.kr');
          url.search = new URLSearchParams({tab:'hub',stackWeek:data.week,floors:String(best)});
          const text = '이번 주 탑 쌓기 '+best+'층! 내 기록에 도전할래?';
          share.disabled = true;
          try {
            if (navigator.share) {
              try { await navigator.share({title:'오쭈다 주간 대회',text,url:url.href}); return; }
              catch (err) { if (err.name==='AbortError') return; }
            }
            if (!fresh()) return;
            await navigator.clipboard.writeText(text+'\n'+url.href);
            if (fresh()) status.textContent = '도전 링크를 복사했어요.';
          } catch {
            if (!fresh()) return;
            const input = card.querySelector('input');
            input.hidden=false; input.value=url.href; input.focus(); input.select();
            status.textContent='링크를 복사해 보내세요.';
          } finally { share.disabled=false; }
        };
      } catch (error) {
        if (fresh()) {
          report(error);
          card.querySelector('[data-week-best]').textContent='—';
          status.textContent='기록을 못 불러왔어요. 새로고침을 눌러 주세요.';
        }
      } finally { if(fresh()) retry.disabled=false; }
    });
  }
  document.addEventListener('click',event=>{
    if (!active || !active.card.contains(event.target) || !active.current()) return;
    if(event.target.closest('[data-week-refresh]')) mount(active.owner,active.read,active.current,true);
  });
  function resume(){
    if(active?.card.isConnected && active.current() && !document.hidden) mount(active.owner,active.read,active.current,true);
  }
  function rollover() {
    const next = Date.parse(week()+'T00:00:00+09:00')+7*86400000;
    setTimeout(()=>{resume();rollover();},Math.max(1000,next-Date.now()+100));
  }
  rollover();
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('pageshow',resume);
  function begin(owner) {
    entry = owner && active?.owner===owner && active.current()
      ? {owner, read:active.read, monday:week()} : null;
    cache=null; pending=null; active=null;
  }
  function targetFor(owner) {
    return owner && entry?.owner===owner && entry.monday===week() && params.get('stackWeek')===entry.monday ? target || null : null;
  }
  async function standing(owner) {
    cache=null;
    if (!owner || entry?.owner!==owner || entry.monday!==week()) return '';
    const round=entry, token=lastRead={};
    try {
      const {data,error}=await round.read();
      if(lastRead!==token || entry!==round) return '';
      if(error) throw error;
      if(!valid(data) || data.week!==round.monday || !data.best) return '';
      cache={owner,data,time:Date.now()};
      return '주간 '+data.place+'위 · 내 최고 '+data.best+'층 · '+data.players+'명 참여';
    } catch (error) {
      if(lastRead===token && entry===round) report(error);
      return '';
    }
  }
  window.OjjudaStackWeek = {mount,begin,targetFor,standing};
})();
