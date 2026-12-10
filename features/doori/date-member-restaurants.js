/* Read the current member's restaurant directory for this course only. */
(function (root) {
  'use strict';
  const pageSize = 50;
  const maxOffset = 10000;
  const categories = ['한식', '중식', '일식', '양식', '분식', '디저트', '기타'];
  const validId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  function plannerRow(item, region, model) {
    if (!item || !validId.test(item.id) || item.region !== region ||
        typeof item.name !== 'string' || !item.name.trim() ||
        !Number.isFinite(item.latitude) || !Number.isFinite(item.longitude) ||
        item.latitude < 32 || item.latitude > 40 || item.longitude < 124 || item.longitude > 132) return null;

    const address = typeof item.address === 'string' ? item.address.trim() : '';
    const parts = address.split(/\s+/);
    if (model.regionName(parts[0]) === region) parts.shift();
    const district = model.normalizeCity(parts.slice(0, 2).join(' '), region) ||
      model.normalizeCity(parts[0], region);
    return {
      id: 'recommended-' + item.id, name: item.name.trim(),
      category: categories.includes(item.category) ? item.category : '기타', region, district, address,
      lat: item.latitude, lng: item.longitude,
      menu: typeof item.menu === 'string' && item.menu.trim() ? [item.menu.trim()] : [],
      summary: '회원 추천 맛집'
    };
  }

  async function load({ context, isCurrent, region }) {
    const current = () => Boolean(context?.userId && isCurrent(context));
    if (!current() || !region || typeof root.OjjudaGetClient !== 'function') return [];
    const client = await root.OjjudaGetClient();
    if (!current()) return [];
    const sessionResult = await client.auth.getSession();
    if (sessionResult.error) throw sessionResult.error;
    const user = sessionResult.data?.session?.user;
    if (!current() || user?.id !== context.userId || user.is_anonymous) return [];

    const rows = new Map();
    async function readPages(category = null) {
      let offset = 0;
      while (current()) {
        let request = client.rpc('list_restaurant_recommendations', {
          p_query: '', p_region: region, p_category: category, p_mine: false,
          p_offset: offset, p_limit: pageSize
        });
        if (typeof request.abortSignal === 'function' && typeof AbortSignal.timeout === 'function')
          request = request.abortSignal(AbortSignal.timeout(8000));
        const { data, error } = await request;
        if (!current()) return;
        if (error) throw error;
        if (!data || !Number.isSafeInteger(data.total) || data.total < 0 || !Array.isArray(data.rows) ||
            data.rows.length > pageSize || data.offset !== offset)
          throw Error('회원 추천 맛집 목록을 확인하지 못했어요.');
        if (data.total > maxOffset + pageSize) {
          // The directory's existing RPC accepts offsets through 10000 per filter.
          if (category) throw Error('이 지역의 회원 추천 맛집 전체를 불러오지 못했어요.');
          for (const group of categories) await readPages(group);
          return;
        }
        for (const raw of data.rows) {
          const row = plannerRow(raw, region, root.dooriDateModel);
          if (row) rows.set(row.id, row);
        }
        offset += data.rows.length;
        if (offset >= data.total) return;
        if (!data.rows.length || offset > maxOffset) throw Error('회원 추천 맛집 목록이 변경됐어요.');
      }
    }
    await readPages();
    return current() ? [...rows.values()] : [];
  }

  root.dooriDateMemberRestaurants = Object.freeze({ load });
})(typeof window !== 'undefined' ? window : globalThis);
