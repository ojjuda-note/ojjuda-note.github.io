/* Arcade progress follows the account instead of one device.
   Every arcade game still reads and writes its own localStorage save untouched.
   This module mirrors those saves to the member's account so the same level,
   stage and unlocks appear in the Agit app, in the browser and on another
   device. A save is only uploaded with the game's monotonic progress rank, and
   the server keeps the further one, so a blank first level on a new device can
   never replace progress that is already further along. Guests keep the
   temporary trial save and never reach the account store. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root && root.document) api.install(root);
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  const REVISION = '20261216-cloud-progress2';
  // Writes during play are mirrored a moment later, not on every frame.
  const PUSH_DELAY = 900;
  const MIN_PUSH_GAP = 4000;
  const SWEEP_MS = 7000;
  const READY_TIMEOUT = 4000;
  const MEMORY_PREFIX = 'ojjuda.arcade.cloud.v1.';

  const num = value => (Number.isFinite(value) ? value : 0);
  const dict = value => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
  const list = value => (Array.isArray(value) ? value : []);
  const json = value => {
    if (typeof value !== 'string') return null;
    try {
      const data = JSON.parse(value);
      return data && typeof data === 'object' ? data : null;
    } catch { return null; }
  };
  const dictTotal = value => Object.values(dict(value)).reduce((sum, item) => sum + num(item), 0);
  const listTotal = value => list(value).reduce((sum, item) => sum + num(item), 0);

  /* Each game keeps the local storage keys it owns and the rank of its progress.
     The rank is built only from counts that never go down (cleared stages,
     upgrades, records, unlocks), so the server can tell a further save from an
     earlier one without understanding the game. */
  const GAMES = [
    {
      id: 'ant',
      match: /^ojjuda:ant-hunter:v1:(?!guest$)/,
      rank(payload) {
        let best = 0;
        for (const [key, value] of Object.entries(payload)) {
          if (!/^ojjuda:ant-hunter:v1:/.test(key)) continue;
          const save = json(value);
          if (!save) continue;
          let score = num(save.kills) + num(save.bossWins) + num(save.goldenKills)
            + num(save.huntLevel) + num(save.weaponTier) + dictTotal(save.tracks) + dictTotal(save.codex);
          for (const helper of list(save.helpers)) {
            score += num(helper?.tier) + num(helper?.power) + num(helper?.speed) + num(helper?.range);
          }
          for (const record of Object.values(dict(save.seasons))) score += num(record?.kills) + num(record?.bossWins);
          best = Math.max(best, score);
        }
        return best;
      }
    },
    {
      id: 'archery',
      match: /^forest-archer-progress-(?:distance|single)-v5$/,
      rank(payload) {
        let best = 0;
        for (const value of Object.values(payload)) {
          const save = json(value);
          if (!save) continue;
          const owned = list(save.ownedBows).length + list(save.ownedArrows).length + list(save.ownedBullets).length;
          const score = num(save.unlocked) * 1e9 + num(save.mainRounds) * 1e6 + num(save.shots)
            + owned * 1e3 + Object.keys(dict(save.best)).length * 10;
          best = Math.max(best, score);
        }
        return best;
      }
    },
    {
      id: 'sacheonseong',
      match: /^ojjuda-sacheonseong-(?:records-)?v1$/,
      rank(payload) {
        const state = json(payload['ojjuda-sacheonseong-v1']);
        const records = json(payload['ojjuda-sacheonseong-records-v1']);
        let cleared = 0;
        for (const times of Object.values(dict(records))) cleared += list(times).length;
        return num(state?.unlocked) * 1e6 + num(state?.stage) * 1e3 + cleared;
      }
    },
    {
      id: 'breakout',
      match: /^ojjuda-breakout-last-stage-v1$/,
      rank(payload) {
        return Math.max(0, Math.floor(num(Number(payload['ojjuda-breakout-last-stage-v1']))));
      }
    },
    {
      id: 'screw',
      match: /^ojjuda-screw-(?:box-stage-v2|flat-stage-v1|box-last-stage-v2|flat-last-stage-v1)(?::|$)/,
      rank(payload) {
        let box = 0, flat = 0;
        for (const [key, value] of Object.entries(payload)) {
          const stage = Math.max(0, Math.floor(num(Number(value))));
          if (/^ojjuda-screw-box-(?:stage|last-stage)-v2(?::|$)/.test(key)) box = Math.max(box, stage);
          else if (/^ojjuda-screw-flat-(?:stage|last-stage)-v1$/.test(key)) flat = Math.max(flat, stage);
        }
        return box * 1e6 + flat;
      }
    },
    {
      id: 'spot',
      match: /^jjuda-spot-six-v1$/,
      rank(payload) {
        const save = json(payload['jjuda-spot-six-v1']);
        if (!save) return 0;
        let found = 0;
        for (const spots of Object.values(dict(save.found))) found += list(spots).length;
        return list(save.completed).length * 1e6 + found * 1e3;
      }
    },
    {
      id: 'mines',
      match: /^ojjuda\.mines\.save\.v1:(?!guest$)/,
      rank(payload) {
        let best = 0;
        for (const value of Object.values(payload)) {
          const save = json(value);
          if (!save) continue;
          const records = list(save.best).filter(time => Number.isFinite(time)).length
            + Object.keys(dict(save.cb)).length;
          best = Math.max(best, records);
        }
        return best;
      }
    },
    {
      id: 'saetbyeol',
      match: /^ojjuda\.saetbyeol\.save\.v1:(?!guest$)/,
      rank(payload) {
        let best = 0;
        for (const value of Object.values(payload)) {
          const save = json(value);
          if (!save) continue;
          const stage = Math.max(num(save.stage), num(save.maxStage));
          const evolutions = Math.min(stage, 4) + Math.max(0, stage - 5);
          const endings = (save.ended === true ? 1 : 0) + (save.lifeEnded === true ? 1 : 0);
          const score = (evolutions + endings) * 1e9 + dictTotal(save.lv) * 1e6 + listTotal(save.mem) * 1e3
            + num(save.foodCollected) + num(save.legacyFoodCredit);
          best = Math.max(best, score);
        }
        return best;
      }
    },
    /* A round in progress is a session, not progress: there is no rank to keep,
       and an empty client never overwrites a save that is there. */
    { id: 'onecard', match: /^ojjuda-onecard-solo-v1$/, rank: () => 0 },
    { id: 'solitaire', match: /^ojjuda-solitaire-(?:v1|deck-v1|table-v1|difficulty-v1):(?!guest$)/, rank: () => 0 },
    { id: 'bang', match: /^ojjuda-bang-practice-v1$/, rank: () => 0 },
    { id: 'tour', match: /^ojjuda-tour-save-v1:(?!guest$)/, rank: () => 0 },
    { id: 'agit', match: /^ojjuda-agit-progress-v1:(?!guest$)|^ojjuda:arcade:menu:1:(?!guest$)/, rank: () => 0 }
  ];

  function gameFor(key) {
    if (typeof key !== 'string') return null;
    for (const game of GAMES) if (game.match.test(key)) return game;
    return null;
  }

  function gameById(id) {
    return GAMES.find(game => game.id === id) || null;
  }

  function differs(left, right) {
    const leftKeys = Object.keys(left), rightKeys = Object.keys(right);
    if (leftKeys.length !== rightKeys.length) return true;
    return leftKeys.some(key => left[key] !== right[key]);
  }

  /* Which side wins for one game. A local save further along is uploaded; a
     server save further along, or one written since this device last looked, is
     taken; otherwise the two agree and nothing moves. */
  function decide(game, local, remote, seenAt) {
    const localKeys = Object.keys(local);
    if (!remote) return localKeys.length ? 'push' : 'idle';
    const payload = dict(remote.payload);
    const remoteKeys = Object.keys(payload);
    if (!localKeys.length) {
      if (!remoteKeys.length) return 'idle';
      // An empty device that has never synced this game is new to it; one that
      // already synced and then cleared its own save keeps it cleared.
      const writtenAt = Date.parse(remote.updated_at) || 0;
      return Number(seenAt) >= writtenAt ? 'push' : 'adopt';
    }
    const localRank = game.rank(local);
    const remoteRank = num(Number(remote.rank));
    if (localRank > remoteRank) return 'push';
    if (localRank < remoteRank) return 'adopt';
    if (!differs(local, payload)) return 'idle';
    const writtenAt = Date.parse(remote.updated_at) || 0;
    return writtenAt > (Number(seenAt) || 0) ? 'adopt' : 'push';
  }

  function createSync(options) {
    const storage = options.storage;
    const send = options.send;
    const now = options.now || (() => Date.now());
    const memoryKeyOf = typeof options.memoryKey === 'function' ? options.memoryKey : () => String(options.memoryKey || '');
    const timers = new Map();
    const lastPush = new Map();
    const snapshots = new Map();
    const dirty = new Set();
    const adopted = new Set();
    let memory = {};
    let ready = false;

    try {
      const memoryKey = memoryKeyOf();
      const raw = memoryKey ? storage.getItem(memoryKey) : null;
      memory = raw ? dict(JSON.parse(raw)) : {};
    } catch { memory = {}; }

    function remember(game, rank, at) {
      memory[game.id] = { rank: num(Number(rank)), at: num(Number(at)) || now() };
      try {
        const memoryKey = memoryKeyOf();
        if (memoryKey) storage.setItem(memoryKey, JSON.stringify(memory));
      } catch {}
    }

    function seenAt(game) {
      return num(Number(memory[game.id]?.at));
    }

    function collect(game) {
      const payload = {};
      let length = 0;
      try { length = storage.length || 0; } catch { return payload; }
      for (let index = 0; index < length; index++) {
        let key = null;
        try { key = storage.key(index); } catch { continue; }
        if (!key || !game.match.test(key)) continue;
        try {
          const value = storage.getItem(key);
          if (typeof value === 'string') payload[key] = value;
        } catch {}
      }
      return payload;
    }

    function adopt(game, remote) {
      const payload = dict(remote.payload);
      const current = collect(game);
      // An account save with no keys is a save that was cleared: a finished
      // round or a reset keeps its cleared state here too. Otherwise only a key
      // this device uploaded before is removed, so a key the account never held
      // is left alone.
      const cleared = !Object.keys(payload).length;
      const uploaded = snapshots.get(game.id) || {};
      for (const [key, value] of Object.entries(payload)) {
        if (typeof value !== 'string' || current[key] === value) continue;
        try { storage.setItem(key, value); } catch {}
      }
      for (const key of Object.keys(current)) {
        if (key in payload || (!cleared && !(key in uploaded))) continue;
        try { storage.removeItem(key); } catch {}
      }
      snapshots.set(game.id, collect(game));
      remember(game, num(Number(remote.rank)), Date.parse(remote.updated_at));
      adopted.add(game.id);
      dirty.delete(game.id);
      clearTimeout(timers.get(game.id));
      timers.delete(game.id);
    }

    async function push(game, flags = {}) {
      const payload = collect(game);
      const rank = game.rank(payload);
      if (!Object.keys(payload).length && rank === 0 && !memory[game.id]) { dirty.delete(game.id); return false; }
      dirty.delete(game.id);
      let result = null;
      try {
        result = await send({ action: 'save', game: game.id, rank, payload, keepalive: flags.keepalive === true });
      } catch {}
      if (!result || result.ok !== true) { dirty.add(game.id); return false; }
      if (result.status === 'stale' && result.progress) { adopt(game, result.progress); return false; }
      snapshots.set(game.id, payload);
      lastPush.set(game.id, now());
      remember(game, rank, Date.parse(result.progress?.updated_at));
      return true;
    }

    function schedule(game) {
      clearTimeout(timers.get(game.id));
      const wait = Math.max(PUSH_DELAY, num(lastPush.get(game.id)) + MIN_PUSH_GAP - now());
      timers.set(game.id, setTimeout(() => {
        timers.delete(game.id);
        void push(game);
      }, wait));
    }

    function mark(game) {
      if (!ready) return;
      dirty.add(game.id);
      schedule(game);
    }

    /* Called for every local write of a key this module owns. */
    function touch(key) {
      const game = gameFor(key);
      if (game) mark(game);
    }

    function flush(flags = {}) {
      if (!ready) return;
      for (const id of [...dirty]) {
        const game = gameById(id);
        if (game) void push(game, flags);
      }
    }

    /* Frames of the same origin have their own storage object, so a write by a
       game inside one arrives as a storage event and, for browsers that keep it
       there, as a changed value seen by this sweep. */
    function sweep() {
      if (!ready) return;
      for (const game of GAMES) {
        const payload = collect(game);
        const before = snapshots.get(game.id);
        if (!before) { snapshots.set(game.id, payload); continue; }
        if (differs(payload, before)) mark(game);
      }
    }

    async function load() {
      let entries = null;
      try { entries = await send({ action: 'list' }); } catch { entries = null; }
      for (const game of GAMES) {
        const local = collect(game);
        const remote = Array.isArray(entries) ? entries.find(entry => entry?.game === game.id) || null : null;
        const decision = Array.isArray(entries) ? decide(game, local, remote, seenAt(game)) : 'hold';
        if (decision === 'adopt') adopt(game, remote);
        else if (decision === 'push') { snapshots.set(game.id, local); dirty.add(game.id); }
        else if (decision !== 'hold') snapshots.set(game.id, local);
      }
      ready = true;
      if (dirty.size) flush();
      return [...adopted];
    }

    return { load, push, flush, sweep, touch, collect, ready: () => ready };
  }

  function install(win) {
    if (win.OjjudaArcadeProgress) return;
    const config = win.OJJUDA_CONFIG || {};
    const base = String(config.supabaseUrl || '').replace(/\/+$/, '');
    const key = String(config.supabaseKey || '');
    if (!base || !key || typeof win.fetch !== 'function') return;
    const project = (() => {
      try { return new URL(base).hostname.split('.')[0]; } catch { return ''; }
    })();
    const sessionKey = project ? 'sb-' + project + '-auth-token' : '';
    const local = win.localStorage;
    // The real storage methods, kept before the write hook below is installed.
    const read = name => local.getItem(name);
    const write = (name, value) => local.setItem(name, value);
    const erase = name => local.removeItem(name);
    const storage = {
      get length() { return local.length; },
      key: index => local.key(index),
      getItem: name => read(name),
      setItem: (name, value) => write(name, value),
      removeItem: name => erase(name)
    };

    function session() {
      try {
        const stored = JSON.parse(read(sessionKey) || 'null');
        const user = stored?.user;
        if (!user?.id || user.is_anonymous === true) return null;
        return { token: String(stored.access_token || ''), expiresAt: Number(stored.expires_at) || 0, id: String(user.id) };
      } catch { return null; }
    }

    let refreshing = null;
    async function refresh(current) {
      if (current.expiresAt * 1000 > Date.now() + 30000) return current;
      if (!refreshing) {
        refreshing = (async () => {
          try {
            const client = await win.OjjudaGetClient?.();
            await client?.auth?.getSession?.();
          } catch {}
        })().finally(() => { refreshing = null; });
      }
      await refreshing;
      return session();
    }

    async function rpc(name, body, flags = {}) {
      let current = session();
      if (!current) return null;
      current = await refresh(current);
      if (!current || !current.token) return null;
      const call = token => win.fetch(base + '/rest/v1/rpc/' + name, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          apikey: key,
          authorization: 'Bearer ' + token,
          'x-client-info': 'ojjuda-arcade-progress/' + REVISION
        },
        body: JSON.stringify(body || {}),
        credentials: 'omit',
        cache: 'no-store',
        keepalive: flags.keepalive === true
      });
      let response = await call(current.token);
      if (response.status === 401 && !flags.retried) {
        current = await refresh({ ...current, expiresAt: 0 });
        if (!current?.token) return null;
        response = await call(current.token);
      }
      if (!response.ok) throw Error('arcade_progress_' + response.status);
      const text = await response.text();
      return text ? JSON.parse(text) : null;
    }

    const sync = createSync({
      storage,
      memoryKey: () => {
        const current = session();
        return current ? MEMORY_PREFIX + current.id : '';
      },
      send: async request => {
        if (request.action === 'list') {
          const rows = await rpc('arcade_progress_list', {}, request);
          return Array.isArray(rows) ? rows : null;
        }
        return rpc('arcade_progress_save', {
          p_game: request.game, p_rank: request.rank, p_payload: request.payload
        }, request);
      }
    });

    const started = (async () => {
      // A member's account save is read before a game opens, not while it runs.
      await sync.load();
    })();

    const prototype = win.Storage && win.Storage.prototype;
    const originalSet = prototype?.setItem, originalErase = prototype?.removeItem;
    if (prototype && originalSet && originalErase) {
      prototype.setItem = function (name, value) {
        const result = originalSet.call(this, name, value);
        try { if (this === local) sync.touch(name); } catch {}
        return result;
      };
      prototype.removeItem = function (name) {
        const result = originalErase.call(this, name);
        try { if (this === local) sync.touch(name); } catch {}
        return result;
      };
    }

    win.addEventListener('storage', event => { if (event.key) sync.touch(event.key); });
    win.addEventListener('pagehide', () => sync.flush({ keepalive: true }));
    win.document?.addEventListener?.('visibilitychange', () => {
      if (win.document.visibilityState === 'hidden') sync.flush({ keepalive: true });
    });
    win.setInterval(() => sync.sweep(), SWEEP_MS);

    win.OjjudaArcadeProgress = Object.freeze({
      revision: REVISION,
      games: GAMES.map(game => game.id),
      // Opening a game waits for this, so it starts from the account's save.
      ready: () => Promise.race([
        started,
        new Promise(resolve => win.setTimeout(() => resolve([]), READY_TIMEOUT))
      ]).catch(() => []),
      sync: () => started,
      flush: flags => sync.flush(flags || {})
    });
  }

  return { REVISION, GAMES, gameFor, gameById, decide, differs, createSync, install };
});
