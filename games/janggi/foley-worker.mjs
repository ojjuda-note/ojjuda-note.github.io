import {battleTrack} from './impacts.mjs?v=20270102-sfx3';

// The buffers are original per-scene Foley. Transfer ownership once and let
// the caller release this worker immediately, including on a skipped clip.
self.onmessage=({data:{film,material}})=>{
 const samples=battleTrack(film,material,24000,'body');
 self.postMessage(samples,[samples.buffer]);
};
