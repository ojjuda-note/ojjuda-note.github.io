/* Public catalog locations shared by the discovery pages and course planner. */
globalThis.OjjudaOutingSources = Object.freeze({
  certifiedRestaurants: '/games/certified-restaurants/planner-catalog.json',
  festivals: '/games/festival-schedule/events.json',
  dateGuide: Object.freeze({
    places: '/features/date-guide/places.json',
    drives: '/features/date-guide/drives.json',
    walks: '/features/doori/walks.json',
    exclusions: '/features/date-guide/exclusions.json'
  })
});

// Incheon Tourism event maps, checked 2026-12-13. Keep new venue edits authoritative.
globalThis.OjjudaOutingVenue = (() => {
  const points = new Map(Object.entries({
    "incheon-ohslow-christmas-market-2026-w2": {
      "venue": "인천 상상플랫폼 1관·2관·라운지",
      "address": "인천 제물포구 월미로 33",
      "sourceUrl": "https://itour.incheon.go.kr/ssst/ssst/detail.do?cotId=APD25103107001482766",
      "lat": 37.476568524,
      "lng": 126.6144291728
    },
    "incheon-ohslow-christmas-market-2026-w3": {
      "venue": "인천 상상플랫폼 1관·2관·라운지",
      "address": "인천 제물포구 월미로 33",
      "sourceUrl": "https://itour.incheon.go.kr/ssst/ssst/detail.do?cotId=APD25103107001482766",
      "lat": 37.476568524,
      "lng": 126.6144291728
    },
    "incheon-bupyeong-heritage-exhibition-2026": {
      "venue": "부평역사박물관",
      "address": "인천 부평구 굴포로 151",
      "sourceUrl": "https://itour.incheon.go.kr/ssst/ssst/detail.do?cotId=FAC26102102300502554",
      "lat": 37.5121421637402,
      "lng": 126.737908105854
    },
    "incheon-tribowl-alive-exhibition-2026": {
      "venue": "트라이보울",
      "address": "인천 연수구 인천타워대로 250",
      "sourceUrl": "https://itour.incheon.go.kr/ssst/ssst/detail.do?cotId=FAC26100702300473706",
      "lat": 37.3941141210993,
      "lng": 126.635029416456
    },
    "incheon-jemulpo-wave-market-20261219": {
      "venue": "상상플랫폼 웨이브홀",
      "address": "인천광역시 제물포구 월미로 33",
      "sourceUrl": "https://itour.incheon.go.kr/ssst/ssst/detail.do?cotId=APD24061910001290339",
      "lat": 37.4760834131,
      "lng": 126.6146527143
    }
  }));
  return event => {
    const point = points.get(event?.id);
    if (!point || event.lat != null || event.lng != null || event.locationStatus !== 'unmapped' ||
        event.venue !== point.venue || event.address !== point.address || event.sourceUrl !== point.sourceUrl) return event;
    return { ...event, lat: point.lat, lng: point.lng, geoApprox: true, locationStatus: 'confirmed', coordinateSourceUrl: point.sourceUrl };
  };
})();
