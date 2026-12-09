import polygons from './glasses-city-data.mjs';

function inRing(x,y,ring) {
  let inside=false;
  for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2) {
    const ax=ring[i],ay=ring[i+1],bx=ring[j],by=ring[j+1];
    if((ay>y)!==(by>y) && x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;
  }
  return inside;
}

function findArea(areas,x,y) {
  for(const [,name,[west,south,east,north],rings] of areas) {
    if(x<west||x>east||y<south||y>north)continue;
    if(inRing(x,y,rings[0]) && !rings.slice(1).some(hole=>inRing(x,y,hole)))return name;
  }
  return '';
}

export function cityAt(latitude,longitude) {
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude))return '';
  const x=longitude*10000,y=latitude*10000;
  for(const [name,[west,south,east,north],rings] of polygons) {
    if(x<west||x>east||y<south||y>north)continue;
    if(inRing(x,y,rings[0]) && !rings.slice(1).some(hole=>inRing(x,y,hole)))return name;
  }
  return '';
}

// 읍·면·동 boundaries are too fine for the offline city file, so they arrive as
// small tiles of 0.2°. Only the tile under the current fix is downloaded, and
// each one is kept for the rest of the session.
const TILE_DEGREES = 0.2;
const TILE_URL = 'https://ojjuda.kr/park/adm-tiles/';
const TILE_LIMIT = 32;
const tiles = new Map();

export function tileKeyAt(latitude,longitude) {
  const scale = 1 / TILE_DEGREES;
  return Math.floor(latitude*scale) + '_' + Math.floor(longitude*scale);
}

async function readTile(key) {
  const response = await fetch(TILE_URL+key+'.json', {cache:'force-cache'});
  if(!response?.ok) return null;
  const data = await response.json().catch(() => null);
  return Array.isArray(data?.areas) ? data.areas : null;
}

// Serves the 구·읍·면·동 name under the city name. A missing tile, a dropped
// network or a response from somewhere else all resolve to '' so the glasses
// keep showing the city they already know.
export function districtAt(latitude,longitude) {
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude))return Promise.resolve('');
  const key = tileKeyAt(latitude,longitude);
  let tile = tiles.get(key);
  if(!tile) {
    tile = readTile(key).then(areas => {
      if(!areas) tiles.delete(key);
      return areas;
    }, () => {
      tiles.delete(key);
      return null;
    });
    if(tiles.size >= TILE_LIMIT) tiles.delete(tiles.keys().next().value);
    tiles.set(key,tile);
  }
  return tile.then(areas => areas ? findArea(areas,longitude*10000,latitude*10000) : '');
}
