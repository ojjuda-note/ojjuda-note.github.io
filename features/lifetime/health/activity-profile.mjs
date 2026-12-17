import {initial,M,E,tracked} from './data.mjs?v=20261216-active1';

// A one-way projection into an independent store. Future web journal updates
// and deletions are not synchronized into the app or vice versa.
export function activityProfile(source) {
 const x=initial();
 if(!source){x.useCycles=true;return x;}
 const records=Array.isArray(source.entries)?source.entries:[];
 const events=Array.isArray(source.events)?source.events:[];
 x.entries=records.filter(i=>i && Object.hasOwn(M,i.k));
 x.events=events.filter(i=>i && Object.hasOwn(E,i.k)).map(({id,k,d,tm,title,repeat,until,done})=>
  ({id,k,d,tm,title,repeat,until,done:Array.isArray(done)?done:[]}));
 for(const k of tracked)if(source.goals?.[k]>0&&source.goals[k]<=M[k].max)x.goals[k]=source.goals[k];
 if(Number.isInteger(source.cycle)&&source.cycle>=1&&source.cycle<=365)x.cycle=source.cycle;
 x.useCycles=source.useCycles===undefined?source.cycle===undefined:!!source.useCycles;
 x.favorites=Array.isArray(source.favorites)?source.favorites.filter(Number.isInteger):[];
 return x;
}
