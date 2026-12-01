// Keep the legacy embedded registry aligned with the small, canonical navigation
// source when packaging the public shell. No compiled shell bytes go through APIs.
function syncAdminNavigation(html,navigation){
  const match=html.match(/adminTabsByArea=(\{[^\n]+?\}),adminAreaForTab=/);
  if(!match)throw Error('Missing embedded administrator registry');
  const registry=JSON.parse(match[1].replace(/([,{])([a-z]+):(?=\[)/g,'$1"$2":'));
  const appended=new Set([...html.matchAll(/adminTabsByArea\.([a-z]+)\.push\(\["([a-z-]+)","[^"\n]+"\]\)/g)].map(([,area,id])=>area+':'+id));
  const entries=[...navigation.matchAll(/\['([a-z]+)','([a-z-]+)','([^']+)'\]/g)];
  if(!entries.length)throw Error('Missing canonical administrator navigation');
  let changed=false;
  for(const [,area,id,label] of entries){
    if(!Object.hasOwn(registry,area))throw Error('Unknown administrator area: '+area);
    if(!appended.has(area+':'+id)&&!registry[area].some(([current])=>current===id)){
      registry[area].push([id,label]);changed=true;
    }
  }
  return changed?html.replace(match[0],'adminTabsByArea='+JSON.stringify(registry)+',adminAreaForTab='):html;
}
module.exports={syncAdminNavigation};
