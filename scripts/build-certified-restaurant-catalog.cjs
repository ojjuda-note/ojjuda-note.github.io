'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { loadPublicCatalog } = require('../games/certified-restaurants/app.js');
const { normalizeData } = require('../features/doori/date-model.js');

const directory = path.resolve(__dirname, '../games/certified-restaurants');
const directoryUrl = pathToFileURL(directory + path.sep);
const defaultOutput = path.join(directory, 'planner-catalog.json');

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

async function buildPlannerCatalog() {
  // Use the enriched public source after the page's own verification and identity checks.
  const catalog = await loadPublicCatalog(readLocalAsset, {}, source => source);
  return { updatedAt: catalog.updatedAt, restaurants: normalizeData(catalog.restaurants).map(compactPlace) };
}

if (require.main === module) {
  (async () => {
    const args = process.argv.slice(2);
    if (args.length && (args.length !== 2 || args[0] !== '--output')) {
      throw new Error('Usage: node scripts/build-certified-restaurant-catalog.cjs [--output path]');
    }
    const output = args[1] ? path.resolve(args[1]) : defaultOutput;
    const catalog = await buildPlannerCatalog();
    await fs.mkdir(path.dirname(output), { recursive: true });
    const temporary = output + '.' + process.pid + '.tmp';
    try {
      // A row per line keeps later catalog changes reviewable without pretty-print overhead.
      const rows = catalog.restaurants.map(row => JSON.stringify(row)).join(',\n');
      const json = '{"updatedAt":' + JSON.stringify(catalog.updatedAt) + ',"restaurants":[\n' + rows + '\n]}\n';
      await fs.writeFile(temporary, json);
      await fs.rename(temporary, output);
    } finally {
      await fs.rm(temporary, { force: true });
    }
    console.log('Certified restaurant planner catalog: ' + catalog.restaurants.length + ' places');
  })().catch(error => { console.error(error); process.exitCode = 1; });
}

module.exports = { buildPlannerCatalog, readLocalAsset };
