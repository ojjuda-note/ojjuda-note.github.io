/* Friend selection and authenticated invitations for embedded multiplayer games. */
(() => {
  'use strict';
  let options, owner, channel, timer, chooser, popup, authSubscription, generation=0, refreshSequence=0;
  let refreshRequest=null, refreshAgain=false;
  let expiryTimer, countdownTimer, mountObserver, incoming=[], responses=[];
  const deadlines=new Map(), handled=new Set();
  const names={matgo:'막고',ttang:'월드땅따먹기',marble:'마블',tank:'탱크게임',drinking:'파티게임'};
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const message=error=>{
    const text=String(error?.message||error||'');
    if (/friend_required/.test(text)) return '현재 친구목록에 있는 친구만 초대할 수 있어요.';
    if (/room_full/.test(text)) return '방이 가득 찼어요. 빈자리가 생기면 다시 초대해 주세요.';
    if (/invite_expired|room_unavailable|invite_unavailable/.test(text)) return '초대가 끝났어요. 친구에게 다시 초대해 달라고 해 주세요.';
    if (/invite_rate_limit/.test(text)) return '잠시 후 다시 초대해 주세요.';
    return '초대를 연결하지 못했어요. 잠시 후 다시 시도해 주세요.';
  };
  const current=()=>owner&&options?.user()===owner;
  async function rpc(args) {
    if (!current()) throw Error('not_signed_in');
    const actor=owner,client=options.client,version=generation;
    const {data,error}=await client.rpc('arcade_friend_invite',args);
    if (version!==generation||client!==options?.client||actor!==owner||!current()) throw Error('not_signed_in');
    if (error||!data?.ok) throw error||Error('unavailable');
    return data;
  }
  function closePicker() {
    if (!chooser) return;
    const focus=chooser._focus;chooser._cleanup?.();chooser.remove();chooser=null;
    if(focus?.isConnected)focus.focus({preventScroll:true});
  }
  function closePopup() {
    clearTimeout(expiryTimer);clearInterval(countdownTimer);
    expiryTimer=countdownTimer=null;
    if(!popup)return;
    const node=popup;popup=null;node._joinController?.abort();
    node.close?.();node.remove();
    if(node._focus?.isConnected)node._focus.focus({preventScroll:true});
  }
  function stop() {
    generation++;refreshSequence++;clearInterval(timer);timer=null;
    refreshRequest=null;refreshAgain=false;
    if(channel)options?.client.removeChannel(channel);channel=null;
    authSubscription?.unsubscribe();authSubscription=null;
    mountObserver?.disconnect();mountObserver=null;
    closePopup();closePicker();owner=null;
    incoming=[];responses=[];deadlines.clear();handled.clear();
  }
  function mountIncoming() {
    if(popup?.dataset.type!=='invite')return;
    if(!popup._accepted&&!popup._busy&&deadlines.get(popup.dataset.invite)<=Date.now()){render();return;}
    const slot=document.querySelector('[data-game-friend-invite-slot]');
    if(slot){if(popup.parentNode!==slot)slot.append(popup);return;}
    // Cached app shells may not contain the slot yet.
    const notice=document.querySelector('[data-act="notice-open"]');
    if(notice){if(notice.nextElementSibling!==popup)notice.after(popup);return;}
    const main=document.querySelector('#app .main');
    if(main&&popup.parentNode!==main)main.prepend(popup);
  }
  function render() {
    if(!current())return;
    // The server removes accepted invitations before game files finish loading.
    // Keep their payload available for a local retry or cancellation.
    if(popup?._accepted||popup?._busy){mountIncoming();return;}
    incoming=incoming.filter(invite=>!handled.has(invite.id)&&deadlines.get(invite.id)>Date.now());
    responses=responses.filter(invite=>!handled.has(invite.id));
    // Keep the current request stable while another friend sends an invitation.
    const active=popup?.dataset.invite;
    const invite=incoming.find(item=>item.id===active)||incoming[0];
    const response=responses.find(item=>item.id===active)||responses[0];
    const item=invite||response,type=invite?'invite':'response';
    if(!item){closePopup();return;}
    if(popup?.dataset.invite===item.id){mountIncoming();return;}
    closePopup();
    const node=document.createElement(invite?'aside':'dialog'),version=generation;popup=node;
    node.className=invite?'game-friend-inline':'game-friend-popup';node.dataset.invite=item.id;node.dataset.type=type;
    if(invite){
      node.setAttribute('aria-label',`${item.sender_name}님의 ${names[item.kind]||'게임'} 초대`);
      node.innerHTML='<span class="ge-inline-copy" role="status" data-invite-status>친구가 게임에 초대했습니다.</span><button type="button" data-answer="accept">수락</button><button type="button" data-answer="decline">거부</button><span class="ge-inline-time" aria-label="남은 시간"><strong data-seconds></strong>초</span>';
      if(item.kind==='drinking')node.querySelector('.ge-inline-copy').textContent=
        (item.sender_name||'친구')+'님이 ‘'+(item.room_title||'파티게임방')+'’에 초대했어요.';
      node.querySelector('.ge-inline-copy').title=node.getAttribute('aria-label');
    } else {
      node._focus=document.activeElement;
      node.setAttribute('aria-labelledby','game-friend-popup-title');
      node.setAttribute('aria-describedby','game-friend-popup-copy');
      node.setAttribute('aria-modal','true');node.setAttribute('role','alertdialog');
      node.innerHTML=`<section class="game-entry"><div class="ge-icon" aria-hidden="true">💬</div><span class="ge-kicker">${names[item.kind]||'게임'}</span><h2 class="ge-title" id="game-friend-popup-title">초대 거절</h2><p class="ge-copy" id="game-friend-popup-copy"><strong>${escape(item.recipient_name)}</strong>님이 ${names[item.kind]||'게임'} 초대를 거절했어요.</p><button type="button" class="ge-primary" data-answer="ack">확인</button><p class="ge-invite-status" role="status" data-invite-status hidden></p></section>`;
    }
    const expire=()=>{
      if(popup!==node||node._accepted||(node._busy&&!node._accepting))return;
      closePopup();render();void refresh({changed:true});
    };
    node.onclick=async event=>{
      const button=event.target.closest('[data-answer]');if(!button||!current()||popup!==node)return;
      if((node._accepted||node._accepting)&&button.dataset.answer==='decline'){
        handled.add(item.id);refreshSequence++;closePopup();render();void refresh({changed:true});return;
      }
      if(node._busy)return;
      if(invite&&!node._accepted&&deadlines.get(item.id)<=Date.now()){expire();return;}
      node._busy=true;refreshSequence++;
      node.querySelectorAll('button').forEach(b=>b.disabled=true);
      if(button.dataset.answer==='accept'){
        node._accepting=true;
        const dismiss=node.querySelector('[data-answer=decline]');dismiss.textContent='닫기';dismiss.disabled=false;
      }
      try {
        const data=node._accepted||await rpc({p_action:button.dataset.answer,p_id:item.id});
        if(version!==generation||popup!==node)return;
        handled.add(item.id);refreshSequence++;
        if(button.dataset.answer==='accept'){
          node._accepted=data;clearTimeout(expiryTimer);clearInterval(countdownTimer);
          expiryTimer=countdownTimer=null;
          node.querySelector('[data-seconds]').parentElement.hidden=true;
          const status=node.querySelector('[data-invite-status]');status.textContent='게임을 여는 중이에요…';
          const controller=new AbortController();node._joinController=controller;
          await options.onJoin(data,{signal:controller.signal});
          if(version!==generation||popup!==node||controller.signal.aborted)return;
          // Removing a successfully opened invitation must not cancel its game.
          node._joinController=null;
        }
        if(popup===node)closePopup();
        render();void refresh({changed:true});
      } catch(error) {
        if(version!==generation||popup!==node||node._joinController?.signal.aborted)return;
        if(/invite_expired|invite_unavailable|room_unavailable/.test(String(error?.message||error))){
          handled.add(item.id);if(popup===node)closePopup();render();void refresh({changed:true});
          options.notice?.(message(error));
        } else {
          const status=node.querySelector('[data-invite-status]');status.hidden=false;status.textContent=message(error);
          if(node._accepted){node.querySelector('[data-answer=accept]').textContent='다시 시도';node.querySelector('[data-answer=decline]').textContent='닫기';}
        }
      } finally {
        node._busy=false;node._accepting=false;node.querySelectorAll('button').forEach(b=>b.disabled=false);
        if(popup===node&&!node._accepted&&invite)node.querySelector('[data-answer=decline]').textContent='거부';
      }
    };
    if(invite)mountIncoming();
    else {
      node.addEventListener('cancel',event=>{event.preventDefault();node.querySelector('[data-answer="ack"]')?.click();});
      document.body.append(node);node.showModal();
    }
    if(invite){
      const tick=()=>{const left=deadlines.get(item.id)-Date.now();if(left<=0){expire();return;}node.querySelector('[data-seconds]').textContent=Math.ceil(left/1000);};
      countdownTimer=setInterval(tick,1000);
      expiryTimer=setTimeout(expire,Math.max(0,deadlines.get(item.id)-Date.now()));
      tick();
    }
  }
  function refresh({changed=false}={}) {
    if (!current()) { stop();return; }
    if(changed)refreshAgain=true;
    if(document.hidden)return refreshRequest?.promise;
    // Polling shares a slow read. Changes received during it need only one follow-up.
    if(refreshRequest)return refreshRequest.promise;
    const request={version:generation,sequence:++refreshSequence,started:Date.now(),promise:null};
    refreshRequest=request;refreshAgain=false;
    request.promise=(async()=>{
      try {
        const data=await rpc({p_action:'list'});
        if(refreshRequest!==request||request.version!==generation||request.sequence!==refreshSequence)return;
        const now=Date.now(),serverNow=Date.parse(data.server_now);
        incoming=(data.invites||[]).filter(item=>item.kind!=='bang');responses=(data.responses||[]).filter(item=>item.kind!=='bang');
        for(const invite of incoming){
          const expires=Date.parse(invite.expires_at);
          const remaining=expires-(Number.isFinite(serverNow)?serverNow+(now-request.started):now);
          const deadline=now+Math.max(0,Math.min(60000,remaining));
          deadlines.set(invite.id,Math.min(deadlines.get(invite.id)??Infinity,deadline));
        }
        if(!document.hidden)render();
      } catch { /* Reconnect and visibility refresh retry without interrupting a game. */ }
      finally {
        if(refreshRequest===request){
          refreshRequest=null;
          if(refreshAgain&&!document.hidden&&current())void refresh();
        }
      }
    })();
    return request.promise;
  }
  async function pick({kind,prepare,onSent,container=document.body,signal}={}) {
    if(!names[kind]||typeof prepare!=='function'||!current()||signal?.aborted)return false;
    closePicker();const node=document.createElement('div');chooser=node;
    node.className='game-friend-picker-overlay';node._focus=document.activeElement;
    node.innerHTML=`<section class="game-entry" role="dialog" aria-modal="true" aria-label="초대할 친구 선택"><button class="ge-close" aria-label="친구 선택 닫기">×</button><div class="ge-icon" aria-hidden="true">👥</div><span class="ge-kicker">${names[kind]}</span><h2 class="ge-title">친구 초대</h2><p class="ge-copy">함께할 친구를 골라 주세요.</p><div class="ge-friend-picker" data-entry-friends="${kind}"><div class="ge-friends-heading"><strong>친구목록</strong><span data-friend-count></span></div><input type="search" class="ge-friend-search" data-friend-search placeholder="친구 이름 검색" aria-label="초대할 친구 검색"><div class="ge-friend-list" data-friend-list><p class="ge-empty">친구목록을 불러오고 있어요.</p></div><p class="ge-empty" data-friend-empty hidden>찾는 친구가 없어요.</p></div><p class="ge-empty" role="status" data-status></p></section>`;
    const abort=()=>{if(chooser===node)closePicker();};
    signal?.addEventListener('abort',abort,{once:true});node._cleanup=()=>signal?.removeEventListener('abort',abort);
    node.querySelector('.ge-close').onclick=closePicker;container.append(node);node.querySelector('input').focus({preventScroll:true});
    try {await options.refresh?.();} catch {if(chooser===node)node.querySelector('[data-status]').textContent='친구목록을 새로 불러오지 못했어요.';}
    if(chooser!==node||!current())return false;
    const friends=options.list();
    node.querySelector('[data-friend-list]').innerHTML=friends.map(friend=>`<div class="ge-friend" data-friend-id="${escape(friend.id)}" data-friend-name="${escape(friend.nick)}" data-online="${friend.online===true?'true':friend.online===false?'false':'unknown'}"><span class="ge-friend-avatar" aria-hidden="true">${escape([...friend.nick][0]||'친')}</span><span class="ge-friend-copy"><strong>${escape(friend.nick)}</strong><small class="ge-presence"><i aria-hidden="true"></i>${friend.online===true?'접속 중':friend.online===false?'오프라인':'접속 확인 중'}</small></span><button class="ge-invite" data-friend-pick="${escape(friend.id)}">초대</button></div>`).join('')||'<p class="ge-empty">아직 등록한 친구가 없어요.</p>';
    window.dispatchEvent(new Event('ojjuda:friends-presence'));
    let sending=false;
    node.addEventListener('click',async event=>{
      const button=event.target.closest('[data-friend-pick]');if(!button||sending||!current())return;
      const friend=options.list().find(f=>f.id===button.dataset.friendPick);if(!friend)return;
      sending=true;node.querySelectorAll('[data-friend-pick]').forEach(b=>b.disabled=true);
      const status=node.querySelector('[data-status]');status.textContent='초대할 게임을 준비하고 있어요…';
      let prepared;
      try {
        prepared=await prepare(friend);
        if(chooser!==node||!current()){await prepared?.cancel?.();return;}
        if(!prepared?.code)throw Error('room_unavailable');
        const result=await rpc({p_action:'send',p_to:friend.id,p_kind:kind,p_code:prepared.code});
        if(chooser===node)closePicker();
        if(!signal?.aborted){onSent?.(result.id);options.notice?.(friend.nick+'님에게 초대했어요.');}
      } catch(error) {await prepared?.cancel?.();if(chooser===node)status.textContent=message(error);}
      finally {sending=false;node.querySelectorAll('[data-friend-pick]').forEach(b=>b.disabled=false);}
    });
    return true;
  }
  function install(config) {
    const uid=config.user();if(uid===owner&&options?.client===config.client)return;
    stop();options=config;if(!uid)return;owner=uid;
    const version=generation,active=()=>version===generation&&owner===uid&&options?.client===config.client;
    authSubscription=config.client.auth?.onAuthStateChange?.((_event,session)=>{
      if(active()&&session?.user?.id!==uid)stop();
    })?.data?.subscription;
    channel=config.client.channel('arcade-friend-invites:'+uid)
      .on('postgres_changes',{event:'*',schema:'public',table:'arcade_friend_invites',filter:'recipient_id=eq.'+uid},()=>{if(active())void refresh({changed:true});})
      .on('postgres_changes',{event:'UPDATE',schema:'public',table:'arcade_friend_invites',filter:'sender_id=eq.'+uid},()=>{if(active())void refresh({changed:true});})
      .subscribe(status=>{if(active()&&status==='SUBSCRIBED')void refresh();});
    mountObserver=new MutationObserver(mountIncoming);
    mountObserver.observe(document.getElementById('app')||document.body,{childList:true,subtree:true});
    timer=setInterval(()=>{if(!active())return;if(!current())stop();else if(!document.hidden)void refresh();},10000);
    void refresh();
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&owner)void refresh({changed:true});});
  document.addEventListener('keydown',event=>{
    if(popup?.dataset.type==='response'){
      if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();popup.querySelector('[data-answer=decline],[data-answer=ack]')?.click();}
      if(event.key==='Tab'){
        const buttons=[...popup.querySelectorAll('button:not([disabled])')];
        if(event.shiftKey&&document.activeElement===buttons[0]){event.preventDefault();buttons.at(-1)?.focus();}
        else if(!event.shiftKey&&document.activeElement===buttons.at(-1)){event.preventDefault();buttons[0]?.focus();}
      }
      return;
    }
    if(!chooser)return;
    if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();closePicker();}
    if(event.key==='Tab'){
      const nodes=[...chooser.querySelectorAll('button:not([disabled]),input')].filter(el=>el.getClientRects().length);
      if(event.shiftKey&&document.activeElement===nodes[0]){event.preventDefault();nodes.at(-1)?.focus();}
      else if(!event.shiftKey&&document.activeElement===nodes.at(-1)){event.preventDefault();nodes[0]?.focus();}
    }
  },true);
  window.OjjudaFriendInvites={install,pick,stop,available:()=>!!current(),cancel:id=>rpc({p_action:'cancel',p_id:id}).catch(()=>{})};
})();
