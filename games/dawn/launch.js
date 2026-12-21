const ids=['stacker','mole','ant','photo_ttang','matgo']
const title=['바다 위의 탑','호두 정원','이슬 원정대','사진 군도','화투의 밤']
const msg=document.querySelector('#loading')
function closeGame(mode){
 if(window===parent)location.replace('/arcade/')
 else parent.postMessage(mode,location.origin)
}
document.querySelector('#leave').onclick=()=>closeGame('dawn-exit')
document.querySelector('#classic').onclick=()=>closeGame('dawn-classic')
async function library(path,hash,esm){
 let response=await fetch('https://cdn.jsdelivr.net/npm/'+path,{integrity:'sha384-'+hash,credentials:'omit',referrerPolicy:'no-referrer'})
 if(!response.ok)throw Error('library')
 let url=URL.createObjectURL(new Blob([await response.arrayBuffer()],{type:'text/javascript'}))
 try{
 if(esm)return (await import(url)).default
 await new Promise((resolve,reject)=>{const tag=document.createElement('script');tag.onload=resolve;tag.onerror=reject;tag.src=url;document.head.append(tag)})
 }finally{URL.revokeObjectURL(url)}
}
async function main(){
 const id=new URL(location.href).searchParams.get('id'),i=ids.indexOf(id)
 if(i<0||!window.frameElement||!parent.OjjudaDawn?.active(window,id)){
  msg.textContent='오락실에서 게임을 선택해 주세요.'
  document.querySelector('#classic').hidden=true;return
 }
 document.querySelector('#opening b').textContent=title[i]
 window.dawnGame=i
 const timer=setTimeout(()=>{msg.textContent='연결이 늦어지고 있어요. 잠시만 기다려 주세요.'},9000)
 try{
 ;[window.dawnPhysics]=await Promise.all([
 library('@dimforge/rapier3d-compat@0.21.0/dist/rapier.mjs','oPyJtSnZbl4qLdnQQ+3vWOQFLDFyMOcSgLr1xxtO2B2JUahMwj6wRA6I7pbueGxx',true),
 library('babylonjs@9.40.0/babylon.js','mdnVsGJ6suVHrFvTeLjfryAQIDQon85SwJnFnIYop1mb0jmeURr46W+fUfFtBg41',false)])
 if(!parent.OjjudaDawn.active(window,id))return
 await import('./play.js?v=dawn02')
 }finally{clearTimeout(timer)}
}
main().catch(err=>{console.error(err);msg.textContent='3D를 열지 못했어요. 기존 게임을 이용해 주세요.'})
