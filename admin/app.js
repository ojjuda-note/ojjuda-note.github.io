/* Verify the shared administrator role before opening the selected service. */
(() => {
  'use strict';
  const config = window.OJJUDA_CONFIG;
  const panels = {
    status: document.getElementById('status'),
    auth: document.getElementById('auth-required'),
    forbidden: document.getElementById('no-permission'),
    error: document.getElementById('error')
  };
  const query = new URLSearchParams(location.search);
  const requestedService = query.get('from');
  const scope = window.OjjudaAdminScope;
  const dedicated = scope.page(requestedService);
  if (dedicated) { location.replace(dedicated); return; }
  const requestedTab = resolveTab();
  const rawTab = query.get('admin') || location.hash.slice(1);
  const service = scope.resolve(requestedService || (rawTab === 'note' || rawTab.startsWith('note-') ? 'park' : null), requestedTab);
  const servicePage = scope.page(service);
  if (servicePage) { location.replace(servicePage); return; }
  const serviceName = scope.services[service].label;
  const returnPath = {
    agit: '/world.html?tab=my',
    park: '/park/?view=settings',
    pajang: '/features/pajang/station.html?tab=profile'
  }[service];
  const workspace = document.getElementById('workspace');
  let run = 0, activeOwner = null, activePanel = null;

  workspace.dataset.adminService = service;
  document.title = serviceName + ' 관리자모드 | 오쭈다';
  document.querySelector('main h1').textContent = serviceName + ' 관리자모드';
  const brand = document.querySelector('.brand');
  brand.href = returnPath; brand.lastChild.textContent = '오쭈다 ' + serviceName;
  brand.setAttribute('aria-label', serviceName + ' 설정으로 돌아가기');
  const serviceLinks = document.getElementById('service-links');
  serviceLinks.replaceChildren();
  for (const [id, entry] of Object.entries(scope.services)) {
    const link = document.createElement('a');
    link.href = entry.page || '/admin/?from=' + id;
    link.textContent = entry.label;
    if (id === service) link.setAttribute('aria-current', 'page');
    serviceLinks.append(link);
  }
  const back = document.createElement('a');
  back.href = returnPath; back.textContent = serviceName + ' 설정으로 돌아가기';
  serviceLinks.append(back);
  const forbiddenLink = panels.forbidden.querySelector('a');
  forbiddenLink.href = returnPath; forbiddenLink.textContent = back.textContent;
  panels.forbidden.querySelector('p').textContent = '운영 권한이 있는 계정에서 사용할 수 있어요.';

  function clearWorkspace() {
    activeOwner = null;
    activePanel?.destroy(); activePanel = null;
    workspace.hidden = true;
    document.getElementById('admin-panel').replaceChildren();
    document.getElementById('modal-root').replaceChildren();
    document.getElementById('member-dialog').close?.();
  }

  function show(panel) {
    for (const [key, element] of Object.entries(panels)) element.hidden = key !== panel;
  }

  function resolveTab() {
    const allowed = new Set([...scope.common, ...scope.external, ...Object.values(scope.dedicated).flat()]);
    const aliases = { __proto__:null, trash:'trash-all', archive:'trash-cards', withdrawn:'trash-accounts',
      'note-archive':'trash-cards', account:'overview', payment:'settings', content:'cards', world:'cards',
      support:'reports', operations:'notice', events:'cards', 'note-events':'cards', posts:'cards',
      'house-content':'cards', review:'cards', chats:'messages', quiz:'overview', note:'cards',
      'note-cards':'cards', 'note-risk':'risk', 'note-map':'map', 'note-settings':'notice',
      'note-spam':'spam', 'note-inquiries':'feedback', 'note-reports':'reports', 'note-actions':'activity' };
    const resolve = value => allowed.has(value) ? value : aliases[value];
    if (query.get('area') === 'payment' && query.get('v') === 'users' && !resolve(query.get('admin'))) return 'users';
    let hash = '';
    try { hash = decodeURIComponent(location.hash.slice(1)); } catch {}
    return resolve(query.get('admin')) || resolve(hash);
  }

  if (!config?.supabaseUrl || !config?.supabaseKey || !window.supabase?.createClient) {
    show('error');
    document.getElementById('retry').onclick = () => location.reload();
    return;
  }
  const client = window.supabase.createClient(config.supabaseUrl, config.supabaseKey);

  async function refresh() {
    const current = ++run;
    if (!activeOwner) show('status');
    try {
      const { data, error } = await client.auth.getUser();
      if (current !== run) return;
      if (activeOwner && activeOwner !== data?.user?.id) clearWorkspace();
      if (error && (error.status >= 500 || error.status === 429 || error.name === 'AuthRetryableFetchError')) {
        clearWorkspace(); show('error'); return;
      }
      if (error || !data?.user) { clearWorkspace(); show('auth'); return; }
      const role = await client.from('app_admins').select('user_id').eq('user_id', data.user.id).maybeSingle();
      if (current !== run) return;
      if (role.error) { clearWorkspace(); show('error'); return; }
      if (role.data?.user_id !== data.user.id) { clearWorkspace(); show('forbidden'); return; }
      if (activeOwner === data.user.id && activePanel) return;
      if (requestedTab === 'organization') { location.replace('/admin/operations.html?from=' + service); return; }
      const tab = scope.allows(service, requestedTab) ? requestedTab : scope.services[service].home;
      const module = await window.OjjudaAdminAssets.loadWorkspace(tab);
      if (current !== run) return;
      activeOwner = data.user.id;
      show(null); workspace.hidden = false;
      document.body.classList.add('world-redesign', 'service-admin');
      activePanel = module.mountWorkspace({ client, service, tab, owner: activeOwner, getAdminId: () => activeOwner });
    } catch {
      if (current === run) { clearWorkspace(); show('error'); }
    }
  }

  document.getElementById('retry').addEventListener('click', refresh);
  client.auth.onAuthStateChange((event, session) => {
    // The explicit startup refresh already covers INITIAL_SESSION.
    if (event === 'INITIAL_SESSION') return;
    if (activeOwner && session?.user?.id !== activeOwner) clearWorkspace();
    const eventRun = ++run;
    setTimeout(() => { if (eventRun === run) return refresh(); }, 0);
  });
  refresh();
})();

