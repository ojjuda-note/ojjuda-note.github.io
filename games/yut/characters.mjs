// Saved matches use these numeric IDs. Keep the original zodiac twelve first.
const roster=[
  ['mouse','쥐','동그란 귀와 긴 꼬리','#94a3b5','#e8d8c8','#e5a2a0'],
  ['ox','소','든든한 뿔과 포근한 코','#be8656','#f3d9ac','#79513e'],
  ['tiger','호랑이','줄무늬가 멋진 씩씩한 친구','#e4a44e','#fff0ca','#69483a'],
  ['rabbit','토끼','긴 귀를 쫑긋 세운 친구','#f3ead8','#fff7e4','#df9f9b'],
  ['dragon','용','작은 뿔과 반짝이는 수염','#72a88c','#e8e5ad','#cf9b53'],
  ['snake','뱀','동글동글 몸을 말은 친구','#83a45f','#eee0a5','#55764b'],
  ['horse','말','갈기를 휘날리며 달려요','#be8a60','#efd2a5','#6a4a3c'],
  ['sheep','양','구름 같은 털과 둥근 뿔','#eee5ca','#fbf1d7','#a58560'],
  ['monkey','원숭이','꼬리를 돌돌 말고 인사해요','#ad8059','#f4d8ae','#80543e'],
  ['rooster','닭','빨간 볏과 알록달록 꼬리','#eee1b8','#fff3d3','#bf5f45'],
  ['dog','개','축 늘어진 귀를 가진 친구','#c69462','#f6e4c3','#74563f'],
  ['pig','돼지','동글한 코와 꼬불꼬불 꼬리','#dfa29b','#f5c5b7','#b97572'],
  ['fox','여우','뾰족한 귀와 풍성한 꼬리','#ce8951','#f6e4c4','#865237'],
  ['bear','곰','넉넉한 품을 가진 숲속 친구','#a7815a','#e2c49a','#78553f'],
  ['panda','판다','눈가의 검은 무늬가 매력','#eee8d6','#faf1dc','#5d6058'],
  ['koala','코알라','폭신한 귀와 커다란 코','#a4aaa3','#e5e1ce','#656e68'],
  ['raccoon','너구리','줄무늬 꼬리의 장난꾸러기','#a89c82','#eddfc2','#5d594e'],
  ['penguin','펭귄','작은 날개로 반갑게 인사해요','#587b7b','#f4ead0','#d5a05a'],
  ['otter','수달','꼬리를 흔들며 물가를 걸어요','#b58a60','#f3d9b3','#805e44'],
  ['seal','물범','수염을 씰룩이는 바다 친구','#b7c9c6','#edf0df','#7d9b9b'],
  ['owl','부엉이','커다란 눈과 보드라운 날개','#a68a60','#f1e4bf','#795e43'],
  ['hedgehog','고슴도치','가시 속에 숨은 다정한 마음','#bf9d72','#f0d9b8','#816949'],
  ['capybara','카피바라','느긋하고 따뜻한 물가 친구','#b69a70','#e0c59a','#8c7150'],
  ['deer','사슴','작은 뿔과 하얀 점을 가진 친구','#c49667','#f5e3bd','#806044']
];
export const CHARACTERS=Object.freeze(roster.map(([key,name,description,coat,cream,accent],id)=>
  Object.freeze({id,key,name,description,coat,cream,accent,group:id<12?'zodiac':'friends'})));
export const ANIMALS=Object.freeze(CHARACTERS.map(character=>character.name));
export const ANIMAL_COUNT=ANIMALS.length;
export const isAnimal=id=>Number.isInteger(id)&&id>=0&&id<ANIMAL_COUNT;
