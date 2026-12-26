/* Account birthday is read-only; local clock use does not require an account. */
(() => {
  "use strict";
  const panel=window.lifetimePanel;
  const consent=document.getElementById("birth-account-consent");
  const checkbox=document.getElementById("birth-account-save");
  const status=document.getElementById("birth-account-status");
  if(!panel||!consent||!checkbox||!status)return;
  const member=session=>session?.user?.id&&!session.user.is_anonymous&&session.access_token?session.user.id:null;
  let db,owner=undefined,revision=0,available=false,saving=false;
  const notice=text=>{status.textContent=text;};
  function offer(on){
    available=on;
    checkbox.checked=false;
    consent.hidden=!on;
  }
  async function current(ticket,id){
    const {data,error}=await db.auth.getSession();
    return !error&&ticket===revision&&member(data?.session)===id?data.session:null;
  }
  function call(name,args,session){
    return db.rpc(name,args).setHeader("Authorization","Bearer "+session.access_token);
  }
  async function read(ticket,id){
    try{
      const session=await current(ticket,id);
      if(!session)return;
      let timer;
      const expired=new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error("identity timeout")),12000);});
      const result=await Promise.race([call("get_my_member_identity",{},session),expired]).finally(()=>clearTimeout(timer));
      if(!await current(ticket,id))return;
      if(result.error)throw result.error;
      const date=result.data?.birth_date;
      if(date){
        panel.setAccountBirth(date,id);
        notice("계정에 저장된 생일이에요.");
      }else {panel.setAccountBirth(null);offer(true);}
    }catch{
      if(ticket===revision){panel.setAccountBirth(null);notice("계정 생일을 확인하지 못했어요. 이 기기에서만 이용해요.");}
    }
  }
  function changed(session){
    const id=member(session);
    if(id===owner)return;
    const ticket=++revision;
    owner=id;saving=false;offer(false);notice("");
    panel.setMemberContext?.(id,!!id);
    if(!id)panel.setAccountBirth(null);
    if(id)setTimeout(()=>{if(ticket===revision)void read(ticket,id);},0);
  }
  window.addEventListener("lifetime:birth-saved",async event=>{
    if(!owner||!available||!checkbox.checked||saving)return;
    const ticket=revision,id=owner,date=event.detail;
    saving=true;offer(false);
    try{
      const session=await current(ticket,id);
      if(!session)return;
      const result=await call("complete_my_member_identity",{
        p_birth_six:date,p_gender_code:null,p_phone:null,p_consent:true
      },session);
      if(!await current(ticket,id))return;
      if(result.error)throw result.error;
      panel.setAccountBirth(date,id);
      notice("계정에 생일을 저장했어요.");
    }catch(error){
      if(ticket!==revision)return;
      if(!/member_identity_locked/.test(error?.message||""))offer(true);
      notice("계정에는 저장하지 못했어요. 이 기기에만 저장했어요.");
    }finally{if(ticket===revision)saving=false;}
  });
  async function init(){
    try{
      db=await window.OjjudaGetClient?.();
      if(!db){changed(null);return;}
      // Auth callbacks must not await another Supabase auth operation.
      db.auth.onAuthStateChange((_event,session)=>{
        const id=member(session);
        if(id!==owner){
          changed(session);
        }
      });
      const ticket=revision;
      const {data,error}=await db.auth.getSession();
      if(ticket===revision)changed(error?null:data?.session);
    }catch{if(owner===undefined)changed(null);/* Local clock remains available if account access fails. */}
  }
  panel.beginAccountCheck?.();
  void init();
})();
