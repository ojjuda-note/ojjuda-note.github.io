/* Agit directory skyline. Weather comes only from the existing consent-aware service. */
(()=>{
 if(customElements.get('agit-sky'))return;
 class AgitSky extends HTMLElement {
  connectedCallback(){
   if(!this.shadowRoot){
    const root=this.attachShadow({mode:'open'});
    root.innerHTML=`<style>
    :host{display:block;width:100%;box-sizing:border-box;max-width:920px;margin:0 auto 14px}
    :host([directory]){padding:0 clamp(12px,4vw,20px);margin-bottom:16px}
    section{position:relative;overflow:hidden;isolation:isolate;border-radius:20px;background:#1d3452;color:white;
      padding:18px 20px;box-sizing:border-box;min-height:146px;display:flex;flex-direction:column;justify-content:center;
      font-family:inherit;text-shadow:0 1px 5px #08142688}
    canvas,section:after{position:absolute;inset:0;width:100%;height:100%;z-index:-2;pointer-events:none}
    section:after{content:"";z-index:-1;background:linear-gradient(90deg,#08172ebf,transparent 80%)}
    time{align-self:flex-start;font-size:clamp(38px,10vw,52px);font-weight:600;letter-spacing:-.04em;line-height:1.22;font-variant-numeric:tabular-nums}
    span{font-size:14px;font-weight:600;line-height:1.6}
    small{font-size:13px;line-height:1.6}
    .weather-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
    button,a{color:#fff5e5;background:#16263be6;border:1px solid #ffffff66;padding:8px 12px;min-height:40px;box-sizing:border-box;border-radius:14px;font:inherit;font-size:13px;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}
    [hidden]{display:none!important}
    @media(max-width:360px){section{padding:15px}}
    </style><section aria-label="시계와 날씨"><canvas aria-hidden="true"></canvas><span></span><time></time><small role="status"></small><div class="weather-actions" hidden><button type="button">날씨 다시 확인</button><a href="/world.html?tab=my">위치 설정</a></div></section>`;
    const retry=root.querySelector('button');
    retry.addEventListener('click',async()=>{
      retry.disabled=true;
      this.cityRetry=0;this.cityWeather=null;retry.textContent='확인 중…';
      try{await window.OjjudaWeather?.retry?.();}finally{retry.disabled=false;this.tick();}
    });
   }
   this.tick=()=>{
    clearTimeout(this.timer);
    if(document.hidden||!this.isConnected||!this.getClientRects().length)return;
    const now=new Date(),hour=now.getHours(),root=this.shadowRoot;
    const weather=window.OjjudaWeather?.getState?.();
    if(!this.cityPending && (!this.cityWeather || this.cityWeather.expiresAt < Date.now()) && Date.now()>(this.cityRetry||0)){
      this.cityPending=true;this.cityRetry=Date.now()+60000;
      import('/shared/location/regional-weather.mjs?v=20261224-evening1').then(m=>m.currentWeather(m.defaultCity)).then(row=>{
        this.cityWeather={kind:row.kind==='fog'?'cloudy':row.kind,temp:row.temp,label:row.label,expiresAt:row.at+600000};
      }).catch(()=>{}).finally(()=>{this.cityPending=false;this.tick();});
    }
    const valid=weather?.expiresAt>now.getTime(),city=this.cityWeather?.expiresAt>now.getTime()?this.cityWeather:null,kind=valid?weather.kind:city?.kind||null;
    const phase=hour<5||hour>=20?'night':hour<8?'dawn':hour<17?'day':'dusk';
    root.querySelector('span').textContent=now.toLocaleDateString('ko-KR',{month:'long',day:'numeric',weekday:'long'});
    root.querySelector('time').textContent=[hour,now.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':');
    const status=window.OjjudaWeather?.getStatus?.();
    const cityLabel=city?'대전 기준 '+city.temp+'°C · '+city.label:'';
    root.querySelector('small').textContent=valid?('내 위치 · '+(kind==='snow'?'눈':kind==='rain'?'비':'강수 없음')+(cityLabel?' / '+cityLabel:'')):cityLabel||status?.reason||(this.cityPending?'날씨 확인 중…':'날씨를 확인하지 못했어요.');
    const actions=root.querySelector('.weather-actions'),retry=actions.querySelector('button');
    if(!retry.disabled){
      const action=status?.action;
      retry.hidden=action!=='retry';
      retry.textContent='날씨 다시 확인';
      actions.querySelector('a').hidden=action!=='settings';
      actions.hidden=valid||!this.hasAttribute('directory')||(action!=='settings'&&action!=='retry');
    }
    const canvas=root.querySelector('canvas'),w=canvas.clientWidth,h=canvas.clientHeight;
    const key=[w,h,phase,kind].join('/');
    if(w&&h&&this.key!==key){this.key=key;draw(canvas,w,h,phase,kind);}
    this.timer=setTimeout(this.tick,60030-Date.now()%60000);
   };
   this.resize=new ResizeObserver(this.tick);this.resize.observe(this);
   window.addEventListener('ojjuda:weatherchange',this.tick);
   document.addEventListener('visibilitychange',this.tick);this.tick();
  }
  disconnectedCallback(){
   clearTimeout(this.timer);this.resize.disconnect();
   window.removeEventListener('ojjuda:weatherchange',this.tick);
   document.removeEventListener('visibilitychange',this.tick);
  }
 }
 function draw(canvas,w,h,phase,kind){
  const d=Math.min(devicePixelRatio||1,2);
  canvas.width=w*d;canvas.height=h*d;
  const c=canvas.getContext('2d');if(!c)return;c.scale(d,d);
  let seed=37;const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  const night=phase==='night',wet=kind==='rain'||kind==='snow';
  const shades=wet?(night?['#101e39','#354365','#8998ae']:['#506885','#90a9bf','#d9e0e6']):
   {night:['#091636','#253e74','#b78898'],dawn:['#475789','#eb9b97','#ffe1aa'],day:['#2384c8','#75c3e7','#ffedcb'],dusk:['#463573','#ca6686','#ffb16c']}[phase];
  const gradient=c.createLinearGradient(0,0,0,h*.86);
  shades.forEach((s,i)=>gradient.addColorStop(i*.5,s));c.fillStyle=gradient;c.fillRect(0,0,w,h);
  function dot(x,y,r,color){c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()}
  if(night&&!wet)for(let i=0;i<w/5;i++)dot(rand()*w,rand()*h*.6,.3+rand()*.8,'#fff5dcb0');
  const x=w*.76,y=h*.27;
  if(!wet){
   const glow=c.createRadialGradient(x,y,10,x,y,54);
   glow.addColorStop(0,'#fff3b568');glow.addColorStop(1,'#ffda9900');
   dot(x,y,54,glow);dot(x,y,night?14:17,'#fff2bf');
   if(night)dot(x-5,y-5,12,'#243965');
  }
  for(let i=0;i<(wet?9:5);i++){
   const a=w*rand(),b=h*(.08+rand()*.44);
   c.fillStyle=wet?'#dce8ff14':'#fff5ec24';c.beginPath();
   c.ellipse(a,b,20+rand()*65,1+rand()*(wet?8:3),-.04,0,Math.PI*2);c.fill();
  }
  for(let j=0;j<3;j++){
   c.fillStyle=['#4b608482','#314b70ba','#1a3555'][j];
   c.beginPath();c.moveTo(0,h);
   for(let i=0;i<=w+4;i+=4)c.lineTo(i,h*(.57+.085*j+.065*Math.sin(i/48+j)+.04*Math.cos(i/24+j)+rand()*.012));
   c.lineTo(w,h);c.fill();
  }
  for(let i=0;i<w;){
   const bw=9+rand()*22,top=h*(.68+rand()*.23);
   c.fillStyle=night?'#111e39':'#233f58';c.fillRect(i,top,bw,h-top);
   for(let a=i+3;a<i+bw-2;a+=5)for(let b=top+4;b<h;b+=7)if(rand()>.55){c.fillStyle=night||phase==='dusk'?'#ffd598cc':'#b6d9e563';c.fillRect(a,b,2,3)}
   i+=bw+1;
  }
  const tx=w*.60;c.fillStyle='#12223c';c.fillRect(tx-2,h*.49,4,h*.4);c.fillRect(tx-6,h*.46,12,6);
  c.fillRect(tx-1,h*.31,2,h*.16);dot(tx,h*.31,1.5,'#ff6d71');
  if(wet)for(let i=0;i<w*.39;i++){
   const a=rand()*w,b=rand()*h;
   if(kind==='snow')dot(a,b,.5+rand()*1.6,'#ffffffba');
   else{c.strokeStyle='#d4efff66';c.beginPath();c.moveTo(a,b);c.lineTo(a-3,b+9);c.stroke()}
  }
 }
 customElements.define('agit-sky',AgitSky);
})();
