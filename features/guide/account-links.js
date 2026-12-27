// Display only: this is not an authorization gate, and never changes the account.
(() => {
  const nodes=[...document.querySelectorAll('[data-guide-account]')];
  if(!nodes.length)return;
  const original=nodes.map(node=>({node,text:node.textContent,href:node.getAttribute('href')}));
  const cfg=window.OJJUDA_CONFIG;
  if(!cfg?.supabaseUrl||!cfg?.supabaseKey||!window.supabase?.createClient)return;
  const client=window.ojjudaSupabase||(window.ojjudaSupabase=window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseKey));
  const update=session=>{
    const member=!!session?.user?.id&&session.user.is_anonymous!==true;
    for(const {node,text,href} of original){
      const primary=node.dataset.guideAccount==='primary';
      node.textContent=member?(primary?'앱 열기':'내 계정'):text;
      node.href=member?(primary?'/world.html?tab=hub':'/world.html?tab=my'):href;
    }
  };
  let generation=0;
  client.auth.onAuthStateChange((_event,session)=>{generation++;update(session);});
  const started=generation;
  client.auth.getSession().then(({data,error})=>{if(generation===started&&!error)update(data?.session);}).catch(()=>{});
})();
