// Choose an existing general health article appropriate for the current Korean hour.
export function dailyTipIndex(offset,hour){
 const available=hour>=18||hour<6?[0,4]:hour>=13?[1,3,4,5]:[1,2,3,5];
 const n=Math.trunc(Number(offset)||0);
 return available[((n%available.length)+available.length)%available.length];
}

export function dailyTipHeadline(index,hour,headline) {
 return index===4 && (hour>=18||hour<6) ? '잠들기 전에는 카페인 없는 음료로' : headline;
}
