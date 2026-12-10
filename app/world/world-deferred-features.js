/* Load optional account panels only when they are requested. */
(() => {
  'use strict';
  const features = {
    support: {global: 'OjjudaNoteSupport', script: '/note/support.js?v=20261208-hangeul-zu1'},
    photo: {global: 'OjjudaProfilePhoto', script: '/features/profile/world-profile-photo.js?v=20261106-source-folders1'},
    deletion: {global: 'OjjudaAccountDeletion', script: '/features/account/account-deletion.js?v=7e6e765d7d77'}
  };
  const requests = new Map(), complete = new Set();
  function resource(url, styleNode) {
    if (complete.has(url)) return Promise.resolve();
    if (requests.has(url)) return requests.get(url);
    const request = new Promise((resolve, reject) => {
      const node = styleNode || document.createElement('script');
      if (!styleNode) { node.src = url; node.async = false; }
      node.onload = () => { complete.add(url); resolve(); };
      node.onerror = () => {
        requests.delete(url);
        if (styleNode) node.removeAttribute('href'); else node.remove();
        reject(new Error('optional_feature_unavailable'));
      };
      if (styleNode) node.href = url;
      else document.head.append(node);
    });
    requests.set(url, request);
    return request;
  }
  function ready(name) {
    const feature = features[name];
    return !!feature && !!window[feature.global] && [...document.querySelectorAll('link[data-world-feature]')]
      .filter(node => node.dataset.worldFeature === name).every(node => complete.has(node.dataset.href));
  }
  function load(name) {
    const feature = features[name];
    if (!feature) return Promise.reject(new Error('unknown_optional_feature'));
    const styles = [...document.querySelectorAll('link[data-world-feature]')]
      .filter(node => node.dataset.worldFeature === name)
      .map(node => resource(node.dataset.href, node));
    const script = window[feature.global] ? Promise.resolve() : resource(feature.script);
    const work = Promise.all([...styles, script]).then(() => {
      if (!window[feature.global]) throw new Error('optional_feature_unavailable');
      return window[feature.global];
    });
    return new Promise((resolve, reject) => {
      // A timeout leaves the original script alive. A later click shares it,
      // rather than adding a second copy that could initialize twice.
      const timer = setTimeout(() => reject(new Error('optional_feature_timeout')), 12000);
      work.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
    });
  }
  window.OjjudaWorldDeferred = Object.freeze({load,ready});
})();
