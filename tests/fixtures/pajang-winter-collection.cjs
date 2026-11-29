const names = ['블랙 클래식', '아이보리 데이트', '블랙 스웨이드', '차콜과 오트밀', '레더와 벨벳', '차콜과 아이보리'];

module.exports = names.map((name, index) => ({
  name, female: 212 + index * 2, male: 213 + index * 2,
  sheet: 'avatars-winter-20261129-' + String(index + 1).padStart(2, '0') + '.webp',
}));
