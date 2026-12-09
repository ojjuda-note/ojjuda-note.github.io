const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const photoManifest = require('../../features/pajang/src/lib/character-photo-manifest.json');

const detailRoot = '/features/pajang/assets/detail-20261129/';
const detailUrl = (id, form) => detailRoot + id + '-' + form + '.webp';

async function detailFixture(ids) {
  const output = await fs.mkdtemp(path.join(os.tmpdir(), 'pajang-detail-'));
  try {
    const script = path.resolve(__dirname, '../../scripts/build-pajang-character-detail.py');
    execFileSync('python3', [script, '--output', output, '--ids', ids.join(',')]);
    const files = new Map();
    for (const id of ids) for (const form of ['mini', 'full']) {
      files.set(detailUrl(id, form), await fs.readFile(path.join(output, id + '-' + form + '.webp')));
    }
    return files;
  } finally {
    await fs.rm(output, { recursive: true, force: true });
  }
}

async function measureDetail(figure) {
  const picture = figure.locator('img');
  await picture.waitFor();
  return picture.evaluate(async img => {
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 312;
    canvas.height = 492;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let left = canvas.width, top = canvas.height, right = -1, bottom = -1;
    for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
      if (rgba[(y * canvas.width + x) * 4 + 3] < 32) continue;
      left = Math.min(left, x); right = Math.max(right, x + 1);
      top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
    }
    const art = img.getBoundingClientRect(), frame = img.closest('.pj-character-figure').getBoundingClientRect();
    // Project the painted pixels into the cropped frame. Hair, hands and feet must all fit.
    const x = col => art.left + col / canvas.width * art.width;
    const y = row => art.top + row / canvas.height * art.height;
    return { src: new URL(img.currentSrc).pathname, width: img.naturalWidth, height: img.naturalHeight,
      margins: [x(left) - frame.left, frame.right - x(right), y(top) - frame.top, frame.bottom - y(bottom)],
      painted: (bottom - top) / canvas.height, heightRatio: (y(bottom) - y(top)) / frame.height,
      frameHeight: frame.height };
  });
}

async function checkDetail(figure, id, form) {
  const photo = form === 'full' && (await figure.getAttribute('class')).includes('pj-character-photo');
  const revision = photoManifest.revisions?.[id] ?? photoManifest.revision;
  const src = photo ? '/features/pajang/assets/character-photos-' + revision + '/' + id + '.webp' : detailUrl(id, form);
  const shape = await measureDetail(figure);
  assert.equal(shape.src, src);
  assert.deepEqual([shape.width, shape.height], photo ? [1024, 1536] : [1248, 1968]);
  assert.ok(shape.painted > .5 && shape.heightRatio > .84, 'painted single body fills the detail frame for ' + src);
  assert.ok(Math.min(...shape.margins) >= -1.5, 'full silhouette fits the frame: ' + JSON.stringify(shape));
  return shape;
}

module.exports = { detailFixture, detailRoot, detailUrl, measureDetail, checkDetail };
