(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const list = $('groups'), status = $('status');
  let client, accountId, reporting, actionPending = false, revision = 0;
  const login = '/?auth=login&next=world';
  const isJunior = user => user.role === 'agit_junior' || user.app_metadata?.agit_guardian_account === true;

  function makeButton(text, handler) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.addEventListener('click', handler);
    return button;
  }
  function showGroup(group) {
    const row = document.createElement('li');
    const name = document.createElement('h3'), description = document.createElement('p');
    name.textContent = group.name;
    description.textContent = group.description || '';
    const controls = document.createElement('div');
    controls.className = 'controls';
    controls.append(makeButton('숨기기', () => moderateGroup(group.id, row)), makeButton('신고', () => {
      reporting = { id: group.id, row };
      $('report').returnValue = '';
      $('report').showModal();
    }));
    row.append(name, description, controls);
    list.append(row);
  }
  async function moderateGroup(id, row, reason) {
    if (actionPending || !accountId) return;
    actionPending = true;
    try {
      const result = reason
        ? await client.rpc('agit_junior_report_group', { p_group_id: id, p_reason: reason })
        : await client.rpc('agit_junior_hide_group', { p_group_id: id });
      if (result.error) throw result.error;
      row.remove();
      status.textContent = reason ? '운영자에게 신고했어요. 이 모임은 내 목록에서 숨겼어요.' : '내 목록에서 모임을 숨겼어요.';
    } catch { status.textContent = '처리하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'; }
    finally { actionPending = false; }
  }
  async function load() {
    const request = ++revision;
    accountId = null;
    reporting = null;
    list.replaceChildren();
    $('retry').hidden = true;
    $('account').hidden = true;
    status.textContent = '계정을 확인하고 있어요.';
    try {
      client ??= await window.OjjudaGetClient();
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      if (request !== revision) return;
      if (!data.session) { location.replace(login); return; }
      const identity = await client.auth.getUser();
      if (identity.error || !identity.data.user) throw Error('user_unavailable');
      if (request !== revision) return;
      if (!isJunior(identity.data.user)) { location.replace('/?next=world'); return; }
      accountId = identity.data.user.id;
      $('account').hidden = false;
      status.textContent = '모임을 불러오고 있어요.';
      const result = await client.rpc('agit_junior_group_directory');
      if (request !== revision) return;
      if (result.error || !Array.isArray(result.data)) throw Error('directory_unavailable');
      for (const group of result.data) showGroup(group);
      status.textContent = result.data.length ? '' : '지금 볼 수 있는 전체 연령 모임이 없어요.';
    } catch {
      if (request !== revision) return;
      status.textContent = '지금 연결할 수 없어요. 잠시 후 다시 시도해 주세요.';
      $('retry').hidden = false;
    }
  }
  function onAccountAction(id, action) {
    $(id).addEventListener('click', async () => {
      if (actionPending || !accountId) return;
      actionPending = true;
      try { await action(); }
      catch { status.textContent = '처리하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'; }
      finally { actionPending = false; }
    });
  }
  $('report').addEventListener('close', () => {
    const item = reporting;
    reporting = null;
    if ($('report').returnValue === 'report' && item) void moderateGroup(item.id, item.row, $('reason').value);
  });
  $('retry').addEventListener('click', load);
  onAccountAction('logout', async () => {
    const result = await client.auth.signOut({ scope: 'local' });
    if (result.error) throw result.error;
    location.replace(login);
  });
  onAccountAction('delete', () => { $('delete-dialog').returnValue = ''; $('delete-dialog').showModal(); });
  $('delete-dialog').addEventListener('close', async () => {
    if ($('delete-dialog').returnValue !== 'delete' || actionPending || !accountId) return;
    actionPending = true;
    try {
      const result = await client.rpc('agit_junior_delete_account', { p_expected_user_id: accountId });
      if (result.error) throw result.error;
      await client.auth.signOut({ scope: 'local' });
      location.replace(login);
    } catch { status.textContent = '탈퇴를 완료하지 못했어요. 다시 시도하거나 보호자 안내의 연락처로 문의해 주세요.'; }
    finally { actionPending = false; }
  });
  onAccountAction('upgrade', async () => {
    if (!$('upgrade-consent').checked) { status.textContent = '만 14세 이상 확인과 약관 동의가 필요해요.'; return; }
    const result = await client.rpc('agit_junior_upgrade', { p_terms_version: '2026-11-20' });
    if (result.error) { status.textContent = '일반 회원 전환을 완료하지 못했어요. 만 14세 생일이 지났는지 확인해 주세요.'; return; }
    const refresh = await client.auth.refreshSession();
    if (refresh.error || !refresh.data.session || isJunior(refresh.data.session.user)) {
      await client.auth.signOut({ scope: 'local' });
      location.replace(login);
      return;
    }
    location.replace('/world.html');
  });
  window.addEventListener('pageshow', event => { if (event.persisted) void load(); });
  window.addEventListener('storage', event => {
    if (event.key && event.key.startsWith('sb-') && event.key.endsWith('-auth-token')) void load();
  });
  void load();
})();
