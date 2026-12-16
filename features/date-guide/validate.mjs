import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const require = createRequire(import.meta.url);
const model = require('./model.js');
export const REPOSITORY_ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const MODEL_FILE = 'features/date-guide/model.js';
export const EXCLUSIONS_FILE = 'features/date-guide/exclusions.json';
export const INPUT_FILES = Object.freeze({
  places: {path:'features/date-guide/places.json', key:'places'},
  drives: {path:'features/date-guide/drives.json', key:'drives'},
  walks: {path:'features/doori/walks.json', key:'walks'},
  restaurants: {path:'games/certified-restaurants/restaurants.json', key:'restaurants'},
  events: {path:'games/festival-schedule/events.json', key:'events'}
});

const has = (value, key) => Object.hasOwn(value, key);
const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const stringify = value => JSON.stringify(value);
const STATUSES = ['active','closed','temporarily_closed','unverified','removed'];
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value + 'T00:00:00Z')) && new Date(value + 'T00:00:00Z').toISOString().slice(0,10) === value;
const exclusionTarget = (data, source) => {
  const rows = source?.catalog === 'restaurants' ? data.restaurants?.restaurants :
    source?.catalog === 'festivals' ? data.events?.events : [];
  return Array.isArray(rows) ? rows.find(row => row?.id === source?.matchedId) : undefined;
};

export function todayInSeoul(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone:'Asia/Seoul', year:'numeric', month:'2-digit', day:'2-digit'
  }).formatToParts(now).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** Checks data shape only. It does not fetch URLs or verify source claims. */
export function inspectData(data = {}, {checkedAt = todayInSeoul()} = {}) {
  const errors = [], counts = {}, ids = new Map();
  const fail = (where, message) => errors.push(`${where}: ${message}`);
  const string = (row, key, where, {empty = false, max = 1500} = {}) => {
    if (typeof row[key] !== 'string' || (!empty && !row[key].trim()) || row[key].length > max)
      fail(`${where}.${key}`, `expected ${empty ? 'a string' : 'a nonempty string'} (max ${max})`);
  };
  const url = (row, key, where, required = true) => {
    if (!required && (!has(row,key) || row[key] === '')) return;
    if (typeof row[key] !== 'string' || !model.safeUrl(row[key]))
      fail(`${where}.${key}`, 'expected an absolute HTTP(S) URL without credentials');
  };
  const date = (value, where) => {
    if (!validDate(value) || value > checkedAt) fail(where, 'expected a real YYYY-MM-DD date no later than the check date');
  };
  const coordinates = (row, where) => {
    if (!has(row,'lat') || !has(row,'lng')) fail(where, 'lat and lng are required (both may be null)');
    else if (!(row.lat === null && row.lng === null) && !model.point(row))
      fail(where, 'coordinates must be a numeric Korea-bounds pair or two nulls');
  };
  if (!validDate(checkedAt)) fail('checkedAt','expected a real YYYY-MM-DD date');
  for (const [name, spec] of Object.entries(INPUT_FILES)) {
    const document = data[name];
    if (!isObject(document) || !Array.isArray(document[spec.key])) {
      fail(spec.path, `expected an object with a ${spec.key} array`);
      counts[name] = 0; continue;
    }
    const rows = document[spec.key]; counts[name] = rows.length;
    // The existing restaurant and festival catalogs own their own record schemas.
    if (name === 'restaurants' || name === 'events') continue;
    if ((name === 'walks' ? document.schemaVersion : document.version) !== 1)
      fail(spec.path, `expected ${name === 'walks' ? 'schemaVersion' : 'version'} 1`);
    date(document.updatedAt, `${spec.path}.updatedAt`);
    string(document,'coverageNote',spec.path);
    if (name === 'walks') date(document.sourceCheckedAt, `${spec.path}.sourceCheckedAt`);
    rows.forEach((row, index) => {
      const where = `${spec.path}[${index}]`;
      if (!isObject(row)) { fail(where,'expected a record object'); return; }
      for (const key of ['id','name','region','city','address','summary','sourceName'])
        string(row,key,where,{max:key === 'id' || key === 'name' || key === 'sourceName' ? 120 : key === 'summary' ? 700 : 250});
      if (typeof row.id === 'string') {
        if (ids.has(row.id)) fail(`${where}.id`, `duplicate ID also used by ${ids.get(row.id)}`);
        else ids.set(row.id,where);
      }
      if (!model.REGIONS.includes(row.region)) fail(`${where}.region`,'expected one of the 17 short region names');
      coordinates(row,where); url(row,'sourceUrl',where); date(row.sourceCheckedAt, `${where}.sourceCheckedAt`);
      for (const key of ['website','photoPageUrl','parkingSourceUrl','pathDistanceSourceUrl']) url(row,key,where,false);
      if (name === 'walks') {
        if (row.kind !== 'walk') fail(`${where}.kind`,'expected walk');
        // The shared walking data retains its park/garden/trail subtype.
        string(row,'category',where,{max:80});
        if (!Number.isFinite(row.suggestedStayMinutes) || row.suggestedStayMinutes <= 0)
          fail(`${where}.suggestedStayMinutes`,'expected a positive planned stay duration');
        if (has(row,'status') && !STATUSES.includes(row.status)) fail(`${where}.status`,'unsupported listing status');
      } else {
        if (!(name === 'drives' ? row.category === 'drive' : ['cafe','unique'].includes(row.category)))
          fail(`${where}.category`, name === 'drives' ? 'expected drive' : 'expected cafe or unique');
        if (!STATUSES.includes(row.status)) fail(`${where}.status`,'unsupported listing status');
        if (!(typeof row.indoor === 'boolean' || row.indoor === null)) fail(`${where}.indoor`,'expected boolean or null');
        if (name === 'drives' && row.indoor !== false) fail(`${where}.indoor`,'a drive is an outdoor course');
        if (!['required','recommended','walk-in','unknown'].includes(row.reservation))
          fail(`${where}.reservation`,'unsupported reservation value');
        if (!Array.isArray(row.tags) || row.tags.some(tag => typeof tag !== 'string' || !tag.trim() || tag.length > 30))
          fail(`${where}.tags`,'expected short, nonempty text tags');
        for (const key of ['bookingNote','priceNote','accessNote','parkingNote']) string(row,key,where,{empty:true});
      }
      if (has(row,'seasonal') && typeof row.seasonal !== 'boolean') fail(where+'.seasonal','expected true or false');
      if (has(row,'operatingPeriods')) {
        if (!Array.isArray(row.operatingPeriods)) fail(where+'.operatingPeriods','expected sourced date intervals');
        else for (const period of row.operatingPeriods) {
          if (!isObject(period) || !validDate(period.start) || !validDate(period.end) || period.start > period.end)
            fail(where+'.operatingPeriods','expected an ordered pair of dates');
          else url(period,'sourceUrl',where+'.operatingPeriods');
        }
      }
      if (has(row,'operatingMonths')) {
        if (!Array.isArray(row.operatingMonths) || row.operatingMonths.some(n=>!Number.isInteger(n)||n<1||n>12))
          fail(where+'.operatingMonths','expected calendar months');
        url(row,'seasonSourceUrl',where);
      }
      if (has(row,'closedDates') && (!Array.isArray(row.closedDates) || row.closedDates.some(value=>!validDate(value)) ||
        new Set(row.closedDates).size!==row.closedDates.length))
        fail(where+'.closedDates','expected unique real YYYY-MM-DD closure dates (future dates are allowed)');
      if (has(row,'closedWeekdays') && (!Array.isArray(row.closedWeekdays) || row.closedWeekdays.some(rule=>
        !Number.isInteger(rule?.day)||rule.day<0||rule.day>6||!Array.isArray(rule.weeks)||
        !rule.weeks.length||rule.weeks.some(n=>n!=='last'&&(!Number.isInteger(n)||n<1||n>5)))))
        fail(where+'.closedWeekdays','expected weekday and weeks 1–5 or last');
      if (has(row,'scheduleNote')) string(row,'scheduleNote',where,{empty:true});
      if (has(row,'photos')) {
        if (!Array.isArray(row.photos) || row.photos.length > 8) fail(`${where}.photos`,'expected up to 8 verified photos');
        else row.photos.forEach((photo,i) => {
          const at = `${where}.photos[${i}]`;
          if (!isObject(photo)) { fail(at,'expected a photo object'); return; }
          for (const key of ['url','sourceUrl','licenseUrl']) url(photo,key,at);
          url(photo,'thumbnailUrl',at,false);
          for (const key of ['alt','credit','license','sourceName']) string(photo,key,at,{max:250});
          date(photo.sourceCheckedAt,`${at}.sourceCheckedAt`);
          if (model.normalizePhotos([photo]).length !== 1) fail(at,'photo must have HTTPS media, attribution, license and a source check date');
        });
      }
      if (has(row,'excludeFromDateGuide') && typeof row.excludeFromDateGuide !== 'boolean')
        fail(`${where}.excludeFromDateGuide`,'expected boolean');
      if (row.excludeFromDateGuide === true) {
        const source = row.exclusionSource, at = `${where}.exclusionSource`;
        if (!isObject(source)) fail(at,'expected a documented cross-catalog exclusion');
        else {
          if (!['restaurants','festivals'].includes(source.catalog)) fail(at+'.catalog','expected restaurants or festivals');
          string(source,'matchedId',at,{max:160}); string(source,'reason',at);
          url(source,'sourceUrl',at); date(source.checkedAt,at+'.checkedAt');
          if (!exclusionTarget(data,source)) fail(at+'.matchedId','must refer to an existing restaurant or event');
        }
      }
      if (has(row,'coordinateSource')) {
        if (!isObject(row.coordinateSource)) fail(`${where}.coordinateSource`,'expected an object');
        else {
          url(row.coordinateSource,'url',`${where}.coordinateSource`);
          date(row.coordinateSource.checkedAt,`${where}.coordinateSource.checkedAt`);
        }
      }
      if (has(row,'parkingSourceCheckedAt')) date(row.parkingSourceCheckedAt,`${where}.parkingSourceCheckedAt`);
      if (has(row,'pathDistanceKm') && (!Number.isFinite(row.pathDistanceKm) || row.pathDistanceKm <= 0))
        fail(`${where}.pathDistanceKm`,'expected a positive documented path distance');
      if (has(row,'transitAccess')) {
        if (!Array.isArray(row.transitAccess)) fail(`${where}.transitAccess`,'expected an array');
        else row.transitAccess.forEach((access,i) => {
          const at = `${where}.transitAccess[${i}]`;
          if (!isObject(access)) { fail(at,'expected an object'); return; }
          url(access,'sourceUrl',at); date(access.sourceCheckedAt,`${at}.sourceCheckedAt`);
        });
      }
      if (name === 'drives') {
        string(row,'routeNote',where);
        if (!Array.isArray(row.route) || row.route.length < 2 || row.route.length > 7)
          fail(`${where}.route`,'expected 2–7 ordered visiting points');
        else {
          row.route.forEach((stop,i) => {
            const at = `${where}.route[${i}]`;
            if (!isObject(stop)) { fail(at,'expected a visiting point object'); return; }
            string(stop,'name',at,{max:120}); string(stop,'address',at,{max:250});
            coordinates(stop,at); url(stop,'sourceUrl',at);
          });
          const first = row.route[0];
          if (isObject(first) && (row.lat !== first.lat || row.lng !== first.lng || row.address !== first.address))
            fail(where,'representative coordinates and address must match route[0]');
        }
      }
    });
  }
  return {errors,counts};
}

function duplicateMatches(data, places) {
  const matches = model.crossCatalogMatches(places,data.restaurants,data.events);
  // Human-verified aliases and subsidiary venues must also reach the shared map.
  // normalizeCatalog has already removed these rows, so read their documented IDs.
  for (const key of ['places','drives','walks']) {
    for (const row of data[key][key].filter(row => row.excludeFromDateGuide === true)) {
      const source = row.exclusionSource, target = exclusionTarget(data,source);
      matches.push({id:row.id,catalog:source.catalog,matchedId:target.id,
        matchedName:target.name || target.title,reason:source.reason,
        sourceUrl:source.sourceUrl,sourceCheckedAt:source.checkedAt});
    }
  }
  // A route is one card: a duplicated visiting point excludes that card as well.
  for (const place of places.filter(place => place.category === 'drive')) {
    for (const stop of place.route) {
      const found = model.crossCatalogMatches([{...place,...stop,id:place.id,region:''}],data.restaurants,data.events);
      if (found.length) matches.push({...found[0],matchedRoutePoint:stop.name});
    }
  }
  const unique = new Map();
  for (const match of matches) if (!unique.has(match.id)) unique.set(match.id,match);
  return [...unique.values()].sort((a,b) => a.id.localeCompare(b.id));
}

export function validateRepository({rootDir = REPOSITORY_ROOT, writeExclusions = false, checkedAt = todayInSeoul()} = {}) {
  const errors = [], data = {}, snapshots = [];
  for (const [name,spec] of Object.entries(INPUT_FILES)) {
    try {
      const bytes = fs.readFileSync(path.join(rootDir,spec.path));
      data[name] = JSON.parse(bytes.toString('utf8'));
      snapshots.push({path:spec.path,sha256:sha256(bytes),count:Array.isArray(data[name]?.[spec.key]) ? data[name][spec.key].length : 0,checkedAt});
    } catch (error) { errors.push(`${spec.path}: ${error.code === 'ENOENT' ? 'missing input file' : 'cannot read valid JSON: ' + error.message}`); }
  }
  const inspected = inspectData(data,{checkedAt}); errors.push(...inspected.errors);
  let modelHash = '';
  try { modelHash = sha256(fs.readFileSync(path.join(rootDir,MODEL_FILE))); }
  catch (error) { errors.push(`${MODEL_FILE}: cannot read model for algorithm hash`); }
  const result = {ok:false,errors,counts:inspected.counts,excludedCount:0,visibleCount:0,routeReadyCount:0,wroteExclusions:false};
  if (errors.length) return result;
  const normalized = model.normalizeCatalog(data.places,data.drives,data.walks);
  const exclusions = duplicateMatches(data,normalized.places);
  const expected = {
    version:1, checkedAt, checkType:'data-shape-and-cross-catalog-deduplication',
    note:'형식과 기존 목록의 중복을 대조한 결과예요. 확인일은 대조일이며, 출처 URL의 내용·영업 상태를 검증한 날짜가 아니에요.',
    algorithm:{path:MODEL_FILE,sha256:modelHash}, files:snapshots, exclusions
  };
  const target = path.join(rootDir,EXCLUSIONS_FILE);
  if (writeExclusions) {
    const temp = target + `.${process.pid}.tmp`;
    try {
      fs.mkdirSync(path.dirname(target),{recursive:true});
      fs.writeFileSync(temp,JSON.stringify(expected,null,2) + '\n',{flag:'wx'});
      fs.renameSync(temp,target); result.wroteExclusions = true;
    } catch (error) { errors.push(`${EXCLUSIONS_FILE}: cannot write exclusions: ${error.message}`); }
    finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
  } else {
    let recorded;
    try { recorded = JSON.parse(fs.readFileSync(target,'utf8')); }
    catch (error) { errors.push(`${EXCLUSIONS_FILE}: missing or invalid; run --write-exclusions`); }
    if (!isObject(recorded)) {
      if (recorded !== undefined) errors.push(`${EXCLUSIONS_FILE}: expected an exclusion manifest object`);
    } else {
      if (recorded.version !== 1 || recorded.checkType !== expected.checkType)
        errors.push(`${EXCLUSIONS_FILE}: unsupported exclusion manifest format`);
      if (!validDate(recorded.checkedAt) || recorded.checkedAt > checkedAt)
        errors.push(`${EXCLUSIONS_FILE}: invalid duplicate-check date`);
      if (recorded.algorithm?.path !== MODEL_FILE || recorded.algorithm?.sha256 !== modelHash)
        errors.push(`${EXCLUSIONS_FILE}: stale model hash; run --write-exclusions`);
      if (!Array.isArray(recorded.files) || recorded.files.length !== snapshots.length)
        errors.push(`${EXCLUSIONS_FILE}: expected every input file hash and count`);
      for (const current of snapshots) {
        const copies = Array.isArray(recorded.files) ? recorded.files.filter(file => file?.path === current.path) : [];
        const saved = copies[0];
        if (copies.length !== 1 || saved?.sha256 !== current.sha256 || saved?.count !== current.count)
          errors.push(`${current.path}: missing or stale exclusion hash/count; run --write-exclusions`);
        if (!validDate(saved?.checkedAt) || saved.checkedAt > checkedAt)
          errors.push(`${current.path}: invalid duplicate-check date in exclusions`);
      }
      if (stringify(recorded.exclusions) !== stringify(exclusions))
        errors.push(`${EXCLUSIONS_FILE}: duplicate results changed; run --write-exclusions`);
    }
  }
  result.excludedCount = exclusions.length;
  const visible = model.normalizeCatalog(data.places,data.drives,data.walks,{exclusions}).places;
  result.visibleCount = visible.length;
  result.routeReadyCount = visible.filter(place => place.category === 'drive' && model.routeUrl(place.route,'car')).length;
  result.ok = errors.length === 0;
  return result;
}

export function main(args = process.argv.slice(2)) {
  if (args.includes('--help')) {
    console.log('Usage: node features/date-guide/validate.mjs [--write-exclusions]\nValidates data shape and duplicate exclusion hashes; it does not verify live source content.');
    return 0;
  }
  if (args.some(arg => arg !== '--write-exclusions')) {
    console.error('Unknown option. Use --help.'); return 2;
  }
  const result = validateRepository({writeExclusions:args.includes('--write-exclusions')});
  if (!result.ok) {
    console.error('데이트 목록 형식·중복 검사 실패');
    for (const error of result.errors) console.error('- ' + error);
    return 1;
  }
  console.log(`데이트 목록 형식·중복 검사 통과: 표시 ${result.visibleCount}개, 중복 제외 ${result.excludedCount}개, 길찾기 가능한 드라이브 ${result.routeReadyCount}개`);
  if (result.wroteExclusions) console.log(`${EXCLUSIONS_FILE} 갱신 완료`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main();
