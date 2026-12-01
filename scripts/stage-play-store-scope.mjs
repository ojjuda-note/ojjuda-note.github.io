import {createHash} from 'node:crypto';
import {existsSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {resolve, join} from 'node:path';
import {fileURLToPath} from 'node:url';

export function stagePlayStoreScope(site) {
  const asset = '/shared/pwa/play-store-scope.js';
  const routes = JSON.parse(readFileSync(join(site, 'shared/navigation/short-links.json'), 'utf8')).routes;
  const scopePath = join(site, asset);
  const scope = readFileSync(scopePath, 'utf8').replace(/const shortRoutes = \/\* staged short routes \*\/ [^;]*;/,
    'const shortRoutes = /* staged short routes */ ' + JSON.stringify(Object.fromEntries(routes.map(route => ['/' + route.slug, route.target]))) + ';');
  writeFileSync(scopePath, scope);
  const revision = createHash('sha256').update(readFileSync(join(site, asset))).digest('hex').slice(0, 16);
  const tag = `<script src="${asset}?v=${revision}"></script>`;
  const cacheTags = ['/shared/pwa/app-identity.js', '/shared/navigation/section-back.js'].filter(path => existsSync(join(site, path)))
    .map(path => [path, createHash('sha256').update(readFileSync(join(site, path))).digest('hex').slice(0, 16)]);
  let count = 0;
  function walk(directory) {
    for (const item of readdirSync(directory, {withFileTypes: true})) {
      if (item.isSymbolicLink()) continue;
      const path = join(directory, item.name);
      if (item.isDirectory()) walk(path);
      else if (item.isFile() && /\.html$/i.test(item.name)) {
        let html = readFileSync(path, 'utf8');
        for (const [asset, hash] of cacheTags) html = html.replace(new RegExp('(src=["\\\'])' + asset.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:\\?[^"\\\']*)?(["\\\'])', 'g'),
          (_, before, after) => before + asset + '?v=' + hash + after);
        html = html.replace(/<script\b[^>]*\bsrc=["']\/shared\/pwa\/play-store-scope\.js(?:\?[^"']*)?["'][^>]*>\s*<\/script>\s*/gi, '');
        if (/<head\b[^>]*>/i.test(html)) html = html.replace(/<head\b[^>]*>\s*/i, match => match.trimEnd() + '\n' + tag + '\n');
        else html = html.replace(/^(\s*<!doctype[^>]*>)?/i, match => match + '\n' + tag + '\n');
        writeFileSync(path, html);
        count++;
      }
    }
  }
  walk(resolve(site));
  if (!count) throw Error('No public HTML documents to scope');
  return {htmlDocuments: count, revision};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw Error('Expected staged public site directory');
  console.log(JSON.stringify(stagePlayStoreScope(process.argv[2])));
}
