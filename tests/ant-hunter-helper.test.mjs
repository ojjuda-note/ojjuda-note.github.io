/*
 * 개미 사냥 조수 움직임 — 조수가 제자리에 서서 허공을 때리지 않고, 마당을 걸어
 * 사냥감을 쫓아가 사거리 안에서 도구를 휘두르는지 확인한다.
 *  - 이동은 부드럽다(한 프레임에 순간이동하지 않는다).
 *  - 사냥감이 있으면 그쪽으로 걸어가 가까운 거리에서 친다(맵 반대편을 때리지 않는다).
 *  - 사냥감이 없으면 마당 안을 서성이고, 공격은 하지 않는다.
 *  - 공격력·공격 간격·사거리는 balance.mjs의 값을 그대로 쓴다(밸런스 유지).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, update, spawnAnt } from '../games/ant-hunter/src/world.mjs';
import { attackOf, HELPER } from '../games/ant-hunter/src/balance.mjs';

const DT = 1 / 60;
const SPEED = 168; /* world.mjs HELPER_AI.speed */

function quietWorld(seed = 5) {
  const profile = {
    season: 'ants', huntLevel: 5, weaponTier: 2,
    tracks: { power: 0, speed: 0, range: 0 },
    helpers: [{ tier: 1, power: 0, speed: 0, range: 0 }], killsSeason: 0,
  };
  const world = createWorld({ profile, arena: { width: 390, height: 780 }, seed });
  /* 새 사냥감이 끼어들지 않게 스폰을 멈춰 둔다. */
  world.spawnAcc = -1e6;
  world.swarmIn = 1e9;
  world.ants.length = 0;
  return world;
}

function run(world, seconds) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i += 1) update(world, DT, { aim: null, active: false });
}

test('조수는 순간이동하지 않고 사냥감 쪽으로 걸어간다', () => {
  const world = quietWorld(11);
  const helper = world.helpers[0];
  const ant = spawnAnt(world, 0, { x: 54, y: 250 });
  ant.speed = 0;
  ant.pause = 1e6;
  const start = Math.hypot(helper.x - ant.x, helper.y - ant.y);
  assert.ok(start > 300, '테스트는 먼 사냥감에서 시작한다');

  let maxStep = 0, previous = { x: helper.x, y: helper.y };
  for (let i = 0; i < Math.round(4 / DT); i += 1) {
    update(world, DT, { aim: null, active: false });
    maxStep = Math.max(maxStep, Math.hypot(helper.x - previous.x, helper.y - previous.y));
    previous = { x: helper.x, y: helper.y };
  }
  const left = Math.hypot(helper.x - ant.x, helper.y - ant.y);
  assert.ok(maxStep <= SPEED * DT * 1.35, `한 프레임 이동 ${maxStep.toFixed(2)}px는 걷는 속도보다 크다`);
  assert.ok(left < 80, `4초 뒤 사냥감과 ${left.toFixed(0)}px — 걸어가 붙어야 한다`);
  assert.ok(left < start - 250, '조수가 사냥감 쪽으로 이동해야 한다');
});

test('사거리 안에 들어오면 그 자리에서 도구를 휘두른다', () => {
  const world = quietWorld(23);
  const helper = world.helpers[0];
  const ant = spawnAnt(world, 0, { x: helper.x + 26, y: helper.y - 20 });
  ant.speed = 0;
  ant.pause = 1e6;

  let swings = 0, lastSwingAt = null, closestAim = 0;
  for (let i = 0; i < Math.round(4 / DT); i += 1) {
    const before = helper.swings;
    update(world, DT, { aim: null, active: false });
    if (helper.swings > before) {
      swings += helper.swings - before;
      lastSwingAt = lastSwingAt ?? world.time;
      /* 도구는 조수 옆에서 내려와야 한다(맵 반대편 허공이 아니라). */
      closestAim = Math.max(closestAim, Math.hypot(helper.x - helper.aim.x, helper.y - helper.aim.y));
    }
  }
  assert.ok(swings > 0, '도구를 휘둘러야 한다');
  assert.ok(closestAim <= 74, `도구가 조수에서 ${closestAim.toFixed(0)}px 떨어진 곳에 내려왔다`);
  assert.ok(world.helperDamage > 0, '조수 공격이 피해를 줘야 한다');
});

test('공격 간격과 공격력은 기존 조수 밸런스를 그대로 쓴다', () => {
  const world = quietWorld(31);
  const helper = world.helpers[0];
  const expected = attackOf(1, { powerLev: 0, speedLev: 0, rangeLev: 0, huntLevel: 5, cdFactor: HELPER.cdFactor[0] });
  assert.equal(helper.attack.damage, expected.damage);
  assert.equal(helper.attack.radius, expected.radius);
  assert.equal(helper.attack.cd, expected.cd);
  assert.equal(helper.attack.mode, expected.mode);

  const ant = spawnAnt(world, 0, { x: helper.x + 20, y: helper.y - 16 });
  ant.hp = 1e6;
  ant.speed = 0;
  ant.pause = 1e6;
  const times = [];
  for (let i = 0; i < Math.round(8 / DT); i += 1) {
    const before = helper.swings;
    update(world, DT, { aim: null, active: false });
    if (helper.swings > before) times.push(i * DT);
  }
  assert.ok(times.length >= 3, '긴 사냥감 앞에서는 계속 휘둘러야 한다');
  for (let i = 1; i < times.length; i += 1) {
    const gap = times[i] - times[i - 1];
    assert.ok(gap >= expected.cd * 0.85, `휘두르는 간격 ${gap.toFixed(2)}s가 공격 간격 ${expected.cd.toFixed(2)}s보다 짧다`);
  }
});

test('사냥감이 없으면 마당을 서성이고 공격하지 않는다', () => {
  const world = quietWorld(47);
  const helper = world.helpers[0];
  const start = { x: helper.x, y: helper.y };
  let moved = 0;
  for (let i = 0; i < Math.round(6 / DT); i += 1) {
    update(world, DT, { aim: null, active: false });
    assert.ok(helper.x >= 15 && helper.x <= world.arena.width - 15, '조수는 마당 안에 머문다');
    assert.ok(helper.y >= 29 && helper.y <= world.arena.height - 15, '조수는 마당 안에 머문다');
  }
  moved = Math.hypot(helper.x - start.x, helper.y - start.y);
  assert.ok(moved > 40, `빈 마당에서도 서성여야 한다(움직임 ${moved.toFixed(0)}px)`);
  assert.equal(helper.swings, 0, '사냥감이 없으면 휘두르지 않는다');
  assert.equal(world.helperDamage, 0);
});

test('예전 방식으로 합류한 조수(이동 값 없음)도 NaN 없이 걷는다', () => {
  const world = quietWorld(61);
  world.helpers.push({
    kind: 'helper', index: 1, x: 300, y: 600,
    attack: world.helpers[0].attack, next: 0.6, aim: null, retarget: 0,
  });
  const added = world.helpers[1];
  const ant = spawnAnt(world, 0, { x: 300, y: 420 });
  ant.speed = 0;
  ant.pause = 1e6;
  run(world, 2);
  assert.ok(Number.isFinite(added.x) && Number.isFinite(added.y), '좌표가 NaN이 되면 안 된다');
  assert.ok(Number.isFinite(added.walk) && Number.isFinite(added.speedNow), '걸음 값도 채워져야 한다');
  assert.ok(Math.hypot(added.x - ant.x, added.y - ant.y) < 250, '새 조수도 사냥감 쪽으로 움직여야 한다');
});

test('조수 두 명은 서로 겹치지 않고 각자 사냥감을 찾는다', () => {
  const profile = {
    season: 'ants', huntLevel: 8, weaponTier: 3,
    tracks: { power: 0, speed: 0, range: 0 },
    helpers: [{ tier: 1, power: 0, speed: 0, range: 0 }, { tier: 1, power: 0, speed: 0, range: 0 }], killsSeason: 0,
  };
  const world = createWorld({ profile, arena: { width: 390, height: 780 }, seed: 53 });
  world.spawnAcc = -1e6;
  world.swarmIn = 1e9;
  world.ants.length = 0;
  for (let i = 0; i < 6; i += 1) spawnAnt(world, 0, { x: 60 + i * 55, y: 300 + (i % 2) * 90 });
  for (const ant of world.ants) { ant.speed = 0; ant.pause = 1e6; }
  run(world, 6);
  const [a, b] = world.helpers;
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 18, '두 조수가 한 자리에 겹쳐 있으면 안 된다');
  assert.ok(a.swings + b.swings > 0, '둘 다 사냥감을 친다');
  for (const helper of world.helpers) {
    assert.ok(helper.target, '조수마다 목표가 있어야 한다');
  }
});
