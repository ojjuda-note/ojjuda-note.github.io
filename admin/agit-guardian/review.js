(async () => {
  'use strict';
  const el = id => document.getElementById(id);
  const client = await window.OjjudaGetClient();
  const { data: admin, error } = await client.rpc('is_admin');
  if (error || admin !== true) {
    el('state').textContent = '관리자 계정으로 로그인해 주세요.';
    return;
  }
  const status = await client.rpc('agit_guardian_signup_open');
  if (status.error) throw status.error;
  if (status.data !== true) {
    el('state').textContent = '2027년 1월 5일 접수를 시작합니다. 그 전에는 보호자나 자녀 정보를 받지 마세요.';
    return;
  }
  el('state').textContent = '만 12~13세 오쭈다 라운지 회원 가입 접수 중';
  el('panel').hidden = false;
  el('mail').onsubmit = async event => {
    event.preventDefault();
    const recipient = el('recipient').value.trim();
    try {
      const response = await fetch('/agit/guardian/notice-v1.txt', { cache: 'no-store' });
      if (!response.ok) throw Error();
      const query = new URLSearchParams({
        subject: '오쭈다 라운지 법정대리인 동의 안내', body: await response.text()
      });
      location.href = 'mailto:' + encodeURIComponent(recipient) + '?' + query.toString().replaceAll('+', '%20');
    } catch {
      el('state').textContent = '동의 안내문을 불러오지 못했어요. 다시 시도해 주세요.';
    }
  };
  function clearCode() {
    el('result').textContent = '';
    el('code').textContent = '';
  }
  function syncDecision() {
    const issuing = el('action').value === 'issue';
    el('birth-row').hidden = !issuing;
    el('birth').disabled = !issuing;
    el('verified').checked = false;
  }
  el('decision').addEventListener('input', clearCode);
  el('action').onchange = syncDecision;
  el('decision').onsubmit = async event => {
    event.preventDefault();
    if (el('save').disabled) return;
    clearCode();
    el('save').disabled = true;
    const issuing = el('action').value === 'issue';
    const args = {
      p_guardian_email: el('guardian').value.trim(),
      p_child_email: el('child').value.trim(),
      p_evidence_id: el('evidence').value.trim()
    };
    try {
      const response = issuing
        ? await client.rpc('agit_guardian_record_reply', { ...args, p_birth: el('birth').value })
        : await client.rpc('agit_guardian_withdraw', args);
      if (response.error) throw response.error;
      el('decision').reset();
      syncDecision();
      if (issuing) el('code').textContent = response.data;
      el('result').textContent = issuing
        ? '아래 코드를 확인된 보호자에게만 보내세요. 48시간 동안 한 번 사용할 수 있어요.'
        : '가입 동의 철회를 반영했어요.';
    } catch {
      el('result').textContent = '처리하지 못했어요. 이메일, 회신 번호, 기존 처리 여부를 확인해 주세요.';
    } finally {
      el('save').disabled = false;
    }
  };
  async function loadReports() {
    el('refresh').disabled = true;
    el('reports').replaceChildren();
    try {
      const {data, error} = await client.rpc('agit_junior_group_reports');
      if (error) throw error;
      const reasonLabels = { unsafe: '안전 문제', personal_info: '개인정보 노출', other: '기타' };
      for (const report of data || []) {
        const item = document.createElement('li');
        const label = document.createElement('p');
        label.textContent = report.group_name + ' · ' + (reasonLabels[report.reason] || report.reason);
        const resolve = document.createElement('button');
        resolve.type = 'button';
        resolve.textContent = '조치 완료로 기록';
        resolve.onclick = async () => {
          resolve.disabled = true;
          try {
            const result = await client.rpc('agit_junior_resolve_group_report', {p_report_id: report.id});
            if (result.error) throw result.error;
            await loadReports();
          } catch {
            resolve.disabled = false;
            el('report-state').textContent = '처리하지 못했어요. 다시 시도해 주세요.';
          }
        };
        item.append(label, resolve);
        el('reports').append(item);
      }
      el('report-state').textContent = '미처리 신고 ' + (data || []).length + '건';
    } catch {
      el('report-state').textContent = '신고 목록을 불러오지 못했어요.';
    } finally {
      el('refresh').disabled = false;
    }
  }
  el('refresh').onclick = loadReports;
  window.addEventListener('pagehide', () => {
    el('decision').reset(); el('mail').reset(); syncDecision(); clearCode();
    el('reports').replaceChildren();
  });
})().catch(() => {
  document.getElementById('state').textContent = '접수 상태를 확인하지 못했어요. 새로고침해 주세요.';
});
