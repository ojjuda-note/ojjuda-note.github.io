-- Retire reviewed low-quality daily questions without relabelling published rounds.
-- Review and reasons: features/pajang/content/question-retirements-20261210.json
-- Regenerate with node scripts/build-pajang-question-retirements.mjs.
-- Uses the existing editorial deletion fields and permanent publication ledger.
-- The single DO statement is atomic, including future assignment replenishment.
set local lock_timeout = '5s';

do $retire_questions$
declare
  reviewed constant jsonb := $retirement_data$[
  {
    "kind": "balance",
    "id": 22,
    "prompt": "소개팅에서 상대가 계산을 하자고 한다. 나는?",
    "samples_md5": "8308b6b58cbdeff132f74122229b767c",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 24,
    "prompt": "연인이 다이어트를 한다며 같이 먹자고 한다. 내 반응은?",
    "samples_md5": "8e31bc5a144ec559bbb0dfb5c7fac350",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 26,
    "prompt": "연인의 친구가 나에게 \"걔 원래 이런 애야\"라고 말한다. 내 생각은?",
    "samples_md5": "a1f0dd0cface582a240681334820c3a7",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 52,
    "prompt": "연인이 하루 종일 내 이름을 부르지 않는다. 나는?",
    "samples_md5": "adf52c907141c02ca7af82bff0eea49a",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 79,
    "prompt": "아이가 원하지 않는 길을 가겠다고 해요.",
    "samples_md5": "c5cb11544c6233a18f77daec80b45ba5",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 90,
    "prompt": "연인이 나에게 상처를 준 말을 했다. 그 말을 잊기 위해 나는?",
    "samples_md5": "9636dfd0483951ed8982c28982a0db44",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 124,
    "prompt": "친구가 내 연인을 마음에 들어 하지 않는다. 나는?",
    "samples_md5": "6847d51038efed338d0ebfa96d6d0e5d",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 134,
    "prompt": "친구의 실수를 다른 사람에게 말할 것 같아 불안하다. 나는?",
    "samples_md5": "5291ae4ecce9706e405aa463c2f52a57",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 170,
    "prompt": "실수한 나를 가장 먼저 위로하는 말은?",
    "samples_md5": "a15bcd86260d820d80adacd88da17d4b",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 175,
    "prompt": "스마트폰 없이 일주일, 가능해요?",
    "samples_md5": "83cf6c1748cd3bc20371a45336ac0967",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 181,
    "prompt": "연인의 휴대폰에 위치 추적 앱을 설치하는 것.",
    "samples_md5": "899574687e7dee1797ede3ad8f102f7c",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 207,
    "prompt": "죽음을 떠올리면 두려운가요?",
    "samples_md5": "5004da3e956dce34d0bc1fa1578d80a0",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 221,
    "prompt": "부모님에게 선택받지 못했다는 느낌.",
    "samples_md5": "708a82d9c6880a9271828d85a612920e",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 231,
    "prompt": "나의 선택을 후회하게 만드는 가족의 말.",
    "samples_md5": "701e373ddd7b8fca13fcd46e0810870b",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 235,
    "prompt": "자식에게 부모의 인생을 강요할 수 있을까요?",
    "samples_md5": "b183678896139db54bfdf26cb973d2a8",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 261,
    "prompt": "모임에서 정치 이야기가 나와 분위기가 나빠졌어요.",
    "samples_md5": "22a2497bb9a071e6771473d7a7610768",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 270,
    "prompt": "상대가 나와 다른 취향을 원한다. 나는?",
    "samples_md5": "54f7e1b2a7aa277e41705a5998465c8d",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 287,
    "prompt": "50세의 내 몸은?",
    "samples_md5": "21e3e570e5c1cb13da0bff60f5b097b0",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 290,
    "prompt": "연인과 같은 침대에서 다른 꿈을 꿨다. 아침에 나는?",
    "samples_md5": "396f3505fd30e00061501df3f1fa31ae",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 304,
    "prompt": "친구가 내 비밀을 말할까 봐 걱정된다. 나는?",
    "samples_md5": "2cb677b919ce774d3114d60af85eced8",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 316,
    "prompt": "칭찬을 들은 뒤 그 말을 떠올리는 횟수는?",
    "samples_md5": "6eaac3f83ace0c388f308e893a289c47",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 327,
    "prompt": "연인이 내 과거를 캐물어요.",
    "samples_md5": "8bdb9bfa9ed9e2ca8419d307007c9341",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 336,
    "prompt": "이별한 사람과 같은 자리에 앉았다. 나는?",
    "samples_md5": "7714b0afa08e8a84beb864f5db8a1708",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 339,
    "prompt": "나이 들수록 친구는?",
    "samples_md5": "996a70022074f5e8cc836dd413033abb",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 350,
    "prompt": "상대가 내 취향을 따라 한다. 나는?",
    "samples_md5": "2760c9477f6c0131dac57c12092e53fe",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 358,
    "prompt": "관계 중 상대의 침묵이 길다. 나는?",
    "samples_md5": "51d2bc0ccd88e0d2f9136c8658493530",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 6,
    "prompt": "첫 산책에 말하는 동물이 길동무가 된다면 누구와 걷고 싶나요?",
    "samples_md5": "84005961daadd13256768fc778c0dc2d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 9,
    "prompt": "둘 다 마지막 한 조각을 슬쩍 보고 있다면 어떻게 나눌까요?",
    "samples_md5": "8f6b810add75da614c595600cf200cf5",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 40,
    "prompt": "데이트하던 날 소원 자판기를 발견하면 어떤 버튼을 눌러볼까요?",
    "samples_md5": "edc8aad96f0757830ac24c5e0b0bdd02",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 44,
    "prompt": "첫 만남에 설렌 내 마음이 그림자로 보이면 무슨 동작을 할까요?",
    "samples_md5": "7893a6ebe7a9fe93c690a8f80cfa870a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 50,
    "prompt": "둘이 무인도에 도착했을 때 맨 먼저 붙이고 싶은 지명은요?",
    "samples_md5": "4ad1030d7a2d7418003a781c6a6a1ec9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 55,
    "prompt": "함께 보낼 하루, 마법 시계가 어떤 순간을 콕 짚어 주면 좋을까요?",
    "samples_md5": "a3b770cf831e3dfd9007105c20dc2381",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 59,
    "prompt": "데이트 상대와 영화 속 가게를 하루 맡는다면 어디가 좋을까요?",
    "samples_md5": "f7f7f1d8ffabb61e8d306ea9760a43ab",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 66,
    "prompt": "영화관 포스터에서 어떤 부분을 가리키며 말을 걸고 싶나요?",
    "samples_md5": "82fefa9153d23be341b59139e28fc081",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 71,
    "prompt": "영화 속 소품 하나로 데이트를 기획한다면 뭘 빌릴까요?",
    "samples_md5": "7c3db764f23338ec639db19e810910eb",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 84,
    "prompt": "두 사람 몫의 투명 망토가 있다면 함께 살짝 구경하고 싶은 건요?",
    "samples_md5": "270ef50dfb1cb7a132a9fd630b1257e3",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 89,
    "prompt": "낯선 별에 여행 안내판 하나를 세운다면 뭐라고 쓸까요?",
    "samples_md5": "fd0506c25a62bb18b8883b6963e7744d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 103,
    "prompt": "데이트하다 길을 잃은 두 사람이 탐험대가 된다면 구호는요?",
    "samples_md5": "d9e2a9a20cc812907aada8101581243c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 119,
    "prompt": "나란히 만두 빚는 데이트, 내가 만든 건 뭘 보고 알아볼 수 있을까요?",
    "samples_md5": "e8ad3ba2bfde3f17c67a02799e058226",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 123,
    "prompt": "동화 속 조연에게 하루 휴가를 준다면 누구에게 줄까요?",
    "samples_md5": "7f05ca9310b798c19a499cf3060dc914",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 131,
    "prompt": "우리만 아는 비밀문은 어떻게 열리면 재미있을까요?",
    "samples_md5": "3cbbd9bd2e8f511b3c9650a35ff67763",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 138,
    "prompt": "설렘에도 맛이 있다면 첫 데이트 날 어떤 차를 주문할까요?",
    "samples_md5": "78b8b37523640108d4464c3382ea7724",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 145,
    "prompt": "아침 데이트에 먼저 도착했다면 기다리는 시간을 어떻게 쓰나요?",
    "samples_md5": "99aafc81f06541d1aee96e775f0fd0f0",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 146,
    "prompt": "둘이 걸을 때마다 찾아볼 별 하나에 어떤 이름을 붙일까요?",
    "samples_md5": "8bff4ee72ba6d1e68492a8dbfb75feef",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 151,
    "prompt": "첫 만남을 마치고 함께 걸을 때, 어떤 리듬이 둘에게 어울릴까요?",
    "samples_md5": "eb44c3bda57617f50af2c059b5632c1c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 159,
    "prompt": "빗소리를 들으며 우산을 함께 쓸 때, 어떤 마법 같은 일이 생기면 좋을까요?",
    "samples_md5": "ec3606bd8a1a084d987bec3a3552c115",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 180,
    "prompt": "원하는 풍경이 보이는 창문을 만들 수 있다면, 상대에게 무엇을 보여 주고 싶나요?",
    "samples_md5": "551f878d1710d7fa88de3998b97e65b7",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 181,
    "prompt": "두 사람의 듀엣곡이라면 어떤 소리로 시작하면 좋을까요?",
    "samples_md5": "bd7b5ff27ec15dbe95c70238f7571067",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 184,
    "prompt": "첫 나들이에 주운 황금 열쇠로 어디를 열어 보고 싶나요?",
    "samples_md5": "056c93cbd11ff2b766c82fee2b498999",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 191,
    "prompt": "두 사람이 번갈아 한 획씩 그린다면 무엇부터 그릴까요?",
    "samples_md5": "1cfaebb4a6d9411b3b2ab5541f723b32",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 194,
    "prompt": "첫 데이트가 끝나고도 상대가 떠오를 아이스크림 맛을 지어 본다면요?",
    "samples_md5": "9ada87b94b96da177ce800d3047d9a60",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 203,
    "prompt": "늦잠 잔다는 상대를 위해 알람 음악을 만든다면 어떻게 시작할까요?",
    "samples_md5": "1c80debd341edc265e3c23e6d5b80ea3",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 208,
    "prompt": "오늘 둘이 들은 소리 중, 재생목록의 노래 사이에 넣고 싶은 소리는 뭔가요?",
    "samples_md5": "d28ddc492dce220ccb7a880c70ec9c27",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 209,
    "prompt": "내일 눈을 떴는데 내가 아주 작아졌다면, 무엇을 타고 밖으로 나갈까요?",
    "samples_md5": "605f23a84660214f9b441c2fd4c22793",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 214,
    "prompt": "소소한 내기에서 이긴 상대에게 줄 트로피를 즉석에서 만든다면요?",
    "samples_md5": "c8ce434d518faffca072d4e3beb959b2",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 219,
    "prompt": "우주선을 빌려 데이트를 간다면 상대에게 첫 안내 방송을 어떻게 할까요?",
    "samples_md5": "82700feb6ab1c6a39c6a537ccd123162",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 225,
    "prompt": "내가 공연 무대 조명을 정한다면 언제 색을 바꿀까요?",
    "samples_md5": "501d702c26b042245cc9d89e1fde2c35",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 227,
    "prompt": "모두가 발걸음을 멈춘 오후 다섯 시, 우리는 함께 뭘 해볼까요?",
    "samples_md5": "84e3602f7ce594e20f791b7af2d5a3af",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 237,
    "prompt": "보고 싶은 사람에게 바람 한 봉지를 보낸다면 함께 적을 말은요?",
    "samples_md5": "0b535f80eedabcf4ef077712e159f4d2",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 244,
    "prompt": "둘만의 아침 메뉴 이름을 하나 지어 본다면 무엇인가요?",
    "samples_md5": "ee9f7f743e6176cc0b4d8341fddd7566",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 258,
    "prompt": "둘이 탐정이 되어 사라진 달빛을 찾는다면, 무엇을 첫 단서로 삼을까요?",
    "samples_md5": "c488a9545ef459348eb3a7256fdfce77",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 263,
    "prompt": "둘만의 여행 지도에서 별표 대신 쓸 기호는 무엇일까요?",
    "samples_md5": "5ad16649e03925c9193440d49a6099f7",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 268,
    "prompt": "번갈아 이야기를 지어 가는 밤, 첫 장면에 어떤 문을 열어 둘까요?",
    "samples_md5": "b6ea26bba849ccaa37700ad9448b6c36",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 271,
    "prompt": "세상에서 가장 느린 경주를 연다면 선수로 뭘 내보낼까요?",
    "samples_md5": "45dfd84c9aa18dd7c0bf7e3cfc7943ff",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 279,
    "prompt": "서로의 기분이 날씨로 보인다면, 반가운 사람을 만난 내 기분은 어떤 날씨일까요?",
    "samples_md5": "4590d466cfee93f3f3347d17b348a02e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 285,
    "prompt": "책 속 악당에게 취미 하나를 소개한다면 뭘 권할까요?",
    "samples_md5": "ebb480aa57e6adaf610e51d397856c47",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 291,
    "prompt": "달나라 소풍에 상대와 나눠 먹고 싶은 한입 도시락 메뉴는요?",
    "samples_md5": "6fc334fbbe0e5b939a70efc6026d74b3",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 295,
    "prompt": "두 사람이 바깥에서 만나는 날, 바람에게 맡기고 싶은 심부름은요?",
    "samples_md5": "f7f664d046f3e2a89f36b51fd7e5559f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 301,
    "prompt": "책 한 권을 냄새로 기억한다면, 어떤 향이 떠오를까요?",
    "samples_md5": "f81d20e3f8a868eb355a99b6a4d0ba3c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 302,
    "prompt": "우리가 그림책 한 권에 등장하면 첫 문장은 어떨까요?",
    "samples_md5": "6b7782273b20a9fff2886bb224990096",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 311,
    "prompt": "좋아하는 사람과 눈이 마주친 순간 어떤 효과음이 나면 어울릴까요?",
    "samples_md5": "b40263e83b4b6d7bf4b1722b0930f9bf",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 324,
    "prompt": "상상 속 기차역에서 동물 한 마리가 손님을 맞는다면, 어떤 동물이 좋을까요?",
    "samples_md5": "c77f0a5b4749a8e2ac724c23d23cfe78",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 339,
    "prompt": "숲에 영화관을 짓는다면 맨 뒷자리는 누구 몫일까요?",
    "samples_md5": "9c8c6d51d288ad78bb6cfb0125661569",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 342,
    "prompt": "둘이 만든 샌드위치 중 어느 게 누구 것인지 표시하는 방법은요?",
    "samples_md5": "21c09e678b392804e73343fd6aee82fb",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 344,
    "prompt": "둘이 함께 기르는 상상 속 식물에는 물 대신 뭘 줄까요?",
    "samples_md5": "6455e08332358b9e8c6b140bc94d0647",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 359,
    "prompt": "잃어버린 물건들이 파티를 연다면 사회는 누가 볼까요?",
    "samples_md5": "c9a8c479ac9e663e8da5ac3ecb58b3f9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 360,
    "prompt": "함께 산책하며 본 강에 둘만의 별명을 붙인다면, 어떤 특징을 담고 싶나요?",
    "samples_md5": "8406f6560134e560655b63cd77d6c7b5",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 364,
    "prompt": "둘 앞으로 동시에 날아온 신기한 초대장, 무슨 모임이면 좋을까요?",
    "samples_md5": "09247fb69fd426f1fb79acc54969ef0f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 369,
    "prompt": "하루만 모든 간판이 그림으로 바뀐다면 빵집은 어떻게 그릴까요?",
    "samples_md5": "2b83bf6d1e55c29ee8887ef8b40d7b40",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 375,
    "prompt": "도시 광장의 분수에 물 대신 무엇이 솟으면 한참 볼까요?",
    "samples_md5": "64993b3789f96b307af5190c1494d6d0",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 383,
    "prompt": "첫 여행의 탑승권을 모아 둔다면 어느 부분에 밑줄을 쳐 놓을까요?",
    "samples_md5": "06575b1f59dc9527cb5927564ce1675a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 386,
    "prompt": "여행에 못 온 상대에게 맛이 나는 풍경 엽서를 만들어 준다면요?",
    "samples_md5": "8f01884ed130f403cf7c24c767454530",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 392,
    "prompt": "요즘 내 기분을 새로 만난 사람에게 색연필 세 자루로 보여 준다면요?",
    "samples_md5": "5359092724ee0bffa0104084cab01510",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 396,
    "prompt": "낡은 트렁크 안에 세상 하나가 있다면 무엇부터 보일까요?",
    "samples_md5": "fe221201a9419f473b78b8a5fc6b4aeb",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 408,
    "prompt": "데이트 약속 장소에 웃기는 표지판 하나를 세운다면 문구는요?",
    "samples_md5": "88f2b7f58ea9c75caf1b606dfafc53a2",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 420,
    "prompt": "데이트 코스의 두 장소를 요술 다리로 이으면 어디와 어디일까요?",
    "samples_md5": "5a4a88b1a4bc03c937e2d3c3e63e35e2",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 421,
    "prompt": "취미 수업에서 내 속도와 상대의 속도가 다르면 어떻게 맞출까요?",
    "samples_md5": "6e4238d122b8b93252e388009bc100be",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 431,
    "prompt": "산책 중인 상대에게 빈 액자를 건넨다면 함께 담고 싶은 장면은요?",
    "samples_md5": "77f41e8e05e603e72dc59057f672b40f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 438,
    "prompt": "다음 데이트를 동네 행진으로 시작한다면 맨 앞에 누가 설까요?",
    "samples_md5": "d9e9bb204216304ccfa7c29bb0dcfeaf",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 443,
    "prompt": "둘만 아는 감탄사를 만든다면 어떤 순간에 쓰는 말일까요?",
    "samples_md5": "177fdf0e9e1382f6b79fbaceca0a532d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 447,
    "prompt": "하루만 물방울이 된다면 어디로 굴러가고 싶나요?",
    "samples_md5": "c23d317d68ded3bfb40a0f73da563262",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 454,
    "prompt": "데이트 중 다리 하나에 둘만의 이름을 붙인다면 뭐가 어울릴까요?",
    "samples_md5": "927083da6b14d649aa1e591b16b597e7",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 460,
    "prompt": "내 기억을 향수로 만들어 서로 바꾼다면 내 향수의 이름은요?",
    "samples_md5": "739878b5aedf2324463aa8e616c4cf6a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 463,
    "prompt": "상대가 그린 동그라미 하나로 그림 이어 그리기를 시작한다면요?",
    "samples_md5": "72754dc2ac7ed35ee782614746126ac6",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 466,
    "prompt": "꿈에서 본 장소에 문패를 건다면 어떤 이름을 붙일까요?",
    "samples_md5": "023056b937179103d76e7dad5baa1972",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 470,
    "prompt": "미래에 다녀온 내가 좋아하는 사람에게 건넬 기념품은 뭘까요?",
    "samples_md5": "c6a139caaf7f28cc18088f8d9b047b69",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 482,
    "prompt": "물 위 산책로에서 보통 길과 다른 점을 찾아 서로 알려준다면요?",
    "samples_md5": "35a222109f16acda340bf6da966a8a38",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 486,
    "prompt": "둘이 라디오에 사연 대신 소리를 보낸다면, 어떤 소리를 들려줄까요?",
    "samples_md5": "170481dc26edeaa161c65f1992f64c6f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 492,
    "prompt": "종이 한 장으로 둘이 탈 것을 만든다면, 어떤 모양으로 접을까요?",
    "samples_md5": "8daa721b7cbfe2071bf6808c415cdd44",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 494,
    "prompt": "백 년 된 나무 아래 앉아 둘이 듣고 싶은 이야기는 무엇인가요?",
    "samples_md5": "31c6123d41a1165cfbe759a1acefe602",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 502,
    "prompt": "데이트를 하던 가게에 마지막 손님으로 남는다면, 어떤 특별한 경험을 해 보고 싶나요?",
    "samples_md5": "5aa11b21a2a1ed22483446925166b30d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 506,
    "prompt": "인형극 무대 위에서 주인공이 될 물건을 고른다면요?",
    "samples_md5": "273fe44df32103fb1563a0732f63dc9b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 508,
    "prompt": "상대와 탐험 게임 중이에요. 반짝이는 돌과 비밀 지도 중 뭘 고를까요?",
    "samples_md5": "23aac8b430e6c20cdecf5c3c9b492d82",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 513,
    "prompt": "소리를 내는 문 앞에서 만나기로 했다면, 어떤 문을 고를까요?",
    "samples_md5": "8fdf12bb85f4d0baa34751e728239054",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 519,
    "prompt": "좋아하는 사람과 걷는 길에 발자국 대신 어떤 그림을 남길까요?",
    "samples_md5": "04f1be83bd2be9bd8d0a6b42e57d967c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 523,
    "prompt": "즉흥극을 보러 간 상대가 단어를 하나만 골라 달라고 한다면요?",
    "samples_md5": "65ede32dfe0098f7a6b194e36bb42f7e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 527,
    "prompt": "데이트용 나침반이 북쪽 대신 가리켜 줬으면 하는 곳은 어디예요?",
    "samples_md5": "007e9c8c6f969795ae4977db0ef9c846",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 531,
    "prompt": "여행 가방을 열었을 때 어떤 향이 남아 있으면 동행도 웃을까요?",
    "samples_md5": "7d3fa334b39d1d547ae0a028290c7bc3",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 532,
    "prompt": "어린이 연극의 악당이라면 무슨 귀여운 약점이 있을까요?",
    "samples_md5": "913ff9b2dfaeab9b2073bd95dd29054c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 535,
    "prompt": "둘만 과거로 여행할 수 있다면 어느 장소의 옛 모습을 함께 보고 싶나요?",
    "samples_md5": "9a0f01ec7526d6eba12ab6de20d83bda",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 536,
    "prompt": "한 시간짜리 재능을 빌려 상대에게 짧은 공연을 해준다면요?",
    "samples_md5": "346773413037a4b7ae579aebdfaa054f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 537,
    "prompt": "누군가에게 다가가는 마음을 춤의 한 동작으로 표현한다면요?",
    "samples_md5": "3983d315fd9c1562030e05920c98234a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 545,
    "prompt": "무대 의상을 한 벌 지을 때 어느 부분에 비밀을 숨길까요?",
    "samples_md5": "8d05259dd8f6d7de179205fb835eb43c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 552,
    "prompt": "첫 소풍 가는 날, 바구니에 몰래 챙겨 갈 날씨는 어떤 건가요?",
    "samples_md5": "3b641de39627e240fcf8af76d34c569b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 557,
    "prompt": "벤치가 말을 할 수 있다면, 어디에 있는 벤치의 이야기를 함께 듣고 싶나요?",
    "samples_md5": "6fff1ee26baf7b6edef2b9ff7dbd8d42",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 562,
    "prompt": "우리의 모험에 길잡이가 될 작은 로봇은 뭘 잘하면 될까요?",
    "samples_md5": "1dbc806e281c028406784124672f888d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 566,
    "prompt": "둘이 같은 꿈을 골라 꿀 수 있다면 그 꿈은 어떻게 끝날까요?",
    "samples_md5": "c4b6b5badbcd21303d5a8a5c206db8b2",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 567,
    "prompt": "우리 둘의 평범한 대화를 연극 제목으로 지으면요?",
    "samples_md5": "b585a8bd49b0d590a97bf341dbe59798",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 575,
    "prompt": "좋아하는 사람을 만나러 가는 길, 신발에 어떤 기능을 켤까요?",
    "samples_md5": "e910fd89e4be5057f3e2a394abdb966e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 587,
    "prompt": "둘이 만든 작은 왕국에서 서로를 위해 정하고 싶은 첫 규칙은요?",
    "samples_md5": "b08c05e1d3fa19c36356aae27c0c52fa",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 591,
    "prompt": "편지가 길을 스스로 찾는다면 받는 사람을 어떻게 적을까요?",
    "samples_md5": "523fc27a9dac7193ca38f04ad6168240",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 600,
    "prompt": "처음 만난 상대가 함께 웃어 줬으면 하는 네 컷 만화의 반전은요?",
    "samples_md5": "6d283405fae82356dbb180ba32ce9666",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 601,
    "prompt": "장난감 집이 데이트 장소가 된다면 가장 먼저 같이 해볼 일은요?",
    "samples_md5": "8f5a603b519790503df4d70dbdd6c858",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 602,
    "prompt": "연못 데이트 도중 누구와 눈이 마주치면 서로 눈짓을 주고받게 될까요?",
    "samples_md5": "be66811cf96bf95c1836051d2bc11365",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 606,
    "prompt": "만화 말풍선 밖의 효과음을 하나 발명한다면요?",
    "samples_md5": "3093e44af97d44a3c022542bd82e6dc0",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 609,
    "prompt": "물건의 말을 한 번 통역해 주는 전화가 있다면, 어떤 물건과 이야기할까요?",
    "samples_md5": "3f9caba4ffae4702e1dd33f59cbfd472",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 619,
    "prompt": "횡단보도가 내 발걸음에 반응한다면, 어떤 일이 일어나면 좋을까요?",
    "samples_md5": "53dbc323ab4cd2736092885158cab5af",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 627,
    "prompt": "그림만으로 데이트 약속 장소를 알려 준다면, 어떤 장면을 그릴까요?",
    "samples_md5": "0ecd94f20702b04311d57eaf8bc7f4a7",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 633,
    "prompt": "데이트가 끝나면 모형으로 만들어 간직하고 싶은 순간은요?",
    "samples_md5": "63d4e8db1d0a16d711dfdb657e85b77d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 635,
    "prompt": "첫 만남의 어색함을 풀어 줄 만큼 이야기거리가 있는 메뉴판은요?",
    "samples_md5": "d40822a485dfbc52ffae66c89ba4102e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 643,
    "prompt": "약속을 잡을 때 마법 지도에 어떤 장소만 반짝이면 편할까요?",
    "samples_md5": "a3b80b2efb0e59dfd26de84b486b6a11",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 649,
    "prompt": "둘이 선택을 못 해서 동전을 던진다면, 어떤 두 가지를 놓고 고를까요?",
    "samples_md5": "840125278a108c2029ef974476ee1341",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 651,
    "prompt": "함께 떠날 날짜를 정할 때 더 양보하기 어려운 건 날씨일까요, 풍경일까요?",
    "samples_md5": "8561f7ac36bc95a493cd9de6e2a7702d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 660,
    "prompt": "첫 데이트 선물로 감정을 한 숟갈 살 수 있다면 뭘 고를까요?",
    "samples_md5": "1d1e9f388aa1789a3c36a955a7ca631f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 672,
    "prompt": "다음 데이트 날을 원하는 날과 바꿀 수 있다면, 어떤 날을 고를까요?",
    "samples_md5": "e826f26aebfc0f38790332f02c60d0e0",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 675,
    "prompt": "사라진 색 하나를 되찾으러 간다면 어떤 물건을 단서로 삼을까요?",
    "samples_md5": "1c2471a675549f14d87b13cdae6ab1fb",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 687,
    "prompt": "함께 산책한 날을 달력에 글자 하나로 표시한다면 뭐가 좋을까요?",
    "samples_md5": "c4bcc83ed2da4d42f33087a954940ae2",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 695,
    "prompt": "꿈속 우체부가 두 사람 앞으로 보내 줬으면 하는 소포는요?",
    "samples_md5": "9f2d5585a5b034758cec628652985aca",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 697,
    "prompt": "둘이 눈으로만 모으는 여행 기념품을 정한다면 어떤 것일까요?",
    "samples_md5": "8473868d51584f08398a2cca36a951bb",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 701,
    "prompt": "문어처럼 팔이 여덟 개라면, 어떤 순간에 상대를 도와주고 싶나요?",
    "samples_md5": "bcea61311ca58c27d94c5ea267b24b6d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 712,
    "prompt": "둘만의 기념일에는 거리에서 어떤 작은 변화가 생기면 좋을까요?",
    "samples_md5": "5a989364fc4fbd27f249931110f374b8",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 714,
    "prompt": "상대가 나의 음식 비유에 웃었어요. 어떤 표현을 더 들려줄까요?",
    "samples_md5": "a9403810e25a3ef0d65d84ec40e8b99d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 717,
    "prompt": "처음 만난 사람과 평평한 길을 오래 걸을 때, 어떤 리듬으로 발을 맞출까요?",
    "samples_md5": "b977db13198f37b51eca1ebeb6bb5c39",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 718,
    "prompt": "데이트 중 나눠 먹는 과일에서 음악이 난다면, 어떤 과일과 소리가 어울릴까요?",
    "samples_md5": "520fa52f2e3c5e69dda4e08d39211133",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 727,
    "prompt": "처음 만난 오늘을 오래 기억하도록 이름을 붙인다면, 뭐라고 부를까요?",
    "samples_md5": "15af86824c6c3daf7d912ea3b99163b2",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 729,
    "prompt": "둘이 여행 취향이 잘 맞는다고 느끼는 순간은 언제인가요?",
    "samples_md5": "553aead4b9f01204220b402135b86b52",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10107,
    "prompt": "둘이서 가을 향기를 하나 병에 담는다면 어떤 순간을 고를까요?",
    "samples_md5": "58d9a080aca9de8718d49b13b165194e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10112,
    "prompt": "둘이 보낸 가을에 짧은 영화 제목을 붙인다면 무엇일까요?",
    "samples_md5": "86c470faee1acf0e66b3ed33bfc27e76",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10202,
    "prompt": "설맞이 작은 음악회를 연다면 첫 소리는 무엇으로 낼까요?",
    "samples_md5": "4065c3124940226a4f05449c1c0c8004",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10208,
    "prompt": "설 연휴를 찍은 무성영화에 어떤 자막을 붙여 볼까요?",
    "samples_md5": "758b1608c1e2ba45d7fcb7b0a401db60",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10260,
    "prompt": "올해 한가위에 이름을 하나 지어 준다면 뭐라고 할까요?",
    "samples_md5": "693deea57547008c6ff9666765a9486d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10351,
    "prompt": "밸런타인데이를 앞두고 초콜릿에 이름을 붙인다면요?",
    "samples_md5": "922364e25b6e2dc153fda9629fbd36c2",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10402,
    "prompt": "화이트데이의 추억을 향으로 남긴다면, 어떤 향일까요?",
    "samples_md5": "0dd44a913c3a60d78452abc02ea7f1ad",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12010,
    "prompt": "장미가 한창인 길에서 색 이름을 새로 지으면 뭐가 나올까요?",
    "samples_md5": "06cadd4913fc171e9d35abd8adba36d0",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12051,
    "prompt": "해가 긴 6월, 퇴근 후에도 날이 밝다면 둘이 무엇을 하고 싶나요?",
    "samples_md5": "18617fdeb03bcc6612aac5387257ef95",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12053,
    "prompt": "여름을 앞두고 둘이 담근 매실청에 어떤 이름표를 달까요?",
    "samples_md5": "dd1b1761c305a9ccd524ab6ae693a3ad",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12054,
    "prompt": "여름밤 개구리 소리를 듣다 즉흥 연주를 한다면요?",
    "samples_md5": "af20183e91b28f63de6046dc824c2266",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12108,
    "prompt": "가을 산책길에서 도토리를 발견했다면, 어떤 이야기를 나누고 싶나요?",
    "samples_md5": "9e8972af3489511a3f27caaf65534e10",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12156,
    "prompt": "꽁꽁 언 연못을 바라보며 그 아래를 상상한다면 뭐가 보일까요?",
    "samples_md5": "9580109b99f59180feec610d8887eb7b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12157,
    "prompt": "장갑을 낀 채 둘이 해 보면 가장 웃길 것 같은 일은 뭔가요?",
    "samples_md5": "582b4913ffa054cc9ba64c693be6adaa",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12159,
    "prompt": "겨울 끝에 얇아진 얼음의 색을 물감 두 가지로 만든다면요?",
    "samples_md5": "80d0619b8cfe30c62a75f11bfdc2150e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12160,
    "prompt": "긴 겨울을 함께한 목도리를 넣어 두기 전 어떤 작별 인사를 해요?",
    "samples_md5": "739262fd22ca8367a04b0bd94ec4f3aa",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12253,
    "prompt": "추석 전날 둘이 빚는 송편 하나에 비밀 표시를 남긴다면요?",
    "samples_md5": "bfde89aaf65dc0e6aafa1ae2b70eb6c9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12402,
    "prompt": "둘만의 화이트데이 사탕 봉지에 추억을 담는다면, 어떤 순간을 넣고 싶나요?",
    "samples_md5": "9bca8c4dc982c101b364dbe9204f93a5",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12652,
    "prompt": "빼빼로데이에 길쭉한 과자로 둘의 하루를 표현한다면, 어떤 모양을 만들까요?",
    "samples_md5": "623aaaf0c8c023d4933d204f041b1a19",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20159,
    "prompt": "위로받고 싶을 때 상대에게 어떻게 마음을 알리나요?",
    "samples_md5": "cec141470ac6bada39df6d367dbd016e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20181,
    "prompt": "친한 사람이 새로운 도전을 시작하면 어떻게 응원하나요?",
    "samples_md5": "f63e347bebc0329cba1ebae1894ccfa1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20277,
    "prompt": "여행을 떠나기 전 빈 시간을 일정에 남겨 두나요?",
    "samples_md5": "12f5f5e966e49506ce1b0662dc2aae21",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20337,
    "prompt": "짧게 체험할 수 있는 기회가 있으면 얼마나 활용하나요?",
    "samples_md5": "f923e5f2d28d523a9e5561fb0da21dde",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20469,
    "prompt": "직접 판단하기 어렵다고 느끼는 기준은 무엇인가요?",
    "samples_md5": "21c6c6a8102c0ded1bed02f5b445fdd8",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20485,
    "prompt": "일의 순서와 방법을 모두 정해 주는 방식이 편한가요?",
    "samples_md5": "b171b61f10c320d3ff3d634d67af1706",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20487,
    "prompt": "선택을 맡긴 뒤에도 중간에 직접 확인하고 싶은가요?",
    "samples_md5": "036cb0f153790296895239f74a206b16",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20607,
    "prompt": "친구가 축하받는 자리를 부담스러워하면 어떻게 마음을 전하나요?",
    "samples_md5": "1570e9ef719d0afe62c42a8493f38983",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20643,
    "prompt": "혼자 맡은 일을 해결하기 어려울 때 언제 팀에 도움을 요청하나요?",
    "samples_md5": "ded658ac598d0def1c646dfdb2d0770b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20722,
    "prompt": "보상은 같지만 일하는 방식이 다른 두 역할 중 무엇을 고르나요?",
    "samples_md5": "dfd28efbe85d47ff8baf07b5ead0b613",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30002,
    "prompt": "봄나들이를 가기로 한 날 갑자기 비가 오면 어떻게 하나요?",
    "samples_md5": "20d428f80313bd50c9ee7c0bd09aac54",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30010,
    "prompt": "봄에 새로운 일을 맡게 되면 무엇을 먼저 알고 싶나요?",
    "samples_md5": "e4c5e78a602f2f31995007f80113c8a1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30102,
    "prompt": "친구와 가을 산책을 할 때 대화가 없어도 편한가요?",
    "samples_md5": "18825ff19136b49a16ff9e581368635e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30161,
    "prompt": "겨울 내내 미뤄 둔 일이 있다면 어떻게 다시 시작하나요?",
    "samples_md5": "c235a267a4e3d95b3addd06dc494ce8f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30202,
    "prompt": "설 모임에 오랜만에 만나는 사람이 있으면 어떻게 인사하나요?",
    "samples_md5": "912f1a544dceb08ba4b2e7bce79e6fa9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30304,
    "prompt": "새해 계획을 세울 때 휴식 시간은 어떻게 넣나요?",
    "samples_md5": "b7838ee0a7dc763a001be3cf277f01fa",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30351,
    "prompt": "좋아하는 마음을 전할 때 어떤 방식이 가장 편한가요?",
    "samples_md5": "335f6049081b8edce1a4607c4417a9d0",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30502,
    "prompt": "누군가 내 말을 다르게 이해했을 때 어떻게 설명하나요?",
    "samples_md5": "3453699c0d6c8c147def50bd2863be60",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30751,
    "prompt": "평소 고마운 사람에게 감사 인사를 할 때 무엇을 말하나요?",
    "samples_md5": "0c6e9c4066e70e6625de449d357d8676",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30801,
    "prompt": "공휴일에 혼자 시간을 보낼 수 있다면 하루를 어떻게 정하나요?",
    "samples_md5": "d241a31056fea2e4728da7b07b960bf2",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32011,
    "prompt": "새 계절을 맞아 연락이 뜸했던 사람을 떠올리면 어떻게 하나요?",
    "samples_md5": "e169fa8fd55f67742d922b66353f17e1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32012,
    "prompt": "봄에 시작한 취미가 생각보다 어렵다면 어떻게 이어 가나요?",
    "samples_md5": "9dbe3fa45589c98ef156281e5fe61eb7",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32056,
    "prompt": "여름 모임에서 처음 해 보는 게임을 하면 어떻게 배우나요?",
    "samples_md5": "07d212f3e6349cac4cbe20b903eb55e7",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32061,
    "prompt": "여름에 함께 배운 운동에서 친구의 실력이 더 빨리 늘면 어떻게 하나요?",
    "samples_md5": "c22d453e3016fdf253e6063197c2e999",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32110,
    "prompt": "친구가 가을에 새로운 일을 시작한다고 하면 어떻게 응원하나요?",
    "samples_md5": "0840cec2dc108e76d7a4f327cc36efe2",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32206,
    "prompt": "명절 모임에서 예상보다 일찍 지치면 어떻게 쉬나요?",
    "samples_md5": "1c86ab76163014b751727daff33b7b8b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32251,
    "prompt": "추석에 많은 사람을 만난 뒤에는 어떤 휴식이 필요한가요?",
    "samples_md5": "921e538cef1de1e3676d52ea122202b8",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32256,
    "prompt": "추석 모임에서 오래된 실수 이야기가 나오면 어떻게 반응하나요?",
    "samples_md5": "e5247832aaff7bd119decde3678fb0ca",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32304,
    "prompt": "새해 목표를 중간에 바꿔야 한다면 어떤 기준으로 판단하나요?",
    "samples_md5": "106af398acca6090a6510e15f05363f5",
    "revision": 0
  }
]$retirement_data$::jsonb;
  item record;
  current_question record;
  current_balance pajang_private.balance_catalog;
  instant timestamptz;
  frontier record;
  effective_day date;
  frozen_before jsonb;
  history_before jsonb;
  replenished jsonb;
  changed_questions integer := 0;
  changed_balances integer := 0;
begin
  perform pg_advisory_xact_lock(72623061020428::bigint);
  lock table pajang_private.question_catalog, pajang_private.personality_question_catalog,
    pajang_private.relationship_question_catalog in share mode;
  lock table pajang_private.question_edits, pajang_private.balance_catalog in share row exclusive mode;
  instant := clock_timestamp();
  select * into strict frontier from pajang_private.question_exposed_frontier(instant);
  perform pajang_private.freeze_question_assignments(instant);
  select coalesce(jsonb_agg(to_jsonb(a) order by a.day,a.slot,a.kind),'[]'::jsonb)
    into frozen_before from pajang_private.question_assignments a where a.frozen;
  select coalesce(jsonb_agg(to_jsonb(h) order by h.day,h.slot),'[]'::jsonb)
    into history_before from pajang_private.question_window_history h;

  for item in select * from jsonb_to_recordset(reviewed)
    as r(kind text,id integer,prompt text,samples_md5 text,revision integer)
    order by kind,id
  loop
    if item.kind = 'question' then
      select * into current_question from pajang_private.managed_questions where id=item.id;
      if not found then
        if exists(select from pajang_private.question_edits e where e.id=item.id and e.deleted
          and e.prompt=item.prompt and md5(to_jsonb(e.samples)::text)=item.samples_md5) then
          continue;
        end if;
        raise exception 'Reviewed question % is missing or was changed',item.id;
      end if;
      if current_question.prompt is distinct from item.prompt
        or md5(to_jsonb(current_question.samples)::text) is distinct from item.samples_md5
        or current_question.revision is distinct from item.revision then
        raise exception 'Reviewed question % was changed; keep the newer edit',item.id;
      end if;
      insert into pajang_private.question_edits as e
        (id,prompt,samples,day,slot,deleted,revision,delivery_id)
        values(item.id,current_question.prompt,current_question.samples,null,null,true,
          current_question.revision+1,current_question.delivery_id)
        on conflict(id) do update set deleted=true,day=null,slot=null,revision=e.revision+1;
      changed_questions := changed_questions + 1;
    elsif item.kind = 'balance' then
      select * into current_balance from pajang_private.balance_catalog where question_index=item.id;
      if not found or current_balance.prompt is distinct from item.prompt
        or md5(to_jsonb(current_balance.choices)::text) is distinct from item.samples_md5 then
        raise exception 'Reviewed balance question % is missing or was changed',item.id;
      end if;
      if current_balance.deleted_from is not null then continue; end if;
      if current_balance.revision is distinct from item.revision then
        raise exception 'Reviewed balance question % was changed; keep the newer edit',item.id;
      end if;
      -- Match the existing admin deletion policy. Already exposed previews stay.
      select greatest((instant at time zone 'Asia/Seoul')::date+1,
        coalesce(max(a.day)+1,(instant at time zone 'Asia/Seoul')::date+1))
        into effective_day from pajang_private.question_assignments a
        where a.frozen and a.source_key='balance:'||item.id::text;
      update pajang_private.balance_catalog set deleted_from=effective_day,revision=revision+1
        where question_index=item.id;
      changed_balances := changed_balances + 1;
    else
      raise exception 'Unknown reviewed question kind %',item.kind;
    end if;
  end loop;

  if not exists(select from pajang_private.managed_questions where kind in ('성향','연애') and day is null)
    or not exists(select from pajang_private.balance_catalog where deleted_from is null) then
    raise exception 'Question retirement would exhaust a required question pool';
  end if;
  if changed_questions+changed_balances > 0 then
    replenished := pajang_private.replenish_question_assignments(true);
    if coalesce((replenished->>'unavailable')::integer,1) <> 0 then
      raise exception 'Question retirement would leave an unfilled future round';
    end if;
  end if;

  if exists(select from pajang_private.question_assignments a
    join jsonb_to_recordset(reviewed) as r(kind text,id integer)
      on a.source_key=(case r.kind when 'question' then 'question:' else 'balance:' end)||r.id::text
    where not a.frozen and (a.day,a.slot)>(frontier.day,frontier.slot)) then
    raise exception 'A retired question remains in an unexposed future round';
  end if;
  if frozen_before is distinct from (select coalesce(jsonb_agg(to_jsonb(a) order by a.day,a.slot,a.kind),'[]'::jsonb)
      from pajang_private.question_assignments a where a.frozen)
    or history_before is distinct from (select coalesce(jsonb_agg(to_jsonb(h) order by h.day,h.slot),'[]'::jsonb)
      from pajang_private.question_window_history h) then
    raise exception 'Published question history changed during retirement';
  end if;
  perform pajang_private.assert_question_frontier(frontier.day,frontier.slot);
  raise notice 'Retired % ordinary questions and % balance questions; published history preserved',
    changed_questions,changed_balances;
end;
$retire_questions$;
