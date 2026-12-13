import webpush from 'npm:web-push@3.6.7';

const project = Deno.env.get('SUPABASE_URL')!.replace(/\/$/, '');
function projectKey(collection: string, legacy: string): string {
  const named = JSON.parse(Deno.env.get(collection) || '{}');
  const key = named.default || Object.values(named)[0] || Deno.env.get(legacy);
  if (typeof key !== 'string' || !key) throw new Error('Missing function configuration');
  return key;
}
const apiKey = projectKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
const serverKey = projectKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
const allowedOrigins = new Set(['https://ojjuda.kr', 'https://www.ojjuda.kr', 'https://ojjuda-note.github.io']);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validApps = new Set(['agit', 'park', 'pajang', 'lifetime', 'star']);

const APP_META: Record<string, { name: string; url: string; icon: string }> = {
  agit: { name: '오쭈다 아지트', url: 'https://ojjuda.kr/world.html', icon: 'https://ojjuda.kr/app-icons/agit-192.png' },
  park: { name: '오쭈다 공원', url: 'https://ojjuda.kr/park/', icon: 'https://ojjuda.kr/app-icons/park-192.png' },
  pajang: { name: '오쭈다 파장', url: 'https://ojjuda.kr/features/pajang/', icon: 'https://ojjuda.kr/app-icons/pajang-192.png' },
  lifetime: { name: '오쭈다 수명시계', url: 'https://ojjuda.kr/lifetime/', icon: 'https://ojjuda.kr/app-icons/lifetime-192.png' },
  star: { name: '오쭈다 별보기', url: 'https://ojjuda.kr/star/', icon: 'https://ojjuda.kr/app-icons/star-192.png' },
};

const KIND_COPY: Record<string, { title?: string; body: string; defaultApp: string }> = {
  drinking_invite: { body: '친구가 파티게임방에 초대했어요.', defaultApp: 'agit' },
  visit_gift: { body: '새 방문 선물이 도착했어요.', defaultApp: 'agit' },
  group_invite: { body: '그룹 초대가 도착했어요.', defaultApp: 'agit' },
  daily_update: { body: '오쭈다에 변경된 내용이 있어요.', defaultApp: 'agit' },
  broadcast_update: { body: '오쭈다에 새 소식이 있어요.', defaultApp: 'agit' },
  world_message: { body: '친구에게 새 쪽지가 도착했어요.', defaultApp: 'agit' },
  world_guestbook: { body: '새 방명록이 도착했어요.', defaultApp: 'agit' },
  world_friend_request: { body: '새 친구 신청이 도착했어요.', defaultApp: 'agit' },
  world_friend_accepted: { body: '친구 신청이 수락됐어요.', defaultApp: 'agit' },
  world_comment: { body: '내 사진·영상에 새 댓글이 달렸어요.', defaultApp: 'agit' },
  reply: { body: '내 카드에 새 답글이 달렸어요.', defaultApp: 'park' },
  like: { body: '내 카드에 좋아요가 도착했어요.', defaultApp: 'park' },
  inquiry_reply: { body: '내 문의에 답변이 도착했어요.', defaultApp: 'agit' },
  star_daily: { title: '오쭈다 별보기', body: '오늘 밤 별보기 좋은 시간이에요. 밤하늘 상태를 확인해 보세요!', defaultApp: 'star' },
  lifetime_daily: { title: '오쭈다 수명시계', body: '오늘 하루도 잘 보내셨나요? 수명시계에서 오늘을 돌아보세요.', defaultApp: 'lifetime' },
};

function notificationUrl(app: string, kind: string, cardId: unknown, fallback: string): string {
  // Only a server-authenticated Park card event may add a card destination.
  // Never accept an arbitrary URL, card text or location in a push payload.
  if (app !== 'park' || (kind !== 'reply' && kind !== 'like')
      || typeof cardId !== 'string' || !uuid.test(cardId)) return fallback;
  return APP_META.park.url + '?card=' + cardId.toLowerCase();
}

class Failure extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

function b64url(bytes: ArrayBuffer | Uint8Array): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function rpc(name: string, data: Record<string, unknown>) {
  const headers: Record<string, string> = { apikey: serverKey, 'Content-Type': 'application/json' };
  if (!serverKey.startsWith('sb_secret_')) headers.Authorization = 'Bearer ' + serverKey;
  const r = await fetch(project + '/rest/v1/rpc/' + name, {
    method: 'POST',
    headers,
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) {
    if (r.status === 401 || r.status === 403) throw new Failure(403, '권한을 확인해 주세요.');
    throw new Failure(503, '알림 서비스에 연결할 수 없어요.');
  }
  return await r.json();
}

type KeyRecord = { publicKey: string; jwk: JsonWebKey };
let keysPending: Promise<KeyRecord> | undefined;
async function applicationKey(): Promise<KeyRecord> {
  keysPending ||= (async () => {
    const stored = await rpc('ojjuda_push_keys', { candidate: null });
    if (stored) return stored;
    const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const candidate = {
      publicKey: b64url(await crypto.subtle.exportKey('raw', keys.publicKey)),
      jwk: await crypto.subtle.exportKey('jwk', keys.privateKey),
    };
    return await rpc('ojjuda_push_keys', { candidate });
  })().catch(err => { keysPending = undefined; throw err; });
  return await keysPending;
}

async function optionalActor(req: Request): Promise<string | null> {
  const authorization = req.headers.get('Authorization') || '';
  if (!/^Bearer [\w.-]+$/.test(authorization) || authorization.length > 10000) return null;
  try {
    const res = await fetch(project + '/auth/v1/user', {
      headers: { apikey: apiKey, Authorization: authorization },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const user = await res.json();
    if (uuid.test(user?.id) && !user.is_anonymous) return user.id as string;
  } catch { /* Treat invalid or expired token as anonymous device. */ }
  return null;
}

async function sendToTarget(
  key: KeyRecord,
  target: { endpoint: string; p256dh: string; auth: string; app?: string },
  payload: { title: string; body: string; url: string; icon: string; tag: string }
) {
  webpush.setVapidDetails('https://ojjuda.kr', key.publicKey, key.jwk.d!);
  try {
    await webpush.sendNotification(
      {
        endpoint: target.endpoint,
        keys: { p256dh: target.p256dh, auth: target.auth },
      },
      JSON.stringify(payload),
      { TTL: 86400 }
    );
    return true;
  } catch (err: unknown) {
    const status = (err as { statusCode?: number })?.statusCode;
    if (status === 404 || status === 410) {
      await rpc('ojjuda_push_device', { operation: 'gone', actor: null, payload: { endpoint: target.endpoint } }).catch(() => {});
    }
    return false;
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  const origin = req.headers.get('Origin');
  const headers: Record<string, string> = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json', Vary: 'Origin' };
  const result = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers });

  if (origin && !allowedOrigins.has(origin)) return result(403, { error: '사용할 수 없는 출처예요.' });
  if (origin) headers['Access-Control-Allow-Origin'] = origin;
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...headers,
        'Access-Control-Allow-Headers': 'Authorization, apikey, Content-Type, x-ojjuda-webhook',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Max-Age': '600',
      },
    });
  }
  if (req.method !== 'POST') return result(405, { error: 'POST 요청을 사용해 주세요.' });

  try {
    const data = await req.json() as Record<string, unknown>;
    const action = data.action;

    if (action === 'publicKey') {
      return result(200, { publicKey: (await applicationKey()).publicKey });
    }

    if (action === 'subscribe' || action === 'unsubscribe') {
      const app = typeof data.app === 'string' && validApps.has(data.app) ? data.app : '';
      if (!app) throw new Failure(400, '앱 이름을 확인해 주세요.');
      const actor = await optionalActor(req);
      await rpc('ojjuda_push_device', {
        operation: action,
        actor,
        payload: {
          app,
          device_token: data.device_token,
          endpoint: data.endpoint,
          p256dh: data.p256dh,
          auth: data.auth,
          prefs: data.prefs,
        },
      });
      return result(200, { ok: true });
    }

    if (action === 'test') {
      const app = typeof data.app === 'string' && validApps.has(data.app) ? data.app : 'agit';
      const endpoint = typeof data.endpoint === 'string' ? data.endpoint : '';
      const p256dh = typeof data.p256dh === 'string' ? data.p256dh : '';
      const auth = typeof data.auth === 'string' ? data.auth : '';
      if (!endpoint.startsWith('https://') || !p256dh || !auth) throw new Failure(400, '구독 정보가 필요해요.');
      const key = await applicationKey();
      const meta = APP_META[app];
      const sent = await sendToTarget(key, { endpoint, p256dh, auth, app }, {
        title: meta.name,
        body: '휴대폰 알림이 연결됐어요! 이제 새 소식이 오면 바로 알려드릴게요.',
        url: meta.url,
        icon: meta.icon,
        tag: `ojjuda-test-${app}`,
      });
      return result(200, { ok: sent });
    }

    if (action === 'notifyUser' || action === 'broadcastApp') {
      const secret = req.headers.get('x-ojjuda-webhook') || '';
      const valid = await rpc('ojjuda_push_verify_webhook', { candidate: secret });
      if (!valid) throw new Failure(403, '인증되지 않은 요청이에요.');

      const key = await applicationKey();
      const kind = typeof data.kind === 'string' ? data.kind : 'broadcast_update';
      const copy = KIND_COPY[kind] || { body: '새 알림이 도착했어요.', defaultApp: 'agit' };

      const targets = action === 'notifyUser'
        ? await rpc('ojjuda_push_device', {
            operation: 'targets',
            actor: null,
            payload: { user_id: data.user_id, app: data.app || null },
          })
        : await rpc('ojjuda_push_device', {
            operation: 'broadcast_app',
            actor: null,
            payload: { app: data.app },
          });

      if (!Array.isArray(targets) || targets.length === 0) return result(200, { ok: true, sent: 0 });
      let sent = 0;
      await Promise.all(targets.map(async (t: { endpoint: string; p256dh: string; auth: string; app: string }) => {
        const meta = APP_META[t.app] || APP_META[copy.defaultApp] || APP_META.agit;
        const ok = await sendToTarget(key, t, {
          title: copy.title || meta.name,
          body: copy.body,
          url: notificationUrl(t.app, kind, action === 'notifyUser' ? data.card_id : null, meta.url),
          icon: meta.icon,
          tag: `ojjuda-${t.app}-${kind}`,
        });
        if (ok) sent += 1;
      }));
      return result(200, { ok: true, sent });
    }

    throw new Failure(400, '지원하지 않는 요청이에요.');
  } catch (err) {
    if (err instanceof Failure) return result(err.status, { error: err.message });
    return result(500, { error: '알림 처리 중 오류가 발생했어요.' });
  }
});
