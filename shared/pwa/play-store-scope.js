/* Keep the Android Play product in its community scope across public pages. */
(() => {
  'use strict';
  const key = 'ojjuda:play-store:agit:v1';
  const home = '/world.html?tab=hub&play_store=1';
  const guide = '/features/guide/agit-play.html';
  const serviceHosts = new Set(['ojjuda.kr', 'ojjuda.com']);
  const shortRoutes = /* staged short routes */ {};
  const communityTools = new Set(['group', 'restaurants', 'recommendations', 'festival']);
  const utilityPages = new Set([
    '/games/certified-restaurants/', '/games/festival-schedule/',
    '/games/moonlit-tarot/', '/games/starlit-saju/',
    '/games/starlit-saju/compatibility.html'
  ]);
  let installed = false;

  function requested() {
    if (new URL(location.href).searchParams.getAll('play_store').includes('1')) return true;
    try { if (sessionStorage.getItem(key) === '1') return true; } catch (_) {}
    try {
      const previous = new URL(document.referrer);
      return internal(previous) && previous.searchParams.getAll('play_store').includes('1');
    } catch (_) { return false; }
  }
  function internal(url) {
    return /^https?:$/.test(url.protocol) && (url.origin === location.origin ||
      (url.protocol === 'https:' && serviceHosts.has(url.hostname)));
  }
  function pathname(url) {
    try { return decodeURIComponent(url.pathname).replace(/\/{2,}/g, '/'); }
    catch (_) { return url.pathname; }
  }
  function isBlockedUrl(value) {
    let url;
    try { url = new URL(value, document.baseURI); } catch (_) { return true; }
    if (!internal(url)) return false;
    if (url.searchParams.has('game')) return true;
    let path = pathname(url);
    const alias = shortRoutes[path.replace(/\/(?:index\.html)?$/, '')];
    if (alias) { url = new URL(alias, url.origin); path = pathname(url); }
    if (url.searchParams.has('game')) return true;
    if (/^\/(?:arcade|features\/arcade)(?:\/|$)/.test(path) || path === '/photo-ttang.html') return true;
    if (path === '/world.html' && ['tab', 'place'].some(name => url.searchParams.getAll(name).includes('arcade'))) return true;
    if (path.startsWith('/games/')) return !utilityPages.has(path.replace(/index\.html$/, ''));
    return false;
  }
  function urlFor(value) {
    let url;
    try { url = new URL(value, document.baseURI); } catch (_) { return value; }
    if (!internal(url)) return value;
    if (serviceHosts.has(url.hostname) && url.origin !== location.origin) url = new URL(url.pathname + url.search + url.hash, 'https://ojjuda.kr');
    if (isBlockedUrl(url.href)) return new URL(home, url.origin).href;
    if (url.pathname === '/guide.html' || url.pathname === '/sitemap.html') {
      url.pathname = guide;
      url.hash = '';
    }
    url.searchParams.set('play_store', '1');
    return url.href;
  }
  function gameControl(element) {
    const data = element.dataset || {};
    if (element.hasAttribute('data-play-scope-blocked')) return true;
    if ([data.tab, data.place, data.id].includes('arcade')) return true;
    if (data.act === 'game-open') return !communityTools.has(data.v);
    if (data.act === 'agit-play') return true;
    if (/^(?:matgo-open|bd-|bl-|on-(?:invite|accept|open)|jg-accept-layout)/.test(data.act || '')) return true;
    if (data.act === 'agit-task' && data.v === 'recommend') return true;
    return element.hasAttribute('data-game') || element.hasAttribute('data-game-id') ||
      element.hasAttribute('data-game-friend-invite-slot');
  }
  function activate() {
    if (installed) { window.OjjudaPlayScope.checkLocation(); return; }
    if (!requested()) return;
    installed = true;
    try { sessionStorage.setItem(key, '1'); } catch (_) {}
    document.documentElement.dataset.playStoreAgit = 'true';
    const replace = history.replaceState.bind(history);
    const push = history.pushState.bind(history);
    let redirecting = false;
    function checkLocation() {
      if (redirecting) return true;
      const next = urlFor(location.href);
      if (new URL(next, location.href).pathname !== location.pathname || new URL(next, location.href).origin !== location.origin || isBlockedUrl(location.href)) {
        redirecting = true;
        document.documentElement.style.visibility = 'hidden';
        // The staged guard is the first script. Stop subsequent game scripts
        // and frames as well as the network load while this document leaves.
        const policy = document.createElement('meta');
        policy.httpEquiv = 'Content-Security-Policy';
        policy.content = "script-src 'none'; frame-src 'none'; object-src 'none'";
        document.head.appendChild(policy);
        window.stop();
        location.replace(next);
        return true;
      }
      if (next !== location.href) replace(history.state, '', next);
      return false;
    }
    window.OjjudaPlayScope = Object.freeze({active: true, isBlockedUrl, urlFor, checkLocation,
      allowsFeature: id => communityTools.has(id)});
    if (checkLocation()) return;

    const style = document.createElement('style');
    style.id = 'ojjuda-play-community-scope';
    style.textContent = '[data-play-scope-blocked],html[data-play-store-agit="true"] [data-tab="arcade"],html[data-play-store-agit="true"] [data-place="arcade"],html[data-play-store-agit="true"] [data-game-friend-invite-slot],html[data-play-store-agit="true"] #agit-recommend,html[data-play-store-agit="true"] .wd-arcade{display:none!important}';
    document.head.appendChild(style);
    const observed = new WeakSet();
    const observer = new MutationObserver(records => {
      for (const record of records) {
        if (record.type === 'attributes') update(record.target);
        else for (const node of record.addedNodes) visit(node);
      }
    });
    function update(element) {
      if (element.nodeType !== 1) return;
      let blocked = gameControl(element);
      for (const attribute of element.matches('a,area') ? ['href'] : element.matches('form') ? ['action'] : element.matches('iframe') ? ['src'] : element.matches('[formaction]') ? ['formaction'] : []) {
        const raw = element.getAttribute(attribute);
        if (!raw) continue;
        const resolved = element[attribute === 'formaction' ? 'formAction' : attribute] || raw;
        blocked ||= isBlockedUrl(resolved);
        const next = urlFor(resolved);
        if (next !== raw) element.setAttribute(attribute, next);
      }
      if (element.matches('form') && element.method.toLowerCase() === 'get' && internal(new URL(element.action || location.href, location.href))) {
        let flag = element.querySelector('input[name="play_store"]');
        if (!flag) { flag = document.createElement('input'); flag.type = 'hidden'; flag.name = 'play_store'; element.appendChild(flag); }
        flag.value = '1';
      }
      if (blocked && !element.hasAttribute('data-play-scope-blocked')) {
        element.setAttribute('data-play-scope-blocked', '');
        element.hidden = true;
        element.style.setProperty('display', 'none', 'important');
        element.setAttribute('aria-hidden', 'true');
      }
      if (element.shadowRoot) visit(element.shadowRoot);
    }
    function visit(root) {
      if (!root || ![1, 9, 11].includes(root.nodeType)) return;
      if (root.nodeType === 1) update(root);
      for (const element of root.querySelectorAll('*')) update(element);
      if ((root.nodeType === 9 || root.nodeType === 11) && !observed.has(root)) {
        observed.add(root);
        observer.observe(root, {childList: true, subtree: true, attributes: true,
          attributeFilter: ['href', 'action', 'formaction', 'src', 'data-act', 'data-tab', 'data-place', 'data-v']});
      }
    }
    function controlFor(event) {
      return event.composedPath().find(node => node?.nodeType === 1 &&
        node.matches('a[href],area[href],button,[role="button"],[data-act],[data-tab],[data-place]'));
    }
    function prepareControl(event) {
      const control = controlFor(event);
      if (!control) return;
      update(control);
      if (gameControl(control)) { event.preventDefault(); event.stopImmediatePropagation(); }
    }
    for (const name of ['click', 'auxclick', 'pointerdown', 'contextmenu', 'focusin']) document.addEventListener(name, prepareControl, true);
    document.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') prepareControl(event);
    }, true);
    document.addEventListener('submit', event => {
      const form = event.composedPath().find(node => node?.nodeType === 1 && node.matches('form'));
      if (!form) return;
      update(form);
      if (form.hasAttribute('data-play-scope-blocked')) { event.preventDefault(); event.stopImmediatePropagation(); }
    }, true);
    const open = window.open.bind(window);
    window.open = (value, ...args) => open(value ? urlFor(value) : value, ...args);
    history.pushState = (state, title, value) => {
      if (value && isBlockedUrl(value)) return;
      return push(state, title, value ? urlFor(value) : value);
    };
    history.replaceState = (state, title, value) => {
      if (value && isBlockedUrl(value)) return;
      return replace(state, title, value ? urlFor(value) : value);
    };
    window.addEventListener('popstate', checkLocation);
    window.addEventListener('hashchange', checkLocation);
    document.addEventListener('DOMContentLoaded', () => visit(document), {once: true});
    visit(document);
  }
  // A previously ordinary page can be restored from BFCache after entering Play.
  // Its UI and URLs remain unchanged unless this tab now carries the Play scope.
  window.addEventListener('pageshow', activate);
  activate();
})();
