-- Retire reviewed low-quality daily questions without relabelling published rounds.
-- Review and reasons: features/pajang/content/question-retirements-20261210-readable.json
-- Regenerate with node scripts/build-pajang-question-retirements.mjs --readable.
-- Uses the existing editorial deletion fields and permanent publication ledger.
-- The single DO statement is atomic, including future assignment replenishment.
set local lock_timeout = '5s';

do $retire_questions$
declare
  reviewed constant jsonb := $retirement_data$[
  {
    "kind": "balance",
    "id": 3,
    "prompt": "연인의 과거 연애를 물어봤을 때, 더 알고 싶은 건?",
    "samples_md5": "d54cbae8b749c2700b42ca95fb9788d4",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 4,
    "prompt": "이별 직전, 상대가 새벽에 보낸 마지막 톡. 내 심리는?",
    "samples_md5": "28103f6a4225cb749b1230d8d405d874",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 9,
    "prompt": "오래 만난 연인과의 권태기, 더 견디기 힘든 것은?",
    "samples_md5": "bf6406341480c2e60c55fd38eb53bc3d",
    "revision": 1
  },
  {
    "kind": "balance",
    "id": 12,
    "prompt": "데이트 중 연인이 계속 휴대폰을 본다. 내 속마음은?",
    "samples_md5": "4b090e3e6acf2ac10bf29d2eed14c556",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 16,
    "prompt": "전 연인의 SNS를 몰래 들여다보는 나. 이유는?",
    "samples_md5": "33eee2238b3fbdd07d6958c17671c54b",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 23,
    "prompt": "연애에서 거짓말을 들켰을 때 더 나쁜 건?",
    "samples_md5": "a2d6fcb12b5efe3d27556682a33c52a0",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 29,
    "prompt": "연인의 성적 취향이 나와 달라요.",
    "samples_md5": "07e060c0ff866726fba1a0c86d37882d",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 31,
    "prompt": "연인이 나의 이전 관계 인원수를 궁금해 해요.",
    "samples_md5": "9531eef6f59a2038ea98ce6d33ab3fce",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 33,
    "prompt": "피임과 관련해 더 신경 쓰이는 건?",
    "samples_md5": "d950ccc267373fb39636a477598dec1d",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 35,
    "prompt": "'오늘은 안 하고 싶다'는 말을 들었을 때, 더 좋은 반응은?",
    "samples_md5": "6b268ca812c577998371f7a825058ad0",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 36,
    "prompt": "연인과의 첫 여행에서 실수를 했다. 내가 가장 먼저 하는 일은?",
    "samples_md5": "89d4fa061bf7619e99e5b8e0d248bdb0",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 41,
    "prompt": "첫 잠자리 전에 반드시 확인하고 싶은 것은?",
    "samples_md5": "5fea4fd68845bfa2559c88dc7023e11c",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 43,
    "prompt": "성관계를 조건으로 무언가를 바라는 사람, 어떻게 생각해요?",
    "samples_md5": "7476ee99436a562e85db6f48804bebc2",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 44,
    "prompt": "연인과 헤어진 뒤 가장 먼저 지우는 것은?",
    "samples_md5": "be379ce27a3fa7379b3e8f5bd8fa60c2",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 46,
    "prompt": "썸 상대가 답장에 'ㅎ'만 보낸다. 내 생각은?",
    "samples_md5": "78d99a644d9deecf023a756aec97b34e",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 47,
    "prompt": "연인과의 관계를 오래 유지하는 비결, 어느 쪽?",
    "samples_md5": "1b3a6595305410b9b6d25f079ce788b4",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 48,
    "prompt": "연인이 나에게 \"다른 사람이 좋아한다고 하더라\"고 말한다. 내 반응은?",
    "samples_md5": "b4f0b64bc5b956c45a17eec84044bfa3",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 50,
    "prompt": "내가 먼저 좋아한다고 고백했는데 상대가 \"생각해 볼게\"라고 했다. 나는?",
    "samples_md5": "d4dcb9ec6e8a551a3f6477d50bf1ec2d",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 67,
    "prompt": "결혼 후 배우자의 외모가 변해도?",
    "samples_md5": "0a02949ef9c11c91215842575752d28b",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 69,
    "prompt": "배우자와 하루에 대화하는 시간은?",
    "samples_md5": "97623c46a72de3ad9bea71965e59425a",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 92,
    "prompt": "상대가 나를 \"너무 좋은 사람\"이라고만 한다. 나는?",
    "samples_md5": "b0320714adf6e9c5c87e0f6ce63fae5f",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 103,
    "prompt": "연인과 데이트할 때 비용이 3배 차이 나는 취향이에요.",
    "samples_md5": "1e55cd8784d36bf14a4849a631c99f31",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 105,
    "prompt": "결혼 후 각자 용돈을 정하는 것.",
    "samples_md5": "5246f4d66ca315ef105858bfff180a4b",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 107,
    "prompt": "내 수입을 부모님께 얼마나 알려야 할까요?",
    "samples_md5": "b3d62f04e6ff70c5436c817de03346f4",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 115,
    "prompt": "나에게 돈을 쓰는 일, 어디까지?",
    "samples_md5": "282417c488580e254306892a04e05cad",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 120,
    "prompt": "누군가 나에게 \"너는 예민하다\"고 말한다. 나는?",
    "samples_md5": "52a2ad2453584e2d0800e140b2c3b46a",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 131,
    "prompt": "배우자가 나보다 돈을 더 벌어요.",
    "samples_md5": "d0a4e5ef02c052c569d1faa4f86ee27c",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 136,
    "prompt": "가족 모임에서 나만 이상한 사람이 된 기분이 들었다. 나는?",
    "samples_md5": "c2a9611035d06d592e0d2bc69d6d053d",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 137,
    "prompt": "돈을 더 주는 대신 의미 없는 일.",
    "samples_md5": "1b012a8c7e00e00f86d4c301a92c12a1",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 156,
    "prompt": "나를 가장 힘들게 하는 생각은?",
    "samples_md5": "bd4361b0e542d22404797c95ca37ba45",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 159,
    "prompt": "학교에서 성교육은?",
    "samples_md5": "bb56e22362f9c16906649a3df548264e",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 166,
    "prompt": "누군가 나를 오해했을 때 나는?",
    "samples_md5": "5e347d0725821224fe4165d00907f136",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 167,
    "prompt": "동물권과 인간의 편의.",
    "samples_md5": "947485ef005b7b6e1996a8409dcd4f8b",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 169,
    "prompt": "종교의 사회적 영향력.",
    "samples_md5": "8078a0f69e996b2ec61803712409585b",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 172,
    "prompt": "SNS를 보다가 비교감이 들 때 나는?",
    "samples_md5": "9ce86b7ed07565e5a57c9b5a91c3ed96",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 174,
    "prompt": "새로운 사람들 앞에서 나는?",
    "samples_md5": "0e26eae9cfde32b2086f41a028e800bb",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 185,
    "prompt": "메신저 대화가 저장되는 것.",
    "samples_md5": "16b7a3834f9ffb5171a98332b65d96f1",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 187,
    "prompt": "가상현실에서의 연애, 가능하다고 봐요?",
    "samples_md5": "b9e3b2e8f2dd599fda033e776fd2dff3",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 189,
    "prompt": "온라인 익명성, 필요해요?",
    "samples_md5": "9ca998fa9558f038c73fb3c91b8620da",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 191,
    "prompt": "내 일기를 AI에게 읽히는 것.",
    "samples_md5": "7e652fda1174f0e80515cc41e652ac0b",
    "revision": 1
  },
  {
    "kind": "balance",
    "id": 203,
    "prompt": "선한 사람도 늘 선하게 살아요?",
    "samples_md5": "c11f50548a6138bf44bd564bbb5c584d",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 205,
    "prompt": "내가 사는 이유를 항상 설명할 수 있나요?",
    "samples_md5": "2b34c0753519949a9f1c117358069f0b",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 211,
    "prompt": "내가 죽은 뒤 남기고 싶은 것.",
    "samples_md5": "876d26a590f77c89384854d863e3ce9b",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 213,
    "prompt": "삶이 공평하다고 생각해요?",
    "samples_md5": "eacde30f4bab060ee1143d2088a410d4",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 214,
    "prompt": "헤어진 뒤 같은 장소에 갔다. 나는?",
    "samples_md5": "4ce6e78c4ee6c3a7d9de279a6137331f",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 215,
    "prompt": "정답이 없는 질문, 나는?",
    "samples_md5": "867f67992e19b5f436b4d92b01bf993b",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 217,
    "prompt": "가족이 나의 종교적 선택을 반대해요.",
    "samples_md5": "d52ad01f16832b31bec7fe0bec616e79",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 223,
    "prompt": "형제와 유산 문제로 갈등이 생겼어요.",
    "samples_md5": "63d894bb77a1e441dd9641480bbfe876",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 224,
    "prompt": "데이트 도중 상대가 계속 다른 얘기를 한다. 나는?",
    "samples_md5": "4f6792bd8e3fd0f2a36d11a644ca4d95",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 229,
    "prompt": "부모님의 과거를 얼마나 알고 있어요?",
    "samples_md5": "a98d9f8bf709cb367304b5ea708f3808",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 233,
    "prompt": "가족을 위해 내 꿈을 미룬 적이 있어요.",
    "samples_md5": "8a9c52445b74441cea2e61cbcced81ef",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 238,
    "prompt": "데이트 후 상대가 답장이 없다. 나는?",
    "samples_md5": "54a7d3a9b8d2770b5cb7f9787b3907e0",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 245,
    "prompt": "오래된 친구와의 관계, 어느 쪽이 더 소중해요?",
    "samples_md5": "532713353cea72bfcdac1de6de7ad0e3",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 253,
    "prompt": "인간관계에서 더 자주 하는 실수는?",
    "samples_md5": "a2881869aad9e4ac003ecfe0136e4fd4",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 254,
    "prompt": "상대가 \"오늘은 안 하자\"고 한다. 내 첫 반응은?",
    "samples_md5": "5ccbb2ce0a7b6ea2e00d916003dc3de6",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 255,
    "prompt": "약속을 자주 어기는 친구에게.",
    "samples_md5": "216e0a2555e4c0da37f36260f970b4ac",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 258,
    "prompt": "관계 후 대화를 나눌 때의 나는?",
    "samples_md5": "23e5258ec50e9e02cda5fcf49cf784bd",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 263,
    "prompt": "새로운 사람을 만나는 편인가요?",
    "samples_md5": "6e915372b2211a2c8b799c108ee03e29",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 264,
    "prompt": "상대가 나의 판타지를 묻는다. 나는?",
    "samples_md5": "ccf16c36e6121a6f9bc6b0dfdb24ccea",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 266,
    "prompt": "피임 이야기를 꺼내는 타이밍은?",
    "samples_md5": "7dd503f13359f35a22480f36e10199c5",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 269,
    "prompt": "연인의 외모가 내 취향이 아니에요.",
    "samples_md5": "3c46307be31cc9e26e777404761046fa",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 273,
    "prompt": "술과 담배, 어느 쪽이 더 문제인가요?",
    "samples_md5": "92a5a2c67b0d6154c682b2c708ba5402",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 278,
    "prompt": "내 몸에 대한 자신감이 낮을 때 나는?",
    "samples_md5": "2557eae5634c79f4478d6fec3b37372a",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 280,
    "prompt": "연인이 나의 친구와 너무 친해졌다. 가장 먼저 드는 생각은?",
    "samples_md5": "46a15036f9670ede5f7d86259091ec83",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 281,
    "prompt": "정신과 상담을 받는 것.",
    "samples_md5": "f68474c475a44a2b48919667e4debb94",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 294,
    "prompt": "연인에게 내 하루를 다 말하고 나면 드는 감정은?",
    "samples_md5": "c63d96c064fb90156b40d38cc45d9090",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 303,
    "prompt": "중요한 결정을 내릴 때.",
    "samples_md5": "b3f31c696b9fef9c880baba85cbedb75",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 305,
    "prompt": "연인과 사진 찍는 것.",
    "samples_md5": "8e0f3f205ed9f4f0b4a726067b96dfa5",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 312,
    "prompt": "동생이 자꾸 부모님 문제를 나에게 떠넘긴다. 나는?",
    "samples_md5": "ada2988fdfc71dd936287b43d135b06f",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 318,
    "prompt": "내가 화를 내는 방식은?",
    "samples_md5": "3d1d253200cf4550d9e1fb0b0acdf8e6",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 325,
    "prompt": "누군가의 비밀을 팔면 큰돈이 생겨요.",
    "samples_md5": "cb7f7c1766a95b911821ff123aaba332",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 329,
    "prompt": "정직해서 손해를 봤어요.",
    "samples_md5": "32f96acc0c6200fc6af24f72e4eefd0f",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 334,
    "prompt": "이별 후 가장 듣기 싫은 말은?",
    "samples_md5": "a28e2dd47c62b6962a0289f68bd61508",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 337,
    "prompt": "35세의 나에게 더 아쉬운 것.",
    "samples_md5": "76a6c4a438068b40fbb2fb18a404d92a",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 338,
    "prompt": "미련이 남은 이유를 한 가지 고르면?",
    "samples_md5": "973d880424db0c8daa003b085b2ca190",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 340,
    "prompt": "상대를 미워하기로 마음먹은 나는?",
    "samples_md5": "aca642935e327b624ed4bfb77938d1f7",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 345,
    "prompt": "내 나이에 가장 아쉬운 것.",
    "samples_md5": "64302cd0b195b621fed5c7e095b16d64",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 347,
    "prompt": "마지막까지 함께하고 싶은 사람은?",
    "samples_md5": "701528a1ff6e75964243d823f3bf64d9",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 351,
    "prompt": "퇴근 후 나의 시간, 어디에?",
    "samples_md5": "5f2b47d5435b1bae3e628a16ea2e5606",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 354,
    "prompt": "상대의 귀가 시간을 배려해야 할 때 나는?",
    "samples_md5": "d2b9962648e873340d62cf8cecd9578e",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 356,
    "prompt": "상대가 나의 열정을 평가할까 봐 긴장한다. 나는?",
    "samples_md5": "4ccf2816511422080bf74a7a813750cd",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 360,
    "prompt": "상대와의 신체적 거리, 가장 좋은 것은?",
    "samples_md5": "5ad5464dcf6cff0a1c973f02a01dad83",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 361,
    "prompt": "삶의 속도, 나는?",
    "samples_md5": "d413a8c5781e569be226df5dd783e47c",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 363,
    "prompt": "여행지에서 연인과 다퉜어요.",
    "samples_md5": "cce010383ca3e8d68b6ac650d2c7276e",
    "revision": 0
  },
  {
    "kind": "balance",
    "id": 364,
    "prompt": "상대가 나의 경계를 물어본다. 나는?",
    "samples_md5": "c581a854397c4ea669b3fbd36cff3f8a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 3,
    "prompt": "마음에 드는 사람과 김밥을 싼다면, 서로의 김밥에 어떤 재료를 넣어 주고 싶나요?",
    "samples_md5": "16a85531e402b48d03d2bc1392a049d2",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 5,
    "prompt": "마음에 드는 사람과 기차 여행을 한다면, 어떤 풍경을 함께 보고 싶나요?",
    "samples_md5": "8d5162b4f66936fa7b701b3e16cc6712",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 7,
    "prompt": "첫 데이트가 빵집이라면 어떤 빵을 둘이 나눠 먹고 싶나요?",
    "samples_md5": "ef75f88868f10877470b06335b0e5b68",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 8,
    "prompt": "어떤 영화 속 인물을 닮은 사람을 만나면 반가울까요?",
    "samples_md5": "618e7072b47f0ed4172804f4e8dff47b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10,
    "prompt": "데이트 중 상대가 가방에서 꺼내 빌려주면 반가울 물건은 뭔가요?",
    "samples_md5": "be05a682e975b4cad1ba457a5936977c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 11,
    "prompt": "둘이 여행 지도를 펼친다면 어디에 먼저 동그라미를 칠까요?",
    "samples_md5": "0a847d88ed2a2cc35fb2b44f53fcbe5d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12,
    "prompt": "우리 둘만의 공휴일을 만든다면 무엇을 기념할까요?",
    "samples_md5": "8e23bb9f9d92444163a3066d69bccf91",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 14,
    "prompt": "둘만 앉은 작은 상영관에서 어떤 영화를 틀고 싶나요?",
    "samples_md5": "b02513db9f6dc0ca44534c4b99a406f3",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 16,
    "prompt": "한 우산 아래서 “여기 잠깐만 같이 봐요” 하고 싶은 풍경은요?",
    "samples_md5": "9ac0fbb5f8f96110e33521c3f220df46",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 18,
    "prompt": "먼 훗날 함께 열어 볼 타임캡슐에 요즘의 어떤 소리를 담고 싶나요?",
    "samples_md5": "d42624751a9a33a396625be237e799f9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20,
    "prompt": "내 취향을 처음 소개할 때 보여 주고 싶은 작은 수집품은요?",
    "samples_md5": "da5cc9c273f1542c67cc0a32fc9a8b80",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 21,
    "prompt": "나란히 누워 구름을 본다면, 어떤 모양의 구름을 찾아보고 싶나요?",
    "samples_md5": "a76ce9ee0f4c59364d0b505ebd459720",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 22,
    "prompt": "좋아하는 사람과 첫 바비큐를 한다면, 무엇부터 구워 건넬까요?",
    "samples_md5": "6e7497f909a804471e76cd1083766dbd",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 24,
    "prompt": "골목 데이트의 첫 갈림길, 내가 길잡이라면 어디로 상대를 데려갈까요?",
    "samples_md5": "597adc23ca15b2e5310bc0aed9ea1568",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 25,
    "prompt": "좋아하는 사람을 보물찾기에 초대할 때 첫 단서는 뭘로 할까요?",
    "samples_md5": "66ab0980ca61e998e8b455919b4d19e0",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 26,
    "prompt": "상대가 내 밥상에 처음 앉는다면 어떤 반찬부터 맛보라고 할까요?",
    "samples_md5": "5bccdd90fd1a2e2603c69a4139c4c36d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 27,
    "prompt": "서로 골라 준 천으로 소품을 만드는 데이트, 뭘 만들고 싶나요?",
    "samples_md5": "5b2eef309f36d44633c2f5c4e59b00e1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 31,
    "prompt": "눈 오는 날의 산책 데이트를 영화로 남긴다면 어떤 순간이 좋나요?",
    "samples_md5": "4cc7d46a8478b56f2528dd0422e1941b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32,
    "prompt": "둘이 가는 첫 소풍, 상대를 웃게 할 도시락 메뉴는 뭔가요?",
    "samples_md5": "0b054da8c166191dfed6d3cd54a1856d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 34,
    "prompt": "첫 반나절 여행에서 상대가 “그거 챙기길 잘했다” 할 만한 짐은요?",
    "samples_md5": "595c519f120e9f0291a0f31cf236064e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 37,
    "prompt": "오늘 어땠냐는 안부에 영화 장르로 대답한다면요?",
    "samples_md5": "38ec6bcedbb7d97e1bdce93669a841db",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 39,
    "prompt": "둘이 부침개를 부친다면, 어떻게 역할을 나누고 싶나요?",
    "samples_md5": "dc1f4250242a5e284b0ee69b0634ad91",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 42,
    "prompt": "바람 부는 날에도 함께 산책하고 싶어지는 이유는 뭔가요?",
    "samples_md5": "099ec4792157ac1d14e398cefc6cca65",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 43,
    "prompt": "영화 한 편을 보고 같이 이야기하고 싶은 건 뭔가요?",
    "samples_md5": "e47a8b5af84842561485bd13574741e1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 46,
    "prompt": "편의점에서 잠깐 만난 사람에게 어떤 음식 조합을 추천하고 싶나요?",
    "samples_md5": "4675472a7556d7fd49073ca6c81747dc",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 48,
    "prompt": "마지막 인사를 나눈 뒤, 어떤 순간에 오늘 데이트가 실감 나나요?",
    "samples_md5": "f94c38b543488f2e4c16987477c91705",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 52,
    "prompt": "물가에서 말이 잠깐 끊겨도 어색하지 않게 해 줄 풍경이 있다면요?",
    "samples_md5": "11bb6177b706b8964c589c69bb1c0420",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 53,
    "prompt": "말없이 호감을 전하는 무성영화 장면을 연출한다면요?",
    "samples_md5": "bfe15bba99acea0ab614be61819ead55",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 61,
    "prompt": "함께 걷는 사람에게 “저기 봐요!” 하고 말하고 싶은 순간은 언제인가요?",
    "samples_md5": "36793e997f9211ededc3d6fd56f2de7b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 62,
    "prompt": "첫 식사 후 조금 더 이야기하고 싶을 때 어떤 디저트를 제안할까요?",
    "samples_md5": "eb540d92ed0873b49a2bb79868b43264",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 63,
    "prompt": "중요한 날을 앞둔 상대에게 행운을 담아 어떤 물건을 건넬까요?",
    "samples_md5": "38bfe811de31313135e0143e9003229f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 64,
    "prompt": "첫 만남에서 두 손이 어색할 때 손에 하나 쥐고 싶다면요?",
    "samples_md5": "598454c7d4f778a6e53c35c789122f6c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 67,
    "prompt": "“봄이 오면 또 만나요”라고 약속했다면 무엇을 보고 연락할까요?",
    "samples_md5": "5e065bf1ba9dc0cf69fb6c60fe6e17c8",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 68,
    "prompt": "분식집에서 취향이 통했다고 느끼는 건 어떤 순간일까요?",
    "samples_md5": "fbdb64b22c3ec582eb27b7e3c750ff5c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 69,
    "prompt": "십 년 뒤의 나를 만난다면 연애에 대해 무엇을 묻고 싶나요?",
    "samples_md5": "aa332b10920a082ec9bc6c27601aeba3",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 74,
    "prompt": "나란히 작업할 상대를 위해 책상에 한 가지 챙겨 둔다면요?",
    "samples_md5": "3d3ae724714919ec6289d8a385b7100d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 76,
    "prompt": "집에서 함께 영화를 볼 때, 어떤 장면에 맞춰 간식을 건네면 상대가 웃을까요?",
    "samples_md5": "32db8015711f164720b04a3883a7c9b8",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 77,
    "prompt": "전망대 망원경의 초점을 내가 먼저 맞춰준다면 상대에게 뭘 보여줄까요?",
    "samples_md5": "72f3f3bba086d1c0b99ef616e8bfb272",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 78,
    "prompt": "첫 데이트를 신문 한 줄로 남긴다면 어떤 제목이길 바라나요?",
    "samples_md5": "65bbcfb5180e2c47fef91cb03a63a786",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 79,
    "prompt": "처음 만난 둘이 취향을 맞히는 퀴즈를 한다면 어떤 힌트를 줄래요?",
    "samples_md5": "8aa19c0051dbdea84cb8c01f3fbc32dd",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 83,
    "prompt": "여행지에서 아침을 맞는다면, 어떤 풍경을 함께 보고 싶나요?",
    "samples_md5": "34c67df611f4b77707127497b35a3456",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 87,
    "prompt": "오늘의 풍경을 좋아하는 사람에게 영상으로 보낸다면 첫 화면은요?",
    "samples_md5": "ce208917b9a421390b269e0a7c0559d1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 93,
    "prompt": "좋아하는 사람과 하루를 보낼 때 슬쩍 자랑하고 싶은 초능력은요?",
    "samples_md5": "153517a51a8975dd128df5e9c82454e9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 94,
    "prompt": "서로 토스트 한 장씩 만들어 주기로 했어요. 내 조합을 소개한다면요?",
    "samples_md5": "7f8ee0a4c76e26816c8c16d6f84de92c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 95,
    "prompt": "둘의 첫 만남을 상자 하나에 담는다면 무엇을 남기고 싶나요?",
    "samples_md5": "dc245eafa60baf0f37761b8afd235eec",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 97,
    "prompt": "조용한 사람과도 함께 웃기 좋은 작은 장난은 뭘까요?",
    "samples_md5": "ee0ed9a788a5c257f1d7c7180a09db00",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 99,
    "prompt": "취미가 다른 두 사람의 공동 작업실에는 무엇부터 들여놓을까요?",
    "samples_md5": "ac35a7b43e9a12365740001aca68ed57",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 100,
    "prompt": "상대의 사소한 불편을 덜어 줄 마법 선물을 만든다면, 어떤 물건이 좋을까요?",
    "samples_md5": "c2092d175cc6f4f47ed9f48a3ee5d7ef",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 101,
    "prompt": "오래된 영화를 볼 때 새삼 재미있는 풍경은 뭔가요?",
    "samples_md5": "517801949d031bda7e9ea1ff64384127",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 104,
    "prompt": "내가 끓인 국수를 건네기 전, 상대에게 마지막으로 묻고 싶은 건요?",
    "samples_md5": "f7a2c60f3ceb8677b261f7993359d123",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 105,
    "prompt": "첫 만남에서 공원 벤치에 앉아 이야기한다면 어떤 자리를 고를까요?",
    "samples_md5": "941be6db1070f2672cad81d09a3e21b0",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 110,
    "prompt": "둘이 한 컷씩 번갈아 찍는다면 서로 무엇을 찍어 줄까요?",
    "samples_md5": "e2b0d68d385c3332084f58b0ecc0a9c3",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 111,
    "prompt": "첫 만남에서 서로 사소한 재주를 뽐낸다면 무슨 종목이 자신 있나요?",
    "samples_md5": "e1c424b4baf67d02ebbf5f6966b29dc1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 112,
    "prompt": "육교 위에서 언제 “여기서 잠깐 같이 보고 갈래요?” 하고 싶나요?",
    "samples_md5": "901fd9d35257055d268059c5c9777f36",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 115,
    "prompt": "책 속으로 데이트를 간다면 둘이 어느 장면에 잠깐 머물까요?",
    "samples_md5": "84311d8c5625781d0284ad71a3c262a9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 117,
    "prompt": "바쁜 날 잠깐 도와주겠다는 사람에게 어떤 일을 맡길래요?",
    "samples_md5": "6de6bc247faf1262d0330056e4584540",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 118,
    "prompt": "유적지 데이트에서 안내판을 읽고 상대한테 들려주고 싶은 이야기는요?",
    "samples_md5": "ebc310eac64ea31f60c3d0cacf7c48d7",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 120,
    "prompt": "다음 만남이 기다려질 때 눈에 보이는 곳에 뭘 남겨 둘래요?",
    "samples_md5": "bb66ef0cfeba6292070beed49bf1e911",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 121,
    "prompt": "좋아하는 사람이 출출해할 때 남은 밥 한 공기로 해 주고 싶은 건요?",
    "samples_md5": "3a4d2e05fdc0ea5aca0fd0ea955d7f11",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 124,
    "prompt": "바다에 간다면 해 뜰 때와 해 질 때 중 언제 함께 보고 싶나요?",
    "samples_md5": "c6e33aa3eab7cc60e2a87f05e4394b95",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 126,
    "prompt": "같이 보드게임을 시작한다면 어떤 식으로 배우면 재밌을까요?",
    "samples_md5": "448e93d8d7a87db3684c34d0e69cfaff",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 129,
    "prompt": "오래 앉아 이야기한 뒤 같이 몸을 푼다면 무엇부터 해 볼까요?",
    "samples_md5": "fff17cd5dabf138ee7193ba84cbf85c0",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 130,
    "prompt": "성곽길 데이트에서 길잡이를 맡는다면, 어디서 멈춰 함께 구경할까요?",
    "samples_md5": "92ef22b159e2b3360677ab05e8ff3d0a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 132,
    "prompt": "함께 걷다가 어떤 연주가 들리면 상대의 소매를 톡 잡고 함께 듣고 싶나요?",
    "samples_md5": "2d71431fb9e550730310111fa0287d26",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 135,
    "prompt": "소풍 약속 날 하늘이 흐리다면 상대에게 어떤 좋은 점을 귀띔할까요?",
    "samples_md5": "dd6f5cb82d038131234bdb2f3aa2f060",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 136,
    "prompt": "둘이 장터에 간다면, 장바구니에 가장 먼저 같이 담고 싶은 건요?",
    "samples_md5": "369030822c170c9f3dbebd332d094a24",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 139,
    "prompt": "처음 친해지는 사람에게 슬쩍 보여 줄 수 있는 손재주는요?",
    "samples_md5": "4e18ab3bb3370c7f26ae95dfe07792d7",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 141,
    "prompt": "냉면집에서 첫 데이트를 한다면, 주문 전에 어떤 취향을 맞춰 보고 싶나요?",
    "samples_md5": "dc18023a1c84db66dd00eac46c5a73a9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 142,
    "prompt": "고단한 하루를 보낸 상대에게 낮잠을 선물한다면, 어떤 분위기에서 쉬면 좋을까요?",
    "samples_md5": "73bff9235e2e0bc5952046edf7690806",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 143,
    "prompt": "좋아하는 사람 앞에서 한 곡을 연주한다면 언제 들려주고 싶나요?",
    "samples_md5": "a59dec52a78d368da64affe895226c3b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 144,
    "prompt": "여행 중 어떤 정류장 이름을 보면 상대에게 “여기서 같이 내려 봐요” 하고 싶나요?",
    "samples_md5": "b554d295955e44a7f8bae7d4a67f3e5a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 147,
    "prompt": "처음 보는 사람과 딱 한 가지 공통점을 찾는다면 무엇부터 물어요?",
    "samples_md5": "9a1345647ba053c3c867d11b0265d9e4",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 152,
    "prompt": "어떤 자연의 변화를 보면 좋아하는 사람에게 나들이 날짜를 잡자고 할까요?",
    "samples_md5": "dade1a68ca7ee2bf19081a04ec758202",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 153,
    "prompt": "만날 약속만 잡고 계획은 정하지 않았다면, 둘이 해 볼 작은 미션은 뭔가요?",
    "samples_md5": "a576af6ab7e75f35d6de680408fd9acd",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 157,
    "prompt": "연인과 각자 집에서 해 먹는 카레를 소개한다면, 나는 어떤 재료를 이야기할까요?",
    "samples_md5": "c89b1c26aca537e0efdedb53492a315d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 158,
    "prompt": "둘의 평범한 하루가 라디오 사연으로 소개된다면, 어떤 날의 이야기면 좋을까요?",
    "samples_md5": "e34d10bd9f872a262356d323f176eb10",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 160,
    "prompt": "상대가 손으로 만든 물건을 건네면 어떤 촉감을 오래 기억할까요?",
    "samples_md5": "27dac56c42d4dec029c0b0e5aef1c4a0",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 161,
    "prompt": "낮잠 자기 좋은 소풍 장소를 소리로 고른다면, 무엇이 들리는 곳이 좋을까요?",
    "samples_md5": "65f40eafe6cdaed0a41f81e3020b65f9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 163,
    "prompt": "마음에 드는 사람과의 저녁 식사에 어떤 음악이 어울릴까요?",
    "samples_md5": "e6d57881d734ca1f9816c25e1e440e23",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 165,
    "prompt": "다음번 만남에 둘 다 해 본 적 없는 작은 놀이를 한다면요?",
    "samples_md5": "cdc9a2298a6fba09fa4fc1e147189b13",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 166,
    "prompt": "여행 중 한 가지 색을 기억하기로 했다면, 나는 어떤 장면의 색을 고를까요?",
    "samples_md5": "1e94a7879670f3dfed923fbe3d1ed102",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 168,
    "prompt": "상대가 자주 겪는 불편을 없애 줄 발명품을 만든다면요?",
    "samples_md5": "36de508be74359cdbc42c8259dbc245a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 170,
    "prompt": "온실 데이트에서 상대에게 “이 식물은 꼭 봐야 해요” 하고 싶은 건요?",
    "samples_md5": "158798ffbda1f548e3c35e5265a5078b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 171,
    "prompt": "함께 앉아 잠깐 쉬어 갈 때 어떤 자리를 고르면 편해요?",
    "samples_md5": "07dd01cffd3ce0529bfeecb17b88306b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 172,
    "prompt": "시장 데이트에서 번갈아 먹거리를 사서 나눠 먹는다면, 무엇을 고를까요?",
    "samples_md5": "74e905722661dd2819a42a4aab6bf4f4",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 173,
    "prompt": "콘서트 데이트를 나중에 떠올리게 할 기념품 하나를 고른다면요?",
    "samples_md5": "77d3706067423fe2fc0bb09cda782122",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 174,
    "prompt": "데이트 코스를 쪽지 뽑기로 정한다면 어떤 미션을 넣을까요?",
    "samples_md5": "48b9a490b5c22aa2d5960457124efd9b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 177,
    "prompt": "좋아하는 사람의 취미 생활을 좀 더 편하게 해 줄 물건은요?",
    "samples_md5": "032f7d8631b26e82fc64e9f61368681d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 182,
    "prompt": "귀여운 꿈 이야기를 들려주는 상대에게 어떤 질문을 덧붙이고 싶나요?",
    "samples_md5": "8998f47d00913a04bf525852564d3add",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 183,
    "prompt": "내 단골 식당에 좋아하는 사람을 처음 데려간다면 뭘 알려 줄까요?",
    "samples_md5": "3ac0bbcfc35414eb21f4e9685d3158fa",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 185,
    "prompt": "여행 중 마음에 둔 사람에게 엽서를 보낸다면, 어떤 그림이 담긴 엽서를 고를까요?",
    "samples_md5": "377ec8ef6afc25199d8709c987ce9863",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 187,
    "prompt": "함께 밴드를 한다면, 다른 사람들이 의외라고 느낄 내 역할은 뭔가요?",
    "samples_md5": "c5c2d24d647843a1a114fcbb7f01d58f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 188,
    "prompt": "둘이 처음 라면을 끓일 때 꼭 미리 맞춰 볼 취향은 뭔가요?",
    "samples_md5": "880e020f64c222001fdded53441c519d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 190,
    "prompt": "상대가 그린 동그라미를 받아 낙서를 완성한다면 무엇을 덧그릴까요?",
    "samples_md5": "6b73d72f10f0899b75d4e925c244da09",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 195,
    "prompt": "낮 데이트가 너무 좋았다면 어떤 풍경을 핑계로 저녁 약속도 잡을까요?",
    "samples_md5": "a4fc840e434888b2d66034dc799dc14d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 197,
    "prompt": "둘이 함께 찍은 사진에서 발견하면 반가울 작은 공통점은 뭔가요?",
    "samples_md5": "340d1c64fa097cb390702d734624f597",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 198,
    "prompt": "상대가 힘을 낼 수 있도록 웃음을 나누고 싶은 순간은 언제인가요?",
    "samples_md5": "288509918a9d48ca6778a1c8884e21bb",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 202,
    "prompt": "축제에서 두 사람이 한 팀으로 출전하면 자신 있는 별난 대회는요?",
    "samples_md5": "16d25865708f753b5df8171d3fe36440",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 204,
    "prompt": "강 건너로 데이트를 이어간다면 다리를 걸을까요, 나룻배를 탈까요?",
    "samples_md5": "9a1603fa4a4688e763f29b361a0ba10e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 206,
    "prompt": "전통시장 데이트에서 아무것도 사지 않고 즐길 수 있는 구경거리는요?",
    "samples_md5": "7b7d82ce61c9ceda94541689ddb49436",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 211,
    "prompt": "첫인사를 말없이 건넨다면, 어떤 방법으로 인사하고 싶나요?",
    "samples_md5": "8beb5c5cffe20df1e11bd8866097fdb1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 213,
    "prompt": "비 때문에 야외 데이트가 취소됐어요. 대신 둘이 만들고 싶은 건요?",
    "samples_md5": "214bbef3837ab2b195f0f6cb730ccacb",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 215,
    "prompt": "둘만의 산책 코스를 만들고 이름을 붙인다면, 어떤 길이 좋을까요?",
    "samples_md5": "91d85c02755e3207457cba4eaca4e182",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 216,
    "prompt": "두 사람이 서로 다른 곡을 골랐을 때 어떻게 들으면 좋을까요?",
    "samples_md5": "5387ecf6a416178cac8811aae70bc064",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 217,
    "prompt": "둘이서 말없이도 즐길 수 있는 놀이는 어떤 게 좋나요?",
    "samples_md5": "f9a9d1c612d0f924c69888dce18d3279",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 220,
    "prompt": "공연장에 함께 간 사람과 저절로 따라 부르게 되는 대목은요?",
    "samples_md5": "598fabd21204c91b05d27773f1fbc077",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 222,
    "prompt": "여행을 가지 못한 상대에게 사진 대신 그곳의 느낌을 전한다면, 무엇을 이야기할까요?",
    "samples_md5": "c5999b156ff39ef3cdb27beaab30b4a3",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 226,
    "prompt": "딸기가 맛있는 계절, 어떤 데이트를 제안하고 싶나요?",
    "samples_md5": "a2e1aa2d119f173e3911be6b908542d2",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 228,
    "prompt": "둘이서 등대까지 걸어 도착했다면 어떤 마무리가 기억에 남을까요?",
    "samples_md5": "6eae41f70ca2cd12d37dc681dd584890",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 231,
    "prompt": "우리 첫 식사를 사진 한 장으로만 남긴다면 어떤 장면을 담을까요?",
    "samples_md5": "49182572f471f8197aabe72d88be07d5",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 232,
    "prompt": "밖에 나가기 싫어하던 사람에게 비 갠 길의 어떤 장면을 보여주고 싶나요?",
    "samples_md5": "203c0b75a370c0049924be7e9b4cbff7",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 233,
    "prompt": "둘이 열 가상의 박물관에서 가장 귀한 전시품은요?",
    "samples_md5": "2f691c4470003db6114c9bda8055d196",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 235,
    "prompt": "영화 데이트에서 상대가 편하게 먹을 간식을 고르는 내 기준은요?",
    "samples_md5": "5548aba35f3576f7e4313bcd33248cac",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 238,
    "prompt": "전차로 시내를 구경하는 데이트라면 어느 자리를 상대에게 권할까요?",
    "samples_md5": "db8333ad61a68013f1b95cb70135e7fe",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 242,
    "prompt": "데이트 한 장면에 슬로 모션을 걸 수 있다면 어떤 때를 고를까요?",
    "samples_md5": "1e059a89aae277756f508805b950d7ca",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 245,
    "prompt": "서점 데이트에서 상대를 잠깐 멈춰 세우고 보여 주고 싶은 책은요?",
    "samples_md5": "5c92ce3a1ed028effb1d481f5f471070",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 247,
    "prompt": "함께 강변을 걷다 다리 밑에서 들리는 소리 중 좋아하는 건요?",
    "samples_md5": "38218b8b35f11d0856ad1874c21aad58",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 248,
    "prompt": "소중한 책갈피를 보여 주며 어떤 얘기를 들려주고 싶나요?",
    "samples_md5": "9fbbff11ddbcb08d3269101940a0982f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 249,
    "prompt": "첫 만남을 영화로 찍었다면 엔딩에서 누구에게 특별히 감사할까요?",
    "samples_md5": "6fcb72c03eadf993e88e2d760ee8c1b1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 250,
    "prompt": "빵 한 개를 같이 먹을 때 상대가 내게 양보해 줬으면 하는 부분은요?",
    "samples_md5": "673479445ecbda336ede39c2b97e3e19",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 254,
    "prompt": "함께 이야기하며 가는 첫 기차 여행, 이동 시간은 어느 정도가 좋을까요?",
    "samples_md5": "d0e0d3b8e015c3bb72a6f706771d531a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 256,
    "prompt": "책 속 인물과 한 끼를 함께한다면 어떤 걸 물어볼까요?",
    "samples_md5": "9e365ccf1fe2fcbb3bde3be8b7c36a5b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 257,
    "prompt": "서랍을 열었다가 데이트를 한 번 더 떠올리게 할 물건은요?",
    "samples_md5": "623f0cdc76a5e2ee34cecc27d6079ec1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 260,
    "prompt": "상대가 장난스럽게 도전장을 내민다면 어떤 종목을 고를래요?",
    "samples_md5": "2ff9dd92602776d3426af0b8403f1d98",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 261,
    "prompt": "데이트 가는 길에 떡집에 들렀어요. 나눌 간식으로 무엇을 고를까요?",
    "samples_md5": "f821009f4426e882578c2f5089b488b4",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 264,
    "prompt": "우리 둘이 하는 보드게임에 상대를 웃게 할 어떤 칸을 만들까요?",
    "samples_md5": "cf73d0bc8074a7236947a57239ef9cd4",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 265,
    "prompt": "상대가 손수 만든 선물에서 뜻밖에 마음이 가는 흔적은요?",
    "samples_md5": "72be3159a1378d3e73bbf4ff40123c28",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 266,
    "prompt": "함께 전골을 다 먹고 눈이 마주쳤어요. 어떤 마무리를 제안할까요?",
    "samples_md5": "edda002fc4438b72f7040f8ef0aef746",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 269,
    "prompt": "어릴 때의 나에게 지금의 물건 하나를 보여준다면요?",
    "samples_md5": "01e8f8ef1ff1cbda1c62b4ca4036da02",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 270,
    "prompt": "장난으로 둘만의 상을 준다면 어떤 사소한 재능에 줄까요?",
    "samples_md5": "85b5d3463acd9adeb92a51878553d2c8",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 273,
    "prompt": "데이트 중 함께 해결해 보면 재미있을 작은 도전은 뭘까요?",
    "samples_md5": "e056b4baf570e76013033cf354f97097",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 280,
    "prompt": "데이트가 끝난 뒤 그날의 장면에 별명을 붙인다면 어떻게 지을까요?",
    "samples_md5": "f5488373459bb205fd4788fa53a237de",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 282,
    "prompt": "맑은 계곡에서 상대에게 나만의 보물찾기를 제안한다면 무엇을 찾을까요?",
    "samples_md5": "8a2528758da9c53a0aa8039aafa05b14",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 284,
    "prompt": "둘이 제한 시간 안에 탑을 쌓아야 한다면 어떤 재료가 재밌을까요?",
    "samples_md5": "562b54613364000ff61fcafc44eb6b87",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 286,
    "prompt": "둘만 알고 있는 이야기를 그림 하나로 슬쩍 암시한다면 뭘 그릴까요?",
    "samples_md5": "2e85f0db15821e25b18b1942f424da8c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 289,
    "prompt": "서로 책 한 쪽씩 읽어 주는 밤, 내가 맡고 싶은 장면은 뭔가요?",
    "samples_md5": "d12e941c2f87019ab0b9c9ff5efa14b2",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 290,
    "prompt": "산책 중에 잠시 앉아 나눠 먹기 좋은 간식은 뭘까요?",
    "samples_md5": "81df02bae50045fd0b48db1711ab1b69",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 292,
    "prompt": "데이트에서 본 예쁜 낙엽을 가져오지 않고 둘의 기억에 남기는 방법은요?",
    "samples_md5": "261ca9ef4f1c25dbbd1a1dbb885e287b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 294,
    "prompt": "데이트 중 줄이 예상보다 길다면, 기다리는 동안 뭘 할까요?",
    "samples_md5": "8b401d97d4896b74a8c491d4b516cc79",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 296,
    "prompt": "오래된 책에서 누군가의 쪽지를 발견하면 어떤 기분일까요?",
    "samples_md5": "d765570da9ad54f001ea10d6eef57f4a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 298,
    "prompt": "상대가 좋아하는 걸 잊지 않으려고 어떤 작은 표시를 해 두고 싶나요?",
    "samples_md5": "57ef0828972863b2ab3575256c24a090",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 299,
    "prompt": "소나기가 내린다면 비를 피하면서 대화하기 좋은 장소로 어디를 고를까요?",
    "samples_md5": "b305104428d10e484547c8fe83b6ef9d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 300,
    "prompt": "다시 만난 상대가 내 식습관 중 어떤 점을 기억해 주면 설렐까요?",
    "samples_md5": "c1c6792b0ed7ddef5bb51b2a59abe7e9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 304,
    "prompt": "처음 만난 두 사람이 금세 한 팀이 될 만한 활동은 뭘까요?",
    "samples_md5": "494c670d364136823b479a390a8f14ce",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 305,
    "prompt": "멀리 못 가는 상대에게 여행 기분을 선물할 방법이 있다면요?",
    "samples_md5": "653d29a6030370d50ce08f27dfd6cb92",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 310,
    "prompt": "해변에서 데이트한다면, 포장된 길과 모래길 중 어디부터 걷고 싶나요?",
    "samples_md5": "92783b6a03d42dbdb104d0fc45e713df",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 312,
    "prompt": "피자 취향이 정반대인 둘이라면 첫 주문을 어떻게 맞출까요?",
    "samples_md5": "edd31c1185f983e5a4080d2ffd5d951e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 313,
    "prompt": "둘만의 특별한 인사 동작을 만든다면, 언제 어떻게 쓸까요?",
    "samples_md5": "0bf84d0f42a184172bcfaf470e30391c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 314,
    "prompt": "둘이 함께 쓰는 책장이 생긴다면, 첫 칸은 어떻게 채우고 싶나요?",
    "samples_md5": "da23f3abe9001540ba106156a7c2768d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 315,
    "prompt": "가만히 같이 바라보며 말없이 쉬고 싶은 풍경은 어떤 모습인가요?",
    "samples_md5": "5994ce584eb5d5c6f21b61cd8b6922f8",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 317,
    "prompt": "나란히 누워 구름을 본다면, 어떤 별명을 붙여 상대를 웃겨 볼까요?",
    "samples_md5": "0e5f82af019667bdeb845d1a8a7b5db0",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 319,
    "prompt": "다른 사람의 선택을 믿고 맡길 만한 순간은 언제예요?",
    "samples_md5": "026ca877a8675f1bff113e4a51e8a7e5",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 320,
    "prompt": "같은 이야기를 읽고 서로 다른 결말을 상상했다면, 무엇을 해 볼까요?",
    "samples_md5": "09ff12f2d147fce42e5888287c843fff",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 322,
    "prompt": "연인과 타는 첫 밤 기차, 둘이 조용히 나눌 간식을 챙긴다면요?",
    "samples_md5": "747cfbe9734e77bf718c3696da80af20",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 325,
    "prompt": "상대가 만든 잡지에 실린다면 어떤 나를 소개하고 싶나요?",
    "samples_md5": "aef14612f425f5cf7c294a0f7d48441d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 326,
    "prompt": "오래 입은 옷을 살리는 공방 데이트라면 뭘 만들어 갈까요?",
    "samples_md5": "7121c8250532fdb33998969ff676db78",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 327,
    "prompt": "상대에게 어린 시절의 나를 소개할 물건 하나를 소환한다면요?",
    "samples_md5": "157126425090a17af5ddf1058687ae9f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 328,
    "prompt": "단것을 안 좋아한다는 상대의 말을 기억해 뒀다면 어떤 선물을 고를까요?",
    "samples_md5": "f4ffd62b64eaa5ebd95317569420f9f7",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 329,
    "prompt": "전망 좋은 데이트 장소에서 상대에게 가장 먼저 알려 주고 싶은 건 뭔가요?",
    "samples_md5": "c5f8bafd3d80cac9d4c51ce502280817",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 331,
    "prompt": "손글씨로 옮겨 적어서 좋아하는 사람에게 들려주고 싶은 글은요?",
    "samples_md5": "c160b8d9b383d04ae0febd026db1a404",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 332,
    "prompt": "계절이 돌아오면 좋아하는 사람과 꼭 먹고 싶은 음식은 뭔가요?",
    "samples_md5": "3515f5b1b567e0184b2f79ce9167b188",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 333,
    "prompt": "함께 나눈 대화에 작은 마침표를 찍는 방법은요?",
    "samples_md5": "2344ac14d7e6ac9c3e2cc9ece2b44ed7",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 335,
    "prompt": "둘이 산책할 때 탁 트인 들길과 아늑한 숲길 중 어디를 권하고 싶나요?",
    "samples_md5": "a46da93a20fcc62d40b6cf11d9a053bb",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 336,
    "prompt": "만나기로 한 날 아침에 받으면 웃음이 날 한 줄 쪽지는요?",
    "samples_md5": "4c9436e5a05c8b2789975b3229133d5a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 340,
    "prompt": "공들여 뭔가 해낸 상대에게 어떤 칭찬 도장을 만들어 주고 싶어요?",
    "samples_md5": "d1ed6a75911c7aa578263f176144026b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 341,
    "prompt": "여행 중 상대의 제안을 듣고 정하고 싶은 건 무엇인가요?",
    "samples_md5": "0c0c4b2227ef231654626195f993589f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 343,
    "prompt": "처음 만난 사람과 기다리는 줄에서 할 만한 소소한 게임은요?",
    "samples_md5": "f68401e53a95719fca1fbcfad598940d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 346,
    "prompt": "연인과 같이 담가 두고 다음 만남에 열어 보고 싶은 음식은요?",
    "samples_md5": "1da3ff03b6b74b5884dcf3fac5d86a07",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 347,
    "prompt": "처음 함께 산책하는 날, 놀이처럼 즐길 규칙을 하나 만든다면요?",
    "samples_md5": "b5ece4b599e9e3fa97c5b45ddf547632",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 349,
    "prompt": "오래 기억하고 싶은 데이트의 향을 병에 담는다면 무슨 냄새일까요?",
    "samples_md5": "e25dc7428868f3ada73bac2cac624fc7",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 351,
    "prompt": "나를 처음 만난 사람이 그림책 속 친구로 기억한다면 어떤 동물이 좋나요?",
    "samples_md5": "707c5118e5568cc9ef17b9b2b4547631",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 352,
    "prompt": "“너 생각나서 찍었어” 하고 보낼 만한 뜻밖의 계절 풍경은요?",
    "samples_md5": "e1ffdb0df01fad3343c68be0f1b02585",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 353,
    "prompt": "아직 어색한 사이일 때, 함께 준비하며 먹기 좋은 음식은 뭘까요?",
    "samples_md5": "cd6dac32cc3125ce35c76f131f40a910",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 354,
    "prompt": "두 사람이 번갈아 한 장씩 접어 종이책을 만든다면 주제는요?",
    "samples_md5": "a74160137c315280be9b783eb4a5d0e1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 355,
    "prompt": "둘이 쓰는 식탁을 꾸민다면, 어떤 색이나 무늬의 천을 고를까요?",
    "samples_md5": "3e25f091c3f0ffe13657e5421035093a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 357,
    "prompt": "한 장짜리 동네 신문을 낸다면 어떤 소식이 첫 기사일까요?",
    "samples_md5": "a7073b821bb0205a8ac80f0ec5d28ef8",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 358,
    "prompt": "서로에게 열쇠고리를 골라 준다면, 나는 어떤 걸 받고 싶나요?",
    "samples_md5": "d903efac7a9b9cd89c91c10a90fcb7c2",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 361,
    "prompt": "중식당 데이트에서 둘이 한 접시를 나눈다면 무엇을 주문할까요?",
    "samples_md5": "a12c31101da256670e0612757413fd73",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 362,
    "prompt": "이불을 처음 펼친 순간처럼 기분 좋은 생활 속 순간은요?",
    "samples_md5": "bb4c329613b6aa9b5a5e4e3a2fd1b151",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 367,
    "prompt": "주말 브런치 데이트를 내가 준비한다면 무엇을 식탁 가운데 놓을까요?",
    "samples_md5": "7ac1a6914c4315977e9793080dfd8ada",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 368,
    "prompt": "그림 한 점을 만져 볼 수 있다면 어떤 부분이 궁금한가요?",
    "samples_md5": "aad88661b19373760073616eca810295",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 370,
    "prompt": "나들이 중 휴대폰이 잠시 꺼지면 상대와 무얼 더 자세히 보게 될까요?",
    "samples_md5": "7a583f5e100fff1a007b16fa06618d3d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 372,
    "prompt": "둘이 만나서 해 볼 빙고판의 첫 번째 칸에 어떤 미션을 적을까요?",
    "samples_md5": "18d4a35122a48fb3a1403d9e3da37c18",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 373,
    "prompt": "서로 바쁜 한 주에는 무엇으로 안부를 주고받고 싶어요?",
    "samples_md5": "0582c9e32680ac621882ff1640dc1ebf",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 376,
    "prompt": "식물을 좋아하는 사람에게 수목원을 안내한다면 어떤 나무 앞에서 시작할까요?",
    "samples_md5": "a8dd7139373300c306154b64a9f3472b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 377,
    "prompt": "좋아하는 사람에게 내 마음을 과일 하나로 건넨다면 어떻게 줄까요?",
    "samples_md5": "d87aa8f38ddc1443f37eb7922e069a91",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 378,
    "prompt": "둘의 첫 전시에 소중한 일상 물건을 하나씩 낸다면, 내 물건은요?",
    "samples_md5": "aa85389a7c7e76b152e46dedf9c4cc5e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 379,
    "prompt": "직접 만든 행운 부적을 좋아하는 사람에게 준다면 재료는 뭘 쓸까요?",
    "samples_md5": "9c395d6d9f7f7b4f25eec518d13b4dfc",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 380,
    "prompt": "둘이 차린 첫 밥상 사진에 어떤 제목을 붙이고 싶나요?",
    "samples_md5": "04d70a6df7443ef79c788dcfd90fca5f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 385,
    "prompt": "추운 날 만난 상대와 수프를 나눠 먹고 싶을 때 무엇을 곁들일까요?",
    "samples_md5": "5a057ee0ab12426179de863cd5a03816",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 388,
    "prompt": "둘 다 처음 듣는 노래에 맞춰 어떤 놀이를 해 보고 싶나요?",
    "samples_md5": "c6802e5afed770e0f580e5d75f1eca4f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 389,
    "prompt": "한옥 마루에 나란히 앉아 있다면, 어떤 풍경이 보이면 좋을까요?",
    "samples_md5": "eaaec0cb865ba30dcff1d123bd1e7d20",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 390,
    "prompt": "둘이 벽화 봉사를 나간다면 나란히 그리고 싶은 장면은요?",
    "samples_md5": "faa19fc3268167a3bb424ac0de715b6a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 394,
    "prompt": "중요한 일을 앞둔 연인에게 음식으로 응원을 보낸다면요?",
    "samples_md5": "3a8b15d6f43ec36be3a8efe241ddd7d8",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 395,
    "prompt": "두 사람 모두 무리 없이 즐길 자전거 데이트 코스를 고른다면요?",
    "samples_md5": "5bedc9d508a7c24b90f0d33bf8e8e08a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 397,
    "prompt": "둘이 여행하다 휴게소에 들렀다면, 어떤 간식부터 먹자고 할까요?",
    "samples_md5": "a57ae20650ad9a40c42d02983f96c143",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 398,
    "prompt": "혼자 힘으로 해낸 일을 자랑스러워하는 친구에게 어떻게 반응할까요?",
    "samples_md5": "8456fa0add3fd41aea447ff8460145c9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 400,
    "prompt": "처음 만난 날 창가에 앉아 누군가와 오래 바라보고 싶은 풍경은요?",
    "samples_md5": "681701834cef8e0c40cf3d6fb366aab1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 401,
    "prompt": "첫 대화에서 '이런 것도 좋아해요' 하고 소개하고 싶은 물건은요?",
    "samples_md5": "8765a8144ce446f48a92ab3d6bdd7ac7",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 402,
    "prompt": "서로 색 하나로 취향을 소개한다면, 어떤 색을 고를까요?",
    "samples_md5": "4dc16617f01dfc45789ef9cc1517a238",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 403,
    "prompt": "매운 음식을 잘 먹는 정도가 서로 다르다면, 어떻게 주문할까요?",
    "samples_md5": "71ef7922270c5d794deaef01b777cc4d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 404,
    "prompt": "서로 그린 그림을 이어 큰 종이 한 장을 채운다면 무엇을 그릴까요?",
    "samples_md5": "61bd51406b5c136b49bf3fc09b318d47",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 412,
    "prompt": "취향이 닮았는지 궁금할 때, 상대에게 보여 주고 싶은 색감은 뭔가요?",
    "samples_md5": "d35b74fe83aa1a84ae7afa71cf26a8a1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 415,
    "prompt": "서로 그림 실력을 걱정하지 않고 초상화를 바꿔 그릴 방법은요?",
    "samples_md5": "b5f32b531f2396face41003337a3966c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 418,
    "prompt": "빈 상자로 장난감을 만드는 데이트라면, 둘이 무엇을 만들고 싶나요?",
    "samples_md5": "1707733a8835916f5f5b704b3ad7f66a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 419,
    "prompt": "상대가 골라 온 채소와 내가 고른 채소로 어떤 한 끼를 차릴까요?",
    "samples_md5": "e5404ca7a3cf351e626e664b9b5d59e2",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 422,
    "prompt": "햇볕을 피해 상대와 잠깐 쉬고 싶을 때 즐겨 찾는 그늘은요?",
    "samples_md5": "2895fb4f22d7d59c3259b2532c9293e8",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 423,
    "prompt": "함께 보내는 하루에 번거로운 일 하나를 없앨 수 있다면, 무엇을 고를까요?",
    "samples_md5": "d81c8c85882d23aa6f2b6d4f7890f1fd",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 424,
    "prompt": "조각 정원에서 말없이 나란히 앉아 쉬고 싶다면, 어떤 자리를 고를까요?",
    "samples_md5": "d152a7a3f3b972f5ca460e751a958bb5",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 425,
    "prompt": "둘의 대화가 라디오 코너라면 첫 청취자에게 뭘 물을까요?",
    "samples_md5": "0878cf4233426ba38a17c461d7f0c955",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 426,
    "prompt": "첫 만남에서 취향 이야기를 꺼낸다면 어떤 질문으로 시작할까요?",
    "samples_md5": "50b63d6a16a01f4341dff1396fde63ed",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 429,
    "prompt": "말 대신 그림으로 주고받는 소개팅이라면 무엇을 그려 인사할까요?",
    "samples_md5": "4400fa145bd8334e91a1ab4471a6e1b3",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 430,
    "prompt": "시간 여행으로 상대에게 내 이야기를 들려준다면, 어느 순간으로 데려가고 싶나요?",
    "samples_md5": "1073bbb495326eb0ccd271e25e7ec419",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 432,
    "prompt": "연인과 한 팀이 되어 해 보고 싶은 엉뚱한 주방 실험은요?",
    "samples_md5": "7c312f11bdaae520b7d902dbce2271df",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 433,
    "prompt": "상대의 집에 처음 초대받았을 때, 어떤 작은 모습이 반가울까요?",
    "samples_md5": "763f55baeabc88487c4b6a491b598354",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 434,
    "prompt": "함께 걷다 어떤 풍경을 보면 “잠깐 쉬었다 갈까요?” 하고 싶나요?",
    "samples_md5": "9bc3c2dd6bac1526b029bc8d2451b13c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 435,
    "prompt": "처음 보는 추상화 앞에서 말을 꺼낸다면 첫마디는요?",
    "samples_md5": "bacca2c1d4831d23a2ca5f6474616e98",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 437,
    "prompt": "둘 다 늦잠 잔 주말, 느지막한 점심 데이트를 뭘로 시작할까요?",
    "samples_md5": "8b9eaf5e53f878259dba2df706448954",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 440,
    "prompt": "서로 상대 취향대로 요구르트를 꾸며 준다면 내 그릇엔 뭘 부탁할까요?",
    "samples_md5": "2327bf70bf1b56058e2f1d69270c5441",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 442,
    "prompt": "안내소에서 데이트를 더 재미있게 해 줄 물건 한 가지를 빌린다면요?",
    "samples_md5": "94fca3297b11ec1011a9d6127d5f2db4",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 444,
    "prompt": "둘이 만든 전시에 관람객 참여 코너를 넣는다면요?",
    "samples_md5": "995a6aee57e46868341b09b29328c35a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 448,
    "prompt": "산책 데이트 중 상대가 비눗방울 막대를 건네면 해 보고 싶은 건요?",
    "samples_md5": "912d9435c5960a1b2dfe62ee27988ea6",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 449,
    "prompt": "영화를 보며 연인과 과자를 나눠 먹는다면, 어떤 조각을 받고 싶나요?",
    "samples_md5": "1f90e1d02de25d3565a4d28cd9f4868f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 450,
    "prompt": "작은 박물관 한 칸으로 내 취향을 상대에게 소개한다면 뭘 모을까요?",
    "samples_md5": "69ae44c61c0532af499bc2e60b905861",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 451,
    "prompt": "소개팅에서 가벼운 스무고개를 시작한다면 정답은 뭘로 할까요?",
    "samples_md5": "2de6c8f8a7225f93c50095e252b9fcee",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 453,
    "prompt": "대화 주제가 너무 빨리 넘어갔을 때 어떻게 원래 얘기로 돌아와요?",
    "samples_md5": "39204fd8f26ce61c327f95bdde3fe288",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 455,
    "prompt": "작품 설명을 소리로 들려준다면 어떤 목소리가 어울릴까요?",
    "samples_md5": "71d3fa41d530fc0c0d8c3d655c98032e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 456,
    "prompt": "연인이 한 숟갈 더 달라고 하면 제일 뿌듯할 내 요리는 무엇인가요?",
    "samples_md5": "2cf982747efde5ab02dfe20be7fcb9b9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 457,
    "prompt": "친구가 어떤 물건에 애착이 크다면 뭘 물어보겠어요?",
    "samples_md5": "07565ef905091349952339453d71911d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 458,
    "prompt": "나란히 앉아 있다가 몸이 뻐근할 때 알려 주고 싶은 스트레칭은요?",
    "samples_md5": "275651ce01fd564854c4355f1fe80798",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 461,
    "prompt": "같은 사과를 보고 둘이 그린 그림은 뭐가 달라질까요?",
    "samples_md5": "8a73bfe4dc16772d54b32da8d37399f1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 462,
    "prompt": "데이트 상대와 처음 장을 볼 때 자연스럽게 대화가 트이는 코너는요?",
    "samples_md5": "540917b94d1dea33c35c30be95cc132e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 465,
    "prompt": "데이트 후 헤어지기 아쉬울 때 차 한 잔과 어떤 과자를 더 주문할까요?",
    "samples_md5": "8862f3a72ddc4baf2815aa3e5d825d57",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 471,
    "prompt": "날씨가 바뀌면 같이 다시 보러 가자고 하고 싶은 야외 작품은요?",
    "samples_md5": "9013a34925d9d6072833f082b89e3af9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 476,
    "prompt": "갈대밭에 서서 보고 싶은 사람에게 음성 메시지를 남긴다면 뭐라고 할까요?",
    "samples_md5": "0a6ee78aacf92262b57d56f2734aacd9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 477,
    "prompt": "데이트하다 일이 꼬이면 둘만의 어떤 규칙으로 웃어넘길까요?",
    "samples_md5": "e7a3d631e4bb0e5d3ed7fbe60606f3f8",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 478,
    "prompt": "데이트를 마치고 둘의 감상을 방명록에 그림으로 남긴다면, 무엇을 그릴까요?",
    "samples_md5": "035a47dbf4c81f1ff0a2599085c59448",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 479,
    "prompt": "분실물의 주인을 찾아 준다면 어느 순간이 가장 뿌듯할까요?",
    "samples_md5": "53881676f7b13c8727265fb501479f16",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 480,
    "prompt": "데이트 중 편하게 손으로 나눠 먹고 싶은 음식은 뭔가요?",
    "samples_md5": "8ce6c5784c0b879b409c0959df14ca18",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 485,
    "prompt": "무언극처럼 말없이도 데이트 상대에게 전할 수 있는 부탁은요?",
    "samples_md5": "2e0ba12ab806fac0386f02822608997b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 487,
    "prompt": "연극 시작 전, 옆 사람과 이야기를 상상하게 만드는 무대 소품은요?",
    "samples_md5": "9810d8a1265a943ecdee089b55a3de54",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 488,
    "prompt": "둘이 만난 날 우연히 맞아떨어지면 특히 반가울 일은요?",
    "samples_md5": "5f5ce5a69ed3abb3cbfc28d0278b9c13",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 491,
    "prompt": "날씨 구경을 좋아하는 사람과 유리창 너머로 오래 바라보고 싶은 건요?",
    "samples_md5": "c9fb8f5bf394d3360ac324390e8f55b9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 493,
    "prompt": "둘이 즐기는 놀이에 새 규칙을 하나 더한다면, 어떤 규칙이 좋을까요?",
    "samples_md5": "ca41172522247e324eb87e51709293c4",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 498,
    "prompt": "서로에게 주는 쿠키를 굽는다면 어떤 모양에 마음을 담을까요?",
    "samples_md5": "926a6f38766886235e349aa42435cf97",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 499,
    "prompt": "시골역에서 기다리는 시간이 길어질 때 상대와 함께 찾아보고 싶은 건요?",
    "samples_md5": "3e82b56b1924ca87c6f307dc10eee343",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 500,
    "prompt": "좋아하는 사람이 내 입맛에 맞춰 찌개를 끓여 준다면 무엇을 부탁할까요?",
    "samples_md5": "2b2bf37c4aabfdc74695e8e91b7bcac5",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 503,
    "prompt": "데이트 중 뮤지컬처럼 노래가 터져 나올 것 같은 순간은요?",
    "samples_md5": "0d08b5b70521b13b26a0dd3cf3c07192",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 504,
    "prompt": "계절이 바뀐 걸 느끼면 좋아하는 사람과 가장 먼저 나누고 싶은 건요?",
    "samples_md5": "af816b77decd7837e20c277d63c2f609",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 505,
    "prompt": "상대와 식사를 나누다 취향이 꼭 같지 않아 다행이라고 느끼는 순간은요?",
    "samples_md5": "1853c2889c927c1e79109eef63eb2b1f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 510,
    "prompt": "휴대폰을 잠깐 내려두고 둘이 쉬는 동안 무슨 놀이를 할까요?",
    "samples_md5": "df69a100b46da1074dff024259442d8a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 512,
    "prompt": "같이 연극을 만든다면 내 손으로 상대에게 보여주고 싶은 무대 효과는요?",
    "samples_md5": "f77695bea0f154d759167bd8f2a2d7b5",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 515,
    "prompt": "좋아하는 사람이 찾아오는 날, 문을 열 때 풍겼으면 하는 향은요?",
    "samples_md5": "a40d358f164b2150bba3569d6ab5ff54",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 518,
    "prompt": "커튼콜에서 배우들이 어떤 인사를 하면 기억에 남을까요?",
    "samples_md5": "27a3c2a475ca0fd39a386b775dbfe11f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 522,
    "prompt": "마음에 드는 사람에게 제일 먼저 말하고 싶은 소소한 좋은 소식은요?",
    "samples_md5": "082119c62233229eb169b79da63b6144",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 524,
    "prompt": "광장에서 느긋한 데이트를 한다면 두 사람의 눈길이 머물 곳은요?",
    "samples_md5": "c758fa67978173dcfe022629dadeb376",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 526,
    "prompt": "초밥을 함께 먹는다면, 마지막으로 어떤 한 점을 남겨 먹고 싶나요?",
    "samples_md5": "a10494e663fd3d9faedd9cc8881788f5",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 529,
    "prompt": "만나는 사람이 평소 물을 잘 안 마신다면 어떤 물 한 잔을 권할까요?",
    "samples_md5": "29a5d813af19327f313805951ada0b1a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 530,
    "prompt": "서랍 하나가 과거의 나와 연결된다면 뭘 넣어 둘까요?",
    "samples_md5": "7b5f6ab3b9affa07cadac4b40a441ece",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 533,
    "prompt": "그림 실력과 상관없이 상대의 하루를 알고 싶을 때 어떤 걸 그려 달라고 할까요?",
    "samples_md5": "baa1b68d1e20a3649f2664d77647f88b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 538,
    "prompt": "둘 다 처음 해 보는 걸 30분만 함께 연습한다면, 무엇을 해 보고 싶나요?",
    "samples_md5": "60a295016f73b4a23b7f8d8edc475658",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 543,
    "prompt": "데이트가 끝날 때 상대에게 어떤 상을 받으면 뿌듯할까요?",
    "samples_md5": "4eb1077bd0b401412c76621bcd766c43",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 546,
    "prompt": "어릴 때 좋아했던 간식을 서로 소개한다면, 나는 무엇을 고를까요?",
    "samples_md5": "2d2dda0b9ca37a6e0ef044badfcf7801",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 547,
    "prompt": "연극 중 관객에게 딱 한 번 질문할 수 있다면, 무엇을 묻고 싶나요?",
    "samples_md5": "4fee5f130bcada14ece412cdf837cdd1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 548,
    "prompt": "추위 타는 연인을 식탁에 맞이하기 전 가장 먼저 데워 둘 것은요?",
    "samples_md5": "e1fe9d98cf66d9ca9022ad763861b88a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 549,
    "prompt": "서로 아끼는 물건을 소개한다면, 내 상자에서 무엇을 꺼내 보여 주고 싶나요?",
    "samples_md5": "d889c6b31147749b787bed4278f7d245",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 550,
    "prompt": "둘이 이른 아침에 만났다면 첫 볕이 드는 풍경을 어디서 볼까요?",
    "samples_md5": "fc72e87d135965890fec3b44f74371de",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 551,
    "prompt": "처음 대화할 때 서로의 긴장을 덜어 주는 자리는 어디예요?",
    "samples_md5": "336bd10802d3cfaa2a0651b7c0f63b85",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 553,
    "prompt": "캠핑 데이트에서 손전등으로 그림자극을 보여 준다면 첫 주인공은요?",
    "samples_md5": "f638bee60c84c40ce5565ff74b929eff",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 555,
    "prompt": "서로의 메시지에만 쓰는 새 이모티콘을 만든다면 어떤 움직임이면 좋을까요?",
    "samples_md5": "b19638d6dbbe4bb7aac27a32a8a84c0e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 556,
    "prompt": "자갈 해변에서 둘이 무언가를 줍지 않아도 즐길 수 있는 놀이는요?",
    "samples_md5": "788a694ac8b5326ace245e6505c3445f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 561,
    "prompt": "케이블카 데이트에서 상대한테 “지금 봐요!” 하고 싶은 순간은요?",
    "samples_md5": "e9735da3354673a1e22fca5f4a5f140b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 563,
    "prompt": "서로의 글씨체를 따라 써 본다면, 무엇을 써 보고 싶나요?",
    "samples_md5": "a9235df5440aaf3dda8fdeafd7c720a8",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 569,
    "prompt": "더위에 지친 상대에게 시원한 한 그릇을 해 준다면 어떤 맛일까요?",
    "samples_md5": "f0cb26d9d6f2ccec519a9b501c76e37d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 571,
    "prompt": "다음 만남을 제안할 때 감자 세 알을 귀여운 핑계로 삼는다면요?",
    "samples_md5": "f0b729a680499d30165b2493e2369eda",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 572,
    "prompt": "같이 걸을 동네의 옛 지도 한 장을 받는다면 무엇을 찾아갈까요?",
    "samples_md5": "e146471ada8ffe0726508d8fc52a9642",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 573,
    "prompt": "첫눈에 내 취향을 보여 줄 휴대폰 배경 그림을 고른다면요?",
    "samples_md5": "75df1478f61b54683411573e9292c25d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 574,
    "prompt": "소극장 맨 앞에서 공연을 보고 나와 상대와 이야기하고 싶은 디테일은요?",
    "samples_md5": "49e5d121befe8327a08731364951378c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 578,
    "prompt": "힘든 날 만난 상대에게 나뭇잎 편지를 준다면 어떤 응원을 쓸까요?",
    "samples_md5": "a1f1ca4cbd968c1cf937b6511d336975",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 579,
    "prompt": "수저를 내려놓고도 생각나는 건 함께한 식사의 어떤 순간일까요?",
    "samples_md5": "374d8172a534fa05cd4a2379ca27c354",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 580,
    "prompt": "배웅할 때 아무 말 없이도 반가운 몸짓이 있나요?",
    "samples_md5": "9f15310178c1eec4dbdb0249c1c2fd16",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 584,
    "prompt": "자주 쓰는 물건에 붙인 별명 중 상대에게도 소개하고 싶은 건요?",
    "samples_md5": "a75a086e326d7794159a0c7affb0c41b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 586,
    "prompt": "도심 정원을 소개해 준다면 어떤 모습을 보고 함께 미소 짓고 싶나요?",
    "samples_md5": "cf094c366669d7af5b54ae4afad59a75",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 588,
    "prompt": "서로에게 5초짜리 안무를 가르친다면 첫 동작은요?",
    "samples_md5": "6184be1b2553190d7522e041fd253565",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 593,
    "prompt": "연인의 친구들과 첫 식사 자리에 직접 만들어 가고 싶은 건요?",
    "samples_md5": "3cc4b2bf2b7c70487434a461d45d0d61",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 594,
    "prompt": "데이트 상대가 나를 만화로 그려 준다면 꼭 닮았으면 하는 부분은요?",
    "samples_md5": "c15cb7f69bb96fc3b992fa80352820ab",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 595,
    "prompt": "떨리는 첫 만남을 앞두고 나에게 걸어 줄 세 글자 주문은요?",
    "samples_md5": "030ef13925cf681e34c3d6ce714a0b53",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 596,
    "prompt": "팬케이크를 만들어 준다면, 상대의 팬케이크 속에 무엇을 넣고 싶나요?",
    "samples_md5": "79b28fc504412a747161f30415b5641d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 597,
    "prompt": "가벼운 데이트 여행, 빈 주머니 하나를 남겨 뒀다가 무엇을 넣을까요?",
    "samples_md5": "bdf1b75e3ec0ed689da8472c6cc08a4f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 598,
    "prompt": "가볍게 공을 주고받는 데이트에서 어떤 순간에 마음이 통할까요?",
    "samples_md5": "c6c3f8af28cf5d2a8382fb7ef78abcc9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 603,
    "prompt": "여행 가는 연인이 먹거리 선물을 골라 준다면 무엇을 부탁할까요?",
    "samples_md5": "9c6cd43d5af549a76f34daf48d333594",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 607,
    "prompt": "둘이 묵는 곳의 방명록을 펼쳐 어떤 글을 상대한테 읽어주고 싶나요?",
    "samples_md5": "90dfa2bf0c4ad687e00d81fa50eb4b2d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 608,
    "prompt": "좋아하는 사람에게 처음 대접할 자신 있는 집밥 한 그릇은요?",
    "samples_md5": "8883fcddf5c26a04f9262d443cef7241",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 611,
    "prompt": "데이트 뒤 어질러진 자리를 보고도 웃음이 날 만한 장면은요?",
    "samples_md5": "ff2390539608aaf2e79236c531ae2f7c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 612,
    "prompt": "바쁜 사람의 책상에 놓을 달력을 만든다면, 어떤 캐릭터로 웃음을 주고 싶나요?",
    "samples_md5": "c5c31f0e552ef999c57977791ae90370",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 613,
    "prompt": "주말에 따뜻한 점심을 해 주겠다는 사람에게 어떤 면을 부탁할까요?",
    "samples_md5": "7d19829e2883e5752d472a0cc05bc6cc",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 617,
    "prompt": "상대가 낸 미션으로 한 블록을 걷는다면 어떤 지시가 재밌을까요?",
    "samples_md5": "63f3acfd8732648c6b33cdd069269d04",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 620,
    "prompt": "둘이 좋아하는 쉼터를 꾸밀 수 있다면 흔한 방명록 대신 뭘 놓을까요?",
    "samples_md5": "e26974ae5992727811fef4c5cde5ff83",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 622,
    "prompt": "볼 때마다 마음이 놓이는 그림체는 어떤 느낌인가요?",
    "samples_md5": "f294fc2235e6aa2c3b43436464e6c1c7",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 623,
    "prompt": "함께 먹던 딸기가 한 알만 남았다면, 어떻게 나누고 싶나요?",
    "samples_md5": "5e90057b7fea639adf7dde572a736991",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 624,
    "prompt": "다섯 분 동안 서로의 책상을 바꿔 쓴다면 뭘 발견하고 싶나요?",
    "samples_md5": "ef56977db5c95d7a16262b0f9b4ed52e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 625,
    "prompt": "마음을 표현할 용기가 딱 한 번 충전된다면 어디에 쓸 건가요?",
    "samples_md5": "b4f893c5c42bd76c28b31c89affdf7d2",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 630,
    "prompt": "연인이 볶음밥을 덜어 준다면, 어느 부분을 담아 주면 반가울까요?",
    "samples_md5": "3e7d9b3a2799baa84ecf655701453ab6",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 631,
    "prompt": "버스 여행 중 잠든 상대를 깨워서라도 함께 보고 싶은 풍경은요?",
    "samples_md5": "cc829258cfa8d63400895841c45f2c1d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 636,
    "prompt": "둘이 걸을 때 상대가 잠깐 멈춰 서서 보여 주면 좋을 풍경은요?",
    "samples_md5": "b327a400092fe99743d571fce65e1429",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 638,
    "prompt": "데이트가 끝나면 둘만의 우체통에 무엇을 하나 남기고 싶나요?",
    "samples_md5": "5a2db3f2f25a91c000c1f908df9427bf",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 639,
    "prompt": "물이 빠진 바닷가 데이트에서 발견하는 즉시 상대를 부르고 싶은 것은요?",
    "samples_md5": "39f205f8b3bb3ee8b43b7a2618f76457",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 640,
    "prompt": "한글 자음 하나로 나만의 도장을 판다면 어떤 모양일까요?",
    "samples_md5": "b907c57e361f8b0b4e7f12b11c660ff4",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 642,
    "prompt": "손으로 만든 카드에 반짝이 장식 하나만 더한다면 어디에 붙일래요?",
    "samples_md5": "70683fc536935042e1cfcb681381d282",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 644,
    "prompt": "천 가방을 하나씩 꾸미며 취향을 나눈다면 내 것은 어떻게 칠할까요?",
    "samples_md5": "a94a15ba7d745646d319c85f582296d1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 650,
    "prompt": "도예 데이트에서 내 손에 꼭 맞는 잔을 만든다면 어디부터 다듬을까요?",
    "samples_md5": "62133cab3aba356a8ff6fdfb6a9fbe47",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 653,
    "prompt": "둘만의 비빔밥 양념을 만든다면 내가 먼저 권하고 싶은 조합은요?",
    "samples_md5": "75ba83d807f72a45f6ecdcab4ccd50ee",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 654,
    "prompt": "둘이 함께 본 순간만 모으는 폴더를 만든다면 어떤 장면부터 담을까요?",
    "samples_md5": "d9c785749cf42d38bff7bf9e08715018",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 655,
    "prompt": "만남을 마치고 따뜻한 우유 한 잔을 건넨다면 뭘 넣어 주고 싶나요?",
    "samples_md5": "caf1e0b1a75b90595f4cfbe83bf65e7b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 661,
    "prompt": "데이트 코스를 물길 따라 정한다면 어디쯤에서 둘이 쉬고 싶나요?",
    "samples_md5": "7e772aea0542627681fa6db1b852bc74",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 662,
    "prompt": "좋아하는 사람이 돌아가는 길에 작은 등불을 어디에 놓아 줄까요?",
    "samples_md5": "234a5e6f51137f7ce82496ec32a819d3",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 663,
    "prompt": "둘이 물건 소리 맞히기 놀이를 한다면, 어떤 물건으로 소리를 낼까요?",
    "samples_md5": "5cbc7c2a6437b8e0dd15d62a20531046",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 664,
    "prompt": "메시지 대신 건네받은 짧은 손글씨가 유독 다정해 보일 때는요?",
    "samples_md5": "c12989bcc39e123433d153a61ea62ad8",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 665,
    "prompt": "좋아하는 사람이 요리할 때 곁에서 구경하고 싶은 장면은 뭔가요?",
    "samples_md5": "0a5d13b6c6988fed9a6eab1617ca2d9b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 669,
    "prompt": "각자 심은 씨앗이 자라는 모습을 서로 보여 준다면, 어떻게 기록할까요?",
    "samples_md5": "6355bbc7f2b7a4ab486ba35c02c88117",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 670,
    "prompt": "어떤 가게의 간판 글씨를 새롭게 꾸며 보고 싶나요?",
    "samples_md5": "c92b64117cb3b4cdf3f01920f7dba289",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 673,
    "prompt": "눈을 감은 상대에게 소리 퀴즈를 낸다면 뭘 들려줄까요?",
    "samples_md5": "9c9dbc85565843fc448635f45c18c52c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 676,
    "prompt": "바닷가 데이트에서 종이접기로 상대에게 작은 선물을 한다면 뭘 접을까요?",
    "samples_md5": "c3449adfa9d24b8ac856051efb829b1b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 678,
    "prompt": "서로 고른 재료를 넣어 데이트 샐러드를 완성한다면 내 몫은요?",
    "samples_md5": "713d68c28585601af83460196ac3c63c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 681,
    "prompt": "둘만의 산책길을 소리 지도로 만들 때 첫 표시는 무엇이면 좋을까요?",
    "samples_md5": "ffefe77a7ac6a136d173b9bb53af6c21",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 682,
    "prompt": "상대를 저녁에 초대해 오븐에서 바로 내 주고 싶은 요리는요?",
    "samples_md5": "60d34ae435e5a8d6c2f1158d9b141bd9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 683,
    "prompt": "커플이 한 팀인 운동회에서 둘이 같이 웃으며 해볼 종목은요?",
    "samples_md5": "570943eb660d17b82fbdeb124a12d91f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 684,
    "prompt": "함께 나들이를 갔다면, 빈 수첩에 가장 먼저 무엇을 적거나 그릴까요?",
    "samples_md5": "27e6965c3db169c5d3261467c634d027",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 685,
    "prompt": "만날 날을 표시해 서로 건넬 탁상 달력에 날짜 말고 뭘 넣고 싶나요?",
    "samples_md5": "7dc9a1d5e3d9fd76984b9a441fb2d208",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 688,
    "prompt": "처음 만난 날의 어색한 침묵을 풀어 줄 반가운 소리는요?",
    "samples_md5": "0f3cdb14ba78e8499ee0b013d92e7ccd",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 689,
    "prompt": "서로에게 30초짜리 깜짝 공연을 해 준다면, 무엇을 보여 주고 싶나요?",
    "samples_md5": "523d2a4ff371291399cb7918bd8b8c83",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 691,
    "prompt": "데이트 중 비가 와서 창가에 앉았다면 잠깐 같이 듣고 싶은 소리는요?",
    "samples_md5": "1f49a3500664e2182a1dc13952381c49",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 692,
    "prompt": "상대가 직접 쓴 카드를 받으면 어떤 글씨의 흔적에 눈이 가나요?",
    "samples_md5": "a58ebba1d255caed789b92aaa17f5ee7",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 696,
    "prompt": "요리를 처음 하는 연인과 어떤 간식을 함께 만들어 보고 싶나요?",
    "samples_md5": "5e5d5f7ac394c64263f163f6b314417f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 698,
    "prompt": "함께 만드는 물건에 끝까지 남겨 두고 싶은 서로의 흔적은요?",
    "samples_md5": "72d990a4adc763d8eb3630fc1891a9ee",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 699,
    "prompt": "함께 물건을 고르다 발견한 취향 차이 중, 어떤 점이 재미있나요?",
    "samples_md5": "ad8e5a5bcdb9e2cb1140f2f6b9820438",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 700,
    "prompt": "멀리 있는 사람에게 여행 엽서 대신 소리를 보내면 무엇을 녹음할까요?",
    "samples_md5": "3a7f0c74f6cf62faba45f9872185897c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 704,
    "prompt": "고마워하는 표정 하나를 그림으로 남긴다면 어느 장면인가요?",
    "samples_md5": "38e4885dde7f9553257566e3d7819dc5",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 705,
    "prompt": "내가 오래 아끼는 물건을 상대에게 보여 준다면 어떤 매력을 짚어 줄까요?",
    "samples_md5": "0a8352d97cbaef4d0c843b10889320df",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 706,
    "prompt": "밤 산책 데이트를 마치기 전 반씩 나누고 싶은 따뜻한 간식은요?",
    "samples_md5": "f69a148aa6c44bcc57de94d32417a42d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 707,
    "prompt": "언덕길을 힘들게 오르는 상대에게 이 마을의 어떤 매력을 말해 주고 싶나요?",
    "samples_md5": "33251d8c7d305b348d62e7e5d6fd633c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 709,
    "prompt": "좋아하는 사람에게 보낼 첫 편지의 우표를 직접 만든다면 뭘 그릴까요?",
    "samples_md5": "5c9148c379bd09b3a259a509e9fd474e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 713,
    "prompt": "낯선 곳에서 어색해하는 상대에게 어떤 경험을 들려주며 공감하고 싶나요?",
    "samples_md5": "4fe8be1f153fe36245bdca86cd24e35a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 715,
    "prompt": "상대 덕분에 시선이 달라진 평범한 풍경이 있나요?",
    "samples_md5": "0bf0280fb54e5e32d76c86afbe593818",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 716,
    "prompt": "상대가 선물한 새 노트 첫 장에 꼭 남겨 두고 싶은 그림은요?",
    "samples_md5": "1ef04a871f83ad21915345d13f18ab47",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 719,
    "prompt": "둘이 오래 기억하고 싶은 날, 평소와 다른 밥을 짓는다면 무엇을 넣을까요?",
    "samples_md5": "0fa17f483cedd7ebdf940e7f3ac29136",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 720,
    "prompt": "상대와 눈 감고 종이비행기를 접는다면 나는 어떤 재미를 먼저 찾을까요?",
    "samples_md5": "f338ee395312dce34fb062dcac63547f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 721,
    "prompt": "하루의 끝에 둘이 서로에게 작은 숙제를 낸다면요?",
    "samples_md5": "b0d95f9ca1c869ce70c2c10ca22c4ddf",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 722,
    "prompt": "둘이 예술 축제에 작은 부스를 낸다면 무얼 해 주고 싶나요?",
    "samples_md5": "ef237a3d7feb0a88e486e1ee3b9fb1df",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 723,
    "prompt": "헤어지기 아쉬운 산책길 끝자락, 상대에게 마지막으로 뭘 함께하자고 할까요?",
    "samples_md5": "4d16d8b6ebcf050c47ae6eb69ac434e1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 724,
    "prompt": "같이 걷다가 돋보기를 꺼내 보여 주고 싶은 작은 풍경은요?",
    "samples_md5": "d0587445901ac19597902b8ca23c971e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 726,
    "prompt": "즐거웠던 약속이 끝날 때 둘만의 작별 인사를 만든다면 어떤 게 좋나요?",
    "samples_md5": "519e359d00c458786aae539c7bc8d96b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 728,
    "prompt": "하루 끝에 각자 해 보고 서로 나누고 싶은 작은 예술 습관은요?",
    "samples_md5": "786373756634849defbd90386e4af963",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 730,
    "prompt": "처음 만나는 사람에게 줄 엉뚱한 명함을 만든다면, 어떤 직함을 넣고 싶나요?",
    "samples_md5": "efed95b1f696e92de5bedeb4359d3403",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 732,
    "prompt": "오늘 내 모습 중 상대에게 슬쩍 자랑하고 싶은 장면은요?",
    "samples_md5": "25892bb62fa39a8d0037b7d04db03d08",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10001,
    "prompt": "봄에 함께 산책한다면, 어떤 풍경에서 봄이 왔다고 느낄까요?",
    "samples_md5": "4d3076abb903f6014be5f2c567a7d54a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10003,
    "prompt": "봄에 둘이 함께 배워 보고 싶은 것은 무엇인가요?",
    "samples_md5": "c43e9d594dbf346eaba8f1f26566f178",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10006,
    "prompt": "봄날 밖에서 나눈 대화를 사진 한 장 없이 어떻게 남기고 싶나요?",
    "samples_md5": "24576510220afa9b427b6a039afe142b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10009,
    "prompt": "늦봄에 하루짜리 둘만의 장터를 연다면 무엇을 나눠보고 싶나요?",
    "samples_md5": "86cdc4eb7e8ef6545b0de9c0be07f091",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10010,
    "prompt": "해가 길어진 봄날, 헤어지기 전 십 분을 어떻게 쓰면 좋을까요?",
    "samples_md5": "468c86bc955ba7011f2da79bb7dcdd37",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10012,
    "prompt": "함께 보낸 봄을 작은 그림 두 개로 남긴다면 어떤 그림을 그릴까요?",
    "samples_md5": "07507182602025e2902b8c234b65ef97",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10053,
    "prompt": "둘만의 여름 음료를 만든다면 각자 어떤 재료를 보탤까요?",
    "samples_md5": "0f12cf1d2b44ef1335d0d305a625d119",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10054,
    "prompt": "초여름 밤에 상대에게 전화가 온다면 어떤 소리를 들려주고 싶나요?",
    "samples_md5": "4883b6f8972310e47d49f14a820102bc",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10055,
    "prompt": "데이트 중 갑자기 소나기가 내린다면, 비가 그칠 때까지 뭘 하고 싶나요?",
    "samples_md5": "f3d702ecb2446310b3dd724ec3b5afe4",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10056,
    "prompt": "여름 음식을 함께 먹을 때, 서로 다른 취향을 어떻게 즐기고 싶나요?",
    "samples_md5": "697833bf7930770344c6da2609a43a55",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10059,
    "prompt": "서로를 위한 부채를 꾸민다면, 어떤 그림이 시원한 느낌을 줄까요?",
    "samples_md5": "78c5b135975234308a3fe48b47709594",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10061,
    "prompt": "여름이 가기 전에 함께 한 번 더 즐기고 싶은 순간은 언제인가요?",
    "samples_md5": "4e9427ea4706eb34b5b49957d5cf42ad",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10101,
    "prompt": "가을이 막 시작될 때 서로의 옷차림에서 예쁘다고 느끼는 색은요?",
    "samples_md5": "9437ed7d34dac8a8c34c035f995b25d1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10102,
    "prompt": "초가을 저녁 산책에서 먼저 이어폰을 빼고 함께 듣고 싶은 소리는요?",
    "samples_md5": "7107ed3b7d70e62bf4135d65da4e0124",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10104,
    "prompt": "선선한 가을날 둘이 작은 운동회를 연다면 무슨 종목을 넣을까요?",
    "samples_md5": "79e88bee124d8b0594dbe8ed67bc919f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10105,
    "prompt": "단풍을 보러 갔다가 서로 다른 색 앞에서 멈춘다면 어떻게 즐길까요?",
    "samples_md5": "15204a09c4de81045c2574b8fff3bb24",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10108,
    "prompt": "서늘한 가을 저녁이면 두 사람이 천천히 만들어 먹기 좋은 건요?",
    "samples_md5": "6b7d275d7873b2fd559f4c6773d424c1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10109,
    "prompt": "늦가을 약속을 잡을 때, 조용한 실내와 탁 트인 야외 중 어디가 끌리나요?",
    "samples_md5": "a4eb0428975eb593ec2aeed1aa4ff9b1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10110,
    "prompt": "쌀쌀한 날 둘이 걸으며 나눠 먹고 싶은 따뜻한 음식이나 음료는요?",
    "samples_md5": "12b072d7eac230b21ee1e6f2f2e8a72a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10154,
    "prompt": "겨울밤 반짝이는 불빛을 함께 구경한다면 어디에 머물고 싶나요?",
    "samples_md5": "8d29ffd736c13a4b3d119ad76f694164",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10157,
    "prompt": "추위를 잊을 만큼 둘이 푹 빠질 만한 겨울 놀이는 무엇일까요?",
    "samples_md5": "85c10e687a13391052e61241c4a2a4b4",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10159,
    "prompt": "겨울이 끝나기 전, 상대를 환하게 웃게 할 일을 하나 준비한다면요?",
    "samples_md5": "f8662ee0ea45e1427ee767297ae488c5",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10160,
    "prompt": "겨울을 나며 알게 된 상대의 취향 하나를 기억해 둔다면요?",
    "samples_md5": "c5cde075ffee61a919d691f85469d725",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10201,
    "prompt": "설이 가까워졌다고 실감하게 하는 풍경은 무엇인가요?",
    "samples_md5": "24ec14dd0006542b04f973e335381951",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10203,
    "prompt": "설 전날, 복주머니 안에 말 한마디를 담는다면요?",
    "samples_md5": "f63e17f549baf0cd57684c1ff22bc723",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10204,
    "prompt": "설 전날 밤에 딱 한 가지 놀이를 같이 해 본다면요?",
    "samples_md5": "c1fa1e0a4dfebd158157c273316d352d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10205,
    "prompt": "설날 아침 떡국에 나만의 고명을 하나 얹는다면요?",
    "samples_md5": "4b9d0058159b0bc830f2ebb042c7f398",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10206,
    "prompt": "설날 오후, 처음 친해지는 사람에게 어떤 덕담을 건넬까요?",
    "samples_md5": "0d3d54111904b96e9b232b5678c8775a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10207,
    "prompt": "설 다음 날, 느긋한 아침을 위해 무얼 준비하고 싶나요?",
    "samples_md5": "179da99e7a937d40297364d75f02bbbb",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10209,
    "prompt": "설의 기분을 평범한 날에도 이어 줄 작은 습관은요?",
    "samples_md5": "1fd2ba49f63324ddf1b3e7555a6b060d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10210,
    "prompt": "올해 설을 종이 연에 그려 날린다면 어떤 그림일까요?",
    "samples_md5": "c5a23814f2e809175313afb233ba3357",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10251,
    "prompt": "추석이 다가올 때 유독 먼저 눈에 들어오는 색은요?",
    "samples_md5": "216f915670d4a0384fc5415a8591bd20",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10252,
    "prompt": "한가위 달 구경에 들고 갈 작은 간식을 고른다면요?",
    "samples_md5": "5b19266f8549c69b5d3e9f83ed2d4336",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10253,
    "prompt": "추석 전날 송편 한 개에 표식을 남긴다면 어떤 모양일까요?",
    "samples_md5": "cb21628736adbb9289f4e7a6d5de4a71",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10254,
    "prompt": "한가위 전야에 들려주고 싶은 달 이야기는 무엇인가요?",
    "samples_md5": "19595deb89ba091639058ca8eeacacf3",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10255,
    "prompt": "추석 아침, 햇과일 한 접시를 함께 꾸민다면요?",
    "samples_md5": "c05c03b13ef1ea3c593fce7d2d1ba85e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10257,
    "prompt": "추석 다음 날, 가을 냄새를 찾아 걷는다면 어디가 좋을까요?",
    "samples_md5": "1f0ece7e056d9a462defc3d635b7fc65",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10258,
    "prompt": "한가위 풍경을 그림엽서로 남긴다면 한쪽 구석에 뭘 그릴까요?",
    "samples_md5": "c2eaf0a3c063d8d9eb89a0d18fa52c52",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10259,
    "prompt": "추석 지나 돌아온 일상에 챙겨 가고 싶은 가을맛은요?",
    "samples_md5": "d5df920d94b8a61354ab4cd61837f94f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10301,
    "prompt": "1월 1일 아침, 새 달력 첫 칸에 무엇을 그리고 싶나요?",
    "samples_md5": "cdaeae5463872214ffe19a8f6a07f1d2",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10304,
    "prompt": "새해 둘째 날, 올해 해 보고 싶은 소풍을 상상한다면요?",
    "samples_md5": "d64627fd7ac4bf725e14f8f4e97808b4",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10353,
    "prompt": "밸런타인데이에 듣고 싶은 달콤한 소리는 무엇인가요?",
    "samples_md5": "46af32382bc628d9d895bb60809c127e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10401,
    "prompt": "화이트데이 사탕 포장지에 한 줄을 인쇄한다면요?",
    "samples_md5": "cabeaa91756e9c49fa4ac23d41fc21bb",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10452,
    "prompt": "어린이날, 하루 종일 마음껏 놀 수 있다면 무엇을 하고 싶나요?",
    "samples_md5": "00fbbb1c68813f26811c464ed166f063",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10501,
    "prompt": "한글날, 모양이 예뻐서 손으로 써 보고 싶은 낱말은요?",
    "samples_md5": "7c7f05b71a502ed450588aa919b9b970",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10502,
    "prompt": "한글날 밤에 새 우리말 별명을 짓는다면 어떤 뜻을 담을까요?",
    "samples_md5": "b8b55f94a05b7d78e040bd76898837cf",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10551,
    "prompt": "크리스마스이브 아침, 평범한 물건 하나를 꾸민다면요?",
    "samples_md5": "4e5d8ea8e8d0b919bcd70bb62a241cae",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10552,
    "prompt": "크리스마스이브에 불빛을 구경한다면 어디서 멈출까요?",
    "samples_md5": "435b2b9aee44772499fcc0e7cd9ca5ef",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10553,
    "prompt": "크리스마스 아침, 방에 어울리는 겨울 소리를 고른다면요?",
    "samples_md5": "566f7268d84166061fbff17fcfb32a1b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10602,
    "prompt": "올해가 이틀 남은 저녁, 서랍에서 무엇을 다시 꺼내 볼까요?",
    "samples_md5": "b236672a5cddc29f600db57fc6c7b30e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10603,
    "prompt": "12월 31일 아침, 올해의 나에게 작은 상을 준다면요?",
    "samples_md5": "9444e23441249116a7f677f38c27f8db",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 10651,
    "prompt": "11월 11일, 길쭉한 과자로 그림 하나를 만든다면요?",
    "samples_md5": "359561cc0a3c01414f54a7400c5c5c1a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12001,
    "prompt": "꽃샘추위로 봄나들이 계획이 바뀌어도, 꼭 하고 싶은 것은 무엇인가요?",
    "samples_md5": "8e5399f3f89207f35efb7489096fdb91",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12002,
    "prompt": "새싹 옆에 이름표를 꽂는다면, 어떻게 꾸미고 싶나요?",
    "samples_md5": "eae62e91f96884dbaa9532448986393f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12003,
    "prompt": "겨울 외투를 정리하다 작년 봄의 영수증을 찾으면 무엇을 하고 싶나요?",
    "samples_md5": "4044f13ca07050b1dc8d7650fa72eb46",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12004,
    "prompt": "냉이와 달래를 처음 맛보는 사람에게, 봄나물의 향을 어떻게 소개하고 싶나요?",
    "samples_md5": "ac9375ddb55033d01e9dbd1afe35f040",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12005,
    "prompt": "꽃잎이 흩날리는 날 찍은 사진에, 서로를 웃게 할 제목을 붙인다면요?",
    "samples_md5": "b4cda8b6e35abe900a8555309c0ceac7",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12006,
    "prompt": "봄비가 막 그친 골목에서 둘이 귀를 기울이면, 어떤 소리가 들릴까요?",
    "samples_md5": "0bf235ff3e3cf8836e4c9f000f573711",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12008,
    "prompt": "겹겹이 핀 봄꽃을 종이로 함께 만든다면 나는 무슨 담당인가요?",
    "samples_md5": "5fc00a5804a3cf529cdb753c38466d5e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12011,
    "prompt": "봄볕에 마른 빨래를 개며 상대와 주고받고 싶은 얘기는요?",
    "samples_md5": "e318cc789a129b57bc163a95c4be56ef",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12052,
    "prompt": "손에 들고 다니던 접부채에 그림 하나를 더한다면요?",
    "samples_md5": "451a7abccbfaefb7717a69749f356d2f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12055,
    "prompt": "장마에 신발이 젖어도 기분 좋게 보낼 작은 방법은요?",
    "samples_md5": "7eccadb418c477be58c87c20aec3b929",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12056,
    "prompt": "둘이서 빙수를 먹을 때 마지막까지 남겨 두고 싶은 것은 무엇인가요?",
    "samples_md5": "28d0e15756d91e7d095fdf2f0e5930d0",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12057,
    "prompt": "매미 소리에 서로 말이 안 들리면 뭘 해 볼까요?",
    "samples_md5": "899608d0aa1cd160ca26ef9ce165e838",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12058,
    "prompt": "소나기가 그칠 때까지 도서관에서 기다린다면, 함께 무엇을 읽고 싶나요?",
    "samples_md5": "5483d051fe99065c1d9b4f680d1cf14c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12059,
    "prompt": "잘 익은 복숭아 한 상자를 나눈다면 첫 복숭아는 어떻게 먹어요?",
    "samples_md5": "20e514126499a67d8503007219c4c725",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12060,
    "prompt": "열기가 식은 여름밤에 함께 걷는다면, 언제 잠깐 멈추고 싶나요?",
    "samples_md5": "16b0e3253e3fe0eccfedd5fce6db04b2",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12061,
    "prompt": "여름 바닷가에서 파도에 바로 지워질 말을 쓰면 어떤 말일까요?",
    "samples_md5": "7a84fbbca62500788a1783978c877d32",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12062,
    "prompt": "여름 끝자락에 얼음 틀을 색다르게 활용한다면, 무엇을 얼리고 싶나요?",
    "samples_md5": "587b6f69cb1b1753d44f35c60c9b95ba",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12101,
    "prompt": "긴소매 옷을 꺼내며 가을의 시작을 둘만의 방식으로 기념한다면요?",
    "samples_md5": "bbd50dacf92950ca3d709bb214bdaf58",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12102,
    "prompt": "가을 운동회에서 처음 만난 둘이 한 팀이라면 어떤 구호를 외쳐요?",
    "samples_md5": "3153096fc8e4355b2b640163d4bf2a25",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12103,
    "prompt": "새로 깎은 배 한 접시를 앞에 두고 먼저 고르는 조각은요?",
    "samples_md5": "a76400b6201eb148a982aa5d2e273819",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12105,
    "prompt": "가을 들판 풍경을 엽서에 세 가지 색만 써서 남긴다면요?",
    "samples_md5": "3db32a9edce12aa9de76a342f866d342",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12106,
    "prompt": "은행잎이 노랗게 물든 날 누군가에게 건네고 싶은 안부는요?",
    "samples_md5": "902070ed66c971d119a905f77edfa7e7",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12107,
    "prompt": "가을 책 축제에서 상대를 위해 받아 오고 싶은 선물은 뭔가요?",
    "samples_md5": "0e2cafa1dea4980df171e0db489d92cd",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12109,
    "prompt": "쌀쌀한 가을날, 호떡을 처음 먹는 사람에게 어떤 요령을 알려 주고 싶나요?",
    "samples_md5": "453e910f63a7b21fa7c0d66fe669a4ff",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12110,
    "prompt": "앙상한 나뭇가지 그림자에서 어떤 모양이 떠오르나요?",
    "samples_md5": "4884c072f55ecf028e57dbe3e05fb1b9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12111,
    "prompt": "겨울이 오기 전 둘이 감을 말려 곶감을 만든다면, 어떤 일을 맡고 싶나요?",
    "samples_md5": "be6f4382e4bc034b2a68907f07afff85",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12112,
    "prompt": "낙엽이 다 진 공원 벤치에서 차 한 잔 마신다면 뭘 담아 올까요?",
    "samples_md5": "0c62cb4f2ffeed4e5969accb3f7766d9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12151,
    "prompt": "해가 일찍 지는 겨울 저녁에 창가를 꾸민다면 어떤 빛을 쓸까요?",
    "samples_md5": "83b33ee08fa1825f5929a8da676f7edd",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12152,
    "prompt": "겨울 시장에서 온기가 가득한 음식을 고를 땐 무엇부터 봐요?",
    "samples_md5": "3c59dcafa54779fd90e0da7b04948df6",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12153,
    "prompt": "눈사람에게 당근 코 말고 둘이 새 장식을 붙인다면요?",
    "samples_md5": "2dd002af520f9d270089328bd6a7f90c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12155,
    "prompt": "새 달력 첫 장에 둘만 아는 작은 기념일을 넣는다면요?",
    "samples_md5": "089ccda1b85682d8087217c4f65cf8e6",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12158,
    "prompt": "찬바람에 뺨이 차가워진 상대에게 따뜻한 한 잔을 건넨다면요?",
    "samples_md5": "27d805b37fc68ac6519be8f1338d2302",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12161,
    "prompt": "겨울의 마지막 눈이 내리는 날, 둘이 기억하고 싶은 소리는요?",
    "samples_md5": "2d4091184957ba8356653cc19d079621",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12162,
    "prompt": "겨울이 끝나갈 무렵, 언제 해가 길어졌다고 느끼나요?",
    "samples_md5": "17564ce3aa2b16e2f93d50613a0c049f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12202,
    "prompt": "설맞이 장터에서 상대를 웃게 할 가게를 연다면, 무엇을 팔까요?",
    "samples_md5": "d9debbfbc12e729222e964d429e49d67",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12204,
    "prompt": "설날 음식을 둘이 미리 만들어 본다면, 어떤 음식부터 해 볼까요?",
    "samples_md5": "84985f5b4f1e250cf6e3811fd04be41f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12206,
    "prompt": "설날 윷놀이에서 지는 쪽이 맡을 기분 좋은 역할은 뭘까요?",
    "samples_md5": "fbb06fc3844be7aa2b4ed6c8565f6cbb",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12207,
    "prompt": "설 다음 날, 둘이 처음 해보는 새해 놀이를 딱 하나 고른다면요?",
    "samples_md5": "b1981b59b4dee4ca2528d8f72bee5c84",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12208,
    "prompt": "설 연휴 사진에 상대만 알아볼 제목을 붙인다면 뭐라고 할까요?",
    "samples_md5": "3724d6b5111c299c217c3b3564720f55",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12251,
    "prompt": "추석 전에 둘이 가을 장을 본다면 제일 먼저 무얼 살펴볼까요?",
    "samples_md5": "8068247d2f73f15f3ac84123aac2b14c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12252,
    "prompt": "추석맞이 산책에서 상대에게 보여 주고 싶은 가을의 색은요?",
    "samples_md5": "4899c489451600ed8b3436f643bb2d43",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12256,
    "prompt": "추석 달구경을 하다 구름에 가리면 상대와 뭘 하며 기다릴까요?",
    "samples_md5": "755cc1cffff3985f859470abe8e94b3f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12257,
    "prompt": "추석 뒤 남은 재료로 둘만의 한 끼를 만든다면 어떤 메뉴일까요?",
    "samples_md5": "fdd9598e01c219e500cf4433183a7db4",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12259,
    "prompt": "추석 뒤 첫 만남에서 연휴 이야기를 어떤 질문으로 꺼낼까요?",
    "samples_md5": "bd56b4912b63961a00ad76b81eae9e6f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12260,
    "prompt": "추석 보름달이 작아지기 전에 남겨 둘 둘만의 기록은요?",
    "samples_md5": "4bc2ff26bbe434c9465fff5b9716270c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12301,
    "prompt": "새해 첫 아침의 빈 달력에 상대를 위한 표시 하나를 그린다면요?",
    "samples_md5": "5483ed7e8f17e7acd1e9c2dcd5543586",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12302,
    "prompt": "새해 첫날, 올해 함께하고 싶은 모습을 영화 예고편으로 만든다면 어떤 장면을 넣을까요?",
    "samples_md5": "302d4631efe291dee6aa6ebfd2c0fc05",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12304,
    "prompt": "새해 첫 만남을 계획한다면, 어떤 선택을 상대에게 맡기고 싶나요?",
    "samples_md5": "ed228a147fa4f19233888d5045620e78",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12353,
    "prompt": "밸런타인데이에 서로를 위한 새 초콜릿 맛을 만든다면, 어떤 맛일까요?",
    "samples_md5": "15425f7c4f260827b5f2f67919866ff9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12401,
    "prompt": "화이트데이에 사탕 대신 다정한 한마디를 건넨다면, 뭐라고 할까요?",
    "samples_md5": "f680d28cb4aaf3a0351e60368ecd8b26",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12451,
    "prompt": "어린이날, 어린 시절의 나를 상대에게 놀이 하나로 소개한다면요?",
    "samples_md5": "da588e46ed79b3248c04c383acab016c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12501,
    "prompt": "한글날, 두 사람 사이의 설렘을 뜻하는 새 낱말을 만든다면요?",
    "samples_md5": "ad6cccd2d5f8eaacd2552884d9a5effc",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12502,
    "prompt": "한글날 저녁 서로의 이름으로 재미있는 말놀이를 한다면요?",
    "samples_md5": "911794da62ec5d3852c01bdf44247bf4",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12551,
    "prompt": "크리스마스이브, 둘이 장식 하나만 고르면 무엇을 걸고 싶나요?",
    "samples_md5": "ab86a09935318e3dd9d9c1d26cddab48",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12552,
    "prompt": "이브 밤 마음에 드는 사람에게 캐럴 한 소절 대신 무엇을 들려줄까요?",
    "samples_md5": "eb81ff29a12889b704c285675c8217d2",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12601,
    "prompt": "올해의 두 사람을 한 장의 엽서로 그린다면 한가운데 무엇을 넣을까요?",
    "samples_md5": "5ab0462ec89fbc62618b19e7884c6e27",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12602,
    "prompt": "올해가 가기 전 상대에게 메달을 준다면, 어떤 상을 주고 싶나요?",
    "samples_md5": "4171e92b386dc9cd46c84642c9c71f98",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 12604,
    "prompt": "자정 열 초 전부터 상대와 번갈아 외치고 싶은 말은요?",
    "samples_md5": "49bd073602f829ec4210c0b21505b085",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20027,
    "prompt": "상대가 내 말을 다르게 이해한 것 같으면 어떻게 하나요?",
    "samples_md5": "352512481f175dd8dca877d65b499b65",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20035,
    "prompt": "친구에게 아쉬운 소식을 전할 때 어떤 말을 먼저 하나요?",
    "samples_md5": "18e36470a5ad4dff3d964c68f968a013",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20047,
    "prompt": "친구가 고민에 대한 답을 재촉하면 어떻게 말하나요?",
    "samples_md5": "66396b88442d8e0cdab7ff3309ab1db7",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20048,
    "prompt": "상대가 내 말에 동의할 때 보통 어떻게 이어 가나요?",
    "samples_md5": "ec74097f4cdf3edf003b6f763468ceae",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20051,
    "prompt": "내 경험과 다른 조언을 들으면 어떻게 답하나요?",
    "samples_md5": "ce101a89bce992746cb3f771f55c3157",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20059,
    "prompt": "내가 부탁한 내용이 다르게 전달되면 어떻게 말하나요?",
    "samples_md5": "517795a9de5ea7df3a69426213566927",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20081,
    "prompt": "주말 이틀 연속으로 사람을 만날 때 어떻게 쉬나요?",
    "samples_md5": "256d0754c2f27ca0d1c1c2392b0fc9fc",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20098,
    "prompt": "사람이 많은 곳에 오래 있다가 집에 오면 무엇부터 하나요?",
    "samples_md5": "34fe79f294c5ceb92d1545dd38ba9019",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20134,
    "prompt": "친구가 많이 지쳐 보이면 함께 무엇을 하고 싶나요?",
    "samples_md5": "149eb6490712b6c546a19743ab6c1c86",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20172,
    "prompt": "반가운 사람을 만났을 때 어떤 인사가 가장 자연스러운가요?",
    "samples_md5": "d7f69f12d2472e062bf8fefa444901e3",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20173,
    "prompt": "친한 사람이 응원 메시지를 보내 주면 어떻게 하나요?",
    "samples_md5": "95097d47430acdd5fd782028dac2b67b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20179,
    "prompt": "친구가 평소보다 풀이 죽어 있으면 어떻게 다가가나요?",
    "samples_md5": "706eb3c8b5a04f394152d1eecf620800",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20225,
    "prompt": "공동 선물의 금액이 부담되면 어떻게 참여하나요?",
    "samples_md5": "eee8a372b2fdb6186df4c78470a94118",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20235,
    "prompt": "모임 사진이 단체 대화방에 올라갈 때 무엇이 신경 쓰이나요?",
    "samples_md5": "900bac7ea91c4d3d6ad2cbd1b4d7e0ba",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20290,
    "prompt": "잠깐씩 생기는 자투리 시간은 어떻게 쓰는 편인가요?",
    "samples_md5": "61d55413d974270b8c2c81548e6e4bfe",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20309,
    "prompt": "선택에 필요한 정보가 충분한지는 어떻게 판단하나요?",
    "samples_md5": "54ae4ef197a52d59bc21f214def7a4cb",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20313,
    "prompt": "선택할 시간이 짧을 때 가장 먼저 확인하는 것은 뭔가요?",
    "samples_md5": "78bc744c9cadf3cd7988aa6a60b55543",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20315,
    "prompt": "느낌은 좋은데 객관적인 조건이 아쉬운 제안이라면 어떻게 하나요?",
    "samples_md5": "da81bf996e129d519f03d2205f434c47",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20321,
    "prompt": "꼭 알아야 할 정보가 빠진 제안을 받으면 어떻게 하나요?",
    "samples_md5": "8947eba8c83c6d272b7f2dfbe8411606",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20326,
    "prompt": "새로운 계획의 장단점을 생각할 때 무엇부터 떠오르나요?",
    "samples_md5": "0ed70ef078cd4cc4bc121fdb5112ed0b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20328,
    "prompt": "원하는 조건을 모두 갖춘 선택지가 없으면 어떻게 하나요?",
    "samples_md5": "0ecfadc2cefaeab683a8ce87057e483a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20331,
    "prompt": "좋아 보이는 제안이 갑자기 들어오면 언제 답하는 편인가요?",
    "samples_md5": "056b8a5fd89ecc80d3f84e7e81c73f7b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20332,
    "prompt": "아직 해 본 적 없는 일을 선택할 때 무엇을 근거로 삼나요?",
    "samples_md5": "2a2450c13c2f681ffbbf96ddaf897f55",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20333,
    "prompt": "나중에 후회할까 봐 결정을 못 내릴 때 어떻게 하나요?",
    "samples_md5": "bebe2413abcd5f94339946da23ba3021",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20336,
    "prompt": "고민하던 선택에 새 정보가 생기면 어떻게 반영하나요?",
    "samples_md5": "3fbb1af63f437957d2e95f0fa7386957",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20338,
    "prompt": "처음 예상과 다른 결과가 나오면 다음 선택을 어떻게 하나요?",
    "samples_md5": "2a0a89006f5af8bc1f258dcd6a2093f7",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20339,
    "prompt": "결정을 설명해 달라는 말을 들으면 어떤 내용을 먼저 말하나요?",
    "samples_md5": "ee7c435a01849d4e42cdcaadc651396e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20341,
    "prompt": "선택에 확신이 생기려면 어떤 확인이 필요한가요?",
    "samples_md5": "8b74cd2c9e0ca8a23306895a72680a56",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20348,
    "prompt": "정해 둔 예산 안에서 고르기 어려우면 무엇을 조정하나요?",
    "samples_md5": "c4fe4eccc83b8f3e9f8f0acb3d08efc7",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20350,
    "prompt": "전에 잘됐던 방법이 이번에는 맞지 않을 것 같으면 어떻게 하나요?",
    "samples_md5": "e1f6753d8db88b816f31a9b74983c834",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20351,
    "prompt": "선택 후 만족하지 못하면 어떤 기준으로 바꿀지 정하나요?",
    "samples_md5": "e9e6b9cae83a107ff34f184accb3976c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20352,
    "prompt": "여러 선택지를 비교할 때 기록을 남기는 편인가요?",
    "samples_md5": "76be6bc1962ec308cb7e008076217bfa",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20358,
    "prompt": "고르기 어려운 일을 잠시 미뤄 두면 도움이 되는 편인가요?",
    "samples_md5": "e4a3e3ba9d9719a293758c5637009d2b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20359,
    "prompt": "선택의 결과를 미리 알 수 없을 때 어떤 준비를 하나요?",
    "samples_md5": "16423abc3b3ea142578fe21810671000",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20361,
    "prompt": "두 선택지 모두 아쉬운 점이 크면 어떻게 하나요?",
    "samples_md5": "bcbc143188ed1037db505dce90d82d56",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20362,
    "prompt": "오래 고민한 결정을 바꿔도 괜찮다고 느끼는 때는 언제인가요?",
    "samples_md5": "0859c9cd6a329ff8cdad2fb0b6d0e6ca",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20364,
    "prompt": "결정하기 전에 최악의 경우를 생각하는 편인가요?",
    "samples_md5": "2096c9b160b0272a021df79f2eeff9d3",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20365,
    "prompt": "선택을 마친 뒤 다른 선택지의 정보도 계속 찾아보나요?",
    "samples_md5": "e4193d1c67e4af3b37d6eb45858473b9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20366,
    "prompt": "마지막까지 결정을 못 내리면 어떤 기준으로 마무리하나요?",
    "samples_md5": "4eef506c7c7ee7f3ddc794255b08d234",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20399,
    "prompt": "직접 경험한 것과 책의 설명을 연결해 보는 편인가요?",
    "samples_md5": "1741af47231841a7e1f007f2ab96cca7",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20403,
    "prompt": "누군가 내 생각과 다른 해석을 말하면 무엇이 궁금해지나요?",
    "samples_md5": "5f6c1c5d472ba575e59b811a93898166",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20405,
    "prompt": "처음 시도한 방법이 잘되면 다음에는 어떻게 해 보나요?",
    "samples_md5": "1f9d1d017a9582d313e1a0b5730747e4",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20421,
    "prompt": "책이나 강의를 고를 때 익숙한 설명과 낯선 관점 중 무엇에 끌리나요?",
    "samples_md5": "27c407b7cbe05d2f7d2713e17e9485c9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20426,
    "prompt": "새로운 경험을 한 뒤 가장 오래 생각나는 것은 무엇인가요?",
    "samples_md5": "bab41743cb1c5d14dd65379c953c90d1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20427,
    "prompt": "평소 관심 밖이던 주제를 알아볼 시간은 어떻게 만들고 있나요?",
    "samples_md5": "536fd19a78996b248859914e9a25f621",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20435,
    "prompt": "혼자 여행할 때 하루의 방향은 어떻게 정하나요?",
    "samples_md5": "ceed25a5d02ce0ebb1a607a371f5c9f0",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20438,
    "prompt": "내가 고른 방법에 다른 사람이 의문을 제기하면 어떻게 하나요?",
    "samples_md5": "99b925a98bdd32808543e8e5dd45156d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20439,
    "prompt": "다른 사람이 대신 선택해 주면 편한 일은 어떤 일인가요?",
    "samples_md5": "ca03b1a3d2f791041137c5d89c6e1bfc",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20441,
    "prompt": "누군가 알아서 정해 주겠다고 하면 어떻게 답하나요?",
    "samples_md5": "859ea1b802d34db287feff2bd1f85a35",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20444,
    "prompt": "조언을 많이 들었는데 내 생각이 더 확실하면 어떻게 하나요?",
    "samples_md5": "17984db414e1a19de743a839deee718e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20445,
    "prompt": "오랫동안 따르던 방식이 내게 맞지 않으면 어떻게 바꾸나요?",
    "samples_md5": "483f5208df455bc69b9c40101329ee6c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20447,
    "prompt": "맡을 역할을 직접 고를 수 있으면 무엇을 기준으로 정하나요?",
    "samples_md5": "08c2d0de2881713f8eaba33b4cc33f4a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20450,
    "prompt": "내가 정한 방식으로 일하려면 어떤 조건이 필요하나요?",
    "samples_md5": "68604b269b0338e0fa75b2bcb24f77fa",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20453,
    "prompt": "누가 마감을 정해 주지 않는 일은 언제 끝냈다고 판단하나요?",
    "samples_md5": "d6a536106dc114bbc0bc40d3648e3874",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20457,
    "prompt": "누군가 옆에서 도와준다면 어떤 도움을 받고 싶나요?",
    "samples_md5": "bbc4380378c23b38a145a24a68925c43",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20459,
    "prompt": "새 일을 시작할 때 첫 단계를 누가 정해 주면 어떤가요?",
    "samples_md5": "142c077a399a86012aa2a7dca5602f28",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20467,
    "prompt": "하루를 온전히 내 마음대로 쓸 수 있으면 어떻게 시작하나요?",
    "samples_md5": "0dc0580e4ede967fda65737a275d5c3c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20472,
    "prompt": "다른 사람이 더 빠른 방법을 알려 주면 어떻게 받아들이나요?",
    "samples_md5": "e52b24e2ad965f75ce14ddc7ba4032ef",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20473,
    "prompt": "혼자 진행하다 방향이 맞는지 불안해지면 어떻게 하나요?",
    "samples_md5": "0bca53850bd610504cdfa01bc80f5fca",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20477,
    "prompt": "누군가 곁에서 같이 시작해 주면 혼자 할 때와 무엇이 달라지나요?",
    "samples_md5": "91e227552209cfb2eac44bc645e27e25",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20481,
    "prompt": "혼자 정한 계획을 주변에 알리는 편인가요?",
    "samples_md5": "1b0418175a84f24fd7aeba60778e5d01",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20482,
    "prompt": "예상하지 못한 일이 생겨 바로 물어볼 사람이 없으면 어떻게 하나요?",
    "samples_md5": "52cc7282030f6fb1f271d787ccd0918e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20486,
    "prompt": "혼자 해결한 경험은 다음 일을 시작할 때 어떤 영향을 주나요?",
    "samples_md5": "15cab7db4a5b889e971ba0ed448d9996",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20488,
    "prompt": "처음부터 내 방식으로 해 볼 수 있다면 어떤 일을 골라 보고 싶나요?",
    "samples_md5": "b82cc44946e5a47264642ce616f76256",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20524,
    "prompt": "여러 번 거절을 겪은 뒤에는 마음을 어떻게 추스르나요?",
    "samples_md5": "a7caf10d0b50f132c5ba9b6318eb7a42",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20569,
    "prompt": "친구가 해결책 없이 들어주기만 해 달라고 하면 어떻게 반응하나요?",
    "samples_md5": "a4ae5cd32c3eccbf154cf72b07091ec6",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20571,
    "prompt": "친구가 원하던 결과를 얻지 못했을 때 어떤 위로를 건네나요?",
    "samples_md5": "922a17f7624eda8f7caa9d4e7750ae27",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20576,
    "prompt": "친구가 바빠서 힘들어할 때 어떤 도움부터 생각하나요?",
    "samples_md5": "1a83d7c711fd070328ad8bef9dbf2c88",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20584,
    "prompt": "친구의 선택에 동의하지 않아도 응원할 수 있는 부분은 뭔가요?",
    "samples_md5": "afc95055fae9a75bd70ef8b76b3cb5bb",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20591,
    "prompt": "혼자 하기 버거운 일을 도와달라고 부탁할 때 어떻게 말하나요?",
    "samples_md5": "46d99f3251122224d3b7fd9d16318e26",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20600,
    "prompt": "친구가 어려운 일을 하러 갈 때 동행을 부탁하면 어떤 역할이 편한가요?",
    "samples_md5": "6b2bff1fea30a063546c06d78e04b10c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20603,
    "prompt": "혼자 쉬고 싶은 친구를 응원할 때 어떤 말을 남기나요?",
    "samples_md5": "e86771cfcd5dc2559d1b5fb48182a9da",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20618,
    "prompt": "모두 같은 의견인데 나만 다르게 생각하면 어떻게 말하나요?",
    "samples_md5": "99af50b85e113a15b4db83b405476479",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20623,
    "prompt": "다른 사람이 일을 이끌 때 어떤 안내를 받으면 편한가요?",
    "samples_md5": "e279a4b61142187640ac8c746b13e505",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20659,
    "prompt": "함께 할 일의 설명이 막연하면 무엇을 구체적으로 물어보나요?",
    "samples_md5": "4e50ccdad86e023ca374d750e65ed16f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20675,
    "prompt": "조건이 비슷한 두 일을 고를 때 더 끌리는 쪽은 무엇인가요?",
    "samples_md5": "39096195e52ad9ce0ed7706964f942ef",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20684,
    "prompt": "함께 준비하는 행사에서 내 기준과 사람들의 기대가 다르면 무엇부터 맞추나요?",
    "samples_md5": "ac2959e24b9a7dcadb5c68889ac68da8",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20686,
    "prompt": "겉으로 보이는 성과가 없던 기간에도 의미 있다고 느끼는 것은 뭔가요?",
    "samples_md5": "2560a103c0156f0d63152e8cf69db633",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20691,
    "prompt": "익숙한 생활을 바꿀 기회가 생기면 무엇을 가장 지키고 싶나요?",
    "samples_md5": "e3bbc8de248862a3eb219f057cc1277c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20701,
    "prompt": "일을 빨리 마치려고 해도 꼭 지키고 싶은 기준은 무엇인가요?",
    "samples_md5": "2b5f408ae8d2d2ab448187b8cbc99e68",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20711,
    "prompt": "배울 기회가 제한된 모임에서 누구에게 먼저 기회를 주고 싶나요?",
    "samples_md5": "78ef1cf4deb6bf78fb045f086067c12e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20714,
    "prompt": "꾸준히 해 온 노력을 확인할 때 어떤 기록이 의미 있나요?",
    "samples_md5": "036ec719d8b7f7e974c84fa56ffd1b65",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20718,
    "prompt": "내가 잘하고 있는지 확인할 때 누구와 비교하는 편인가요?",
    "samples_md5": "407cfca691bfafcc282095ea09c94ee6",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20723,
    "prompt": "새로운 환경에 적응할 때 내 방식 중 무엇은 유지하고 싶나요?",
    "samples_md5": "93008fcec8f9ed62736d9b4e08ffae92",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20726,
    "prompt": "힘든 과정을 끝낸 뒤 축하할 때 무엇에 초점을 맞추고 싶나요?",
    "samples_md5": "6d6f9af2ba8cb72e23d23b99e8acff7e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20727,
    "prompt": "나중에 쓸모가 없어진 일에 시간을 많이 썼다면 무엇을 남기고 싶나요?",
    "samples_md5": "1fe3ebb90e29943d09fb36bc1089f459",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20729,
    "prompt": "처음 정한 목표보다 다른 성과가 생겼다면 어떻게 받아들이나요?",
    "samples_md5": "4dce7e5d0806653d0bbf82cf1975b2ad",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20730,
    "prompt": "예전에는 중요했지만 지금은 덜 중요해진 기준을 어떻게 알아차리나요?",
    "samples_md5": "25d452aea0f61a098166e6c7e03aaab3",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20731,
    "prompt": "새로운 역할을 제안받으면 어떤 점에서 의미를 느끼나요?",
    "samples_md5": "0e16c8e8cd641375ed44dbf450b381c4",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 20732,
    "prompt": "한 해를 돌아볼 때 가장 먼저 떠올리고 싶은 것은 뭔가요?",
    "samples_md5": "7f453b5d72413e193c7eef30c8c81871",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30001,
    "prompt": "봄에 새 모임에 가입한다면 첫날 어떻게 적응하나요?",
    "samples_md5": "910a966d203bd5515e34b13282af0f46",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30003,
    "prompt": "새로운 계절이 시작되면 생활 습관을 어떻게 바꾸나요?",
    "samples_md5": "adf531fe7772678232c4d9a0991a1801",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30005,
    "prompt": "봄에 새 취미를 시작할 때 누구와 배우고 싶나요?",
    "samples_md5": "dff2fb51350f0f31b3e42eaa0cfccccb",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30008,
    "prompt": "따뜻한 봄날 갑자기 시간이 생기면 무엇부터 하나요?",
    "samples_md5": "7512509bc57d8951ed57609e598bdd84",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30012,
    "prompt": "봄이 끝날 무렵 새로 시작한 일을 어떻게 돌아보나요?",
    "samples_md5": "f47039ab6711c615cc1f23eab5344519",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30054,
    "prompt": "여름휴가를 함께 간다면 자유 시간은 얼마나 필요한가요?",
    "samples_md5": "619b440f2e20d9b1ed9eb957e765f001",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30101,
    "prompt": "가을에 새 목표를 세운다면 어떤 방식으로 시작하나요?",
    "samples_md5": "82daa67cb4dc6769ed53dfbbac56ed8d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30107,
    "prompt": "선선한 날 혼자 외출할 때 계획은 어느 정도 세우나요?",
    "samples_md5": "2a40349e19fd4cf61e6ebdc85b3dcddc",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30109,
    "prompt": "가을에 한 해의 계획을 점검하다 못한 일을 발견하면 어떻게 하나요?",
    "samples_md5": "8806424d24f26f221270e27379dd55ad",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30110,
    "prompt": "친구가 가을 풍경을 보며 옛일을 이야기하면 어떻게 듣나요?",
    "samples_md5": "b02e9192ca8b4b470aaee8cca04ba879",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30153,
    "prompt": "겨울에 기분이 가라앉는 날에는 어떤 도움이 편한가요?",
    "samples_md5": "c15b63150e0a4fcb9496b09e99d80880",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30159,
    "prompt": "친구들과 겨울 여행을 준비할 때 짐은 어떻게 챙기나요?",
    "samples_md5": "4e8fb7ddcaa1cfe4fa5aabd3527ca012",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30160,
    "prompt": "겨울철 취미를 새로 배울 때 어떤 수업이 편한가요?",
    "samples_md5": "d2096cb8d7b498afd51e8d61299c4ec8",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30162,
    "prompt": "추운 계절을 함께 보낸 사람에게 고마움을 어떻게 전하나요?",
    "samples_md5": "599099bca04714ea86982e6029e598d8",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30207,
    "prompt": "설 연휴에 혼자 보내는 시간이 생기면 어떻게 쓰고 싶나요?",
    "samples_md5": "e9c8f91d6db59b520ae6d535b46682a1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30210,
    "prompt": "설에 들은 조언 중 내 생각과 다른 말은 어떻게 받아들이나요?",
    "samples_md5": "aec2279e137a0315dc7f3d7cc101723d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30253,
    "prompt": "추석 모임에서 낯선 사람 옆에 앉으면 어떻게 대화를 시작하나요?",
    "samples_md5": "dac83f00ec989e2b4c97f5a5405b2675",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30255,
    "prompt": "추석 모임에서 의견이 다른 이야기가 나오면 어떻게 참여하나요?",
    "samples_md5": "ef78af3cb4d1754796df282bb6568161",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30256,
    "prompt": "추석에 혼자 산책할 시간이 생기면 어떤 생각을 많이 하나요?",
    "samples_md5": "ab7b39f0a0e3bf952313a75feb84e42a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30257,
    "prompt": "추석 연휴에 갑자기 모임 제안을 받으면 참석 여부를 어떻게 정하나요?",
    "samples_md5": "9e1ade2423ece2ecee7d437b5db6d4ca",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30258,
    "prompt": "추석 선물을 고를 때 어떤 점에 가장 신경 쓰나요?",
    "samples_md5": "ae40bb9d4edbc35471104fc3b9a3c622",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30260,
    "prompt": "긴 연휴를 보내고 나면 어떤 시간이 가장 기억에 남나요?",
    "samples_md5": "f339a730fb05968a8c30a2550c4bfb6f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30501,
    "prompt": "내 생각을 설명할 때 말과 글 중 어떤 방식이 편한가요?",
    "samples_md5": "12a94ab9373632fedf185c629dc043f3",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30552,
    "prompt": "크리스마스에 준비한 일이 예상대로 안 되면 어떻게 하나요?",
    "samples_md5": "4221030f3d97bd969f5e70f0bf2b5e51",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30603,
    "prompt": "올해 고마웠던 사람에게 어떤 말을 전하고 싶나요?",
    "samples_md5": "05a3a744d0eee5e0d2770467b2ed34d8",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30802,
    "prompt": "내가 중요하게 여기는 원칙과 주변의 의견이 다르면 어떻게 하나요?",
    "samples_md5": "73e77125ccc72694a6d0d9b87297455d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30852,
    "prompt": "모임에서 오래 써 온 방식이 불편해지면 어떻게 바꾸자고 제안하나요?",
    "samples_md5": "8b6d293c0b9e8480c478beca694bd0e7",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 30902,
    "prompt": "조용히 생각할 시간이 필요할 때 주변에 어떻게 알리나요?",
    "samples_md5": "343067613bcd5d412589c381fc3293f1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32001,
    "prompt": "봄에 새로 만난 사람과 친해질 때 먼저 하는 행동은 무엇인가요?",
    "samples_md5": "f96209fd0b4b2424401ecbaa9160a8e6",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32009,
    "prompt": "봄에 하고 싶은 일이 여러 개 생기면 어떻게 순서를 정하나요?",
    "samples_md5": "a85e61bbb8dafab9df6c5303ca746f99",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32053,
    "prompt": "휴가지에서 새로운 활동에 참여하자고 하면 무엇이 결정에 영향을 주나요?",
    "samples_md5": "dfc5a90bd1fae1c948aadf1a980107e3",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32102,
    "prompt": "가을에 혼자 배우고 싶은 것이 생기면 공부 계획을 어떻게 잡나요?",
    "samples_md5": "c975ff354a2d17d0fa0a23384baf4214",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32103,
    "prompt": "가을 산책 중 친구가 고민을 털어놓으면 어떤 이야기를 먼저 듣고 싶나요?",
    "samples_md5": "07e145fb4db2fb78d8874b56668de16b",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32106,
    "prompt": "한 해가 얼마 남지 않았다고 느낄 때 무엇을 정리하나요?",
    "samples_md5": "bf7b879130d1834135955d5494557b03",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32155,
    "prompt": "한동안 야외 활동을 못 하게 되면 어떤 방식으로 기분을 바꾸나요?",
    "samples_md5": "b6951143a35fc5aca4895342daf75db8",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32157,
    "prompt": "겨울에 하고 싶은 일이 생겨도 준비가 오래 걸리면 어떻게 하나요?",
    "samples_md5": "d61be05fa67c8430890aa896e10c1dbe",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32160,
    "prompt": "겨울에 반복하던 습관을 바꾸려면 어떤 계기가 필요한가요?",
    "samples_md5": "117bb1b740907eb5cc0415641cf17bf9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32161,
    "prompt": "긴 겨울밤에 생각이 많아지면 어떻게 정리하나요?",
    "samples_md5": "7e2b4ab28943b22e37a421a68f2e4892",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32162,
    "prompt": "겨울을 마무리하며 나에게 어떤 점을 칭찬하고 싶나요?",
    "samples_md5": "152813f83a33b46c5fc061d9d3908a61",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32210,
    "prompt": "설 연휴 계획 중 못한 일이 생기면 어떻게 받아들이나요?",
    "samples_md5": "4e6199498eea6c8cb4ebc19662655c56",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32254,
    "prompt": "추석에 오랜만에 본 사람이 많이 달라졌다면 무엇이 궁금한가요?",
    "samples_md5": "e92955b749ada74f5473497563928b0e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32258,
    "prompt": "추석 연휴를 조용히 보내고 싶다면 주변에 어떻게 말하나요?",
    "samples_md5": "614883533e479a955eeca310d2266ba1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32259,
    "prompt": "함께 보낸 추석에서 서로 좋았던 시간이 다르면 어떻게 이야기하나요?",
    "samples_md5": "6eab9e248f6106602c4fc8f90c6b6e87",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32301,
    "prompt": "새해 계획에 없던 기회가 생기면 어떻게 결정하나요?",
    "samples_md5": "a9944f3b60381b1d01f8cad9b792d98d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32302,
    "prompt": "새해를 시작할 때 작년의 어떤 경험을 참고하나요?",
    "samples_md5": "89e6fc1cca7cfa3d251aa96eb8931b4c",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32354,
    "prompt": "밸런타인데이를 함께 보낸 뒤 어떤 점에서 가까워졌다고 느끼나요?",
    "samples_md5": "b12896dbfdfb5f97b2a7087c2a53cba1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32551,
    "prompt": "크리스마스에 친한 사람을 초대한다면 준비는 어떻게 하나요?",
    "samples_md5": "9c0e0f16f9455b04df720ad69738fc2d",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32554,
    "prompt": "함께 보낸 특별한 날을 기억하려면 어떤 방식이 잘 맞나요?",
    "samples_md5": "2689f68e5bee9b626d6aeb4c7b61bae9",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32602,
    "prompt": "연말에 사람들과 한 해를 돌아보면 어떤 이야기를 하고 싶나요?",
    "samples_md5": "ea4384f67a558d351d15e5ac0ba5f36e",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32603,
    "prompt": "올해 나를 힘들게 한 일과 거리를 두려면 어떻게 하나요?",
    "samples_md5": "5986f26093d37220d6f6575e368d4f9a",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32604,
    "prompt": "한 해를 마무리하며 내년의 나에게 어떤 부탁을 하고 싶나요?",
    "samples_md5": "10d2a523f40f6181591a341d67eb89d1",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32701,
    "prompt": "의미 있는 날을 기념하는 방식이 사람마다 다르면 어떻게 받아들이나요?",
    "samples_md5": "4536dd71e52650053c8af6eb859738ca",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32702,
    "prompt": "누군가 소신을 지킨 경험을 들려주면 무엇이 가장 궁금한가요?",
    "samples_md5": "592837e5caa893a8506abafe24cb178f",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32752,
    "prompt": "칭찬이나 감사의 말을 공개적으로 받으면 어떻게 느끼나요?",
    "samples_md5": "95f21e5d73e9088eabce218e6e392e05",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32852,
    "prompt": "오랫동안 함께한 사람들과 새로운 방식을 시도할 때 무엇이 필요한가요?",
    "samples_md5": "5b7e52c33e7d959007f2a9f7acfedb56",
    "revision": 0
  },
  {
    "kind": "question",
    "id": 32901,
    "prompt": "누군가 소중한 사람을 떠올리며 조용해지면 어떻게 곁에 있나요?",
    "samples_md5": "d6cb6cb49d2966ccb9e650007152d6b3",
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
