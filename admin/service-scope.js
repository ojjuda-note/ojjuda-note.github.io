/* Service navigation is presentation only; every management RPC verifies the administrator. */
(() => {
  'use strict';
  const services = Object.freeze({
    agit: Object.freeze({label:'오쭈다 라운지', home:'overview'}),
    park: Object.freeze({label:'오쭈다 마음', home:'cards'}),
    pajang: Object.freeze({label:'오쭈다 소개팅', home:'pajang-answers'}),
    // 포커스 검토는 별도 관리 화면이며, 다른 서비스처럼 World 작업 공간 안에 탭을 두지 않는다.
    focus: Object.freeze({label:'오쭈다 카메라', home:'focus-review', page:'/admin/focus-review/'})
  });
  const dedicated = Object.freeze({
    agit: Object.freeze(['messages','groups','outing-review','photo-stages','drinking-prompts','fortune-purchases','trash-messages','assets']),
    park: Object.freeze(['cards','risk','map','note-users','spam','trash-cards']),
    pajang: Object.freeze(['pajang-answers','pajang-catalog','pajang-assessments','pajang-questions','pajang-chats','pajang-characters']),
    focus: Object.freeze(['focus-review'])
  });
  const common = Object.freeze(['overview','visitors','users','suspended','referrals','settings','reports','feedback',
    'errors','connections','activity','notice','words','rewards','trash-all','trash-accounts','trash-other']);
  // Standalone administrator pages are shared links, not World workspace tabs.
  const external = Object.freeze(['organization']);
  const valid = value => typeof value === 'string' && Object.hasOwn(services,value);
  const normalize = value => valid(value) ? value : 'agit';
  const owner = tab => Object.keys(dedicated).find(service => dedicated[service].includes(tab)) || null;
  const allows = (service,tab) => common.includes(tab) || external.includes(tab) || dedicated[normalize(service)].includes(tab);
  const resolve = (value,tab) => valid(value) ? value : owner(tab) || 'agit';
  const page = value => valid(value) ? services[value].page || null : null;
  window.OjjudaAdminScope = Object.freeze({services,dedicated,common,external,valid,normalize,owner,allows,resolve,page});
})();
