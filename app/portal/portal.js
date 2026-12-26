(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const destinations = { note: '/park/', world: '/world.html', home: '/world.html?tab=home', board: '/world.html?tab=board', my: '/world.html?tab=my', photo: '/photo-ttang.html', groups: '/groups/', restaurants: '/world.html?game=restaurants', pajang: '/features/pajang/' };
  // The document linked from the checkbox and the recorded version must agree.
  // Keep the existing terms during the public notice period (Korea time).
  const termsVersion = Date.now() >= Date.parse('2026-11-20T00:00:00+09:00')
    ? '2026-11-20' : '2026-09-29-age14';
  function setPolicyLinks(service) {
    const context = service === 'note' ? '?from=park' : service === 'pajang' ? '?from=pajang' : '';
    for (const link of document.querySelectorAll('[data-policy-document]')) {
      const name = link.dataset.policyDocument;
      if (name === 'terms' || name === 'privacy') {
        link.href = (termsVersion === '2026-11-20' ? `/${name}.html` : `/policies/2026-09-29/${name}.html`) + context;
      }
    }
  }
  if ($('policy-revision-note')) $('policy-revision-note').hidden = termsVersion === '2026-11-20';
  const config = window.OJJUDA_CONFIG;
  const client = config?.supabaseUrl && config?.supabaseKey && window.supabase?.createClient
    ? (window.ojjudaSupabase || (window.ojjudaSupabase = window.supabase.createClient(config.supabaseUrl, config.supabaseKey)))
    : null;
  window.OjjudaSiteUsage?.configure({ client });
  window.OjjudaGrowthAttribution?.configure({ client });

  const dialog = $('auth-dialog');
  const form = $('auth-form');
  const tabs = dialog.querySelector('.auth-tabs');
  const feedback = $('auth-feedback');
  const email = $('email');
  // New and cached entry documents use the same local email feedback.
  const emailError = $('email-error') || (() => {
    const node = document.createElement('p');
    node.id = 'email-error'; node.className = 'auth-field-error';
    node.setAttribute('role', 'alert'); node.hidden = true;
    email.closest('.field').append(node);
    email.setAttribute('aria-describedby', node.id);
    return node;
  })();
  function emailFeedback(message = '') {
    emailError.textContent = message; emailError.hidden = !message;
    email.setAttribute('aria-invalid', String(Boolean(message)));
    if (message) email.focus();
  }
  function signupEmailError(error) {
    const code = String(error?.code || '').toLowerCase();
    const text = String(error?.message || '').toLowerCase();
    return ['email_address_invalid','email_exists','user_already_exists','invalid_signup_email'].includes(code)
      || /invalid_signup_email|email address.*invalid|email.*already (registered|exists)|user already registered/.test(text);
  }
  const password = $('password');
  const passwordConfirm = $('password-confirm');
  const nickname = $('nickname');
  const submit = $('auth-submit');
  let referral;
  let referralExpanded = false;
  let verifiedGuardian = null, guardianCheck = 0, guardianMode = false, legacyRecovery = false;
  const enrollments = new Map();
  function guardianService() {
    if (authMode !== 'signup') return null;
    const destination = pendingDestination || entryDestination || returnQueryDestination || 'world';
    if (destination === 'note') return 'park';
    if (['world', 'home', 'board', 'my', 'groups'].includes(destination)) return 'agit';
    return null;
  }
  function enrollmentOpen(service = guardianService()) {
    return enrollments.get(service)?.open === true;
  }
  function loadEnrollmentStatus(service) {
    const previous = enrollments.get(service);
    if (!client || previous?.open || (previous && Date.now() - previous.checkedAt < 60000)) return;
    const status = { open: false, checkedAt: Date.now() };
    enrollments.set(service, status);
    Promise.resolve().then(() => client.rpc(service + '_guardian_signup_open'))
      .then(({ data, error }) => {
        if (error) throw error;
        status.open = data === true;
      }).catch(() => { status.open = false; }).finally(() => {
        if (guardianService() !== service) return;
        const group = $('signup-identity-slot').querySelector('[data-identity-prefix]');
        if (group) group.dataset.guardianSignup = String(status.open);
        syncGuardianSignup();
        const code = $('signup-code');
        if (status.open && code?.value && $('signup-birth')?.value && typeof window.Event === 'function') {
          try {
            if (signupBirth().age < 14) code.dispatchEvent(new window.Event('input', { bubbles: true }));
          } catch { /* Incomplete dates still wait for the next edit. */ }
        }
      });
  }
  function signupMinimumAge() {
    return (pendingDestination || entryDestination || returnQueryDestination) === 'pajang' ? 19 : 14;
  }
  function signupBirth() {
    return window.OjjudaIdentity.parseBirth($('signup-birth').value.trim(), $('signup-code').value.trim(), undefined, true, enrollmentOpen() ? 12 : 14);
  }
  function guardianMatches(birth) {
    return verifiedGuardian?.service === guardianService() && verifiedGuardian?.birth === birth && verifiedGuardian.code === $('park-guardian-code').value.trim().toLowerCase();
  }
  function resetGuardian() {
    guardianCheck++;
    verifiedGuardian = null;
    $('park-guardian-status').textContent = '';
    $('park-guardian-verify').disabled = false;
  }
  function enableReferral(active) {
    if (active) referral ??= window.OjjudaSignupReferral?.mount($('signup-referral-slot'), client);
    referral?.setActive(active);
  }
  function syncReferralVisibility() {
    const active = !guardianMode;
    const show = active && (referralExpanded || Boolean(window.OjjudaInvite?.pending()));
    $('signup-referral-slot').hidden = !show;
    $('signup-referral-toggle').hidden = !active || show;
  }
  function syncGuardianSignup() {
    const service = guardianService();
    if (!service || !window.OjjudaIdentity?.fields) return;
    let birth;
    try { birth = signupBirth(); } catch { /* Show only the birth fields until the date is valid. */ }
    if ($('agit-enrollment-notice')) {
      $('agit-enrollment-notice').hidden = service !== 'agit';
      $('agit-enrollment-message').textContent = enrollmentOpen(service)
        ? '오쭈다 라운지는 만 12세부터 가입할 수 있어요. 만 12~13세는 법정대리인의 동의가 필요해요.'
        : '만 12~13세 오쭈다 라운지 가입은 2027년 1월 5일 0시(한국 시간)부터 보호자 동의 후 시작할 예정이에요. 접수 전에는 보호자 정보를 보내지 마세요.';
    }
    if ($('guardian-safety-hint')) {
      $('guardian-safety-hint').textContent = service === 'park'
        ? '공개 카드와 답글은 누구나 볼 수 있어요. 집 주소, 학교, 전화번호는 올리지 마세요.'
        : '보호자와 함께 가입하면 오쭈다 라운지에서 전체 연령 모임의 소개를 읽을 수 있어요.';
      $('guardian-notice-link').href = '/' + service + '/guardian/';
    }
    const junior = birth && birth.age < 14;
    const ready = !guardianMode || Boolean(junior && guardianMatches(birth.birthDate));
    $('guardian-signup-toggle').hidden = !enrollmentOpen(service);
    $('guardian-signup-toggle').textContent = guardianMode ? '일반 회원가입' : '만 12~13세 보호자 동의 가입';
    $('signup-identity-slot').hidden = !guardianMode;
    $('park-guardian-panel').hidden = !guardianMode || !junior;
    $('age-check-label').hidden = guardianMode;
    if (guardianMode) {
      $('signup-phone').closest('.field').hidden = !ready;
      $('signup-identity-slot').querySelector('.identity-hint').hidden = !ready;
    }
    for (const input of [nickname, email, password]) input.closest('.field').hidden = !ready;
    passwordConfirm.closest('.field').hidden = !guardianMode || !ready;
    passwordConfirm.disabled = !guardianMode || !ready;
    passwordConfirm.required = guardianMode && ready;
    $('policy-check').closest('.consent-field').hidden = !ready;
    syncReferralVisibility();
    enableReferral(!guardianMode);
    if (service === 'agit' && !guardianMode && $('age-check').checked) window.OjjudaGrowthAttribution?.startSignup();
    submit.hidden = !ready;
  }
  async function verifyGuardian() {
    const service = guardianService();
    if (!client || !service || !guardianMode || !enrollmentOpen(service)) return;
    let birth;
    try { birth = signupBirth(); } catch { return; }
    if (birth.age >= 14) return;
    resetGuardian();
    const code = $('park-guardian-code').value.trim().toLowerCase();
    const status = $('park-guardian-status');
    if (!/^[a-f0-9]{64}$/.test(code)) {
      status.textContent = '보호자가 받은 코드 64자리를 모두 붙여 넣어 주세요.';
      $('park-guardian-code').focus();
      return;
    }
    const request = guardianCheck;
    $('park-guardian-verify').disabled = true;
    status.textContent = '코드를 확인하고 있어요.';
    try {
      const { data, error } = await client.rpc(service + '_guardian_code_valid', { p_code: code });
      if (request !== guardianCheck || !dialog.open || guardianService() !== service) return;
      if (error) throw error;
      if (data !== true) {
        status.textContent = '코드를 다시 확인해 주세요. 만료됐거나 이미 사용했다면 보호자가 새 코드를 요청할 수 있어요.';
        return;
      }
      verifiedGuardian = { code, service, birth: birth.birthDate };
      status.textContent = '확인했어요. 보호자가 신청한 이메일로 가입해 주세요.';
      syncGuardianSignup();
      email.focus();
    } catch {
      if (request === guardianCheck) status.textContent = '코드를 확인할 수 없어요. 잠시 후 다시 시도해 주세요.';
    } finally {
      if (request === guardianCheck) $('park-guardian-verify').disabled = false;
    }
  }
  function prepareSignupFields() {
    const slot = $('signup-identity-slot');
    if (!guardianMode) slot.innerHTML = '';
    else if (!slot.hasChildNodes() && window.OjjudaIdentity?.fields) {
      slot.innerHTML = window.OjjudaIdentity.fields('signup');
    }
    const group = slot.querySelector('[data-identity-prefix]');
    if (group) {
      group.dataset.guardianSignup = String(enrollmentOpen());
      group.dataset.pajangSignup = String(signupMinimumAge() === 19);
    }
    const service = guardianService();
    if (service) { loadEnrollmentStatus(service); syncGuardianSignup(); }
    else { $('signup-identity-slot').hidden = true; $('guardian-signup-toggle').hidden = true; enableReferral(true); syncReferralVisibility(); }
  }
  const forgot = $('forgot-trigger');
  const accountActions = $('account-actions');
  const signedInActions = $('signed-in-actions');
  const adminLink = $('admin-link');
  const logoutButton = $('logout-button');

  let authMode = 'login';
  let signupNickname = null;
  let session = null;
  let authReady = false;
  let pendingDestination = null;
  let busy = false;
  const resendButton = $('signup-email-resend');
  let pendingSignupMail = null, signupMailTimer = null;
  function clearSignupMail() {
    pendingSignupMail = null;
    if (signupMailTimer !== null) clearTimeout(signupMailTimer);
    signupMailTimer = null;
    if (resendButton) { resendButton.hidden = true; resendButton.disabled = false; }
  }
  function signupMailCooldown(mail) {
    if (!resendButton || pendingSignupMail !== mail) return;
    resendButton.disabled = true;
    if (signupMailTimer !== null) clearTimeout(signupMailTimer);
    signupMailTimer = setTimeout(() => {
      signupMailTimer = null;
      if (pendingSignupMail === mail && authMode === 'state' && dialog.open) resendButton.disabled = false;
    }, 60000);
  }
  function showSignupMail(address, redirectTo) {
    const canResend = Boolean(resendButton && client?.auth?.resend);
    showState('이메일을 확인해 주세요', '가입 확인 메일을 보냈어요. 받은편지함·스팸함을 확인해 주세요.' + (canResend ? ' 1분 뒤 다시 보낼 수 있어요.' : ''));
    $('guest-browse').hidden = false; $('guest-browse').textContent = '인증 전 손님으로 둘러보기';
    if (!canResend) return;
    const mail = { address, redirectTo, view: authViewVersion, busy: false };
    pendingSignupMail = mail;
    resendButton.hidden = false;
    signupMailCooldown(mail);
  }
  async function resendSignupMail() {
    const mail = pendingSignupMail;
    if (!mail || mail.busy || resendButton.disabled || authMode !== 'state' || !dialog.open || mail.view !== authViewVersion) return;
    mail.busy = true;
    resendButton.disabled = true;
    const current = () => pendingSignupMail === mail && authMode === 'state' && dialog.open && mail.view === authViewVersion;
    try {
      const { error } = await client.auth.resend({ type: 'signup', email: mail.address, options: { emailRedirectTo: mail.redirectTo } });
      if (error) throw error;
      if (current()) $('auth-state-message').textContent = '인증 메일을 다시 보냈어요. 받은편지함·스팸함을 확인해 주세요.';
    } catch {
      if (current()) $('auth-state-message').textContent = '메일을 다시 보내지 못했어요. 1분 뒤 다시 시도해 주세요.';
    } finally {
      mail.busy = false;
      if (current()) signupMailCooldown(mail);
    }
  }
  let recoveryGrant = null, recoveryCompleted = false;
  let identityVersion = 0;
  let pendingIdentity = null;
  let authEventVersion = 0;
  let authIdentityEventVersion = 0;
  let authViewVersion = 0;
  let enteringNote = false;
  let recoveryPending = /(?:^|[?&])reset=1(?:&|$)/.test(location.search.slice(1))
    || /(?:^|[&#])type=recovery(?:&|$)/.test(location.hash);
  let recoveryEventSeen = false;
  const postConfirmKey = 'ojjuda_post_confirm_destination';
  const authQuery = new URLSearchParams(location.search);
  function safeBookingReturn(query) {
    const clean = new URLSearchParams();
    const date = query.get('date'), room = query.get('room'), guests = query.get('guests');
    const timestamp = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? Date.parse(date + 'T00:00:00Z') : NaN;
    if (query.getAll('date').length === 1 && Number.isFinite(timestamp)
        && new Date(timestamp).toISOString().slice(0, 10) === date) clean.set('date', date);
    if (query.getAll('room').length === 1 && ['7576351','7618700','7618711','7618722','7618727','7618739','7618751','7618755','7618764'].includes(room)) clean.set('room', room);
    if (query.getAll('guests').length === 1 && ['all','2','4','6','8'].includes(guests)) clean.set('guests', guests);
    return clean.toString();
  }
  let bookingReturn = authQuery.get('next') === 'byeolcheonji' ? safeBookingReturn(authQuery) : '';
  const validReturnCard = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value || '');
  let returnCard = authQuery.get('next') === 'note' && validReturnCard(authQuery.get('card'))
    ? authQuery.get('card') : null;
  const singleParam = (params, name) => params.getAll(name).length === 1 ? params.get(name) : null;
  const groupQuery = singleParam(authQuery, 'next') === 'groups';
  let groupInvite = groupQuery && validReturnCard(singleParam(authQuery, 'invite')) ? authQuery.get('invite') : null;
  let groupRoom = groupQuery && !groupInvite && validReturnCard(singleParam(authQuery, 'room')) ? authQuery.get('room') : null;
  function restaurantParams(params) {
    const clean = new URLSearchParams(), id = singleParam(params, 'restaurantId');
    if (id && id.length <= 80 && /^[a-z0-9가-힣]+(?:-[a-z0-9가-힣]+)*$/.test(id)) clean.set('restaurantId', id);
    if (singleParam(params, 'from') === 'together') clean.set('from', 'together');
    return clean.toString();
  }
  let restaurantReturn = singleParam(authQuery, 'next') === 'restaurants' ? restaurantParams(authQuery) : '';
  const validWorldTab = value => ['hub', 'group', 'arcade', 'my'].includes(value);
  let worldReturnTab = singleParam(authQuery, 'next') === 'world' && validWorldTab(singleParam(authQuery, 'tab'))
    ? authQuery.get('tab') : null;
  const agitOpener = singleParam(authQuery, 'from');
  const fromAgitSettings = agitOpener === 'agit-settings' && singleParam(authQuery, 'next') === 'world';
  let returnQueryDestination = destinationPath(singleParam(authQuery, 'next')) ? authQuery.get('next') : null;
  // Keep the chosen space when the dialog closes or switches account modes.
  let entryDestination = returnQueryDestination;
  let requestedAuthMode = ['login', 'signup', 'forgot'].includes(authQuery.get('auth'))
    ? authQuery.get('auth') : returnQueryDestination ? 'login' : null;

  const accountEntryMode = requestedAuthMode === 'signup' ? 'signup' : 'login';
  const fromAgit = agitOpener === 'agit' || fromAgitSettings;
  let portalOpener = null;

  function messageFor(error) {
    const text = String(error?.message || error || '').toLowerCase();
    if (text.includes('nickname_unavailable')) return '닉네임을 만들지 못했어요. 잠시 후 다시 시도해 주세요.';
    if (nicknameTaken(error)) return '이미 사용 중인 닉네임이에요. 다른 이름을 입력해 주세요.';
    if (text.includes('invalid_signup_referrer')) return '추천인 정보가 바뀌었어요. 다시 찾아 확인해 주세요.';
    if (text.startsWith('추천인')) return error.message;
    if (text.includes('rejoin_wait_3_days')) return '탈퇴 후 3일(72시간)이 지난 뒤 다시 가입할 수 있어요.';
    if (text.includes('phone_already_registered') || text.includes('member_identity_phone_number_key')) return '이미 가입된 전화번호예요. 기존 계정으로 로그인해 주세요.';
    if (text.includes('invalid_signup_email')) return '이메일 형식 또는 일회용 이메일 주소를 확인해 주세요.';
    if (text.includes('invalid_signup_phone')) return '정상적인 010 휴대전화 번호를 입력해 주세요.';
    if (text.includes('user is banned') || text.includes('account_banned')) return '정지된 계정이에요. 관리자에게 문의해 주세요.';
    if (authMode === 'signup' && text.includes('database error')) return '가입 정보를 확인해 주세요. 탈퇴한 이메일은 72시간 동안 다시 가입할 수 없어요.';
    if (text.includes('recovery_rate_limited')) return '확인 요청이 많아요. 15분 뒤 다시 시도해 주세요.';
    if (text.includes('recovery_expired')) return '확인 시간이 지났거나 이미 사용했어요. 회원정보를 다시 확인해 주세요.';
    if (text.includes('recovery_restart_required')) return '변경 결과를 확인하지 못했어요. 회원정보 확인부터 다시 진행해 주세요.';
    if (text.includes('recovery_password_mismatch')) return '두 비밀번호가 달라요. 다시 확인해 주세요.';
    if (text.includes('invalid_recovery_password')) return '새 비밀번호를 6자 이상으로 입력해 주세요. 너무 긴 비밀번호는 사용할 수 없어요.';
    if (text.includes('recovery_unavailable')) return '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.';
    if (text.includes('invalid_recovery_details')) return '이메일·전화번호·생년월일·성별을 모두 확인해 주세요.';
    if (text.includes('invalid login credentials')) return '이메일이나 비밀번호를 확인해 주세요.';
    if (text.includes('email not confirmed')) return '메일 인증을 마친 뒤 로그인해 주세요.';
    if (text.includes('already registered') || text.includes('already exists')) return '이미 가입된 이메일이에요. 로그인해 주세요.';
    if (text.includes('password') && (text.includes('short') || text.includes('weak') || text.includes('6'))) return '비밀번호를 6자 이상으로 정해 주세요.';
    if (text.includes('rate limit') || text.includes('too many')) return '요청이 많아요. 잠시 후 다시 시도해 주세요.';
    if (text.includes('network') || text.includes('fetch') || text.includes('failed to fetch')) return '서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.';
    if (text.includes('expired') || text.includes('invalid token') || text.includes('session')) return '링크가 만료됐어요. 새 링크를 요청해 주세요.';
    return '처리하지 못했어요. 잠시 후 다시 시도해 주세요.';
  }

  // Keep this IIFE aligned with shared/content/text-length.mjs.
  const nicknameLength = value => [...String(value ?? '').replaceAll('❤️❤️', '♥')].length;
  function syncNicknameLimit() {
    nickname.maxLength = 12 + nickname.value.length - nicknameLength(nickname.value);
  }
  nickname.addEventListener('input', syncNicknameLimit);

  function nicknameTaken(error) {
    const text = String(error?.message || '').toLowerCase();
    return text.includes('nickname') && (error?.code === '23505' || /already|conflict|_key/.test(text));
  }

  function ensureSignupNickname(captureInput = false) {
    if (captureInput) signupNickname = nickname.value.trim();
    if (signupNickname === null) {
      const words = ['구름', '새싹', '고래', '바다', '별빛', '달빛', '바람', '나무', '하늘', '햇살', '노을', '여우', '수달', '라임', '사과', '오리'];
      const alphabet = '0123456789abcdefghjkmnpqrstvwxyz';
      const random = new Uint8Array(11);
      if (window.crypto?.getRandomValues) window.crypto.getRandomValues(random);
      else for (let i = 0; i < random.length; i++) random[i] = Math.floor(Math.random() * 256);
      signupNickname = words[random[0] % words.length]
        + Array.from(random.slice(1), value => alphabet[value % alphabet.length]).join('');
    }
    nickname.value = signupNickname;
    syncNicknameLimit();
    return signupNickname;
  }

  async function canonicalNickname(candidate, isCurrent) {
    const { data, error } = await client.rpc('mask_banned', { t: candidate });
    if (!isCurrent()) return null;
    if (error) throw error;
    if (typeof data !== 'string' || !data.trim() || nicknameLength(data.trim()) > 12)
      throw new Error('nickname_unavailable');
    return data.trim();
  }

  async function prepareSignupNickname(currentView) {
    const name = await canonicalNickname(ensureSignupNickname(), currentView);
    if (name === null) return null;
    signupNickname = nickname.value = name;
    syncNicknameLimit();
    return name;
  }

  function setBusy(value) {
    busy = value;
    referral?.setBusy(value);
    submit.disabled = value;
    form.setAttribute('aria-busy', String(value));
    dialog.querySelectorAll('[data-auth-mode]').forEach(button => { button.disabled = value; });
    forgot.disabled = value;
    $('recovery-reset-button').disabled = value;
    $('back-to-login').disabled = value;
    for (const id of ['nickname', 'email', 'recovery-phone', 'recovery-birth', 'recovery-gender']) $(id).disabled = value;
  }

  function clearRecoveryGrant() {
    recoveryGrant = null;
    $('recovery-reset-button').hidden = true;
  }

  async function recoveryRequest(body) {
    const { data, error } = await client.functions.invoke('member-recovery', { body });
    if (error) {
      let code = 'recovery_unavailable';
      try { code = (await error.context.json()).error || code; } catch {}
      throw new Error(code);
    }
    return data;
  }

  // Identity only: authentication and the validated return destination stay shared.
  function syncEntryIdentity(destination) {
    const spaces = {
      note: {key:'park', name:'오쭈다 마음', copy:'마음이 쉬어가는 오쭈다 마음.', line:'이름 없이 나누는\n오늘의 이야기.'},
      pajang: {key:'pajang', name:'오쭈다 소개팅', copy:'마음이 닿는 오늘의 한마디.', line:'답변으로 시작하는\n새로운 인연.'},
      world: {key:'agit', name:'오쭈다 라운지', copy:'우리 모임의 파티룸. 모이면 신나고, 놀수록 가까워지는 우리.', line:'모이면 신나고,\n놀수록 가까워져요.'}
    };
    setPolicyLinks(destination);
    const space = spaces[destination] || spaces.world;
    dialog.setAttribute('data-entry-space', space.key);
    const text = (id, value) => { const element = $(id); if (element) element.textContent = value; };
    text('account-space-name', space.name);
    text('account-space-line', space.line);
    text('auth-space-copy', space.copy);
    text('front-title', space.name);
    text('front-copy', space.copy);
    text('front-space', space.name);
    text('front-art-caption', space.key === 'agit' ? '오늘도 여기서 만나!' : '나를 위한 작은 쉼표.');
    text('account-art-caption', space.key === 'agit' ? '우리 모임의 파티룸' : '당신의 하루에 작은 쉼표.');
    const browse = $('entry-browse');
    if (browse) browse.href = guestDestinationPath(destination || 'world');
    return space;
  }

  function setAuthMode(mode, notice = '') {
    if (dialog.open && authMode === 'signup') signupNickname = nickname.value.trim();
    authViewVersion++;
    clearSignupMail();
    emailFeedback();
    authMode = mode;
    guardianMode = false; legacyRecovery = false;
    $('signup-identity-slot').innerHTML = '';
    resetGuardian();
    $('park-guardian-code').value = '';
    $('park-guardian-panel').hidden = true;
    if ($('agit-enrollment-notice')) $('agit-enrollment-notice').hidden = true;
    $('age-check-label').hidden = false;
    submit.hidden = false;
    $('guest-browse').hidden = mode !== 'login';
    $('guest-browse').textContent = '둘러보기';
    const guestDestination = pendingDestination || entryDestination || returnQueryDestination || 'world';
    const ageStatement = '만 14세 이상입니다.';
    const pajangAgeNotice = '오쭈다 소개팅은 한국 시간으로 만 19세가 되는 해의 1월 1일부터 이용할 수 있어요.';
    let ageText = $('age-check-text');
    if (!ageText) {
      // An older cached entrance has plain label text. Keep its native input.
      const label = $('age-check-label'), words = [...label.childNodes].filter(node => node.nodeType === 3);
      ageText = document.createElement('span'); ageText.id = 'age-check-text';
      ageText.textContent = words.map(node => node.textContent).join('').trim();
      for (const node of words) node.remove();
      label.append(' ', ageText);
    }
    if (ageText.textContent !== ageStatement) $('age-check').checked = false;
    ageText.textContent = ageStatement;
    const entrySpace = syncEntryIdentity(guestDestination);
    $('guest-browse').href = guestDestinationPath(guestDestination);
    const isSignup = mode === 'signup';
    if (isSignup) {
      prepareSignupFields();
      if (!guardianService()) window.OjjudaGrowthAttribution?.startSignup();
    }
    else referral?.setActive(false);
    const isForgot = mode === 'forgot';
    const isReset = mode === 'reset' || mode === 'direct-reset';
    if (mode !== 'direct-reset') clearRecoveryGrant();
    recoveryCompleted = false;
    password.value = passwordConfirm.value = '';
    const isNickname = mode === 'nickname';
    $('auth-state').hidden = true;
    form.hidden = false;
    tabs.hidden = isForgot || isReset || isNickname;
    dialog.querySelectorAll('[data-auth-mode]').forEach(button => {
      const selected = button.dataset.authMode === mode;
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
    });
    dialog.querySelectorAll('.signup-only').forEach(field => { field.hidden = !isSignup; });
    $('recovery-identity-slot').hidden = true;
    $('legacy-recovery-toggle').hidden = !isForgot;
    $('legacy-recovery-toggle').textContent = '기존 회원정보로 찾기';
    $('guardian-signup-toggle').hidden = !isSignup || !guardianService() || !enrollmentOpen();
    if (isForgot && window.OjjudaIdentity?.fields) $('recovery-birth').max = window.OjjudaIdentity.todayKorea();
    nickname.closest('.field').hidden = !(isSignup || isNickname);
    nickname.setAttribute('aria-describedby', isSignup ? 'nickname-auto-help' : '');
    $('nickname-auto-help').hidden = !isSignup;
    if (isSignup) ensureSignupNickname();
    dialog.querySelector('.email-field').hidden = isReset || isNickname;
    dialog.querySelector('.password-field').hidden = isForgot || isNickname;
    dialog.querySelector('.password-confirm-field').hidden = !isReset;
    passwordConfirm.required = isReset;
    passwordConfirm.disabled = !isReset;
    forgot.hidden = isSignup || isReset || isNickname;
    forgot.textContent = isForgot ? '로그인으로 돌아가기' : '비밀번호를 잊었어요';
    $('password-label').textContent = isReset ? '새 비밀번호' : '비밀번호';
    $('password-confirm-label').textContent = isReset ? '새 비밀번호 확인' : '비밀번호 확인';
    password.autocomplete = isSignup || isReset ? 'new-password' : 'current-password';
    $('auth-title').textContent = isForgot ? '비밀번호 찾기' : isReset ? '새 비밀번호 설정' : isNickname ? '닉네임 정하기' : entrySpace.name;
    $('auth-intro').textContent = isSignup ? (guestDestination === 'pajang' ? pajangAgeNotice : '오쭈다 계정 하나로 함께해요.')
      : isForgot ? '이메일로 비밀번호 재설정 링크를 보내 드려요.'
        : isReset ? '새 비밀번호를 입력하고, 확인 칸에 한 번 더 입력해 주세요.'
          : isNickname ? '오쭈다 마음에서 사용할 닉네임을 정해 주세요.'
          : guestDestination === 'pajang' ? pajangAgeNotice : '오쭈다 계정으로 함께해요.';
    submit.firstChild.textContent = isSignup ? '회원가입 ' : isForgot ? '재설정 메일 보내기 ' : isReset ? '확인 ' : isNickname ? '오쭈다 마음 시작하기 ' : '로그인 ';
    feedback.textContent = notice;
    if ((isSignup || isForgot) && !window.OjjudaIdentity?.fields) feedback.textContent = '회원정보 입력 화면을 불러오지 못했어요. 다시 시도해 주세요.';
    submit.disabled = busy || !client || ((isSignup || isForgot) && !window.OjjudaIdentity);
    if (isSignup && window.OjjudaIdentity?.fields) {
      $('signup-identity-slot').hidden = true;
      syncReferralVisibility();
      syncGuardianSignup();
    }
  }

  function showDialog() {
    if (!dialog.open) dialog.showModal();
  }

  function openAuth(mode, destination) {
    if (destinationPath(destination)) entryDestination = destination;
    pendingDestination = entryDestination || returnQueryDestination;
    setAuthMode(mode);
    showDialog();
    if (!client) {
      feedback.textContent = '로그인 연결을 불러오지 못했어요. 잠시 후 새로고침해 주세요.';
      submit.disabled = true;
      return;
    }
    submit.disabled = busy || (['signup', 'forgot'].includes(mode) && !window.OjjudaIdentity);
    ((mode === 'nickname' || mode === 'signup') ? nickname : mode === 'reset' ? password : email)?.focus({ preventScroll: true });
  }

  function showState(title, body, buttonText = '로그인 화면으로') {
    authViewVersion++;
    clearSignupMail();
    password.value = passwordConfirm.value = '';
    clearRecoveryGrant();
    recoveryCompleted = false;
    authMode = 'state';
    $('auth-title').textContent = title;
    $('auth-intro').textContent = '';
    tabs.hidden = true;
    form.hidden = true;
    $('auth-state').hidden = false;
    $('guest-browse').hidden = true;
    $('auth-state-message').textContent = body;
    $('back-to-login').textContent = buttonText;
    showDialog();
  }

  function destinationPath(key) {
    if (!Object.hasOwn(destinations, key)) return null;
    if (key === 'world' && fromAgitSettings) return '/world.html?tab=my';
    if (key === 'world' && worldReturnTab) return '/world.html?tab=' + worldReturnTab;
    if (key === 'groups' && groupInvite) return destinations.groups + '#invite=' + groupInvite;
    if (key === 'groups' && groupRoom) return destinations.groups + '#room=' + groupRoom;
    if (key === 'restaurants' && restaurantReturn) return destinations.restaurants + '&' + restaurantReturn;
    if (key === 'byeolcheonji' && bookingReturn) return destinations[key] + '?' + bookingReturn;
    return destinations[key];
  }

  function guestDestinationPath(key) {
    if (key === 'restaurants') return '/games/certified-restaurants/' + (restaurantReturn ? '?' + restaurantReturn : '');
    if (key === 'pajang') return window.OjjudaInvite?.withReferral('/pajang/') || '/pajang/';
    return destinationPath(key) + (key === 'note' ? '?guest=1' : '');
  }

  function returnToPajangGuest() {
    // Only a verified same-origin Pajang opener may use the previous history
    // entry. A pasted login URL or a new tab returns to the canonical entrance.
    let fromPajang = false;
    try {
      const opener = new URL(document.referrer);
      fromPajang = opener.origin === location.origin
        && ['/pajang/', '/pajang/index.html', '/features/pajang/', '/features/pajang/index.html'].includes(opener.pathname);
    } catch { /* No referrer is normal for a direct visit. */ }
    if (fromPajang && history.length > 1) history.back();
    else location.replace(guestDestinationPath('pajang'));
  }

  function authReturnUrl(destination) {
    const url = new URL('/', location.href);
    if (!destinationPath(destination)) return url;
    url.searchParams.set('next', destination);
    if (destination === 'world' && fromAgitSettings) url.searchParams.set('from', 'agit-settings');
    if (destination === 'world' && worldReturnTab) url.searchParams.set('tab', worldReturnTab);
    if (destination === 'groups' && groupInvite) url.searchParams.set('invite', groupInvite);
    else if (destination === 'groups' && groupRoom) url.searchParams.set('room', groupRoom);
    if (destination === 'restaurants') for (const [key, value] of new URLSearchParams(restaurantReturn)) url.searchParams.set(key, value);
    if (destination === 'note' && returnCard) url.searchParams.set('card', returnCard);
    if (destination === 'byeolcheonji') for (const [key, value] of new URLSearchParams(bookingReturn)) url.searchParams.set(key, value);
    return url;
  }

  function clearRecoveryLocation() {
    const url = authReturnUrl(pendingDestination || entryDestination || returnQueryDestination);
    // Remove recovery credentials while retaining only the validated return route.
    history.replaceState(history.state, '', location.pathname + url.search);
  }

  function rememberAfterEmail(destination, address) {
    if (!destinationPath(destination)) return;
    try {
      sessionStorage.setItem(postConfirmKey, JSON.stringify({
        destination, card: destination === 'note' ? returnCard : null,
        booking: destination === 'byeolcheonji' ? bookingReturn : null,
        invite: destination === 'groups' ? groupInvite : null,
        room: destination === 'groups' ? groupRoom : null,
        restaurant: destination === 'restaurants' ? restaurantReturn : null,
        worldTab: destination === 'world' ? worldReturnTab : null,
        email: address.toLowerCase(), expiresAt: Date.now() + 2 * 60 * 60 * 1000
      }));
    } catch { /* The redirect query still carries the chosen destination. */ }
  }

  function savedDestination(user) {
    try {
      const stored = JSON.parse(sessionStorage.getItem(postConfirmKey) || 'null');
      if (stored?.expiresAt > Date.now() && stored.email === String(user?.email || '').toLowerCase()
          && destinationPath(stored.destination)) {
        if (!returnCard && stored.destination === 'note' && validReturnCard(stored.card)) returnCard = stored.card;
        if (!bookingReturn && stored.destination === 'byeolcheonji' && typeof stored.booking === 'string') bookingReturn = safeBookingReturn(new URLSearchParams(stored.booking));
        if (!groupInvite && stored.destination === 'groups' && validReturnCard(stored.invite)) groupInvite = stored.invite;
        if (!groupInvite && !groupRoom && stored.destination === 'groups' && validReturnCard(stored.room)) groupRoom = stored.room;
        if (!restaurantReturn && stored.destination === 'restaurants' && typeof stored.restaurant === 'string') restaurantReturn = restaurantParams(new URLSearchParams(stored.restaurant));
        if (!worldReturnTab && stored.destination === 'world' && validWorldTab(stored.worldTab)) worldReturnTab = stored.worldTab;
        return stored.destination;
      }
    } catch { /* The session store can be unavailable or empty. */ }
    return null;
  }

  function resumedDestination(user) {
    return returnQueryDestination || savedDestination(user);
  }

  function clearReturnDestination() {
    returnQueryDestination = null;
    returnCard = null;
    bookingReturn = '';
    groupInvite = null;
    groupRoom = null;
    restaurantReturn = '';
    worldReturnTab = null;
    try { sessionStorage.removeItem(postConfirmKey); } catch { /* Ignore unavailable storage. */ }
    const url = new URL(location.href);
    if (url.searchParams.has('next')) {
      url.searchParams.delete('next');
      url.searchParams.delete('card');
      url.searchParams.delete('date');
      url.searchParams.delete('room');
      url.searchParams.delete('guests');
      url.searchParams.delete('invite');
      url.searchParams.delete('tab');
      if (authQuery.get('next') === 'restaurants') url.searchParams.delete('restaurantId');
      if (authQuery.get('next') === 'restaurants' || fromAgit) url.searchParams.delete('from');
      history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    }
  }

  function goToDestination(key, replace = true) {
    if (session?.user?.app_metadata?.agit_guardian_account === true || session?.user?.role === 'agit_junior') {
      clearReturnDestination();
      location[replace ? 'replace' : 'assign']('/agit/junior/');
      return;
    }
    if (session?.user?.app_metadata?.park_guardian_account === true || session?.user?.role === 'park_junior') {
      const card = key === 'note' ? returnCard : null;
      clearReturnDestination();
      location[replace ? 'replace' : 'assign']('/park/' + (card ? '?card=' + encodeURIComponent(card) : ''));
      return;
    }
    const path = destinationPath(key);
    if (key === 'note') {
      void enterNote(undefined, replace);
    } else if (path) {
      clearReturnDestination();
      // Authentication is an intermediate step, not a page to revisit on Back.
      location[replace ? 'replace' : 'assign'](path);
    }
  }

  function showNicknameSetup(candidate, notice) {
    openAuth('nickname', 'note');
    nickname.value = candidate || '';
    syncNicknameLimit();
    feedback.textContent = notice;
    nickname.focus();
  }

  function nicknameIssue(error) {
    const code = String(error?.code || '');
    const detail = String(error?.message || '').toLowerCase();
    return code === '23505' || code === '22023'
      || /nickname|banned|forbidden|금지|닉네임/.test(detail);
  }

  async function enterNote(overrideNickname, replace = true) {
    if (enteringNote) return;
    if (!client || !session?.user) {
      openAuth('login', 'note');
      return;
    }
    enteringNote = true;
    const expectedUserId = session.user.id;
    const expectedIdentityVersion = identityVersion;
    const expectedAuthEventVersion = authIdentityEventVersion;
    const expectedViewVersion = authViewVersion;
    const noteButton = document.querySelector('[data-destination="note"]');
    if (noteButton) noteButton.disabled = true;
    const release = () => { if (noteButton) noteButton.disabled = false; enteringNote = false; };
    const accountChanged = () => session?.user?.id !== expectedUserId || identityVersion !== expectedIdentityVersion
      || authIdentityEventVersion !== expectedAuthEventVersion || authViewVersion !== expectedViewVersion;
    try {
      const { data: identity, error: identityError } = await verifyCurrentUser();
      if (accountChanged()) return;
      if (identityError && (identityError.status >= 500 || identityError.status === 429 || identityError.name === 'AuthRetryableFetchError')) {
        const notice = '지금은 계정을 확인할 수 없어요. 잠시 후 다시 시도해 주세요.';
        if (overrideNickname !== undefined) {
          feedback.textContent = notice;
        } else {
          showState('오쭈다 마음 연결을 다시 확인해 주세요', notice, '다시 시도');
          authMode = 'note-retry';
          $('guest-browse').hidden = true;
          $('back-to-login').focus();
        }
        return;
      }
      if (identityError || !identity?.user || identity.user.id !== session.user.id) {
        applySession(null);
        openAuth('login', 'note');
        feedback.textContent = '로그인을 다시 확인해 주세요.';
        return;
      }
      let candidate = overrideNickname === undefined
        ? String(identity.user.user_metadata?.nickname || '').trim()
        : String(overrideNickname).trim();
      if (overrideNickname !== undefined) {
        const name = await canonicalNickname(candidate, () => !accountChanged());
        if (name === null || accountChanged()) return;
        candidate = nickname.value = name;
        syncNicknameLimit();
      }
      const { data, error } = await client.rpc('ensure_member_for_note', { p_nickname: candidate });
      if (accountChanged()) return;
      if (error) {
        showNicknameSetup(candidate, nicknameIssue(error)
          ? '사용할 수 없는 닉네임이에요. 다른 이름을 입력해 주세요.'
          : '오쭈다 마음 연결에 실패했어요. 잠시 후 다시 시도해 주세요.');
        return;
      }
      if (data !== true) {
        showNicknameSetup(candidate, '오쭈다 마음 연결을 확인하지 못했어요. 다시 시도해 주세요.');
        return;
      }
      const { data: profile, error: profileError } = await client.from('profiles')
        .select('id,nickname').eq('id', expectedUserId).maybeSingle();
      if (accountChanged()) return;
      if (profileError || profile?.id !== expectedUserId || typeof profile.nickname !== 'string'
          || !profile.nickname.trim() || nicknameLength(profile.nickname) > 12) {
        showNicknameSetup(candidate, '저장한 닉네임을 확인하지 못했어요. 다시 시도해 주세요.');
        return;
      }
      nickname.value = profile.nickname;
      syncNicknameLimit();
      $('account-badge').textContent = `${profile.nickname}님`;
      const notePath = destinations.note + (returnCard ? `?card=${encodeURIComponent(returnCard)}` : '');
      clearReturnDestination();
      location[replace ? 'replace' : 'assign'](notePath);
    } catch (error) {
      console.warn('노트 회원 준비 실패:', error);
      if (accountChanged()) return;
      showNicknameSetup(overrideNickname || String(session.user.user_metadata?.nickname || ''),
        '오쭈다 마음 연결에 실패했어요. 잠시 후 다시 시도해 주세요.');
    } finally {
      release();
    }
  }

  function resolveAuthEntry(user) {
    if (requestedAuthMode) {
      const mode = requestedAuthMode;
      requestedAuthMode = null;
      const url = new URL(location.href);
      url.searchParams.delete('auth');
      history.replaceState(history.state, '', url.pathname + url.search + url.hash);
      // Existing sessions resume the chosen space; recovery links take priority.
      if ((!user || mode === 'forgot') && !recoveryPending) openAuth(mode, returnQueryDestination);
    }
    resumeAfterConfirmation(user);
  }

  function resumeAfterConfirmation(user) {
    if (!user || busy || dialog.open || recoveryPending) return;
    const destination = resumedDestination(user);
    if (destination) goToDestination(destination);
  }

  function renderAccount() {
    $('account-loading').hidden = authReady;
    const user = session?.user;
    accountActions.hidden = !authReady || Boolean(user);
    signedInActions.hidden = !authReady || !user;
    if (user) {
      const label = String(user.user_metadata?.nickname || '').trim();
      $('account-badge').textContent = label ? `${label}님` : '내 계정';
    } else {
      $('account-badge').textContent = '내 계정';
    }
  }

  function verifyCurrentUser() {
    if (pendingIdentity) return pendingIdentity;
    const request = client.auth.getUser().finally(() => {
      if (pendingIdentity === request) pendingIdentity = null;
    });
    pendingIdentity = request;
    return request;
  }

  async function checkAdminDownload(expectedId, version) {
    const current = () => identityVersion === version && session?.user?.id === expectedId;
    try {
      const {data:identity,error:identityError} = await verifyCurrentUser();
      if (!current() || identityError || identity?.user?.id !== expectedId) return;
      const {data,error} = await client.rpc('is_admin');
      if (current() && adminLink) adminLink.hidden = error != null || data !== true;
    } catch { /* Keep the link hidden if authorization cannot be confirmed. */ }
  }

  function applySession(next) {
    const oldId = session?.user?.id || null;
    const newId = next?.user?.id || null;
    session = next || null;
    authReady = true;
    if (oldId !== newId) {
      identityVersion++;
      pendingIdentity = null;
      if (adminLink) adminLink.hidden = true;
      if (newId && !next.user.is_anonymous) void checkAdminDownload(newId, identityVersion);
    }
    renderAccount();
    if (window.OjjudaIdentity?.fields) {
      if (authMode === 'signup' && dialog.open) prepareSignupFields();
      window.OjjudaPortalAvailability?.ready();
    } else window.OjjudaPortalAvailability?.fail('일부 로그인 기능을 불러오지 못했어요. 다시 시도하거나 손님으로 둘러보세요.');
  }

  function validEmail(value) {
    return /^\S+@\S+\.\S+$/.test(value);
  }

  async function submitForm(event) {
    event.preventDefault();
    if (['signup', 'forgot'].includes(authMode) && !window.OjjudaIdentity?.fields) {
      feedback.textContent = '회원정보 입력 화면을 불러오지 못했어요. 다시 시도해 주세요.';
      return;
    }
    if (busy || !client) return;
    feedback.textContent = '';
    emailFeedback();
    const address = email.value.trim();
    const secret = password.value;
    let guardianCode = null;
    const service = guardianService();
    if (service && guardianMode) {
      try {
        const birth = signupBirth();
        if (birth.age >= 14) { feedback.textContent = '만 14세 이상은 일반 회원가입을 선택해 주세요.'; return; }
        if (birth.age < 14) {
          if (!guardianMatches(birth.birthDate)) {
            feedback.textContent = '보호자가 받은 가입 코드를 먼저 확인해 주세요.';
            $('park-guardian-code').focus();
            return;
          }
          guardianCode = verifiedGuardian.code;
        }
      } catch (error) {
        feedback.textContent = error.message;
        if (error.field) $(`signup-${error.field}`)?.focus();
        return;
      }
    }
    const isPasswordReset = authMode === 'reset' || authMode === 'direct-reset';
    if (authMode === 'direct-reset' && (!recoveryGrant || Date.now() >= recoveryGrant.expiresAt)) {
      setAuthMode('forgot', messageFor('recovery_expired')); return;
    }
    let signupIdentity = null, recoveryDetails = null, signupReferrer = null;
    if (authMode === 'signup' || authMode === 'nickname') {
      const name = authMode === 'signup' ? ensureSignupNickname(true) : nickname.value.trim();
      if (!name || nicknameLength(name) > 12) {
        feedback.textContent = '닉네임을 1~12자로 입력해 주세요.';
        nickname.focus();
        return;
      }
    }
    if (!isPasswordReset && authMode !== 'nickname' && (authMode === 'signup'
      ? !window.OjjudaIdentity.validSignupEmail(address) : !validEmail(address))) {
      emailFeedback(!address ? '이메일을 입력해 주세요.' : authMode === 'signup'
        ? '올바른 이메일을 입력해 주세요. 일회용 이메일은 가입할 수 없어요.' : '이메일 주소를 확인해 주세요.');
      return;
    }
    if (authMode === 'forgot' && legacyRecovery) {
      const phoneInput = $('recovery-phone'), birthInput = $('recovery-birth'), genderInput = $('recovery-gender');
      let phone;
      try { phone = window.OjjudaIdentity.normalizePhone(phoneInput.value); }
      catch (error) { feedback.textContent = error.message; phoneInput.focus(); return; }
      const birth = birthInput.value, gender = genderInput.value;
      try {
        if (!/^(?:19|20)\d{2}-\d{2}-\d{2}$/.test(birth)) throw new Error('생년월일을 확인해 주세요.');
        const code = String((birth.startsWith('19') ? 1 : 3) + (gender === 'female' ? 1 : 0));
        window.OjjudaIdentity.parseBirth(birth.slice(2).replaceAll('-', ''), code, undefined, false);
      } catch (error) { feedback.textContent = error.message; birthInput.focus(); return; }
      if (!['male', 'female'].includes(gender)) {
        feedback.textContent = '성별을 선택해 주세요.';
        genderInput.focus();
        return;
      }
      recoveryDetails = { email: address, phone, birth_date: birth, gender };
    }
    if (authMode !== 'forgot' && authMode !== 'nickname' && secret.length < 6) {
      feedback.textContent = '비밀번호는 6자 이상으로 입력해 주세요.';
      password.focus();
      return;
    }
    if ((isPasswordReset || guardianCode) && secret !== passwordConfirm.value) {
      feedback.textContent = passwordConfirm.value ? '두 비밀번호가 달라요. 다시 확인해 주세요.' : '비밀번호 확인을 입력해 주세요.';
      passwordConfirm.focus();
      return;
    }
    if (authMode === 'signup') {
      prepareSignupFields();
      try {
        if (guardianCode) signupIdentity = window.OjjudaIdentity.read(form, 'signup', true, 12);
        if (!guardianCode) {
          if(window.OjjudaInvite?.pending()&&!referral)throw Error('추천인 입력 화면을 불러오지 못했어요. 새로고침한 뒤 다시 가입해 주세요.');
          signupReferrer = referral?.read() || null;
        }
      } catch (error) {
        feedback.textContent = error.message;
        if (error.field) $(`signup-${error.field}`)?.focus();
        return;
      }
      if (!guardianCode && !$('age-check').checked) {
        feedback.textContent = '만 14세 이상인지 확인해 주세요.';
        $('age-check').focus();
        return;
      }
      if (!$('policy-check').checked) {
        feedback.textContent = '이용약관과 개인정보처리방침에 동의해 주세요.';
        $('policy-check').focus();
        return;
      }
    }

    const requestView = authViewVersion;
    const currentView = () => dialog.open && authViewVersion === requestView;
    const requestIdentity = identityVersion, requestAuthEvent = authIdentityEventVersion;
    const currentSignup = () => {
      if (!currentView()) return false;
      if (identityVersion === requestIdentity && authIdentityEventVersion === requestAuthEvent) return true;
      feedback.textContent = '로그인 상태가 바뀌었어요. 다시 확인해 주세요.';
      return false;
    };
    let duplicateNickname = false;
    setBusy(true);
    try {
      if (authMode === 'login') {
        const { data, error } = await client.auth.signInWithPassword({ email: address, password: secret });
        if (!currentView()) return;
        if (error) throw error;
        if (!data?.session?.user) throw new Error('missing_session');
        applySession(data.session);
        const destination = pendingDestination || entryDestination || resumedDestination(data.session.user) || 'world';
        pendingDestination = null;
        dialog.close();
        goToDestination(destination);
      } else if (authMode === 'signup') {
        if (!guardianCode) await referral?.verify(signupReferrer);
        if (!currentSignup()) return;
        const name = guardianCode ? ensureSignupNickname(true) : await prepareSignupNickname(currentSignup);
        if (!currentSignup() || !name) return;
        const destination = pendingDestination || entryDestination || 'world';
        const confirmationUrl = authReturnUrl(destination);
        let campaignMetadata = {};
        if (!guardianCode) {
          try { campaignMetadata = await window.OjjudaGrowthAttribution?.signupMetadata() || {}; } catch {}
        }
        if (!currentSignup()) return;
        const { data, error } = await client.auth.signUp({
          email: address,
          password: secret,
          options: {
            data: {
              nickname: name,
              terms_version: guardianCode ? service + '-guardian-v1' : termsVersion,
              agreed_at: new Date().toISOString(),
              ...(guardianCode ? { birth_yymmdd: signupIdentity.birthSix, gender_code: signupIdentity.genderCode,
                phone_number: signupIdentity.phone, [service + '_signup']: true, [service + '_guardian_code']: guardianCode } : { age_14_or_older: true }),
              ...campaignMetadata,
              ...(signupReferrer?.code ? {referrer_code:signupReferrer.code}
                : signupReferrer ? { referrer_id: signupReferrer.id, referrer_nickname: signupReferrer.nickname } : {})
            },
            emailRedirectTo: confirmationUrl.href
          }
        });
        if(!error)window.OjjudaInvite?.clear();
        if (!currentView()) return;
        if (error) throw error;
        resetGuardian();
        $('park-guardian-code').value = '';
        signupNickname = null;
        referral?.reset();
        for (const input of $('signup-identity-slot').querySelectorAll('input')) input.value = '';
        $('signup-result').textContent = '';
        if (data?.session?.user) {
          applySession(data.session);
          pendingDestination = null;
          dialog.close();
          if (guardianCode && service === 'agit') location.replace('/agit/junior/');
          else if (guardianCode) location.replace('/park/' + (returnCard ? '?card=' + encodeURIComponent(returnCard) : ''));
          else goToDestination(destination);
        } else {
          rememberAfterEmail(destination, address);
          pendingDestination = null;
          showSignupMail(address, confirmationUrl.href);
        }
      } else if (authMode === 'nickname') {
        await enterNote(nickname.value.trim());
      } else if (authMode === 'forgot' && !legacyRecovery) {
        const redirectTo = authReturnUrl(pendingDestination || entryDestination || returnQueryDestination);
        const { error } = await client.auth.resetPasswordForEmail(address, { redirectTo: redirectTo.href });
        if (!currentView()) return;
        if (error) throw error;
        showState('이메일을 확인해 주세요', '가입한 이메일이라면 비밀번호 재설정 링크를 받을 수 있어요. 받은편지함·스팸함을 확인해 주세요.');
      } else if (authMode === 'forgot') {
        const data = await recoveryRequest({ action: 'check', ...recoveryDetails });
        if (!currentView()) return;
        if (data?.verified === false) { feedback.textContent = '회원정보가 일치하지 않아요. 입력한 네 가지 정보를 확인해 주세요.'; return; }
        if (data?.verified !== true || !/^[a-f0-9]{64}$/.test(data.reset_token)) throw new Error('recovery_unavailable');
        for (const id of ['recovery-phone', 'recovery-birth', 'recovery-gender']) $(id).value = '';
        showState('회원정보를 확인했어요', '초기화를 누르면 새 비밀번호를 설정할 수 있어요. 5분 안에 진행해 주세요.', '정보 다시 확인');
        recoveryGrant = { token: data.reset_token, expiresAt: Date.now() + 300000 };
        $('recovery-reset-button').hidden = false;
      } else if (authMode === 'direct-reset') {
        const grant = recoveryGrant;
        const data = await recoveryRequest({ action: 'reset', token: grant.token, password: secret, password_confirmation: passwordConfirm.value });
        if (!currentView() || recoveryGrant !== grant) return;
        if (data?.reset !== true) throw new Error('recovery_restart_required');
        recoveryPending = false;
        clearRecoveryLocation();
        showState('비밀번호가 바뀌었어요', '새 비밀번호로 다시 로그인해 주세요.', '로그인하기');
        recoveryCompleted = true;
      } else if (authMode === 'reset') {
        const { data, error } = await client.auth.updateUser({ password: secret });
        if (!currentView()) return;
        if (error) throw error;
        recoveryPending = false;
        clearRecoveryLocation();
        if (data?.user) applySession({ ...(session || {}), user: data.user });
        showState('비밀번호가 바뀌었어요', '로그인했던 곳으로 돌아갈 수 있어요.', '돌아가기');
      }
    } catch (error) {
      console.warn('계정 처리 실패:', error);
      if (!currentView()) return;
      duplicateNickname = nicknameTaken(error);
      if (authMode === 'direct-reset' && !/invalid_recovery_password|recovery_password_mismatch/.test(error.message || '')) setAuthMode('forgot', messageFor(error));
      else if (guardianCode && /database error|guardian/i.test(error?.message || '')) {
        resetGuardian();
        syncGuardianSignup();
        feedback.textContent = '가입 정보를 확인해 주세요. 보호자가 신청한 이메일과 생년월일, 사용하지 않은 코드가 필요해요.';
        $('park-guardian-code').focus();
      } else if (authMode === 'forgot' && signupEmailError(error)) emailFeedback('이메일 주소를 확인해 주세요.');
      else if (authMode === 'signup' && !duplicateNickname && signupEmailError(error)) {
        emailFeedback(['email_exists','user_already_exists'].includes(error?.code) || /already (registered|exists)/i.test(error?.message || '')
          ? '이미 가입된 이메일이에요. 로그인해 주세요.' : '사용할 수 있는 이메일 주소를 확인해 주세요.');
      } else feedback.textContent = messageFor(error);
    } finally {
      if (authViewVersion === requestView) {
        password.value = '';
        passwordConfirm.value = '';
      }
      setBusy(false);
      if (duplicateNickname && currentView()) nickname.focus();
    }
  }

  document.querySelectorAll('[data-open-auth]').forEach(button => {
    button.addEventListener('click', () => { portalOpener = button; openAuth(button.dataset.openAuth); });
  });
  document.querySelectorAll('[data-destination]').forEach(button => {
    button.addEventListener('click', event => {
      const target = button.dataset.destination;
      if (!destinationPath(target)) return;
      event.preventDefault();
      if (session?.user) goToDestination(target, false);
      else { portalOpener = button; openAuth('login', target); }
    });
  });
  dialog.querySelectorAll('[data-auth-mode]').forEach(button => {
    button.addEventListener('click', () => {
      if (button.dataset.authMode !== authMode) setAuthMode(button.dataset.authMode);
    });
  });
  tabs.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
    const buttons = Array.from(tabs.querySelectorAll('[data-auth-mode]'));
    const current = buttons.indexOf(event.target);
    if (current < 0 || busy) return;
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
      : (current + (event.key === 'ArrowLeft' ? -1 : 1) + buttons.length) % buttons.length;
    event.preventDefault();
    if (buttons[index].dataset.authMode !== authMode) setAuthMode(buttons[index].dataset.authMode);
    buttons[index].focus();
  });

  function cancelAuth() {
    dialog.close();
    // Only deliberate dismissal returns to the opener. Successful login and
    // recovery may also close this dialog while choosing their own destination.
    if (!portalOpener && returnQueryDestination === 'pajang') {
      returnToPajangGuest();
      return;
    }
    if (!portalOpener && returnQueryDestination === 'world' && fromAgit) {
      const origin = fromAgitSettings ? '/world.html?tab=my#agit-settings-' : '/world.html?tab=hub#agit-entry-';
      location.replace(origin + accountEntryMode);
      return;
    }
    if (!portalOpener && returnQueryDestination === 'restaurants') {
      location.replace(guestDestinationPath('restaurants'));
      return;
    }
    if (!portalOpener && returnQueryDestination === 'groups' && (groupInvite || groupRoom)) {
      location.replace(destinationPath('groups'));
      return;
    }
    const trigger = portalOpener || Array.from(document.querySelectorAll('[data-open-auth]'))
      .find(button => button.dataset.openAuth === accountEntryMode && button.getClientRects().length);
    trigger?.focus();
    portalOpener = null;
  }
  dialog.querySelector('[data-close-dialog]').addEventListener('click', cancelAuth);
  for (const id of ['guest-browse', 'entry-browse']) $(id)?.addEventListener('click', event => {
    if ((pendingDestination || entryDestination || returnQueryDestination) !== 'pajang'
        || event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    returnToPajangGuest();
  });
  dialog.addEventListener('cancel', event => { event.preventDefault(); cancelAuth(); });
  $('park-guardian-verify').addEventListener('click', verifyGuardian);
  $('signup-referral-toggle').addEventListener('click', () => {
    if (busy || authMode !== 'signup' || guardianMode) return;
    referralExpanded = true; syncReferralVisibility();
  });
  $('guardian-signup-toggle').addEventListener('click', () => {
    if (busy || !guardianService() || !enrollmentOpen()) return;
    guardianMode = !guardianMode; resetGuardian();
    $('signup-identity-slot').innerHTML = ''; $('park-guardian-code').value = '';
    prepareSignupFields(); (guardianMode ? $('signup-birth') : nickname).focus();
  });
  $('legacy-recovery-toggle').addEventListener('click', () => {
    if (busy || authMode !== 'forgot') return;
    legacyRecovery = !legacyRecovery;
    $('recovery-identity-slot').hidden = !legacyRecovery;
    $('legacy-recovery-toggle').textContent = legacyRecovery ? '이메일로 찾기' : '기존 회원정보로 찾기';
    $('auth-intro').textContent = legacyRecovery ? '기존에 등록한 이메일·전화번호·생년월일·성별을 입력해 주세요.' : '이메일로 비밀번호 재설정 링크를 보내 드려요.';
    submit.firstChild.textContent = legacyRecovery ? '회원정보 확인 ' : '재설정 메일 보내기 ';
    feedback.textContent = ''; (legacyRecovery ? $('recovery-phone') : email).focus();
  });
  form.addEventListener('input', event => {
    if (event.target === email) emailFeedback();
    if (event.target.id === 'age-check' && event.target.checked && guardianService() === 'agit' && !guardianMode) window.OjjudaGrowthAttribution?.startSignup();
    if (!guardianMode || !guardianService() || !['signup-birth', 'signup-code', 'park-guardian-code'].includes(event.target.id)) return;
    resetGuardian();
    feedback.textContent = '';
    syncGuardianSignup();
  });
  dialog.addEventListener('click', event => { if (event.target === dialog) cancelAuth(); });
  dialog.addEventListener('close', () => {
    // A login can close this dialog and immediately reopen it for a nickname retry.
    if (dialog.open) return;
    clearSignupMail();
    clearRecoveryGrant();
    resetGuardian();
    recoveryCompleted = false;
    form.reset();
    emailFeedback();
    signupNickname = null;
    referral?.reset(); referral?.setActive(false); referralExpanded = false;
    $('signup-identity-slot').innerHTML = '';
    feedback.textContent = '';
    if ($('signup-result')) $('signup-result').textContent = '';
    pendingDestination = null;
  });
  forgot.addEventListener('click', () => {
    if (authMode === 'forgot') { setAuthMode('login'); return; }
    setAuthMode('forgot');
    email.focus();
  });
  resendButton?.addEventListener('click', resendSignupMail);
  $('back-to-login').addEventListener('click', () => {
    if (authMode === 'note-retry') { void enterNote(); return; }
    if (recoveryGrant) { setAuthMode('forgot'); email.focus(); }
    else if (recoveryCompleted) { setAuthMode('login'); email.focus(); }
    else if (!recoveryPending && session?.user) {
      const destination = pendingDestination || entryDestination || resumedDestination(session.user) || 'world';
      dialog.close();
      goToDestination(destination);
    } else {
      setAuthMode('login');
      email.focus();
    }
  });
  $('recovery-reset-button').addEventListener('click', () => {
    if (busy) return;
    if (!recoveryGrant || Date.now() >= recoveryGrant.expiresAt) setAuthMode('forgot', messageFor('recovery_expired'));
    else { setAuthMode('direct-reset'); password.focus(); }
  });
  form.addEventListener('submit', submitForm);
  logoutButton.addEventListener('click', async () => {
    if (!client || logoutButton.disabled) return;
    logoutButton.disabled = true;
    try {
      const { error } = await client.auth.signOut();
      if (error) throw error;
      applySession(null);
      clearReturnDestination();
    } catch (error) {
      console.warn('로그아웃 실패:', error);
      alert('로그아웃하지 못했어요. 잠시 후 다시 시도해 주세요.');
    } finally {
      logoutButton.disabled = false;
    }
  });

  if (!client) {
    authReady = true;
    renderAccount();
    resolveAuthEntry(null);
    window.OjjudaPortalAvailability?.fail();
    console.error('오쭈다 계정 연결 정보를 확인해 주세요.');
  } else {
    client.auth.onAuthStateChange((event, current) => {
      if ((session?.user?.id || null) !== (current?.user?.id || null)) authIdentityEventVersion++;
      authEventVersion++;
      // Supabase warns against awaiting another auth operation in this callback.
      setTimeout(() => {
        applySession(current);
        if (event === 'PASSWORD_RECOVERY') {
          recoveryEventSeen = true;
          recoveryPending = true;
          openAuth('reset');
        } else if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') {
          resolveAuthEntry(current?.user);
        }
      }, 0);
    });
    const initialVersion = authEventVersion;
    client.auth.getSession().then(({ data, error }) => {
      if (authEventVersion === initialVersion) {
        applySession(error ? null : data?.session);
        resolveAuthEntry(error ? null : data?.session?.user);
        if (error) window.OjjudaPortalAvailability?.fail();
      }
      if (recoveryPending && !recoveryEventSeen) {
        setTimeout(() => {
          if (recoveryEventSeen || dialog.open) return;
          if (session?.user) openAuth('reset');
          else {
            openAuth('forgot');
            feedback.textContent = '링크가 만료됐어요. 새 링크를 요청해 주세요.';
          }
        }, 0);
      }
    }).catch(error => {
      console.warn('세션 확인 실패:', error);
      if (authEventVersion !== initialVersion) return;
      applySession(null);
      resolveAuthEntry(null);
      window.OjjudaPortalAvailability?.fail();
      if (recoveryPending) {
        openAuth('forgot');
        feedback.textContent = '링크를 확인하지 못했어요. 새 링크를 요청해 주세요.';
      }
    });
  }
})();

