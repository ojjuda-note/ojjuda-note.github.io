import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { posix, relative, resolve } from 'node:path';

const site = process.argv[2];
if (!site) throw new Error('Expected staged site');
const require = createRequire(new URL('../features/pajang/package.json', import.meta.url));
const esbuild = require('esbuild');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const page = resolve(site, 'world.html');
let html = readFileSync(page, 'utf8');
// The popup keeps its dynamic import and remains an external script. Refresh
// its cache URL from the staged source without editing the large world.html.
html = html.replace(/(<script\b[^>]*\bsrc=["'])\/features\/home\/tester-popup\.js(?:\?[^"']*)?(["'])/g, (_, before, after) => {
  const revision = sha256(readFileSync(resolve(site, 'features/home/tester-popup.js'))).slice(0, 12);
  return before + '/features/home/tester-popup.js?v=' + revision + after;
});
function worldAsset(name, code) {
  const path = '/app/world/' + name;
  writeFileSync(resolve(site, '.' + path), code);
  return path + '?v=' + sha256(code).slice(0, 16);
}

// Only combine consecutive, unconditional links. Keep every stylesheet at
// its original position relative to scripts, inline rules and media links.
const sheets = /(?:<link rel="stylesheet" href="\/(?!\/)[^"]+\.css(?:\?[^"]*)?"\s*>[ \t\r\n]*){2,}/g;
for (const match of [...html.matchAll(sheets)].reverse()) {
  const urls = [...match[0].matchAll(/href="([^"]+)"/g)].map(link => link[1].split('?')[0]);
  // Keep sheet-local namespace rules and authored import order intact.
  if (urls.some(url => /@(import|namespace)\b/i.test(readFileSync(resolve(site, '.' + url), 'utf8')))) continue;
  const compiled = await esbuild.build({
    stdin: { contents: urls.map(url => '@import ' + JSON.stringify('.' + url) + ';').join('\n'),
      resolveDir: site, loader: 'css' },
    bundle: true, write: false, minify: true, charset: 'utf8', target: 'es2022',
    plugins: [{ name: 'public-css-assets', setup(build) {
      build.onResolve({filter: /.*/}, args => {
        if (args.kind !== 'url-token') return;
        // Keep images/fonts as public files. Relative paths are relative to
        // the original stylesheet, not the combined sheet in /app/world/.
        if (/^(?:[a-z][a-z\d+.-]*:|\/|#)/i.test(args.path)) return {path: args.path, external: true};
        const from = '/' + relative(site, args.importer).split('\\').join('/');
        const url = new URL(args.path, new URL(from, 'https://assets.invalid'));
        return {path: url.pathname + url.search + url.hash, external: true};
      });
    }}]
  });
  const filename = posix.basename(urls[0], '.css');
  const groupId = sha256(urls.join('\n')).slice(0, 12);
  const url = worldAsset('styles-' + filename + '-' + groupId + '.css', compiled.outputFiles[0].contents);
  const link = '<link rel="stylesheet" href="' + url + '">\n';
  html = html.slice(0, match.index) + link + html.slice(match.index + match[0].length);
}

// Only group adjacent, deferred, self-contained classic scripts. Inline code,
// module tags and scripts that depend on their original URL keep their order.
const tags = [...html.matchAll(/<script\b[^>]*>[\s\S]*?<\/script>/gi)];
let group = [];
const patches = [];
async function flush() {
  if (group.length > 1) {
    // Each original script owns its error boundary. A failing optional feature
    // should be reported without preventing later scripts from initializing.
    const source = group.map(item => 'try {\n' + item.source + '\n} catch (error) { queueMicrotask(() => { throw error; }); }').join('\n');
    const {code} = await esbuild.transform(source, {target:'es2022', charset:'utf8', minify:true, legalComments:'inline'});
    const stem = group[0].url.split('/').at(-1).replace(/\.js$/, '');
    const url = worldAsset('boot-' + stem + '.js', code);
    group.forEach(({tag}, i) => patches.push([tag.index,tag[0].length,i ? '' : '<script defer src="' + url + '"></script>']));
  }
  group = [];
}
for (const tag of tags) {
  const match = /^<script\s+(?:src="([^"]+)"\s+defer|defer\s+src="([^"]+)")\s*>\s*<\/script>$/i.exec(tag[0]);
  const url = (match?.[1] || match?.[2] || '').split('?')[0];
  if (url.startsWith('/') && !url.startsWith('//') && url.endsWith('.js')) {
    const source = readFileSync(resolve(site, '.' + url), 'utf8');
    const start = source.replace(/^(?:\s+|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)+/, '');
    if (/^\((?:function\b|\(\)\s*=>)/.test(start) && !/\bcurrentScript\b|\bimport\s*[(.]|sourceMappingURL/.test(source)) {
      group.push({tag,url,source});
      continue;
    }
  }
  await flush();
}
await flush();
for (const [index, size, value] of patches.reverse()) html = html.slice(0,index) + value + html.slice(index + size);

// The source module used to live at the document URL. Keep import specifiers
// rooted there even though the generated module is independently cacheable.
const main = /<script type="module">([\s\S]*?)<\/script>/.exec(html);
if (!main) throw new Error('Missing Agit main module');
const compiled = await esbuild.build({
  stdin:{contents:main[1],sourcefile:'world-inline.mjs',resolveDir:site},
  bundle:true, write:false, format:'esm', target:'es2022', charset:'utf8', minify:true, legalComments:'inline',
  plugins:[{name:'document-imports',setup(build) {
    build.onResolve({filter:/.*/}, ({path}) => {
      if (!path.startsWith('.')) return {path,external:true};
      const url = new URL(path, 'https://ojjuda.kr/world.html');
      return {path:url.pathname + url.search + url.hash,external:true};
    });
  }}]
});
const mainUrl = worldAsset('agit-shell.mjs',compiled.outputFiles[0].contents);
html = html.replace(main[0], () => '<script type="module" src="' + mainUrl + '"></script>');
html = html.replace('<script src="/app/world/world-themes.js', '<link rel="modulepreload" href="' + mainUrl + '">\n<script src="/app/world/world-themes.js');
writeFileSync(page,html);
