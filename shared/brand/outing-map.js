/* The three outing directories share one street map, national extent and mobile controls. */
(() => {
  'use strict';
  const provinceURL = '/games/festival-schedule/assets/korea-provinces.json';
  const osmCredit = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';
  const boundaryCredit = '<a href="https://github.com/southkorea/southkorea-maps" target="_blank" rel="noopener noreferrer">통계청 2018 · 경계도</a>';
  let provinceRequest;
  function provinces() {
    if (!provinceRequest) provinceRequest = fetch(provinceURL, {credentials:'omit'}).then(async response => {
      if (!response.ok) throw Error('boundary HTTP ' + response.status);
      const geo = await response.json();
      if (geo.type !== 'FeatureCollection' || !Array.isArray(geo.features) || !geo.features.length) throw Error('invalid boundaries');
      return geo;
    }).catch(error => { provinceRequest = null; throw error; });
    return provinceRequest;
  }
  function fitNational(map) {
    // Includes Jeju, the western islands, Ulleungdo and Dokdo in the same projection as the street tiles.
    map.fitBounds([[33.04,124.52],[38.68,131.94]], {padding:[12,16],animate:false});
  }
  function fitResults(map,points) {
    if (!points.length) return false;
    if (points.length === 1) map.setView(points[0],15,{animate:false});
    else map.fitBounds(points,{padding:[28,28],maxZoom:15,animate:false});
    return true;
  }
  function create(L, canvas) {
    const map = L.map(canvas, {zoomControl:false, attributionControl:true, scrollWheelZoom:false, minZoom:5, maxZoom:19,
      zoomSnap:.25, zoomDelta:1});
    L.control?.zoom({position:'topright',zoomInTitle:'지도 확대',zoomOutTitle:'지도 축소'}).addTo(map);
    map.attributionControl?.setPrefix(false);
    fitNational(map);
    return map;
  }
  function streetLayer(L) {
    return L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom:19, noWrap:true, keepBuffer:1, updateWhenIdle:true, updateWhenZooming:false,
      referrerPolicy:'strict-origin-when-cross-origin', attribution:osmCredit
    });
  }
  const symbols = {
    expand:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
    close:'<path d="M5 5l14 14M19 5 5 19"/>',
    locate:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
    national:'<path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4"/><circle cx="12" cy="12" r="3"/>'
  };
  function icon(name) { return '<svg viewBox="0 0 24 24" aria-hidden="true">'+symbols[name]+'</svg>'; }
  function controls({canvas, getMap, locate, onExpand, retry}) {
    const panel = canvas.closest('#map-panel'), frame = document.createElement('div');
    frame.className = 'outing-map-viewport';
    canvas.before(frame); frame.append(canvas); canvas.dataset.outingCanvas = '';
    const bar = document.createElement('div');
    bar.className = 'outing-map-tools';
    bar.innerHTML = '<button id="map-expand" type="button" aria-label="지도 크게 보기" title="지도 크게 보기" aria-pressed="false">'+icon('expand')+'</button>'+
      '<div class="outing-map-actions"><button id="map-locate-direct" type="button" aria-label="내 위치로 이동" title="내 위치로 이동">'+icon('locate')+'</button>'+
      '<button id="map-fit" type="button" aria-label="전국 지도 보기" title="전국 지도 보기">'+icon('national')+'<span>전국</span></button></div>'+
      '<div class="outing-map-status" id="map-message" role="status" hidden><span id="map-message-text"></span><button id="retry-map" type="button">다시 불러오기</button></div>';
    frame.append(bar);
    const expand = bar.querySelector('#map-expand'), status = bar.querySelector('#map-message');
    const retryButton = bar.querySelector('#retry-map');
    function toggle(expanded) {
      const map=getMap();
      const previousCenter=map?.getCenter?.(), previousZoom=map?.getZoom?.();
      panel.classList.toggle('is-expanded',expanded); document.body.classList.toggle('map-is-expanded',expanded);
      expand.setAttribute('aria-pressed',String(expanded));
      const label = expanded ? '지도 작게 보기' : '지도 크게 보기';
      expand.setAttribute('aria-label',label); expand.title = label;
      expand.innerHTML = icon(expanded?'close':'expand');
      if (onExpand) onExpand(expanded);
      requestAnimationFrame(() => {
        map?.invalidateSize({pan:true,animate:false});
        if (previousCenter && Number.isFinite(previousZoom)) map.setView(previousCenter,previousZoom,{animate:false});
      });
    }
    expand.addEventListener('click',() => toggle(!panel.classList.contains('is-expanded')));
    document.addEventListener('keydown',event => {
      if (event.key === 'Escape' && panel.classList.contains('is-expanded') && !document.querySelector('dialog[open]')) {
        event.preventDefault(); toggle(false); expand.focus({preventScroll:true});
      }
    });
    bar.querySelector('#map-fit').addEventListener('click',() => { const map = getMap(); if (map) fitNational(map); });
    bar.querySelector('#map-locate-direct').addEventListener('click',locate);
    retryButton.addEventListener('click',() => { status.hidden=true; retry(); });
    return {
      message(text,canRetry=true) {
        bar.querySelector('#map-message-text').textContent=text; status.hidden=!text; retryButton.hidden=!canRetry;
      }
    };
  }

  function background(L, map, message) {
    const tiles=streetLayer(L), active=new Set(), failed=new Set();
    let timer, drawn=false, pending=false, enabled=false;
    const fallback=async()=> {
      if (!enabled || drawn || pending || !L.geoJSON || !map.createPane) return;
      pending=true;
      try {
        const geo=await provinces();
        if (!enabled || drawn) return;
        const pane=map.getPane('outingLand') || map.createPane('outingLand');
        pane.style.zIndex='175'; pane.style.pointerEvents='none';
        L.geoJSON(geo,{pane:'outingLand',interactive:false,attribution:boundaryCredit,
          style:{color:'#9cab9e',weight:1,fillColor:'#e6e9df',fillOpacity:1}}).addTo(map);
        // Labels belong to the fallback, underneath successful street tiles and every result pin.
        const labels=map.getPane('outingLandLabels') || map.createPane('outingLandLabels');
        labels.style.zIndex='176'; labels.style.pointerEvents='none';
        for (const [name,lat,lng] of [
          ['서울',37.57,126.98],['강릉',37.75,128.90],['대전',36.35,127.38],['광주',35.16,126.85],
          ['부산',35.18,129.08],['제주',33.50,126.53],['울릉도',37.49,130.90]
        ]) {
          L.tooltip({pane:'outingLandLabels',className:'outing-land-label',permanent:true,direction:'center',opacity:1,interactive:false})
            .setLatLng([lat,lng]).setContent(name).addTo(map);
        }
        drawn=true;
      } catch { /* The status and retry remain usable when both backgrounds fail. */ }
      finally { pending=false; }
    };
    function stalled() {
      clearTimeout(timer);
      timer=setTimeout(()=>{ if(enabled){message('도로 지도 연결이 지연되고 있어요.');void fallback();} },18000);
    }
    function forget({tile}) { active.delete(tile);if(failed.delete(tile)&&!failed.size)message(''); }
    tiles.on({
      loading:stalled,
      tileloadstart({tile}) { active.add(tile); },
      tileload({tile}) { failed.delete(tile); },
      tileerror({tile}) { if(active.has(tile)){failed.add(tile);void fallback();} },
      tileabort:forget,tileunload:forget,
      load(){ clearTimeout(timer);message(failed.size?'일부 도로 지도를 불러오지 못했어요.':''); },
      remove(){ clearTimeout(timer);enabled=false;active.clear();failed.clear(); }
    });
    return {
      show(retry=false){
        if (enabled && !retry) return;
        // GridLayer.redraw() uses fractional view zoom directly in XYZ URLs.
        // Reattaching normalizes the tile zoom while preserving the camera.
        if (enabled) map.removeLayer(tiles);
        enabled=true;
        stalled();
        tiles.addTo(map);
      },
      hide(){
        if(!enabled)return;
        enabled=false;clearTimeout(timer);map.removeLayer(tiles);
      },
      stop(){clearTimeout(timer);}
    };
  }
  window.OjjudaOutingMap = Object.freeze({create,controls,background,streetLayer,fitNational,fitResults,provinces});
})();
