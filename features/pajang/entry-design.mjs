// Decorate only the public login gate after the existing member check has finished.
// Keep the account actions themselves so their routes and accessibility stay shared.
export function enhanceGuestGate(){
  const gate=document.getElementById('gate');
  if(!gate||gate.hidden)return false;
  if(gate.querySelector(':scope > .pajang-invitation'))return true;
  const account=gate.querySelector(':scope > .ojjuda-guest-account[data-guest-account="pajang"]');
  const login=account?.querySelector('a.ojjuda-guest-account-login');
  const signup=account?.querySelector('a.ojjuda-guest-account-signup');
  const message=gate.querySelector(':scope > p');
  const accountRoute=(link,mode)=>{
    if(!link)return false;
    const url=new URL(link.href,location.href),keys=[...url.searchParams.keys()];
    return url.origin===location.origin&&url.pathname==='/'&&url.searchParams.get('auth')===mode&&
      url.searchParams.get('next')==='pajang'&&keys.every(key=>['auth','next','ref'].includes(key))&&
      keys.length===new Set(keys).size;
  };
  if(!account||!message||!accountRoute(login,'login')||!accountRoute(signup,'signup'))return false;
  const invitation=document.getElementById('pajang-public-invitation')?.content.firstElementChild?.cloneNode(true);
  if(!invitation)return false;
  invitation.querySelector('[data-guest-account="pajang"]').replaceWith(account);
  message.classList.add('pajang-entry-access');
  // A notice (age, restriction, failure) replaces the default line. The public
  // landing keeps its question preview only for the ordinary visit.
  if(message.textContent.trim()!==invitation.querySelector('.pajang-entry-access').textContent.trim())invitation.dataset.pajangNotice='on';
  invitation.querySelector('.pajang-entry-access').replaceWith(message);
  if(new URLSearchParams(location.search).get('tab')==='profile'){
    invitation.querySelector('.pajang-public-settings details').open=true;
  }
  gate.replaceChildren(invitation);
  return true;
}
