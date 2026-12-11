// Package the administrator's monthly launcher artwork without changing its identity.
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {selectMonthlyTheme} from '../shared/app-icons/monthly.mjs';
import {toKstDate} from '../shared/app-icons/selector.mjs';

const REPO = fileURLToPath(new URL('../', import.meta.url));
const THEMES = [...Array.from({length: 11}, (_, i) => 'm' + String(i + 1).padStart(2, '0')), 'christmas', 'newyear', 'seollal', 'chuseok'];
const FILES = {'icon-192.png': 192, 'icon-512.png': 512};

function run(command, args) {
  const result = spawnSync(command, args, {encoding: 'utf8', timeout: 60000, maxBuffer: 1024 * 1024});
  if (result.status !== 0 || result.error) throw new Error(`Administrator icon conversion failed: ${result.error?.message || result.stderr.trim()}`);
  return result.stdout.trim();
}

function imageMagick() {
  for (const command of ['magick', 'convert']) {
    const result = spawnSync(command, ['-version'], {encoding: 'utf8'});
    if (result.status === 0 && result.stdout.includes('ImageMagick')) return command;
  }
  throw new Error('ImageMagick is required to resize the administrator icon artwork.');
}

function writeIfChanged(file, data) {
  const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data);
  if (existsSync(file) && readFileSync(file).equals(bytes)) return;
  mkdirSync(dirname(file), {recursive: true});
  writeFileSync(file, bytes);
}

export function buildAdminMonthlyIcon({outputRoot, sourceRoot = REPO, date = new Date()} = {}) {
  if (!outputRoot || !statSync(outputRoot).isDirectory()) throw new Error('An existing output directory is required.');
  outputRoot = resolve(outputRoot);
  const manifestFile = join(outputRoot, 'admin/manifest.webmanifest');
  // Small preview/test stages may omit the administrator app entirely.
  if (!existsSync(manifestFile)) return null;
  const calendar = JSON.parse(readFileSync(join(sourceRoot, 'shared/app-icons/calendar.json'), 'utf8'));
  const theme = selectMonthlyTheme(date, calendar);
  const command = imageMagick();
  let selected;
  for (const name of THEMES) {
    const source = join(sourceRoot, 'brand/app-icons/monthly/admin', name + '.png');
    if (!existsSync(source)) throw new Error(`Missing administrator monthly icon: ${name}.png`);
    const data = readFileSync(source);
    if (!data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
        run(command, [source, '-format', '%w %h %[opaque]', 'info:']).toLowerCase() !== '1024 1024 true') {
      throw new Error(`Administrator icon must be an opaque 1024×1024 PNG: ${name}.png`);
    }
    if (name === theme) selected = {source, hash: createHash('sha256').update(data).digest('hex')};
  }
  if (!selected) throw new Error('Unknown selected administrator icon theme.');
  const revision = `admin-monthly-${theme}-${selected.hash.slice(0, 12)}`;
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
  if (!Array.isArray(manifest.icons) || manifest.icons.length !== 2) throw new Error('Unexpected administrator icon manifest.');
  for (const icon of manifest.icons) {
    const url = new URL(icon.src, 'https://ojjuda.kr/admin/manifest.webmanifest');
    const filename = url.pathname.split('/').pop();
    if (url.origin !== 'https://ojjuda.kr' || url.pathname !== '/admin/app/' + filename || !Object.hasOwn(FILES, filename)) {
      throw new Error('Unexpected administrator icon source.');
    }
    url.searchParams.set('v', revision);
    icon.src = url.pathname + url.search;
  }
  const texts = [[manifestFile, JSON.stringify(manifest, null, 2) + '\n']];
  for (const entry of ['admin/index.html', 'admin/app/index.html']) {
    const file = join(outputRoot, entry);
    if (!existsSync(file)) continue;
    const html = readFileSync(file, 'utf8').replace(
      /(["'])(\/admin\/(?:app\/icon-(?:192|512)\.png|manifest\.webmanifest))(?:\?[^"']*)?(?=["'])/g,
      (_, quote, url) => quote + url + '?v=' + revision
    );
    texts.push([file, html]);
  }
  const temporary = mkdtempSync(join(tmpdir(), 'ojjuda-admin-icons-'));
  try {
    const images = Object.entries(FILES).map(([filename, size]) => {
      const target = join(temporary, filename);
      run(command, [selected.source, '-resize', `${size}x${size}`, '-strip', target]);
      return [join(outputRoot, 'admin/app', filename), readFileSync(target)];
    });
    for (const [file, content] of images) writeIfChanged(file, content);
    for (const [file, content] of texts) writeIfChanged(file, content);
  } finally {
    rmSync(temporary, {recursive: true, force: true});
  }
  return {date: toKstDate(date), theme, revision, sha256: selected.hash};
}
