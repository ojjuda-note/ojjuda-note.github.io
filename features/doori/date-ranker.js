(function(root,factory) {
  'use strict';
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.dooriDateRanker=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(root) {
  'use strict';
  const endpoint='https://ziezbdjofcugznowiuda.supabase.co/functions/v1/date-theme-ranker';
  const themes=['luxury','dynamic','fishing','hiking','healing','art','craft','night','drive','foodie','cafe','festival'];
  const activities=['fishing','hiking','rides','bowling','arcade','skating','skiing','sledding','waterpark','craft','art','walk','drive','cafe','foodie','night','festival'];
  const forecasts=['fair','rain','snow','cold','hot','unknown'];
  const clock=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
  function bodyFor(input) {
    if (!input || !['auto',...themes].includes(input.theme) || !['walk','traffic','car'].includes(input.transport) ||
        !['normal','slow'].includes(input.pace) || !['any','low','mid','high'].includes(input.budget) ||
        typeof input.startTime!=='string' || typeof input.endTime!=='string' ||
        !clock.test(input.startTime) || !clock.test(input.endTime) ||
        !Array.isArray(input.conditions) || !Array.isArray(input.availableThemes)) return null;
    const conditions=forecasts.filter(flag=>input.conditions.includes(flag));
    const availableThemes=themes.filter(id=>input.availableThemes.includes(id));
    if(!availableThemes.length) return null;
    const likedActivities=activities.filter(id=>Array.isArray(input.likedActivities)&&input.likedActivities.includes(id));
    return {...(likedActivities.length?{likedActivities}:{}),theme:input.theme,transport:input.transport,pace:input.pace,budget:input.budget,
      startTime:input.startTime,endTime:input.endTime,conditions:conditions.length?conditions:['unknown'],availableThemes};
  }
  function createClient({request=(...args)=>root.fetch(...args),key=()=>root.OJJUDA_CONFIG?.supabaseKey||
      (typeof dooriPublicKey==='string'?dooriPublicKey:''),timeoutMs=9000}={}) {
    const cache=new Map();
    return {async rank(input,{signal}={}) {
      const body=bodyFor(input);
      if(!body || signal?.aborted) return null;
      const cacheKey=JSON.stringify(body);
      if(cache.has(cacheKey))return cache.get(cacheKey);
      const publicKey=key();
      if(typeof publicKey!=='string'||!publicKey.startsWith('sb_publishable_'))return null;
      const controller=new AbortController();
      let release;
      const cancelled=new Promise(resolve=>{release=()=>{controller.abort();resolve(null);};});
      const timer=setTimeout(release,timeoutMs);
      signal?.addEventListener('abort',release,{once:true});
      try {
        const job=async()=>{
          const response=await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json',apikey:publicKey},
            credentials:'omit',referrerPolicy:'no-referrer',body:cacheKey,signal:controller.signal});
          if(!response.ok)return null;
          const reply=await response.json();
          if(reply?.model!=='gte-small'||!reply.scores||typeof reply.scores!=='object'||
              !body.availableThemes.every(id=>Number.isFinite(reply.scores[id])&&reply.scores[id]>=0&&reply.scores[id]<=1))return null;
          return {model:'gte-small',scores:Object.fromEntries(body.availableThemes.map(id=>[id,reply.scores[id]]))};
        };
        const result=await Promise.race([job(),cancelled]);
        if(result&&!controller.signal.aborted){
          if(cache.size>=64)cache.delete(cache.keys().next().value);
          cache.set(cacheKey,result);
        }
        return result;
      } catch {return null;}
      finally {clearTimeout(timer);signal?.removeEventListener('abort',release);}
    }};
  }
  return {...createClient(),createClient,RANKED_THEMES:Object.freeze(themes)};
});
