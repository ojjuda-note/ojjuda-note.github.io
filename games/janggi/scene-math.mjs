// Shared scalar animation helpers. This file must stay free of WebGL imports.
const {sin,min,max}=Math;
const smooth=t=>{t=min(1,max(0,t));return t*t*(3-2*t)};
const ramp=(t,a,b)=>smooth((t-a)/(b-a));
const mix=(a,b,t)=>a+(b-a)*t;
const rnd=i=>{const r=sin(180.33*i+42.58)*13918.233;return r-Math.floor(r)};
const sides=[-1,1];
export {smooth,ramp,mix,rnd,sides};
