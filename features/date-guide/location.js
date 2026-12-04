/* Location reads for nearby discovery: no persistence, map changes or network requests. */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.OjjudaDateLocation = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';
  const MAX_AGE_MS = 300000, PREPARED_AGE_MS = 120000, BRIDGE_WAIT_MS = 3000, REQUEST_LIMIT_MS = 60000;
  const messages = {
    denied:'위치 권한이 꺼져 있어요. 브라우저나 기기 설정에서 허용해 주세요.',
    unavailable:'현재 위치를 확인하지 못했어요. 기기의 위치 설정을 확인해 주세요.',
    timeout:'위치 확인 시간이 길어졌어요. 다시 시도하거나 지역을 선택해 주세요.',
    cancelled:'위치 확인을 취소했어요.',
    invalid:'받은 위치가 정확하지 않거나 오래됐어요. 다시 확인해 주세요.'
  };
  function error(code) { return Object.assign(new Error(messages[code]),{code}); }
  function validPosition(value, now = Date.now()) {
    try {
      if (!value || Array.isArray(value)) return null;
      const {lat,lng,accuracy,checkedAt} = value;
      if (![lat,lng,accuracy,checkedAt].every(number => typeof number === 'number' && Number.isFinite(number)) ||
          lat < -90 || lat > 90 || lng < -180 || lng > 180 || accuracy < 0 || now < checkedAt || now - checkedAt > MAX_AGE_MS) return null;
      return {lat,lng,accuracy,checkedAt};
    } catch (_) { return null; }
  }
  function isRecent(position) { return validPosition(position) !== null; }
  function readPosition({signal,surface = root,force = false,interactive = true} = {}) {
    return new Promise((resolve,reject) => {
      const later = surface?.setTimeout?.bind(surface) || setTimeout;
      const clear = surface?.clearTimeout?.bind(surface) || clearTimeout;
      const now = () => (surface?.Date || Date).now();
      let settled = false, stage = 'permission', permission = null, bridgeTimer = null, requestTimer = null;
      function finish(position, code) {
        if (settled) return;
        if (!code && permission?.state === 'denied') code = 'denied';
        settled = true;
        if (bridgeTimer !== null) clear(bridgeTimer);
        if (requestTimer !== null) clear(requestTimer);
        signal?.removeEventListener?.('abort',cancel);
        if (code) reject(error(code)); else resolve(position);
      }
      function cancel() { finish(null,'cancelled'); }
      if (signal?.aborted) { cancel(); return; }
      signal?.addEventListener?.('abort',cancel,{once:true});
      requestTimer = later(() => finish(null,'timeout'),REQUEST_LIMIT_MS);
      function requestDevice() {
        if (settled || stage === 'device') return;
        if (permission?.state === 'denied') { finish(null,'denied'); return; }
        stage = 'device';
        if (bridgeTimer !== null) { clear(bridgeTimer); bridgeTimer = null; }
        try {
          const geolocation = surface?.navigator?.geolocation;
          if (typeof geolocation?.getCurrentPosition !== 'function') { finish(null,'unavailable'); return; }
          geolocation.getCurrentPosition(value => {
            if (settled) return;
            let position = null;
            try {
              position = validPosition({lat:value?.coords?.latitude,lng:value?.coords?.longitude,
                accuracy:value?.coords?.accuracy,checkedAt:value?.timestamp},now());
            } catch (_) {}
            finish(position,position ? null : 'invalid');
          },failure => {
            finish(null,failure?.code === 1 ? 'denied' : failure?.code === 3 ? 'timeout' : 'unavailable');
          },{enableHighAccuracy:false,timeout:12000,maximumAge:force === true ? 0 : MAX_AGE_MS});
        } catch (failure) {
          finish(null,['NotAllowedError','SecurityError'].includes(failure?.name) ? 'denied' : 'unavailable');
        }
      }
      function requestPrepared() {
        if (settled) return;
        const shared = surface?.OjjudaOutingPosition;
        if (shared?.hasContext()) {
          shared.read({signal,interactive,force}).then(fix=>{
            if(settled)return;
            if(!fix){if(force||interactive||permission?.state==='granted')requestDevice();else finish(null,'prompt');return;}
            const point=validPosition({lat:fix.coords.latitude,lng:fix.coords.longitude,accuracy:fix.coords.accuracy,checkedAt:fix.timestamp},now());
            finish(point,point?null:'invalid');
          },failure=>{if(!settled)finish(null,failure?.code||'unavailable');});
          return;
        }
        if (!interactive && permission?.state !== 'granted') { finish(null,'prompt'); return; }
        if (force === true) { requestDevice(); return; }
        let bridge = null;
        try {
          const parent = surface?.parent, origin = surface?.location?.origin;
          if (parent && parent !== surface && origin && origin !== 'null' && parent.location.origin === origin &&
              typeof parent.OjjudaFestivalLocation?.readPreparedPosition === 'function') bridge = parent.OjjudaFestivalLocation;
        } catch (_) {}
        if (!bridge) { requestDevice(); return; }
        stage = 'prepared';
        bridgeTimer = later(requestDevice,BRIDGE_WAIT_MS);
        let prepared;
        try { prepared = bridge.readPreparedPosition(); }
        catch (_) { requestDevice(); return; }
        Promise.resolve(prepared).then(value => {
          if (settled || stage !== 'prepared') return;
          let position = null;
          try {
            position = validPosition({lat:value?.latitude,lng:value?.longitude,
              accuracy:value?.accuracy,checkedAt:value?.capturedAt},now());
          } catch (_) {}
          if (position && now() - position.checkedAt < PREPARED_AGE_MS && position.accuracy <= 2000) finish(position);
          else requestDevice();
        },() => { if (!settled && stage === 'prepared') requestDevice(); });
      }
      let query;
      try { query = surface?.navigator?.permissions?.query?.({name:'geolocation'}); }
      catch (_) {}
      Promise.resolve(query).then(status => {
        if (settled) return;
        permission = status;
        if (permission?.state === 'denied') finish(null,'denied'); else requestPrepared();
      },requestPrepared);
    });
  }
  return Object.freeze({MAX_AGE_MS,isRecent,readPosition});
});
