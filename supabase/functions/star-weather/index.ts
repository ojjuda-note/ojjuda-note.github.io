// Only named Korean stations reach MET. Never forward client headers, coordinates or query strings.
const stations = new Map<string, [number, number]>([
  ['seoul', [37.57, 126.98]],
  ['incheon', [37.46, 126.71]],
  ['suwon', [37.26, 127.03]],
  ['paju', [37.76, 126.78]],
  ['yangpyeong', [37.49, 127.49]],
  ['chuncheon', [37.88, 127.73]],
  ['wonju', [37.34, 127.92]],
  ['sokcho', [38.21, 128.59]],
  ['gangneung', [37.75, 128.9]],
  ['pyeongchang', [37.37, 128.39]],
  ['yeongwol', [37.18, 128.46]],
  ['cheongju', [36.64, 127.49]],
  ['chungju', [36.99, 127.93]],
  ['sejong', [36.48, 127.29]],
  ['daejeon', [36.35, 127.38]],
  ['cheonan', [36.82, 127.11]],
  ['taean', [36.75, 126.3]],
  ['jeonju', [35.82, 127.15]],
  ['muju', [36.01, 127.66]],
  ['gwangju', [35.16, 126.85]],
  ['mokpo', [34.81, 126.39]],
  ['yeosu', [34.76, 127.66]],
  ['andong', [36.57, 128.73]],
  ['yeongyang', [36.67, 129.11]],
  ['pohang', [36.02, 129.34]],
  ['ulleung', [37.48, 130.9]],
  ['daegu', [35.87, 128.6]],
  ['ulsan', [35.54, 129.31]],
  ['busan', [35.18, 129.08]],
  ['changwon', [35.23, 128.68]],
  ['jinju', [35.18, 128.11]],
  ['jeju', [33.5, 126.53]],
  ['seogwipo', [33.25, 126.56]],
]);
const cache = new Map<string, { until: number; body: string }>();
const pending = new Map<string, Promise<string>>();
const pause = new Map<string, number>();
let cooldown = 0;

type Slot = {
  time: string;
  data: {
    instant: { details: Record<string, number> };
    next_1_hours?: { details: { precipitation_amount: number }; summary?: { symbol_code?: string } };
  };
};

async function forecast(city: string, [lat, lon]: [number,number]) {
  const response = await fetch(
    'https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=' + lat + '&lon=' + lon,
    {
      headers: { 'User-Agent': 'OjjudaStar/1.0 (+https://ojjuda.kr/star/)' },
      redirect: 'error',
      signal: AbortSignal.timeout(6500),
    },
  );
  if (response.status === 429) cooldown = Date.now() + 900_000;
  if (!response.ok) throw Error('network');
  const { properties } = await response.json();
  const issued = Date.parse(properties.meta.updated_at);
  const hours = (properties.timeseries as Slot[]).slice(0, 55).flatMap(({ time, data }) => {
    const { air_temperature: temp, wind_speed: wind, relative_humidity: humidity,
      cloud_area_fraction: cloud } = data.instant.details;
    const rain = data.next_1_hours?.details.precipitation_amount;
    if (![Date.parse(time), temp, wind, humidity, cloud, rain].every(Number.isFinite)) return [];
    // Optional for clients with cached forecasts. Only forward a bounded MET symbol.
    const symbol = data.next_1_hours?.summary?.symbol_code;
    return [{ time, temp, wind, humidity, cloud, rain,
      symbol: typeof symbol === 'string' && /^[a-z_]{1,48}$/.test(symbol) ? symbol : undefined }];
  });
  if (!Number.isFinite(issued) || !hours.length) throw Error('missing');
  const until = Math.max(Date.now() + 1800_000, Date.parse(response.headers.get('Expires') || '') || 0);
  const body = JSON.stringify({ issued, hours });
  cache.set(city, { body, until });
  return body;
}

export async function handler(req: Request) {
  const origin = req.headers.get('origin');
  if (origin && !['https://ojjuda.kr', 'https://www.ojjuda.kr'].includes(origin)) {
    return new Response(null, { status: 403 });
  }
  const headers = {
    'Access-Control-Allow-Origin': origin || 'https://ojjuda.kr',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'apikey',
    'Access-Control-Max-Age': '600',
    'Vary': 'Origin',
    'Content-Type': 'application/json',
    'X-Content-Type-Options': 'nosniff',
  };
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'GET') return new Response(null, { status: 405, headers });
  // Match the existing web publishable key. Public forecasts contain no member data.
  const key = req.headers.get('apikey') || '';
  if (!/^sb_publishable_[\w-]{1,128}$/.test(key)) return new Response(null, { status: 401, headers });
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  const fingerprint = [...new Uint8Array(hash)].map(n => n.toString(16).padStart(2, '0')).join('');
  if (fingerprint !== '358f1b5096e5b2e6c9b2b540b003792b6184470df3514e568d2b6b1c1a1cfb71') {
    return new Response(null, { status: 401, headers });
  }
  const params = new URL(req.url).searchParams;
  const city = params.get('city') || '';
  const point = stations.get(city);
  if (!point || params.size !== 1) return new Response(null, { status: 400, headers });
  const saved = cache.get(city);
  if (saved && saved.until > Date.now()) return new Response(saved.body, { headers });
  if (!pending.has(city)) {
    if (pending.size >= 3 || Math.max(cooldown, pause.get(city) || 0) > Date.now()) {
      return new Response(null, { status: 429, headers });
    }
    const promise = forecast(city, point).finally(() => pending.delete(city));
    pending.set(city, promise);
  }
  try {
    return new Response(await pending.get(city), { headers });
  } catch {
    pause.set(city, Date.now() + 60_000);
    return new Response(null, { status: 503, headers });
  }
}

if (typeof Deno !== 'undefined') Deno.serve(handler);
