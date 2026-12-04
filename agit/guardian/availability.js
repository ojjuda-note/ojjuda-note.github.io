(async () => {
  'use strict';
  const status = document.getElementById('availability');
  try {
    const config = window.OJJUDA_CONFIG;
    const response = await fetch(config.supabaseUrl + '/rest/v1/rpc/agit_guardian_signup_open', {
      method: 'POST',
      headers: { apikey: config.supabaseKey, 'Content-Type': 'application/json' },
      body: '{}',
      cache: 'no-store',
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error();
    if (await response.json() === true) {
      status.textContent = '만 12~13세 가입 동의 요청을 받고 있어요.';
      document.getElementById('enrollment').hidden = false;
    } else {
      status.textContent = '지금은 만 12~13세 가입을 접수하지 않아요. 접수가 열리면 여기에 신청 링크가 표시돼요.';
    }
  } catch {
    status.textContent = '지금은 접수 상태를 확인할 수 없어요. 잠시 뒤에 다시 열어 주세요.';
  }
})();
