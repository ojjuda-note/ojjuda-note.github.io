import {cityAt,districtAt} from './glasses-city.mjs?v=20261208-district1';
import {createSpeedMeter} from './rokid-agent/lib/speed.js?v=20261208-speed-hold1';

(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const status = byId('glass-status');
  const locate = byId('glass-locate');
  const installed = !!document.documentElement?.dataset?.evenApp;
  const buttons = [byId('glass-first'), byId('glass-second')];
  const service = window.OjjudaLocation;
  const config = window.OJJUDA_CONFIG;
  const calendar = new Intl.DateTimeFormat('ko-KR', {month:'long', day:'numeric', weekday:'short'});
  const clock = new Intl.DateTimeFormat('ko-KR', {hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
  const samples = ['오늘은 조금 천천히 걸어도 괜찮아.', '길모퉁이에서 반가운 바람을 만났어요.', '이 길을 지나는 사람에게 작은 응원을 보내요.'];
  let db, owner, hardware, tracking;
  let rows = [], index = 0, thread = null, sample = false, feedRun = 0;
  let battery = null, charging = false, weather = null;
  let weatherHint = '날씨 · 현재 위치', permission, autoPaused = false;
  // The installed Even client uses its own bridge. The web HUD only persists
  // an on/off choice per viewer in this browser, never coordinates.
  const choices = new Map();
  const choiceKey = () => 'ojjuda.glasses.location.v1:' + (owner || 'guest');
  function glassesPaused() {
    if (installed) return false;
    const key = choiceKey();
    let choice = choices.get(key);
    try { choice ??= window.localStorage.getItem(key); } catch {}
    // A previous Park opt-out must never become implicit glasses consent.
    return choice == null ? !!owner : choice !== 'on';
  }
  function setGlassesPaused(value) {
    autoPaused=value;
    if (installed) return;
    const key=choiceKey(), choice=value ? 'off' : 'on';
    choices.set(key,choice);
    try { window.localStorage.setItem(key,choice); } catch {}
  }
  let source = 'recent', feedRequest;
  let paused = false;
  // A tunnel or a lost radio signal is not a dead end: these codes mean the
  // receiver came up empty this time, not that location is unusable.
  const weakSignal = '신호 약함 · 위치 다시 찾는 중';
  const transientCodes = new Set(['timeout','unavailable','inaccurate']);
  const isTransient = error => transientCodes.has(error?.code) || error?.message === '현재 위치를 확인하지 못했어요.';
  const dist = band => {
    if (band === '근처') return '1km 이내';
    return typeof band === 'string' && /^[1-9]\d{0,4}km$/.test(band) ? band + ' 이내' : '거리 미확인';
  };
  const brief = value => {
    const chars = Array.from(value.replace(/\s+/g, ' ').trim());
    return chars.length > 16 ? chars.slice(0, 15).join('') + '…' : chars.join('');
  };
  // Cards carry kilometre bands, so they are re-read once the walker has actually
  // moved instead of waiting out the full minute in a different street.
  const metersBetween = (from,to) => {
    if (!from || !to) return 0;
    const rad = Math.PI / 180;
    const x = (to.longitude-from.longitude)*rad*Math.cos((from.latitude+to.latitude)/2*rad);
    const y = (to.latitude-from.latitude)*rad;
    return Math.sqrt(x*x+y*y) * 6371000;
  };
  function model() {
    const now = Date.now();
    const cards = rows.slice(index, index + 2).map((row, offset) => ({
      body: row.body, oneLine: brief(row.body), distance: row.distance, id: row.id,
      index: index + offset + 1, count: rows.length
    }));
    let reader = null;
    if (thread && cards[0]) {
      const t = thread, reply = t.items[t.at-1];
      const label = t.error ? '다시 시도 ↓' : t.total === null ? '답카드 확인 중' :
        t.total ? '답카드 ' + t.total + '개 ↓' : '답카드 없음';
      const pageLabel=(t.depth>1 ? t.depth+'단계 ' : '')+'답카드 '+t.at+'/'+t.total;
      const current=reply || t.card;
      reader = {title:(reply ? pageLabel + (t.error ? ' · 다시 시도 ↓' : '') : (t.parent ? '답카드 · ' : '원글 · ')+label)
          + (reply?.hasReplies ? ' · 탭해 답 보기' : t.public && t.total>1 ? ' · 최신순' : ''),
        body:current.body, distance:current.distance, hasReplies:!!reply?.hasReplies,
        prev:t.at>0 || !!t.parent, next:t.at<t.items.length || (!t.busy && (!!t.next || t.error))};
    }
    const time = clock.format(now);
    const city = tracking?.city ?? '', district = city ? tracking?.district ?? '' : '';
    const weatherText = weather && weather.expiresAt>now ? weather.text : weatherHint;
    return {time, clockText:calendar.format(now)+' · '+time, battery, charging, speed:tracking?.meter.read(now) ?? null,
      city, district, weatherText,
      weather:[city, weatherText].filter(Boolean).join(' · '),
      cards, card:cards[0] || null, expanded:!!reader, reader, sample, paused};
  }
  function render() {
    const view = model();
    byId('glass-power').textContent = paused ? '화면 켜기' : '화면 끄기';
    byId('glass-view').hidden = paused;
    byId('glass-controls').hidden = paused;
    status.hidden = paused;
    byId('glass-sample').textContent = sample ? '예시 닫기' : '예시 보기';
    byId('glass-signin').hidden = owner !== null || !!document.documentElement?.dataset?.evenApp;
    locate.hidden = sample;
    byId('glass-clock').textContent = view.clockText;
    byId('glass-battery').textContent = (battery == null ? '—' : battery) + '%' + (charging ? ' ⚡' : '');
    byId('glass-weather').textContent = view.weather;
    byId('glass-district').textContent = view.district;
    byId('glass-district').hidden = !view.district;
    byId('glass-speed').textContent = (view.speed ?? '—') + ' km/h';
    byId('glass-selected').hidden = !view.cards.length || view.expanded || view.paused;
    buttons.forEach((button,n) => {
      const slot = n ? 'second' : 'first', card = view.cards[n];
      byId('glass-'+slot+'-body').textContent = card?.oneLine ?? (n ? '—' : '오쭈다 마음 카드');
      byId('glass-'+slot+'-distance').textContent = card?.distance ?? '';
      button.disabled = !card;
    });
    buttons[0].parentElement.hidden = view.expanded;
    const full = byId('glass-full');
    full.hidden = !view.expanded;
    full.ariaLabel = view.reader?.hasReplies ? '달린 답카드 보기' : thread?.parent ? '상위 답카드로 돌아가기' : '본문 닫기';
    byId('glass-children').hidden = !view.reader?.hasReplies;
    byId('glass-back').hidden = !thread?.parent || thread.at<=1;
    byId('glass-reader-heading').textContent = view.reader?.title ?? '';
    const body = byId('glass-reader-body'), text = view.reader?.body ?? '';
    if (body.textContent !== text) { body.textContent = text; body.scrollTop = 0; }
    byId('glass-reader-distance').textContent = view.reader?.distance ?? '';
    byId('glass-prev').disabled = view.reader ? !view.reader.prev : !index;
    byId('glass-next').disabled = view.reader ? !view.reader.next : index >= rows.length-1;
    byId('glass-prev').textContent = thread?.parent && thread.at<=1 ? '상위 답카드' : thread?.at === 1 ? '원글' : '이전';
    byId('glass-next').textContent = thread?.error ? '다시 시도' : (thread?.at === 0 && view.reader.next ? '답카드 보기' : '다음');
    window.dispatchEvent(new CustomEvent('ojjuda:glasses-view', {detail:view}));
  }
  function closeThread() {
    while (thread) { thread.controller.abort(); thread=thread.parent; }
  }
  function back() {
    if (!thread) return;
    thread.controller.abort();
    thread=thread.parent;
    render();
    byId(thread ? 'glass-full' : 'glass-first').focus({preventScroll:true});
  }
  function setCards(data, message = '', order = 'recent') {
    if (source !== order) { closeThread(); index = 0; }
    source = order;
    const old = rows[index]?.id;
    const keepPosition = !!thread || index > 0;
    rows = (Array.isArray(data) ? data : []).filter(row =>
      row && typeof row.body === 'string' && row.body.trim() && !row.tags?.includes('19금') &&
      (!row.kind || row.kind === 'memo')
    ).map(row => ({id:row.id, body:row.body, distance:order === 'recent' ? '' : dist(row.distance_band)}));
    index = keepPosition ? Math.max(0,rows.findIndex(row=>row.id===old)) : 0;
    if (!old || rows[index]?.id !== old) closeThread();
    status.textContent = message;
    byId('glass-retry').hidden = true;
    render();
  }
  async function publicReplies(t) {
    const api = db.schema('ojjuda_note');
    const signal = t.controller.signal;
    if (!t.next) {
      const parent = await api.rpc('get_card', {p_id:t.id}).abortSignal(signal);
      if (parent.error) throw parent.error;
      if (!parent.data || parent.data.kind !== (t.parent ? 'comment' : 'memo') || parent.data.tags?.includes('19금')) return null;
    }
    const snapshot = t.snapshot || new Date().toISOString();
    let query = api.from('public_cards').select('id,body,created_at,reply_count', {count:t.next ? undefined : 'exact'})
      .eq('parent_id',t.id).eq('kind','comment').not('tags','cs','{19금}').lte('created_at',snapshot);
    if (t.next) {
      const {created_at,id} = t.next;
      query = query.or('created_at.lt.'+created_at+',and(created_at.eq.'+created_at+',id.lt.'+id+')');
    }
    const {data,count,error} = await query.order('created_at',{ascending:false}).order('id',{ascending:false})
      .limit(21).abortSignal(signal);
    if (error) throw error;
    const items = data.slice(0,20);
    return {items, snapshot, total:count ?? t.total, next:data.length>20 ? items.at(-1) : null};
  }
  async function readReplies(t, advance=false) {
    if (t.busy) return;
    t.busy = true; t.error = false; render();
    try {
      let result;
      if (sample) {
        const items = t.id==='sample-0' ? [
          {id:'sample-r1',body:'저도 이 길을 좋아해요.',distance_band:'근처',has_replies:true},
          {id:'sample-r2',body:'다음엔 저도 걸어볼게요.',distance_band:'3km'}] : t.id==='sample-r1' ?
          [{id:'sample-r1-1',body:'은행나무 옆 벤치도 좋아요.',distance_band:'2km'}] : [];
        result = {items,total:items.length,next:null};
      } else if (t.public) {
        result = await publicReplies(t);
      } else {
        const {data,error} = await db.schema('ojjuda_note').rpc('glasses_replies',{
          p_parent:t.id,p_lat:t.fix.latitude,p_lon:t.fix.longitude,p_after:t.next,p_snapshot:t.snapshot
        }).abortSignal(t.controller.signal);
        if (error) throw error;
        result = data;
      }
      if (thread !== t || owner !== t.owner) return;
      if (!result) {
        if (t.parent) {
          const parent=t.parent;
          parent.items.splice(parent.at-1,1);
          parent.at=Math.min(parent.at,parent.items.length);
          parent.total=Math.max(parent.items.length,parent.total-1);
          back();
        } else {
          rows.splice(index,1); index=Math.max(0,Math.min(index,rows.length-1)); closeThread();
        }
        status.textContent='이제 볼 수 없는 카드예요.'; return;
      }
      const seen = new Set(t.items.map(row=>row.id));
      for (const row of result.items) if (row.body && !seen.has(row.id)) {
        t.items.push({id:row.id,body:row.body,distance:t.public ? '' : dist(row.distance_band),
          hasReplies:row.has_replies===true || row.reply_count>0}); seen.add(row.id);
      }
      t.total = result.next ? Math.max(t.items.length,result.total) : t.items.length;
      t.next = result.next; t.snapshot = result.snapshot;
      if (t.parent && t.total===0) t.card.hasReplies=false;
      if (advance && t.at<t.items.length) ++t.at;
    } catch { if (thread===t) t.error=true; }
    finally { t.busy=false; if (thread===t || !thread) render(); }
  }
  function move(delta) {
    if (paused) return;
    if (thread) {
      const t=thread;
      if (delta<0 && t.parent && t.at<=1) { back(); return; }
      if (delta<0) t.at=Math.max(0,t.at-1);
      else if (t.at<t.items.length) ++t.at;
      else if (t.next || t.error) { void readReplies(t,true); return; }
    } else index=Math.max(0,Math.min(rows.length-1,index+Math.sign(delta)));
    render();
  }
  function select(offset = 0) {
    if (paused) { togglePower(); return; }
    const parent=thread;
    const card=parent ? parent.items[parent.at-1] : rows[index+offset];
    if (parent && !card?.hasReplies) { back(); return; }
    if (!card) return;
    if (!parent) index+=offset;
    thread={id:card.id,card,parent,depth:(parent?.depth || 0)+1,owner,fix:parent?.fix ?? tracking?.fix,
      public:parent?.public ?? (!sample && (!owner || source!=='nearby')),controller:new AbortController(),items:[],
      at:0,total:null,next:null,snapshot:null,busy:false,error:false};
    void readReplies(thread,!!parent);
    byId('glass-full').focus({preventScroll:true});
  }
  function setBattery(level, isCharging = false) {
    battery = Number.isFinite(level) && level >= 0 && level <= 100 ? Math.round(level) : null;
    charging = isCharging === true;
    render();
  }
  async function loadCards(position, expected, note = '') {
    if (!db || tracking !== expected || sample || paused || document.hidden) return;
    feedRequest?.abort();
    const request = new AbortController();
    feedRequest = request;
    const run = ++feedRun;
    const order = position ? 'nearby' : 'recent';
    const current = () => run===feedRun && expected===tracking && !request.signal.aborted;
    try {
      const cards=[], snapshot=new Date().toISOString();
      for (let offset=0; offset<=5000 && cards.length<30; offset+=30) {
        const {data,error}=await db.schema('ojjuda_note').rpc('list_cards',{
          p_sort:position ? 'nearby' : 'recent', p_lat:position?.latitude ?? null, p_lon:position?.longitude ?? null,
          p_radius_m:30000, p_limit:30, p_cursor:{offset,snapshot}
        }).abortSignal(request.signal);
        if (!current()) return;
        if (error) throw error;
        cards.push(...(data || []).filter(row=>row.kind==='memo'));
        if (!data || data.length<30) break;
      }
      if (position && !cards.length) {
        return loadCards(null,expected,'30km 이내 카드 없음');
      }
      const label = order==='nearby' ? [expected?.city,'가까운 순'].filter(Boolean).join(' · ') : '공개 카드 · 최신순';
      setCards(cards.slice(0,30),[note,label].filter(Boolean).join(' · '),order);
      if (!rows.length) status.textContent = '아직 공개 카드가 없어요.';
    } catch {
      if (!current()) return;
      if (position) return loadCards(null,expected,'가까운 카드 조회 지연');
      status.textContent = '카드를 불러오지 못했어요. 다시 시도해 주세요.';
      byId('glass-retry').hidden = false;
    } finally {
      if (feedRequest===request) feedRequest=null;
    }
  }
  function stopTracking() {
    const old = tracking;
    tracking = null; ++feedRun;
    feedRequest?.abort(); feedRequest=null;
    old?.controller.abort();
    clearTimeout(old?.timer);
    weather = null;
    weatherHint = autoPaused ? '날씨 · 위치 꺼짐' : '날씨 · 현재 위치';
    locate.textContent = '현재 위치 확인'; locate.disabled = false;
    render();
  }
  async function loadWeather(fix, active) {
    const grid = active.native && fix.accuracy == null ? service.weatherGrid(fix) : service.weatherCell(fix);
    if (!grid) {
      active.weatherRequest?.abort(); active.weatherRequest=null; active.grid=null; weather=null;
      weatherHint=Number.isFinite(fix.accuracy) && fix.accuracy<=5000 ? '국내 관측 지역 밖' : '날씨 · 위치 확인 중';
      return;
    }
    const key = grid.nx + ',' + grid.ny;
    const now = Date.now();
    if (active.grid === key && (active.weatherRequest || now<active.weatherRetry)) return;
    active.weatherRequest?.abort();
    const request = new AbortController();
    const abort = () => request.abort();
    active.controller.signal.addEventListener('abort',abort,{once:true});
    const timer = setTimeout(abort,12000);
    // Entering a new 격자 is not a reason to blank the screen: the last observation
    // stays until the new one answers, and only a stale one is dropped.
    if (!(weather && weather.expiresAt > now)) weather = null;
    active.grid=key; active.weatherRequest=request; active.weatherRetry=now+60000;
    weatherHint='날씨 확인 중';
    const current=()=>tracking===active && active.weatherRequest===request;
    try {
      if (active.owner) await service.authorizePosition(db,active.owner,{parkGlasses:true,weather:true,signal:request.signal});
      if (!current()) return;
      if (request.signal.aborted) throw Error('weather_timeout');
      const endpoint=new URL('/functions/v1/theme-weather',config.supabaseUrl);
      endpoint.search=new URLSearchParams(installed ? {cell:key} : {nx:grid.nx,ny:grid.ny});
      const response=await fetch(endpoint,{headers:{apikey:config.supabaseKey},signal:request.signal});
      if (!response.ok) throw Error('weather');
      const data=await response.json();
      if (!current()) return;
      if (data.source!=='kma' || !(data.expiresAt>Date.now()) || (!Number.isFinite(data.temperature)&&!data.label)) throw Error('weather');
      weather={text:[Number.isFinite(data.temperature) ? data.temperature+'°C' : '',data.label].filter(Boolean).join(' · '),expiresAt:data.expiresAt};
      active.weatherRetry=data.expiresAt; weatherHint='날씨 갱신 중';
    } catch(error) {
      if (!current()) return;
      if (error?.code==='disabled') { weatherHint='날씨 · 위치 사용 제한'; return; }
      // A tunnel's dropped network or a slow KMA answer used to cost a full minute
      // before the same 격자 was asked again. Ask again from the next fix.
      active.weatherRetry=Date.now()+5000;
      weatherHint='기상청 응답 대기';
    } finally {
      clearTimeout(timer); active.controller.signal.removeEventListener('abort',abort);
      if (current()) {active.weatherRequest=null; render();}
    }
  }
  function acceptFix(value, active) {
    if (tracking !== active || !active || document.hidden) return;
    const {latitude, longitude, accuracy, speed:meters} = value || {};
    const at = value?.capturedAt ?? value?.timestamp ?? Date.now();
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude)>90 ||
        Math.abs(longitude)>180 || !Number.isFinite(at) || Date.now()-at > 30000 || at > Date.now()+2000) return;
    if (active.lastFix && at < active.lastFix) return;
    active.lastFix = at; active.hadFix = true;
    const city = accuracy == null || (Number.isFinite(accuracy) && accuracy >= 0 && accuracy <= 5000) ? cityAt(latitude,longitude) : '';
    if(city!==active.city){active.city=city;active.district='';active.nextFeed=0;}
    // Guests use the public feed's distance bands. Keep the precise fix on the phone.
    active.fix = active.owner ? {latitude,longitude} :
      {latitude:Math.round(latitude*1000)/1000, longitude:Math.round(longitude*1000)/1000};
    // A coarse fix (a fallback request, or a cell-tower sized circle) still finds the
    // city, the weather and the nearest cards, but it must never become a speed
    // reading: the jump between two towers shows up as a hundred km/h. The meter's
    // own usable limit is 50m, so anything coarser is kept out of it.
    const measurable = value?.fallback !== true &&
      (accuracy == null || (Number.isFinite(accuracy) && accuracy <= 50));
    if (measurable) active.meter.update({latitude,longitude,accuracy,speed:meters,timestamp:at}, Date.now());
    if (weatherHint === weakSignal) weatherHint = '날씨 · 현재 위치';
    // A fix in the same 시·군 used to keep the first card list for a whole minute,
    // so the kilometre beside a card stayed at the old place. Moving about 500m
    // re-reads the list at once; standing still still waits the minute, and the
    // ten-second floor keeps a fast walk from turning into a request every fix.
    const now = Date.now();
    if (now >= active.nextFeed || (active.feedFix && now-active.lastFeedAt >= 10000 &&
        metersBetween(active.feedFix, active.fix) >= 500)) {
      active.nextFeed = now+60000;
      active.lastFeedAt = now;
      active.feedFix = {...active.fix};
      void loadCards(active.fix, active);
    }
    void loadWeather({latitude,longitude,accuracy,capturedAt:at}, active);
    if (city) void districtAt(latitude,longitude).then(name => {
      if (tracking !== active || !name || active.district === name) return;
      active.district = name;
      render();
    }, () => {});
    render();
  }
  let locationFailed = false;
  function withTimeout(promise, ms) {
    let timer;
    const limit = new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(Error('위치 확인 시간이 초과됐어요.'),{code:'timeout'})), ms);
    });
    return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
  }
  async function nativeFix() {
    if (typeof window.OjjudaEvenG2?.readPhonePosition !== 'function')
      throw Object.assign(Error('안경 연결을 확인한 뒤 다시 시도해 주세요.'),{code:'unsupported'});
    try {
      return await withTimeout(window.OjjudaEvenG2.readPhonePosition(), 20000);
    } catch (error) {
      // The glasses bridge reports transient radio losses without a code.
      throw Object.assign(Error(error?.message || '위치 신호를 받지 못했어요.'), {code:error?.code || 'unavailable'});
    }
  }
  async function beginLocation(manual=false) {
    if (paused || document.hidden || sample || tracking || !db || owner === undefined || !service) return;
    // Member web reads recheck account permissions with the server on every fix.
    const interval = owner && !installed ? 10000 : 2000;
    const active = {owner, native:installed, controller:new AbortController(), nextFeed:0, hadFix:false,
      meter:createSpeedMeter(interval === 10000 ? 15000 : 8000)};
    tracking=active; locationFailed=false;
    locate.textContent='위치 끄기'; weatherHint='현재 위치 확인 중'; render();
    if (!rows.length || source!=='recent') void loadCards(null,active,'위치 확인 중');
    const signal=active.controller.signal;
    let retries = 0;
    async function read() {
      let fix;
      const automatic=!manual || !!active.fix;
      if (installed) fix=await nativeFix();
      else if (active.owner) fix=await service.readPosition({db,accountId:active.owner,park:true,parkGlasses:true,fresh:true,cache:false,signal,automatic});
      else fix=await service.readGuestPosition({fresh:true,signal,automatic});
      if (tracking!==active || signal.aborted) return;
      const at=fix?.capturedAt ?? fix?.timestamp ?? Date.now();
      if (!Number.isFinite(fix?.latitude) || !Number.isFinite(fix?.longitude) ||
          Math.abs(fix.latitude)>90 || Math.abs(fix.longitude)>180 || !Number.isFinite(at) ||
          Date.now()-at>30000 || at>Date.now()+2000 || (fix.accuracy!=null && (!Number.isFinite(fix.accuracy) || fix.accuracy<0 || fix.accuracy>5000)))
        throw Object.assign(Error('현재 위치를 확인하지 못했어요.'),{code:'unavailable'});
      acceptFix(fix,active);
      retries = 0;
      if (tracking===active) active.timer=setTimeout(()=>read().catch(fail),interval);
    }
    try {
      if (owner) {
        if (!service.parkLocations) throw Error('안경 위치 기능을 불러오지 못했어요. 새로고침해 주세요.');
        await service.authorizePosition(db,active.owner,{park:true,parkGlasses:true,signal});
        const choice=await service.preference(db,active.owner,{refresh:true,signal});
        if (tracking!==active || signal.aborted) return;
        if (!choice.enabled) {
          if (!manual) { setGlassesPaused(true); resetFeed('안경 위치 꺼짐'); return; }
          await service.setPreference(db,active.owner,true,choice.version);
        }
      }
      if (tracking!==active) return;
      await read();
    } catch(error) { fail(error); }
    function fail(error) {
      if (tracking!==active || signal.aborted) return;
      if (isTransient(error) && !paused && !document.hidden && !autoPaused) {
        // Keep tracking and the cards already on screen, then probe again with a
        // rising delay. Permission, switch and account errors still stop below.
        locationFailed=false;
        clearTimeout(active.timer);
        active.weatherRequest?.abort(); active.weatherRequest=null; active.grid=null;
        weather=null; weatherHint=weakSignal; status.textContent=weakSignal;
        active.nextFeed=0;
        render();
        // Coming out of a tunnel should be noticed within seconds; a cold start can
        // wait a little longer before the first fix arrives.
        const base=active.hadFix ? 3000 : 6000;
        const wait=Math.min(12000, base * 2 ** Math.min(retries++, 2));
        active.timer=setTimeout(()=>read().catch(fail), wait);
        return;
      }
      locationFailed=true;
      resetFeed(error?.code==='prompt' ? '' : error?.message || '위치 권한을 확인해 주세요.');
      weatherHint='날씨 · 위치 확인 필요'; render();
    }
  }

  function resetFeed(note = '') {
    sample=false; stopTracking();
    setCards([],note || '공개 카드 불러오는 중');
    if (!document.hidden) void loadCards(null,tracking,note);
  }
  function autoLocate() {
    if (!autoPaused && !locationFailed) void beginLocation();
  }
  function permissionChanged() {
    if (permission?.state==='granted') { locationFailed=false; autoLocate(); }
    else if (tracking && !installed) {
      locationFailed=true; resetFeed('휴대폰 설정에서 위치를 허용해 주세요.');
      weatherHint='날씨 · 위치 확인 필요'; render();
    }
  }
  if (!installed && navigator.permissions?.query) {
    navigator.permissions.query({name:'geolocation'}).then(result=>{
      permission=result; permission.addEventListener('change',permissionChanged);
    }).catch(()=>{});
  }
  function togglePower() {
    paused=!paused;
    if (paused) {
      stopTracking(); closeThread();
      if (!sample) setCards([]);
    } else if (!sample) {
      autoLocate();
      if (!tracking) void loadCards(null,tracking);
    }
    render();
  }
  byId('glass-power').onclick = togglePower;
  byId('glass-sample').onclick = () => {
    if (sample) { resetFeed(); autoLocate(); return; }
    stopTracking(); sample=true;
    setCards(samples.map((body,i)=>({body,id:'sample-'+i,distance_band:['근처','2km','4km'][i]})), '예시 카드 · 가까운 순','sample');
  };
  buttons.forEach((button,n) => {button.onclick=()=>select(n);});
  byId('glass-full').onclick = () => select();
  byId('glass-children').onclick = () => select();
  byId('glass-back').onclick = back;
  byId('glass-prev').onclick = () => move(-1);
  byId('glass-next').onclick = () => move(1);
  locate.onclick = () => {
    if (owner === undefined || paused || sample) return;
    if (tracking) {
      const account=owner, choice=service.current?.(account);
      setGlassesPaused(true); resetFeed('위치 꺼짐');
      if (account && !installed && service.setPreference)
        void service.setPreference(db,account,false,choice?.version??null).catch(()=>{
          if (owner===account && autoPaused) status.textContent='이 기기에서 껐어요. 계정 설정은 연결 후 다시 확인해 주세요.';
        });
      return;
    }
    setGlassesPaused(false); locationFailed=false; return beginLocation(true);
  };
  if (!installed) window.addEventListener('storage',event=>{
    if (owner === undefined || event.key !== choiceKey()) return;
    choices.delete(event.key);
    autoPaused = event.newValue !== 'on';
    if (autoPaused && tracking) resetFeed('위치 꺼짐');
    else if (!autoPaused) autoLocate();
  });
  byId('glass-retry').onclick = () => { void loadCards(tracking?.fix,tracking); };
  byId('glass-view').addEventListener('keydown', event => {
    if (['ArrowLeft','ArrowRight'].includes(event.key)) { event.preventDefault(); move(event.key === 'ArrowLeft' ? -1 : 1); }
    else if (event.key === 'Escape' && thread) back();
  });
  window.OJJUDA_GLASS_PREVIEW = Object.freeze({setBattery,setCards,move,select,getView:model,
    setLocation: fix => acceptFix(fix,tracking)});
  let lastTick = '';
  const timer = setInterval(() => {
    const v = model();
    const next = [v.clockText,v.speed,v.weather].join('|');
    if (next !== lastTick) { lastTick = next; render(); }
  }, 1000);
  let subscription;
  async function initFeed() {
    try {
      db = await window.OjjudaGetClient();
      subscription = db.auth.onAuthStateChange((_event,session) => {
        const id = session?.user && !session.user.is_anonymous ? session.user.id : null;
        if (owner === id) return;
        const signedOut = !!owner && !id;
        owner = id; autoPaused=signedOut || glassesPaused();
        locationFailed=false; sample=false; stopTracking(); closeThread();
        setCards([], '공개 카드 불러오는 중');
        // Wait until Supabase releases its auth lock.
        setTimeout(() => {
          if (owner !== id) return;
          autoLocate();
          if (!sample && !tracking) void loadCards(null,tracking);
        }, 0);
      }).data.subscription;
    } catch { status.textContent = '오쭈다 마음에 연결하지 못했어요.'; }
  }
  let connecting = false;
  async function connectG2() {
    if (hardware || connecting) return;
    connecting = true;
    const message = byId('g2-status');
    const retry = byId('g2-reconnect');
    retry.hidden = true;
    message.textContent = 'G2 연결을 기다리는 중…';
    let stage = 'SDK';
    try {
      const sdk = await import('/park/even-g2.bundle.mjs?v=20261208-district1');
      if (typeof sdk?.attachEvenG2 !== 'function') throw Error('SDK');
      stage = 'BRIDGE';
      hardware = await sdk.attachEvenG2(window.OJJUDA_GLASS_PREVIEW);
      byId('g2-setup').hidden = true;
      message.textContent = 'G2 화면을 열었어요.';
    } catch (error) {
      const code = /^(?:DEVICE|DISPLAY(?:-[0-9]+)?)$/.test(error?.message) ? error.message : stage;
      const reason = code === 'SDK' ? '안경 화면을 준비하지 못했어요. 잠시 뒤 아래 버튼을 눌러 다시 연결해 주세요.' :
        code === 'BRIDGE' ? 'Even 앱과 연결되지 않았어요. Even 앱을 열고 아래 버튼을 눌러 다시 연결해 주세요.' :
        code === 'DEVICE' ? 'Even 앱에서 G2를 연결한 뒤 아래 버튼을 눌러 주세요.' :
        '안경 연결 상태를 확인한 뒤 아래 버튼을 눌러 다시 연결해 주세요.';
      // The local packaging preview (file://) keeps the connection stage for the packaging check;
      // the service pages show the Korean sentence alone.
      const packaged = location.protocol === 'file:';
      message.textContent = reason + (packaged ? ` (${code})` : '');
      if (message.dataset) message.dataset.code = code;
      console.warn('Even G2 연결 단계:', code, error);
      retry.hidden = false;
    } finally { connecting = false; }
  }
  byId('g2-reconnect').onclick = connectG2;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {

      if (!sample) { stopTracking(); closeThread(); setCards([]); }
    } else if (!sample) {
      autoLocate();
      if (!tracking) void loadCards(null,tracking);
    }
  });
  window.addEventListener('pagehide', event => {
    closeThread();
    stopTracking();
    if (!event.persisted) { clearInterval(timer); permission?.removeEventListener('change',permissionChanged); subscription?.unsubscribe(); hardware?.dispose(); }
  });
  render(); void initFeed();
  const params=new URL(location.href).searchParams;
  if (params.get('g2') === '1' || document.documentElement?.dataset?.evenApp) void connectG2();
  else if (params.get('developer') === '1') byId('g2-setup').hidden = false;
})();
