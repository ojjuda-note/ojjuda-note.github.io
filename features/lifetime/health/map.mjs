import {pace} from './daily-report.mjs?v=20261224-care1';
const colors={walk:'#2365e6',run:'#008269',fast:'#ad4a00',still:'#687386'};
import * as L from './leaflet/leaflet.mjs';
import {bounds,summarize} from './route.mjs';

export function createMap(el,points,{demo=false,roads=false,fail=()=>{}}={}){
 const map=L.map(el,{attributionControl:false,zoomControl:false,minZoom:demo&&!roads?13:2,maxZoom:19,scrollWheelZoom:false,zoomAnimation:false,zoomSnap:.25,fadeAnimation:false,keyboard:true});
 if(demo&&!roads){
  map.setMaxBounds(L.latLngBounds(bounds).pad(.3));
  L.imageOverlay('/features/lifetime/health/route-example.svg',bounds,{interactive:false}).addTo(map);
 }
 if(roads){
  const service=document.querySelector('meta[name="road-tiles"]').content;
  const attrs=L.control.attribution({prefix:false,position:'bottomright'}).addTo(map);
  attrs.addAttribution('© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer noopener">OpenStreetMap</a> contributors');
  const tiles=L.tileLayer(service,{maxZoom:19,keepBuffer:0,updateWhenIdle:true,detectRetina:false});
  let loaded=0;
  tiles.on('tileload',()=>{loaded++});
  tiles.on('load',()=>{if(!loaded)fail()});
  tiles.addTo(map);
 }
 L.control.zoom({position:'topleft',zoomInTitle:'확대',zoomOutTitle:'축소'}).addTo(map);
 if(!demo||roads)L.control.scale({imperial:false,maxWidth:85,position:'bottomleft'}).addTo(map);
 const lines=L.layerGroup().addTo(map);
 const pos=p=>[p.lat,p.lng];
 let changing=false,moved=false;
 map.on('dragstart zoomstart',()=>{if(!changing)moved=true});
 function fit(){
  changing=true;moved=false;
  if(points.length===1)map.setView(pos(points[0]),16,{animate:false});
  else map.fitBounds(L.latLngBounds(points.map(pos)),{paddingTopLeft:[47,54],paddingBottomRight:[37,43],maxZoom:17,animate:false});
  changing=false;
 }
 function dot(p,color,radius){
  return L.circleMarker(pos(p),{radius,stroke:true,color:'white',weight:3,fillColor:color,fillOpacity:1,interactive:false}).addTo(lines);
 }
 let painted=null,paintedCount=-1,wasPlaying=false;
 function update(next,playing=false){
  // Step and calendar messages can arrive with the very same GPS track.
  // The bridge appends to its array, or replaces it on a revision reset.
  if(next===painted&&next.length===paintedCount&&playing===wasPlaying)return;
  wasPlaying=playing;painted=next;paintedCount=next.length;
  points=next;lines.clearLayers();
  if(!points.length)return;
  const {sections,first,last}=summarize(points);
  for(const segment of sections){
   const coords=segment.map(pos);
   if(coords.length===1){dot(segment[0],'#2365e6',5);continue}
   L.polyline(coords,{color:'#fff',opacity:.94,weight:9,interactive:false}).addTo(lines);
   let last='',run=[];
   const draw=()=>{if(run.length>1)L.polyline(run,{color:colors[last],opacity:1,weight:5,interactive:false}).addTo(lines)};
   for(let i=1;i<segment.length;i++){
    const mode=pace(segment[i-1],segment[i]);
    if(mode!==last){draw();run=[coords[i-1]];last=mode}
    run.push(coords[i]);
   }
   draw();
  }
  if(!moved&&!playing)fit();
  const label=(p,c,t,direction='top')=>dot(p,c,8).bindTooltip(t,{permanent:true,direction,offset:[0,direction==='top'?-10:10],className:'stopMarker'});
  const together=points.length===1||map.latLngToLayerPoint(pos(first)).distanceTo(map.latLngToLayerPoint(pos(last)))<40;
  if(!together)label(first,'#098661','출발');
  if(together&&points.length>1)dot(first,'#098661',11);
  if(playing){dot(last,'#ec4b33',9);return}
  label(last,points.length>1?'#ec4b33':'#098661',points.length===1?'출발':together?'출발 · 도착':'도착');
 }
 update(points);
 const observer=new ResizeObserver(()=>{if(!el.isConnected)return;map.invalidateSize({pan:false});if(!moved)fit()});
 observer.observe(el);
 return {update,fit,destroy(){observer.disconnect();map.remove()}};
}
