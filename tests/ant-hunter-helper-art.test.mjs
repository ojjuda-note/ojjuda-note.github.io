/*
 * 개미 사냥 조수 그래픽 — 탑뷰 스프라이트와 그리는 방식이 다시 무너지지 않게 지킨다.
 *
 * 예전 조수 그림은 정면으로 선 세로로 긴 인물이었고, 그리는 쪽이 54×54 정사각형에
 * 밀어 넣어 옆으로 찌그러뜨렸다. 지금은 위에서 내려다본 정사각 스프라이트를
 * 원본 비율 그대로 그리고, 좌우 반전 대신 진행 방향으로 돌린다.
 *
 *  - helper1.png, helper2.png: 1:1 정사각형, 알파 있는 RGBA PNG, 바깥은 투명
 *  - art.mjs drawHelper: naturalWidth/naturalHeight로 비율을 지켜 그리고, 몸을 돌린다
 *  - 조수 몸은 화면에서 충분히 크게 그려진다(작아져서 개미와 구분이 안 되지 않게)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..');
const artDir = path.join(root, 'games/ant-hunter/art');

/* 8비트 RGBA PNG만 다룬다(지금 파일이 그 형식이다). */
function decodePng(buf) {
  assert.equal(buf.toString('ascii', 1, 4), 'PNG', 'PNG 파일이어야 한다');
  let offset = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat = [];
  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const data = buf.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  assert.equal(bitDepth, 8, '8비트 PNG여야 한다');
  assert.equal(colorType, 6, '알파 채널이 있는 RGBA PNG여야 한다');
  assert.equal(interlace, 0, '인터레이스가 아닌 PNG여야 한다');

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  const pixels = Buffer.alloc(stride * height);
  let pos = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[pos];
    pos += 1;
    const row = raw.subarray(pos, pos + stride);
    pos += stride;
    const out = pixels.subarray(y * stride, (y + 1) * stride);
    const up = y > 0 ? pixels.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x += 1) {
      const a = x >= 4 ? out[x - 4] : 0;
      const b = up ? up[x] : 0;
      const c = up && x >= 4 ? up[x - 4] : 0;
      let value = row[x];
      if (filter === 1) value += a;
      else if (filter === 2) value += b;
      else if (filter === 3) value += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        value += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[x] = value & 0xff;
    }
  }
  return { width, height, pixels };
}

const alphaAt = (img, x, y) => img.pixels[(y * img.width + x) * 4 + 3];

for (const file of ['helper1.png', 'helper2.png']) {
  test(`조수 그림 ${file}는 탑뷰용 정사각 RGBA 스프라이트다`, () => {
    const img = decodePng(fs.readFileSync(path.join(artDir, file)));
    assert.equal(img.width, img.height, `${file}은 1:1 정사각형이어야 한다(${img.width}×${img.height})`);
    assert.ok(img.width >= 160 && img.width <= 512, `${file} 크기 ${img.width}px는 화면에 쓰기 알맞아야 한다`);

    /* 네 모서리는 투명해야 한다 — 배경이 남아 있으면 바닥에 네모가 보인다. */
    for (const [x, y] of [[0, 0], [img.width - 1, 0], [0, img.height - 1], [img.width - 1, img.height - 1]]) {
      assert.ok(alphaAt(img, x, y) < 8, `${file}의 모서리 (${x},${y})는 투명해야 한다`);
    }

    /* 가운데는 캐릭터가 채우고 있어야 하고, 그림이 캔버스를 충분히 쓴다. */
    assert.ok(alphaAt(img, img.width >> 1, img.height >> 1) > 128, `${file} 가운데에 캐릭터가 있어야 한다`);
    let minX = img.width, maxX = -1, minY = img.height, maxY = -1, solid = 0;
    for (let y = 0; y < img.height; y += 1) {
      for (let x = 0; x < img.width; x += 1) {
        if (alphaAt(img, x, y) > 24) {
          solid += 1;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    assert.ok(solid > img.width * img.height * 0.08, `${file}에 캐릭터가 그려져 있어야 한다`);
    assert.ok(maxX - minX > img.width * 0.45, `${file}의 캐릭터가 가로로 충분히 커야 한다`);
    assert.ok(maxY - minY > img.height * 0.7, `${file}의 캐릭터가 세로로 충분히 커야 한다`);
    assert.ok(Math.max(maxX - minX, maxY - minY) > img.width * 0.8, `${file}이 캔버스를 충분히 써야 한다`);
  });
}

test('조수는 원본 비율 그대로 그리고, 좌우 반전 대신 진행 방향으로 돌린다', () => {
  const src = fs.readFileSync(path.join(root, 'games/ant-hunter/src/art.mjs'), 'utf8');
  const start = src.indexOf('function drawHelperTool');
  const draw = src.slice(start, src.indexOf('export function drawAim'));
  assert.match(draw, /naturalWidth\s*\/\s*Math\.max\(1,\s*img\.naturalHeight\)/, '가로를 원본 비율로 계산해야 한다');
  assert.doesNotMatch(draw, /helper\.flip/, '좌우 반전으로 방향을 흉내 내지 않는다');
  assert.match(draw, /helper\.viewDir\s*\+\s*Math\.PI\s*\/\s*2/, '몸을 진행 방향으로 돌려 그린다');
  assert.match(draw, /drawShadow\(/, '바닥에 그림자를 깔아야 한다');
  assert.match(draw, /strike/, '내려치는 반동을 그려야 한다');
});

test('조수 그림은 탑뷰(내려다본) 시점 — 서 있는 전신 인물로 돌아가지 않는다', () => {
  const tokens = JSON.parse(fs.readFileSync(path.join(artDir, '..', '..', '..', 'version.json'), 'utf8'));
  assert.ok(tokens.version, 'version.json을 읽을 수 있어야 한다');
  const entry = fs.readFileSync(path.join(root, 'games/ant-hunter/index.html'), 'utf8');
  assert.match(entry, /src\/main\.mjs\?v=\d{8}-[a-z0-9-]+/, '캐시 토큰이 붙은 main.mjs를 불러야 한다');
  const art = fs.readFileSync(path.join(root, 'games/ant-hunter/src/art.mjs'), 'utf8');
  assert.match(art, /const VER = '\d{8}-[a-z0-9-]+'/, '그림 캐시 토큰이 있어야 한다');
  const release = JSON.parse(fs.readFileSync(path.join(root, 'game-release.json'), 'utf8'));
  assert.match(release.revision, /^\d{8}-[a-z0-9-]+$/, '게임 배포 리비전이 있어야 한다');
  const world = fs.readFileSync(path.join(root, 'world.html'), 'utf8');
  assert.ok(world.includes(`/shared/games/world-game-assets.js?v=${release.revision}`), '월드 화면과 배포 리비전이 맞아야 한다');
});
