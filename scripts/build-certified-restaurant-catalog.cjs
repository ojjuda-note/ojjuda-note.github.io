'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { loadPublicCatalog } = require('../games/certified-restaurants/app.js');
const { normalizeData } = require('../features/doori/date-model.js');

const directory = path.resolve(__dirname, '../games/certified-restaurants');
const directoryUrl = pathToFileURL(directory + path.sep);
const defaultOutput = path.join(directory, 'planner-catalog.json');
const defaultDirectoryOutput = path.join(directory, 'directory-catalog.json');

// Resolve the same versioned relative URLs that the certified restaurant page requests.
function readLocalAsset(resource) {
  const url = new URL(resource, directoryUrl);
  return { ok: true, json: async () => JSON.parse(await fs.readFile(url, 'utf8')) };
}

function compactPlace(place) {
  // normalizeData adds these derived fields again when the planner opens the file.
  const { id, kind, sourceCollection, sourceId, ...fields } = place;
  if (fields.parkingSourceUrl === fields.sourceUrl) delete fields.parkingSourceUrl;
  if (fields.parkingStatus === 'unknown') delete fields.parkingStatus;
  if (!fields.geoApprox) delete fields.geoApprox;
  if (fields.summary === [fields.category, ...fields.menu].filter(Boolean).join(' · ')) delete fields.summary;
  const row = { id: sourceId };
  for (const [key, value] of Object.entries(fields)) {
    if (value != null && value !== '' && !(Array.isArray(value) && !value.length)) row[key] = value;
  }
  return row;
}

async function buildDirectoryCatalog() {
  // Apply source checks, coordinate repairs, and deduplication before publishing either file.
  const catalog = await loadPublicCatalog(readLocalAsset, {}, source => source);
  return { version: 1, ...catalog };
}

async function buildPlannerCatalog(directoryCatalog) {
  const catalog = directoryCatalog || await buildDirectoryCatalog();
  return { updatedAt: catalog.updatedAt, restaurants: normalizeData(catalog.restaurants).map(compactPlace) };
}

async function writeCatalog(output, catalog) {
  if (!output) return;
  await fs.mkdir(path.dirname(output), { recursive: true });
  const temporary = output + '.' + process.pid + '.tmp';
  try {
    const { restaurants, ...metadata } = catalog;
    const rows = restaurants.map(row => JSON.stringify(row)).join(',\n');
    const json = JSON.stringify(metadata).slice(0,-1) + ',"restaurants":[\n' + rows + '\n]}\n';
    await fs.writeFile(temporary, json);
    await fs.rename(temporary, output);
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

if (require.main === module) {
  (async () => {
    const args = process.argv.slice(2);
    let plannerOutput = args.length ? null : defaultOutput;
    let directoryOutput = args.length ? null : defaultDirectoryOutput;
    for (let i = 0; i < args.length; i += 2) {
      if (!['--output', '--directory-output'].includes(args[i]) || !args[i+1] || args[i+1].startsWith('--'))
        throw Error('Usage: node scripts/build-certified-restaurant-catalog.cjs [--output path] [--directory-output path]');
      if (args[i] === '--output') plannerOutput = path.resolve(args[i+1]);
      else directoryOutput = path.resolve(args[i+1]);
    }
    const directoryCatalog = await buildDirectoryCatalog();
    if (directoryOutput) await writeCatalog(directoryOutput, directoryCatalog);
    if (plannerOutput) await writeCatalog(plannerOutput, await buildPlannerCatalog(directoryCatalog));
    console.log('Certified restaurant catalogs: ' + directoryCatalog.restaurants.length + ' places');
  })().catch(error => { console.error(error); process.exitCode = 1; });
}

module.exports = { buildPlannerCatalog, buildDirectoryCatalog, readLocalAsset };
