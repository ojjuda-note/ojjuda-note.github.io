const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const test = require('node:test');
const { chromium } = require('playwright');

async function withBrushPage(check, { motifs = false } = {}) {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  try {
    const page = await browser.newPage();
    if (motifs) await page.addScriptTag({ path: path.join(__dirname, '../note/calligraphy-motifs.js') });
    await page.addScriptTag({ path: path.join(__dirname, '../note/calligraphy.js') });
    return await check(page);
  } finally {
    await browser.close();
  }
}

test('Hangul brush keeps both final consonants legible in Park cards', () =>
  withBrushPage(async page => {
    // Isolate all 11 compound finals and ㄲ/ㅆ beside three single finals on the same body.
    const sameBody = Array.from('앇앉않앍앎앏앐앑앒앓앖앆았안알암');
    const words = [...sameBody, '젊', '흙', '괆', '젊은', '오늘이 내 생에 가장 젊은 날이다'];
    for (const width of [192, 540]) {
      const samples = await page.evaluate(({width, words}) => {
        const samples = {};
        function render(text) {
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.fillText = () => { throw new Error('System font used for ' + text); };
          window.ParkCalligraphy.render(canvas, text, { width, accent: false });
          return canvas;
        }
        for (const word of words) {
          const canvas = render(word);
          const bounds = window.ParkCalligraphy.inkBounds(canvas);
          if (!bounds) throw new Error('Missing ink for ' + word);
          const sample = document.createElement('canvas');
          sample.width = sample.height = 40;
          const ctx = sample.getContext('2d');
          ctx.drawImage(canvas, bounds.x * canvas.width, bounds.y * canvas.height,
            bounds.width * canvas.width, bounds.height * canvas.height, 0, 0, 40, 40);
          const pixels = ctx.getImageData(0, 0, 40, 40).data;
          let upper = 0, left = 0, right = 0, mask = '';
          for (let y = 0; y < 40; y++) {
            for (let x = 0; x < 40; x++) {
              const ink = pixels[(40 * y + x) * 4 + 3] >= 128;
              if (y >= 24) {
                mask += ink ? '1' : '0';
                if (ink && x < 20) left++;
                if (ink && x >= 20) right++;
              } else if (ink) upper++;
            }
          }
          const margin = Math.min(bounds.x, bounds.y, 1 - bounds.x - bounds.width,
            1 - bounds.y - bounds.height);
          const nfdMatches = canvas.toDataURL() === render(word.normalize('NFD')).toDataURL();
          samples[word] = { upper, left, right, mask, margin, nfdMatches };
        }
        return samples;
      }, {width, words});
      for (const [word, sample] of Object.entries(samples)) {
        assert.ok(sample.margin > 0, word + ' must fit inside the canvas at ' + width);
        assert.ok(sample.nfdMatches, word + ' must match its decomposed input');
      }
      for (const word of '젊않앉았앏앐') {
        const { upper, left, right } = samples[word];
        assert.ok(left > 35 && right > 35, word + ' is missing a substantial left or right final');
        assert.ok(left + right > upper * .53, word + ' finals are too light relative to the body at ' + width);
      }
      for (const [i, first] of sameBody.entries()) {
        for (const second of sameBody.slice(i + 1)) {
          const a = samples[first].mask, b = samples[second].mask;
          let differences = 0;
          for (let j = 0; j < a.length; j++) if (a[j] !== b[j]) differences++;
          assert.ok(differences > 12, first + ' and ' + second + ' need distinct final shapes at ' + width);
        }
      }
    }
  }));

test('Park keeps the parallel brushstrokes of ㅔ and ㅖ separate on small cards', () =>
  withBrushPage(async page => {
    const samples = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      const result = [];
      for (const width of [192, 328]) {
        for (const word of ['에', '게', '네', '예', '계']) {
          window.ParkCalligraphy.render(canvas, word, { width, accent: false });
          const b = window.ParkCalligraphy.inkBounds(canvas);
          const w = Math.round(b.width * width), h = Math.round(b.height * canvas.height);
          const pixels = canvas.getContext('2d').getImageData(Math.round(b.x * width),
            Math.round(b.y * canvas.height), w, h).data;
          // Read the upper shafts of the vowel, above its connecting arm and beside the initial.
          let rows = 0, openRows = 0;
          for (let y = Math.ceil(h * .12); y <= Math.floor(h * .32); y++) {
            rows++;
            let sawInk = false, sawGap = false;
            for (let x = w - 1; x >= w * .54; x--) {
              const alpha = pixels[(y * w + x) * 4 + 3];
              if (alpha >= 128) {
                if (sawGap) { openRows++; break; }
                sawInk = true;
              } else if (sawInk && alpha <= 85) sawGap = true;
            }
          }
          result.push({ word, width, openRows, rows });
        }
      }
      return result;
    });
    for (const { word, width, openRows, rows } of samples) {
      assert.ok(openRows >= rows / 2, `${word} needs daylight between its two vowel strokes at ${width}px`);
    }
  }));

test('the short arm of ㅔ reaches visibly left of the inner stem in Park lettering', () =>
  withBrushPage(async page => {
    const samples = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      const results = [];
      for (const width of [192, 328]) {
        for (const word of ['게', '제', '에', '네']) {
          window.ParkCalligraphy.render(canvas, word, { width, accent: false });
          const b = window.ParkCalligraphy.inkBounds(canvas);
          const w = Math.round(b.width * width), h = Math.round(b.height * canvas.height);
          const ink = canvas.getContext('2d').getImageData(Math.round(b.x * width),
            Math.round(b.y * canvas.height), w, h).data;
          // From the right edge, skip the outer stem, then measure the inner one.
          function innerStem(y) {
            let x = w - 1;
            const painted = () => x >= 0 && ink[(y * w + x) * 4 + 3] >= 128;
            while (x >= 0 && !painted()) x--;
            while (painted()) x--;
            while (x >= 0 && !painted()) x--;
            const right = x;
            while (painted()) x--;
            return { left: x + 1, thickness: right - x };
          }
          const upperY = Math.round(h * .29), lowerY = Math.round(h * .65);
          const upper = innerStem(upperY), lower = innerStem(lowerY);
          let armRows = 0;
          for (let y = Math.ceil(h * .32); y <= Math.floor(h * .59); y++) {
            const stemEdge = upper.left + (lower.left - upper.left) * (y - upperY) / (lowerY - upperY);
            const middle = innerStem(y);
            if (upper.thickness && lower.thickness && middle.thickness &&
                stemEdge - middle.left > upper.thickness * .60) armRows++;
          }
          results.push({ word, width, armRows });
        }
      }
      return results;
    });
    for (const { word, width, armRows } of samples) {
      assert.ok(armRows >= 2, `${word} needs a readable left-facing arm at ${width}px`);
    }
  }));

test('isolated two-stem vowels use the Park brush in either Unicode spelling', () =>
  withBrushPage(async page => {
    const pairs = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.getContext('2d').fillText = () => { throw new Error('A standalone vowel used the system font'); };
      function draw(vowel) {
        window.ParkCalligraphy.render(canvas, vowel, { width: 192, accent: false });
        if (!window.ParkCalligraphy.inkBounds(canvas)) throw new Error('Missing vowel ' + vowel);
        return canvas.toDataURL();
      }
      return [['ㅐ', 'ᅢ'], ['ㅔ', 'ᅦ'], ['ㅒ', 'ᅤ'], ['ㅖ', 'ᅨ']].map(pair => pair.map(draw));
    });
    for (const [compatibility, conjoining] of pairs) assert.equal(compatibility === conjoining, true);
    assert.equal(new Set(pairs.map(pair => pair[0])).size, 4);
  }));

test('ㅐ joins its two stems once and ㅒ leaves an opening between its two joins', () =>
  withBrushPage(async page => {
    const results = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      function inspect(vowel, width) {
        window.ParkCalligraphy.render(canvas, vowel, { width, accent: false });
        const b = window.ParkCalligraphy.inkBounds(canvas);
        const w = Math.round(b.width * width) + 2, h = Math.round(b.height * canvas.height) + 2;
        const data = canvas.getContext('2d').getImageData(Math.round(b.x * width) - 1,
          Math.round(b.y * canvas.height) - 1, w, h).data;
        const ink = i => data[i * 4 + 3] >= 150;
        const seen = new Uint8Array(w * h);
        let inkPieces = 0, holes = 0;
        for (let start = 0; start < seen.length; start++) {
          if (seen[start]) continue;
          const stack = [start], painted = ink(start);
          seen[start] = 1;
          let area = 0, outside = false;
          while (stack.length) {
            const i = stack.pop(), x = i % w, y = Math.floor(i / w);
            area++;
            if (x === 0 || y === 0 || x === w - 1 || y === h - 1) outside = true;
            for (let row = Math.max(0, y - 1); row <= Math.min(h - 1, y + 1); row++) {
              for (let col = Math.max(0, x - 1); col <= Math.min(w - 1, x + 1); col++) {
                const j = row * w + col;
                if (seen[j] || ink(j) !== painted) continue;
                seen[j] = 1;
                stack.push(j);
              }
            }
          }
          if (area < 4) continue; // Ignore isolated antialiasing specks at brush tips.
          if (painted) inkPieces++;
          else if (!outside) holes++;
        }
        return [inkPieces, holes];
      }
      return [192, 328].map(width => ['ㅐ', 'ㅒ', 'ㅔ'].map(vowel => inspect(vowel, width)));
    });
    for (const [ae, yae, e] of results) {
      assert.deepEqual(ae, [1, 0], 'one bridge joins the two strokes of ㅐ');
      assert.deepEqual(yae, [1, 1], 'two bridges enclose one pocket of paper in ㅒ');
      assert.deepEqual(e, [2, 0], 'the left-facing arm of ㅔ keeps its stems separate');
    }
  }));

test('Park centers each brush line and emphasizes only matching tags', () =>
  withBrushPage(async page => {
    const result = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      const width = 328;
      function read(body, tags, rowCount = 1) {
        window.ParkCalligraphy.render(canvas, body, { width, tags });
        const bounds = window.ParkCalligraphy.inkBounds(canvas);
        const bytes = canvas.getContext('2d').getImageData(0, 0, width, canvas.height).data;
        const scanlines = [];
        let hash = 2166136261;
        for (let y = 0; y < canvas.height; y++) {
          let left = width, right = -1, gold = 0, goldX = 0, hasDarkInk = false;
          for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4;
            hash = Math.imul(hash ^ bytes[i + 3], 16777619);
            if (bytes[i + 3] < 20) continue;
            left = Math.min(left, x);
            right = x;
            if (bytes[i + 3] >= 100 && bytes[i] < 120) hasDarkInk = true;
            if (bytes[i] - bytes[i + 2] > 75 && bytes[i + 1] > 95) { gold++; goldX += x; }
          }
          if (right >= 0) scanlines.push({ y, left, right, gold, goldX, hasDarkInk });
        }
        // The widest empty bands split explicit rows without consulting the renderer's layout.
        const cuts = scanlines.slice(1).map((line, i) => ({ at: i + 1, gap: line.y - scanlines[i].y }))
          .sort((a, b) => b.gap - a.gap).slice(0, rowCount - 1).map(c => c.at).sort((a, b) => a - b);
        const starts = [0, ...cuts, scanlines.length];
        const rows = starts.slice(0, -1).map((start, i) => {
          const band = scanlines.slice(start, starts[i + 1]);
          const left = Math.min(...band.map(p => p.left)), right = Math.max(...band.map(p => p.right));
          const count = band.reduce((n, p) => n + p.gold, 0);
          const ink = band.filter(p => p.hasDarkInk);
          return { center: (left + right) / (2 * width), count,
            inkHeight: ink.length ? ink.at(-1).y - ink[0].y + 1 : 0,
            goldX: count ? band.reduce((n, p) => n + p.goldX, 0) / (count * width) : 0 };
        });
        return { hash, bounds, rows };
      }
      const phrase = '건강이 최고다\n가장 젊은 날이다.';
      const normal = read(phrase, [], 2);
      const missing = read(phrase, ['없는말'], 2);
      const first = read(phrase, ['건강'], 2);
      const last = read(phrase, ['날이다'], 2);
      const both = read(phrase, ['건강', '날이다'], 2);
      const repeated = read('건강이 최고다\n오래오래 건강', ['건강'], 2);
      const uneven = read('오\n가장 젊은 날이다\n건강', [], 3);
      const ending = read('봄'.repeat(198) + '건강', ['건강']);
      const nfd = read(phrase.normalize('NFD'), ['건강'.normalize('NFD'), '#날이다'], 2);
      const cleared = read(phrase, [], 2);
      // Use the untagged second line to account for any change in overall card scale.
      const sizePhrase = '젊은\n괜찮은 하루 보내세요';
      const plainSize = read(sizePhrase, [], 2).rows;
      const taggedSize = read(sizePhrase, ['젊은'], 2).rows;
      return { normal, missing, first, last, both, repeated, uneven, ending, nfd, cleared, plainSize, taggedSize };
    });
    const { normal, missing, first, last, both, repeated, uneven, ending, nfd, cleared } = result;
    for (const sample of [normal, missing, cleared]) assert.ok(sample.rows.every(row => row.count === 0));
    assert.equal(missing.hash, normal.hash);
    assert.equal(cleared.hash, normal.hash, 'clearing tags restores the original drawing');
    const [plainWord, plainReference] = result.plainSize.map(row => row.inkHeight);
    const [taggedWord, taggedReference] = result.taggedSize.map(row => row.inkHeight);
    assert.ok(taggedWord >= plainWord * 1.28 && taggedWord / taggedReference > plainWord / plainReference * 1.24,
      'the tagged word has visibly taller brush strokes on a mobile card, independent of its underline');
    assert.deepEqual(nfd, both, 'decomposed Hangul and optional # produce the same artwork');
    assert.ok(first.rows[0].count > 4 && first.rows[0].goldX < .5 && first.rows[1].count === 0,
      '건강 matches before the particle 이 on the upper left');
    assert.ok(last.rows[1].count > 4 && last.rows[1].goldX > .5 && last.rows[0].count === 0,
      '날이다 matches before punctuation on the lower right');
    for (const sample of [both, repeated]) assert.ok(sample.rows.every(row => row.count > 4));
    for (const sample of [normal, both, uneven]) {
      for (const row of sample.rows) assert.ok(Math.abs(row.center - .5) < .035, 'row center: ' + row.center);
    }
    assert.ok(ending.rows[0].count > 0, 'a tag at the end of a 200-character post remains visible');
    assert.ok(ending.bounds.x > 0 && ending.bounds.y > 0 && ending.bounds.x + ending.bounds.width < 1
      && ending.bounds.y + ending.bounds.height < 1, 'long cards retain their margins');
  }));

test('Park keeps a short phrase together and respects intentional space between lines', () =>
  withBrushPage(async page => {
    const result = await page.evaluate(() => {
      function inspect(body, tags = [], cardWidth = 328) {
        const canvas = document.createElement('canvas');
        window.ParkCalligraphy.render(canvas, body, { width: cardWidth, tags });
        const { width, height } = canvas;
        const bounds = window.ParkCalligraphy.inkBounds(canvas);
        const bytes = canvas.getContext('2d').getImageData(0, 0, width, height).data;
        const inkColumns = new Uint8Array(width);
        let firstInk, lastInk, firstGold, lastGold, largestGap = 0;
        for (let y = 0; y < height; y++) {
          let ink = false;
          for (let x = 0; x < width; x++) {
            const i = (width * y + x) * 4;
            if (bytes[i + 3] < 35) continue;
            ink = true;
            inkColumns[x] = 1;
            if (bytes[i] - bytes[i + 2] > 75 && bytes[i + 1] > 95) {
              firstGold ??= y;
              lastGold = y;
            }
          }
          if (!ink) continue;
          firstInk ??= y;
          if (lastInk !== undefined) largestGap = Math.max(largestGap, y - lastInk - 1);
          lastInk = y;
        }
        const inkHeight = lastInk - firstInk + 1;
        let wordGap = 0, gap = 0;
        for (let x = Math.ceil((bounds.x + bounds.width * .3) * width);
             x < (bounds.x + bounds.width * .7) * width; x++) {
          gap = inkColumns[x] ? 0 : gap + 1;
          wordGap = Math.max(gap, wordGap);
        }
        return {
          aspect: bounds.width * width / inkHeight, wordGap: wordGap / inkHeight,
          largestGap: largestGap / inkHeight,
          goldSpan: firstGold === undefined ? 0 : (lastGold - firstGold + 1) / inkHeight,
          bounds
        };
      }
      const pair = ['내', '마음'];
      return {
        automatic: inspect('오늘도 당신을 생각하는 내 마음', pair),
        manual: inspect('오늘도 당신을 생각하는 내\n마음', pair),
        bamboo: inspect('대나무처럼 곧게', ['대나무']),
        compact: inspect('하나\n하나'),
        stanza: inspect('하나\n\n하나'),
        mixed: inspect('작은 봄 🌱 '.repeat(21) + '다시 피어날 꽃!', ['꽃']),
        spacing: [192, 328].map(w => ({ repeated: inspect('두근두근', [], w), spaced: inspect('내 맘', [], w) }))
      };
    });
    // Both words have a gold mark. Their vertical span shows whether they share a line.
    assert.ok(result.automatic.goldSpan > 0 && result.automatic.goldSpan < .16,
      '내 마음 stays together across automatic breaks');
    assert.ok(result.manual.goldSpan > result.automatic.goldSpan + .12,
      'an explicit break between 내 and 마음 takes precedence');
    assert.ok(result.bamboo.goldSpan > 0 && result.bamboo.goldSpan < .16,
      'the emphasized 대나무 stays within a single line when the short word wraps');
    assert.ok(result.compact.largestGap > 0 && result.compact.largestGap < .11,
      'two normal lines keep their strokes close, with a visible gap');
    assert.ok(result.stanza.largestGap > result.compact.largestGap + .12,
      'a deliberate blank line keeps more breathing room than a normal line break');
    for (const { repeated, spaced } of result.spacing) {
      assert.ok(repeated.aspect > 2.2 && repeated.aspect < 3,
        '두근두근 fits into one compact line, about two and a half letter-heights wide');
      assert.ok(spaced.wordGap >= .04, 'the space in 내 맘 keeps a clear vertical strip between the words');
    }
    assert.ok(result.mixed.goldSpan > 0, 'the final tagged word survives a long mixed-script card');
    const bounds = result.mixed.bounds;
    assert.ok(bounds.x > 0 && bounds.y > 0 && bounds.x + bounds.width < 1 && bounds.y + bounds.height < 1);
  }));

test('Park paints the matching ink motif and replaces it when tag priority changes', async () => {
  // Read the same artwork with the standalone brush and with both Park scripts.
  const sample = page => page.evaluate(() => {
    const canvas = document.createElement('canvas');
    const phrase = '달빛 아래 매화가 피었다';
    const moonFirst = ['달빛', '매화'], flowerFirst = ['매화', '달빛'];
    function paint(text, tags, size = 240) {
      window.ParkCalligraphy.render(canvas, text, { width: size, zoom: 1.12, tags });
      const { width, height } = canvas;
      const data = canvas.getContext('2d').getImageData(0, 0, width, height).data;
      let mask = '', left = width, right = -1, top = height, bottom = -1;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const alpha = data[(y * width + x) * 4 + 3];
          mask += alpha > 24 ? '1' : '0';
          if (!alpha) continue;
          left = Math.min(left, x); right = Math.max(right, x);
          top = Math.min(top, y); bottom = y;
        }
      }
      const b = window.ParkCalligraphy.inkBounds(canvas);
      const reported = [b.x * width, b.y * height, b.width * width, b.height * height].map(Math.round);
      return { mask, reported, measured: [left, top, right - left + 1, bottom - top + 1],
        margin: Math.min(left, top, width - 1 - right, height - 1 - bottom) };
    }
    const choose = window.ParkInkMotifs?.choose;
    return {
      choices: choose && [
        choose(phrase, flowerFirst), choose(phrase, ['없는태그']), choose('초승달이 뜬다', []),
        choose('계산을 달리다', ['매화']) ?? null
      ],
      moon: paint(phrase, moonFirst),
      blossom: paint(phrase, flowerFirst),
      restored: paint(phrase, moonFirst),
      fallback: paint('초승달이 뜬다', ['없는태그']),
      besideNarrowLine: paint('바람에 흔들려도 대나무는 곧게 자라요.', ['대나무'], 328),
      leftShoulder: paint('초승달 아래 내 작은 마음', ['달'], 328),
      noMatch: paint('계산을 달리다', ['매화'])
    };
  });
  const letters = await withBrushPage(sample);
  const park = await withBrushPage(sample, { motifs: true });
  assert.deepEqual(park.choices, ['blossom', 'moon', 'crescent', null]);
  assert.equal(park.noMatch.mask === letters.noMatch.mask, true, 'absent keywords leave the canvas clear around the text');
  assert.equal(park.moon.mask === park.restored.mask, true, 'reselecting the first tag restores its illustration');
  assert.ok(letters.moon.mask === letters.blossom.mask && park.moon.mask !== park.blossom.mask,
    'changing tag order refreshes the picture on the same canvas with identical emphasized words');
  for (const key of ['moon', 'blossom', 'fallback', 'besideNarrowLine', 'leftShoulder']) {
    const plain = letters[key].mask, illustrated = park[key].mask;
    let added = 0, erased = 0;
    for (let i = 0; i < plain.length; i++) {
      if (plain[i] === '0' && illustrated[i] === '1') added++;
      if (plain[i] === '1' && illustrated[i] === '0') erased++;
    }
    assert.ok(added > 12 && erased === 0, key + ' adds visible ink beside the undisturbed lettering');
    assert.ok(park[key].margin > 0, key + ' fits at maximum zoom with transparent outer edges');
    assert.deepEqual(park[key].reported, park[key].measured, key + ' is included in the reported ink bounds');
  }
});

test('Park paints a substantial brush question and a separate dot on small cards', () =>
  withBrushPage(async page => {
    const samples = await page.evaluate(() => {
      const results = [];
      for (const width of [192, 328]) {
        for (const body of ['?', '？', '운동했네?', '운동했네？']) {
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.fillText = () => { throw new Error('A question mark used the system font: ' + body); };
          window.ParkCalligraphy.render(canvas, body, { width, accent: false });
          const bounds = window.ParkCalligraphy.inkBounds(canvas);
          const { data } = ctx.getImageData(0, 0, width, canvas.height);
          const painted = (x, y) => data[4 * (y * width + x) + 3] >= 96;
          // Isolate the trailing mark at the clear seam beside 네.
          let right = -1, left = 0;
          for (let x = width - 1; x >= 0; x--) {
            let hasInk = false;
            for (let y = 0; y < canvas.height && !hasInk; y++) hasInk = painted(x, y);
            if (hasInk && right < 0) right = x;
            if (!hasInk && right >= 0) { left = x + 1; break; }
          }
          const bands = [];
          let active = false;
          for (let y = 0; y < canvas.height; y++) {
            let pixels = 0;
            for (let x = left; x <= right; x++) if (painted(x, y)) pixels++;
            if (pixels && !active) bands.push({ top: y, bottom: y, area: 0 });
            if (pixels) {
              bands.at(-1).bottom = y;
              bands.at(-1).area += pixels;
            }
            active = pixels > 0;
          }
          results.push({ width, body, bands, rowHeight: bounds.height * canvas.height });
        }
      }
      return results;
    });
    for (const { width, body, bands, rowHeight } of samples) {
      const label = body + ' at ' + width + 'px';
      assert.equal(bands.length, 2, 'the hook and dot must stay separate: ' + label);
      const [hook, dot] = bands;
      assert.ok(dot.area >= 3 && dot.area < hook.area, 'the brush dot must remain visible: ' + label);
      assert.ok(dot.bottom - hook.top + 1 >= .52 * rowHeight,
        'the question mark must carry enough height beside the syllables: ' + label);
    }
  }));

test('운동 fits its angled vowel tips together with visible paper between them', () =>
  withBrushPage(async page => {
    for (const width of [192, 328]) {
      const sample = await page.evaluate(width => {
        const canvas = document.createElement('canvas');
        window.ParkCalligraphy.render(canvas, '운동했네?', { width, accent: false });
        const { y, height } = window.ParkCalligraphy.inkBounds(canvas);
        const top = Math.round(y * canvas.height), inkHeight = Math.round(height * canvas.height);
        const data = canvas.getContext('2d').getImageData(0, top, width, inkHeight).data;
        const alpha = (x, row) => data[4 * (row * width + x) + 3];
        // Read the gap between the upper ㅇ and ㄷ from the painted card.
        const runs = [];
        for (let x = 0; x < width; x++) {
          let painted = false;
          for (let row = Math.ceil(inkHeight * .02); row <= inkHeight * .34; row++) {
            if (alpha(x, row) >= 110) { painted = true; break; }
          }
          if (!painted) continue;
          if (runs.at(-1)?.end === x - 1) runs.at(-1).end = x;
          else runs.push({ start: x, end: x });
        }
        const [ieung, digeut] = runs;
        const gap = digeut.start - ieung.end - 1;
        // Below those initials, a vertical scan must cross ink, paper, then ink.
        for (let x = ieung.end; x <= digeut.start; x++) {
          let ink = false, paper = false;
          for (let row = Math.ceil(inkHeight * .33); row <= inkHeight * .61; row++) {
            const a = alpha(x, row);
            if (paper && a >= 96) return { gap, inkHeight, separateTips: true };
            if (ink && a < 64) paper = true;
            if (a >= 96) ink = true;
          }
        }
        return { gap, inkHeight, separateTips: false };
      }, width);
      assert.ok(sample.gap >= 1 && sample.gap < sample.inkHeight * .23,
        '운 and 동 should read as adjacent syllables at ' + width + 'px');
      assert.ok(sample.separateTips, 'ㅜ and ㅗ must pass without touching at ' + width + 'px');
    }
  }));

test('Park draws eight brush symbols in narrow and fullwidth text on small cards', () =>
  withBrushPage(async page => {
    for (const width of [192, 328]) {
      const result = await page.evaluate(width => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.fillText = ch => { throw new Error('System font used for ' + ch); };
        function draw(body) {
          window.ParkCalligraphy.render(canvas, body, { width, accent: false });
          return canvas.toDataURL();
        }
        const pairs = ['!！', '?？', ',，', '~～', '-－', '*＊', '@＠', '.．'];
        const singles = new Set();
        let sameSpelling = true;
        for (const [ascii, wide] of pairs) {
          const single = draw(ascii);
          if (!window.ParkCalligraphy.inkBounds(canvas)) throw new Error('Empty brush symbol ' + ascii);
          singles.add(single);
          if (single !== draw(wide) || draw('안녕' + ascii) !== draw('안녕' + wide)) sameSpelling = false;
        }
        draw('...');
        const { data } = ctx.getImageData(0, 0, width, canvas.height);
        let groups = 0, previous = false;
        for (let x = 0; x < width; x++) {
          let ink = false;
          for (let y = 0; y < canvas.height; y++) {
            if (data[4 * (y * width + x) + 3] >= 96) { ink = true; break; }
          }
          if (ink && !previous) groups++;
          previous = ink;
        }
        return { distinct: singles.size, sameSpelling, groups };
      }, width);
      assert.deepEqual(result, { distinct: 8, sameSpelling: true, groups: 3 }, width + 'px');
    }
  }));

test('Park draws every digit with the brush in numbers, dates and mixed Hangul', () =>
  withBrushPage(async page => {
    for (const width of [192, 328]) {
      const result = await page.evaluate(width => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.fillText = ch => { throw new Error('System font used for digit sample: ' + ch); };
        const wideDigits = body => body.replace(/[0-9]/g,
          digit => String.fromCodePoint(digit.codePointAt(0) + 0xFEE0));
        function draw(body) {
          window.ParkCalligraphy.render(canvas, body, { width, accent: false });
          const bounds = window.ParkCalligraphy.inkBounds(canvas);
          if (!bounds) throw new Error('Missing brush number: ' + body);
          const margin = Math.min(bounds.x, bounds.y, 1 - bounds.x - bounds.width,
            1 - bounds.y - bounds.height);
          if (margin <= 0) throw new Error('Clipped brush number: ' + body);
          return canvas.toDataURL();
        }
        const singles = new Set();
        let sameSpelling = true;
        for (const digit of '1234567890') {
          const single = draw(digit);
          singles.add(single);
          if (single !== draw(wideDigits(digit))) sameSpelling = false;
        }
        const samples = ['1234567890', '2026년 11월 20일', '오늘도 100점!',
          '1,234.50', '010-1234-5678', '1\n2\n3\n4\n5\n6\n7\n8\n9\n0'];
        for (const body of samples) {
          if (draw(body) !== draw(wideDigits(body))) sameSpelling = false;
        }
        return { distinct: singles.size, sameSpelling, mixedSamples: samples.length };
      }, width);
      assert.deepEqual(result, { distinct: 10, sameSpelling: true, mixedSamples: 6 }, width + 'px');
    }
  }));


test('Park paints ink above its aligned backing and keeps the quote if the raster is blank', () =>
  withBrushPage(async page => {
    const root = path.resolve(__dirname, '..');
    const read = file => fs.readFileSync(path.join(root, file), 'utf8');
    const origin = 'https://park-ink.test';
    const errors = [];
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.fulfill({ status: 204 });
      if (url.pathname === '/park/') {
        const html = read('park/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
        return route.fulfill({ contentType: 'text/html', body: html });
      }
      const file = path.resolve(root, '.' + url.pathname);
      if (file.startsWith(root + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        return route.fulfill({ path: file });
      }
      return route.fulfill({ status: 204 });
    });
    await page.goto(origin + '/park/');
    await page.addScriptTag({ path: path.join(root, 'note/calligraphy.js') });
    const preview = read('note/preview.js');
    const authBoot = preview.lastIndexOf('\nif (client) {\n  client.auth.onAuthStateChange');
    assert.ok(authBoot > 0);
    await page.addScriptTag({ content: preview.slice(0, authBoot) });
    await page.evaluate(() => {
      window.inkTestCard = {
        id: crypto.randomUUID(), kind: 'memo', body: '오늘도 수고했어', tags: ['오늘', '일상'],
        background_key: '37', style: { font: 'calligraphy', boxTransparency: 55 },
        created_at: new Date().toISOString()
      };
      list.replaceChildren(cardElement(inkTestCard));
      feed.hidden = false;
    });

    const face = page.locator('#feed-list .park-ink-overlay');
    const art = face.locator('canvas.park-ink-art');
    const checkLayers = async canvas => {
      const layers = await canvas.evaluate(ink => {
        const photo = ink.parentElement, frame = photo.querySelector('.park-ink-box-frame');
        const a = ink.getBoundingClientRect(), b = frame.querySelector('.park-ink-sheet').getBoundingClientRect();
        const layer = node => Number(getComputedStyle(node).zIndex);
        const controls = photo.querySelectorAll('.card-tags,#compose-tags,#compose-tag-display,#card-photo-attach,#card-photo-remove');
        return {
          frame: layer(frame), ink: layer(ink), controls: Array.from(controls, layer),
          containment: getComputedStyle(frame).containerType, ratio: a.width / a.height,
          differences: ['left', 'top', 'width', 'height'].map(key => Math.abs(a[key] - b[key]))
        };
      });
      assert.equal(layers.frame, 0);
      assert.equal(layers.ink, 1);
      assert.ok(layers.controls.length && layers.controls.every(z => z >= 2));
      assert.equal(layers.containment, 'normal');
      assert.ok(Math.abs(layers.ratio - 1080 / 790) < .001);
      assert.ok(layers.differences.every(px => px <= .5), 'box and canvas share the same sheet');
    };

    const proof = process.env.PARK_FONT_PROOF_DIR;
    if (proof) fs.mkdirSync(proof, { recursive: true });
    for (const [width, height] of [[390, 844], [673, 841], [768, 1024]]) {
      await page.setViewportSize({ width, height });
      await art.waitFor();
      assert.equal(await art.getAttribute('data-ink-ready'), 'true');
      assert.equal(await art.evaluate(canvas => {
        const ctx = canvas.getContext('2d');
        return ctx.getImageData(0, 0, canvas.width, canvas.height).data
          .some((value, i) => i % 4 === 3 && value > 127);
      }), true);
      await face.locator('.park-ink-box').waitFor();
      await checkLayers(art);
      await page.evaluate(async () => {
        const background = new Image();
        background.src = '/note/assets/37.jpg';
        await background.decode();
        await document.fonts.ready;
      });
      if (proof) await page.screenshot({ path: path.join(proof, `park-calligraphy-${width}x${height}.png`) });
    }

    await page.evaluate(() => {
      backdrop.hidden = false;
      text.value = inkTestCard.body;
      syncComposeInk(true, inkTestCard.style, inkTestCard.tags);
    });
    const composeArt = page.locator('#compose-ink-art');
    await composeArt.waitFor();
    await checkLayers(composeArt);
    await page.locator('#compose-text').focus();
    await composeArt.waitFor({ state: 'hidden' });
    await page.locator('#compose-text').blur();
    await composeArt.waitFor();

    await page.evaluate(() => {
      const original = CanvasRenderingContext2D.prototype.getImageData;
      CanvasRenderingContext2D.prototype.getImageData = function(x, y, width, height) {
        if (this.canvas.classList.contains('park-ink-art')) return this.createImageData(width, height);
        return original.call(this, x, y, width, height);
      };
      list.replaceChildren(cardElement(inkTestCard));
      text.value = '그리기 실패 시 원문을 표시해요';
      syncComposeInk(true, inkTestCard.style, []);
    });
    await page.waitForFunction(() => document.querySelector('.compose-photo').classList.contains('park-ink-writing'));
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await composeArt.getAttribute('data-ink-ready'), null);
    assert.equal(await page.locator('#compose-text').evaluate(text => getComputedStyle(text).opacity), '1');
    assert.equal(await art.getAttribute('data-ink-ready'), null);
    assert.equal(await art.isVisible(), false);
    assert.equal(await face.locator('.park-ink-box-frame:not([hidden])').count(), 0);
    const quote = face.locator('.card-quote');
    assert.equal(await quote.textContent(), '오늘도 수고했어');
    assert.equal(await quote.evaluate(node => getComputedStyle(node).clipPath), 'none');
    assert.ok((await quote.boundingBox()).width > 1);
    assert.deepEqual(errors, []);
  }));
