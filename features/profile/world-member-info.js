(function () {
  'use strict';
  let active = null;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  async function open(options) {
    const { client, getUserId, email, renderModal, closeModal, onSupport, entry = false, onSaved } = options;
    const owner = getUserId();
    if (!owner || !client || !window.OjjudaIdentity) return;
    active?.dispose();
    const title = entry ? '기본정보를 입력해 주세요' : '개인정보 수정';
    renderModal(`<div class="mhead"><h3>${title}</h3><button class="btn sm ghost" data-act="close">닫기</button></div><div id="world-member-info"><p role="status">개인정보를 불러오고 있어요.</p></div>`, title);
    const root = document.getElementById('world-member-info');
    const observer = new MutationObserver(() => {
      if (getUserId() !== owner) {
        if (root.isConnected) closeModal();
        dispose();
      } else if (!root.isConnected) dispose();
    });
    const dispose = () => { observer.disconnect(); if (active?.root === root) active = null; };
    active = { root, dispose };
    observer.observe(document.body, { childList: true, subtree: true });
    const current = () => active?.root === root && root.isConnected && getUserId() === owner;
    const errorMessage = error => /phone_already_registered|member_identity_phone_number_key/.test(error?.message || '')
      ? '이미 가입된 전화번호예요. 다른 번호를 입력해 주세요.'
      : /invalid_phone_number/.test(error?.message || '') ? '전화번호를 확인해 주세요.'
      : /identity_locked/.test(error?.message || '') ? '이미 등록된 정보예요. 창을 다시 열어 확인해 주세요.'
      : '저장하지 못했어요. 입력한 내용은 그대로 있으니 다시 시도해 주세요.';
    try {
      const result = Object.hasOwn(options, 'identity') ? { data: options.identity } : await client.rpc('get_my_member_identity');
      if (!current()) return;
      if (result.error) throw result.error;
      const identity = result.data;
      const missingBirth = !identity?.birth_date, missingGender = !identity?.gender;
      const existingPhone = Boolean(identity?.phone_number);
      const needsCompletion = missingBirth || missingGender || !existingPhone;
      root.innerHTML = `<p class="note">필요한 정보만 등록할 수 있어요.</p>
        <div class="field"><label for="wm-email">로그인 이메일</label><input class="inp" id="wm-email" type="email" value="${escape(email)}" readonly></div>
        <form id="world-member-form">
        ${missingBirth ? '<div class="field"><label for="wm-birth">생년월일</label><input class="inp" id="wm-birth" type="date" min="1900-01-01"></div>' : `<div class="field"><label for="wm-birth-date">생년월일</label><input class="inp" id="wm-birth-date" value="${escape(identity.birth_date)}" readonly></div>`}
        ${missingGender ? '<div class="field"><label for="wm-code">성별</label><select class="inp" id="wm-code"><option value="">미등록</option><option value="male">남성</option><option value="female">여성</option></select></div>' : `<div class="field"><label for="wm-gender">성별</label><input class="inp" id="wm-gender" value="${identity.gender === 'male' ? '남성' : '여성'}" readonly></div>`}
        ${!missingBirth || !missingGender ? '<button class="btn sm" type="button" id="wm-correction">생년월일·성별 정정 문의</button>' : ''}
        <div class="field" style="margin-top:16px"><label for="wm-phone">전화번호</label><input class="inp" id="wm-phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" value="${escape(identity?.phone_number)}" placeholder="010-0000-0000"></div>
        ${needsCompletion ? '<label class="chk"><input id="wm-consent" type="checkbox"> 입력 정보의 비공개 저장에 동의해요.</label><p><a href="/privacy.html" target="_blank" rel="noopener">개인정보처리방침</a></p>' : ''}
        <p id="wm-message" role="status" aria-live="polite"></p>
        <div class="mfoot"><button class="btn" type="button" data-act="close">닫기</button><button class="btn pri" type="submit">${needsCompletion ? '개인정보 등록' : '전화번호 저장'}</button></div></form>`;
      const form = root.querySelector('form'), message = root.querySelector('#wm-message');
      if (missingBirth) form.querySelector('#wm-birth').max = window.OjjudaIdentity.todayKorea();
      root.querySelector('#wm-correction')?.addEventListener('click', () => {
        if (!current()) return;
        closeModal(); onSupport();
      });
      let busy = false;
      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (busy || !current()) return;
        let params, method;
        try {
          const birth = form.querySelector('#wm-birth')?.value || null;
          const gender = form.querySelector('#wm-code')?.value || null;
          const rawPhone = form.querySelector('#wm-phone').value.trim();
          const phone = rawPhone ? window.OjjudaIdentity.normalizePhone(rawPhone) : null;
          if (birth || gender || (!existingPhone && phone)) {
            if (!form.querySelector('#wm-consent')?.checked) { message.textContent = '개인정보 저장에 동의해 주세요.'; return; }
            if (existingPhone && phone !== identity.phone_number) { message.textContent = '전화번호 변경은 새 정보 등록 후 저장해 주세요.'; return; }
            method = 'complete_my_member_identity';
            params = { p_birth_six:birth, p_gender_code:gender, p_phone:existingPhone ? null : phone, p_consent:true };
          } else {
            if (!phone || !existingPhone) { message.textContent = '등록할 정보를 입력해 주세요.'; return; }
            method = 'update_my_phone_number'; params = { p_phone:phone };
          }
        } catch (error) { message.textContent = error.message; return; }
        busy = true;
        form.setAttribute('aria-busy', 'true');
        const controls = [...form.querySelectorAll('input,select,button')];
        controls.forEach(control => { control.disabled = true; });
        message.textContent = '저장하고 있어요.';
        try {
          const saved = await client.rpc(method, params);
          if (!current()) return;
          if (saved.error) throw saved.error;
          onSaved?.();
          if (entry) { closeModal(); dispose(); return; }
          if (method === 'complete_my_member_identity') { await open({ client, getUserId, email, renderModal, closeModal, onSupport, onSaved }); return; }
          form.querySelector('#wm-phone').value = saved.data?.phone_number || params.p_phone;
          message.textContent = '전화번호를 저장했어요.';
        } catch (error) { if (current()) message.textContent = errorMessage(error); }
        finally {
          busy = false;
          if (current()) { controls.forEach(control => { control.disabled = false; }); form.removeAttribute('aria-busy'); }
        }
      });
      root.querySelector('#wm-phone, #wm-birth')?.focus({ preventScroll: true });
    } catch {
      if (current()) {
        root.innerHTML = '<p role="alert">개인정보를 불러오지 못했어요.</p><button class="btn" id="wm-retry">다시 불러오기</button>';
        root.querySelector('#wm-retry').addEventListener('click', () => { if (current()) void open(options); });
      }
    }
  }
  // General arcade entry must not collect identity. Age-restricted features
  // use the existing access gate and members may register only what they need.
  function createEntryPrompt() { return {sync() {}}; }
  window.OjjudaMemberInfo = { open, createEntryPrompt };
})();
