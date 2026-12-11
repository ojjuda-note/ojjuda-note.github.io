const fs=require('node:fs');
const p='games/festival-schedule/events.json';
const doc=JSON.parse(fs.readFileSync(p,'utf8'));
if(doc.events.length!==929)throw new Error('Unexpected input count');
const rows=[
  {
    "id": "chilgok-peace-badminton-20261212",
    "title": "제1회 칠곡군 호국평화배 전국배드민턴대회",
    "category": "sport",
    "section": "sports",
    "sportType": "배드민턴",
    "start": "2026-12-12",
    "end": "2026-12-13",
    "region": "경북",
    "city": "칠곡군",
    "venue": "칠곡국민체육센터",
    "address": "경상북도 칠곡군 왜관읍 석전로7길 58",
    "lat": null,
    "lng": null,
    "geoApprox": false,
    "locationStatus": "unmapped",
    "summary": "칠곡군 주최, 칠곡군배드민턴협회 주관 전국 생활체육 대회입니다.",
    "scheduleNote": "08:00~20:00. 세부 대진은 공식 경기시간표 확인.",
    "priceNote": "참가비 60,000원. 관람료 공식 안내 확인.",
    "accessNote": "접수 가능 여부와 일반 관람 조건은 주최 측 확인.",
    "sourceUrl": "https://sfa.bkplay.kr/tournament/detail.do?tnmtId=3989",
    "sourceName": "대한배드민턴협회 BKPLAY 대회요강",
    "sourceCheckedAt": "2026-12-12",
    "status": "scheduled",
    "tags": [
      "배드민턴",
      "생활체육"
    ]
  },
  {
    "id": "miryang-gyeongnam-governor-badminton-20261212",
    "title": "제40회 경상남도지사기 생활체육 전국 배드민턴 대회",
    "category": "sport",
    "section": "sports",
    "sportType": "배드민턴",
    "start": "2026-12-12",
    "end": "2026-12-13",
    "region": "경남",
    "city": "밀양시",
    "venue": "밀양시배드민턴경기장",
    "address": "",
    "lat": null,
    "lng": null,
    "geoApprox": false,
    "locationStatus": "unmapped",
    "summary": "경상남도배드민턴협회 주최·주관 전국 생활체육 대회입니다. 밀양스포츠센터, 밀양문화체육회관, 밀양고등학교, 밀양중학교, 밀성여자중학교, 미리벌초등학교에서도 진행됩니다.",
    "scheduleNote": "경기별 장소와 시간은 공식 경기시간표 확인.",
    "priceNote": "참가비 50,000원. 관람료 공식 안내 확인.",
    "accessNote": "공식 접수기간 11월 18일~12월 8일. 일반 관람 조건은 주최 측 확인.",
    "sourceUrl": "https://sfa.bkplay.kr/tournament/detail.do?tnmtId=4055&tnmtRound=1",
    "sourceName": "대한배드민턴협회 BKPLAY 대회요강",
    "sourceCheckedAt": "2026-12-12",
    "status": "scheduled",
    "tags": [
      "배드민턴",
      "생활체육"
    ]
  },
  {
    "id": "busan-haeundae-women-badminton-20261213",
    "title": "미카즈 배 겸 제17회 부산광역시 해운대구배드민턴협회 여성부 대회",
    "category": "sport",
    "section": "sports",
    "sportType": "배드민턴",
    "start": "2026-12-13",
    "end": "2026-12-13",
    "region": "부산",
    "city": "기장군",
    "venue": "기장주경기장",
    "address": "",
    "lat": null,
    "lng": null,
    "geoApprox": false,
    "locationStatus": "unmapped",
    "summary": "해운대구배드민턴협회 여성부 주최·주관 생활체육 대회입니다.",
    "scheduleNote": "공식 경기시간표 확인.",
    "priceNote": "참가비 50,000원. 관람료 공식 안내 확인.",
    "accessNote": "해운대구 참가 대상 대회. 접수기간 11월 16일~12월 4일. 일반 관람 조건은 주최 측 확인.",
    "sourceUrl": "https://sfa.bkplay.kr/tournament/detail.do?tnmtId=4054&tnmtRound=1",
    "sourceName": "대한배드민턴협회 BKPLAY 대회요강",
    "sourceCheckedAt": "2026-12-12",
    "status": "scheduled",
    "tags": [
      "배드민턴",
      "생활체육"
    ]
  },
  {
    "id": "gwangju-mayor-badminton-20261219",
    "title": "2026 전남광주통합특별시장기 생활체육 배드민턴대회(광주협회주관)",
    "category": "sport",
    "section": "sports",
    "sportType": "배드민턴",
    "start": "2026-12-19",
    "end": "2026-12-20",
    "region": "광주",
    "city": "광산구",
    "venue": "광주여대",
    "address": "",
    "lat": null,
    "lng": null,
    "geoApprox": false,
    "locationStatus": "unmapped",
    "summary": "광주광역시배드민턴협회 주최·주관 생활체육 대회입니다.",
    "scheduleNote": "공식 경기시간표 확인.",
    "priceNote": "참가비 50,000원. 관람료 공식 안내 확인.",
    "accessNote": "광주·전남 참가 대상 대회. 접수기간 11월 30일~12월 14일. 일반 관람 조건은 주최 측 확인.",
    "sourceUrl": "https://sfa.bkplay.kr/tournament/detail.do?tnmtId=4065&tnmtRound=1",
    "sourceName": "대한배드민턴협회 BKPLAY 대회요강",
    "sourceCheckedAt": "2026-12-12",
    "status": "scheduled",
    "tags": [
      "배드민턴",
      "생활체육"
    ]
  },
  {
    "id": "gangjin-jeonnam-officers-badminton-20261219",
    "title": "2026년 전라남도 시/군 임원교류 배드민턴대회(단체전)",
    "category": "sport",
    "section": "sports",
    "sportType": "배드민턴",
    "start": "2026-12-19",
    "end": "2026-12-19",
    "region": "전남",
    "city": "강진군",
    "venue": "강진제2실내체육관",
    "address": "",
    "lat": null,
    "lng": null,
    "geoApprox": false,
    "locationStatus": "unmapped",
    "summary": "전라남도배드민턴협회 주최·주관 임원교류 단체전입니다.",
    "scheduleNote": "공식 경기시간표 확인.",
    "priceNote": "공식 안내 확인.",
    "accessNote": "접수기간 12월 1일~15일. 참가 자격과 일반 관람 조건은 주최 측 확인.",
    "sourceUrl": "https://sfa.bkplay.kr/tournament/detail.do?tnmtId=4066&tnmtRound=1",
    "sourceName": "대한배드민턴협회 BKPLAY 대회요강",
    "sourceCheckedAt": "2026-12-12",
    "status": "scheduled",
    "tags": [
      "배드민턴",
      "생활체육"
    ]
  }
];
for(const row of rows)if(doc.events.some(e=>e.id===row.id||e.title===row.title))throw new Error('Duplicate input');
doc.updatedAt='2026-12-12';
doc.events.push(...rows);
fs.writeFileSync(p,JSON.stringify(doc,null,2)+'\n');
