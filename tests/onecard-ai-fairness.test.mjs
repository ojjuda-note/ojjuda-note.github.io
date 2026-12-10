import test from 'node:test';
import assert from 'node:assert/strict';
import { SUITS, makeDeck, cardInfo, createGame, applyAction, legalCards, projectState, chooseBotAction, removePlayer } from '../games/onecard/engine.mjs';

const players = count => Array.from({ length: count }, (_, index) => ({ id: `p${index}`, bot: index > 0 }));
function randomFrom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}
function table(hands, options = {}) {
  const state = createGame({ players: players(hands.length), seed: 57 });
  const top = options.top || 'S-4';
  const used = new Set([...hands.flat(), top]);
  assert.equal(used.size, hands.flat().length + 1, 'fixture has distinct cards');
  state.players.forEach((player, index) => { player.hand = [...hands[index]]; player.calledOne = false; });
  state.deck = makeDeck().filter(id => !used.has(id));
  state.discard = [top];
  state.currentSuit = cardInfo(top).suit;
  state.lastEvents = [];
  return Object.assign(state, options);
}
function redistributeHidden(state) {
  const next = structuredClone(state);
  const hidden = [...next.deck, ...next.players.slice(1).flatMap(player => player.hand)].reverse();
  let offset = 0;
  for (const player of next.players.slice(1)) {
    player.hand = hidden.slice(offset, offset + player.hand.length);
    offset += player.hand.length;
    player.bot = !player.bot;
    player.name = '이름이 바뀌어도 같은 선택';
  }
  next.deck = hidden.slice(offset);
  next.rngState ^= 0x5a5a5a5a;
  return next;
}
function protectedView(state, playerId) {
  const view = projectState(state, playerId);
  const deny = name => ({ get() { assert.fail(`bot accessed private ${name}`); } });
  for (const player of view.players) if (player.id !== playerId) {
    Object.defineProperty(player, 'hand', deny(`${player.id} hand`));
  }
  Object.defineProperty(view, 'deck', deny('deck order'));
  Object.defineProperty(view, 'rngState', deny('shuffle seed'));
  return view;
}

test('same public view and randomness produce the same move across 240 hidden-card rearrangements', () => {
  for (const count of [2, 3, 4, 5]) for (let seed = 1; seed <= 60; seed++) {
    let state = createGame({ players: players(count), seed, handSize: (seed - 1) % 10 + 1 });
    state.direction = seed % 2 ? 1 : -1;
    if (count > 2 && seed % 5 === 0) state = removePlayer(state, 'p2');
    const changed = redistributeHidden(state);
    const before = JSON.stringify(state);
    const choose = input => chooseBotAction(input, 'p0', { random: randomFrom(seed * 101 + count) });
    const expected = choose(projectState(state, 'p0'));
    assert.deepEqual(choose(state), expected, `legacy full-state caller, ${count} seats / seed ${seed}`);
    assert.deepEqual(choose(changed), expected, `private cards, ${count} seats / seed ${seed}`);
    assert.deepEqual(choose(projectState(changed, 'p0')), expected, `projected cards, ${count} seats / seed ${seed}`);
    assert.equal(JSON.stringify(state), before, 'thinking cannot alter the shuffle or any hand');
  }
});

test('AI selection never reads opponents hands, future cards or the shuffle seed', () => {
  const scenarios = [
    table([['S-3', 'S-A', 'S-K', 'H-8'], ['C-9'], ['D-4', 'D-5']]),
    table([['S-7', 'X-B', 'H-8'], ['C-9'], ['D-4', 'D-5']], { direction: -1 }),
    table([['H-2', 'X-B', 'X-R', 'D-3'], ['C-9'], ['D-4', 'D-5']], { top: 'S-A', pendingDraw: 5 }),
  ];
  for (const state of scenarios) for (let seed = 1; seed <= 100; seed++) {
    const view = protectedView(state, 'p0');
    const action = chooseBotAction(view, 'p0', { random: randomFrom(seed * 313) });
    assert.ok(legalCards(state, 'p0').includes(action.cardId));
    assert.doesNotThrow(() => applyAction(state, 'p0', action));
  }
});

test('casual AI sometimes chooses an ordinary legal card instead of always attacking a player with one card', () => {
  const state = table([['S-3', 'S-A', 'S-K', 'H-8'], ['C-9'], ['D-4', 'D-5']]);
  const view = projectState(state, 'p0');
  const random = randomFrom(20312), counts = new Map();
  for (let trial = 0; trial < 600; trial++) {
    const action = chooseBotAction(view, 'p0', { random });
    assert.equal(action.type, 'play', 'a softer AI still follows normal turn rules');
    assert.ok(view.legalCardIds.includes(action.cardId));
    counts.set(action.cardId, (counts.get(action.cardId) || 0) + 1);
  }
  assert.deepEqual([...counts.keys()].sort(), ['S-3', 'S-A', 'S-K']);
  assert.ok(counts.get('S-3') > 60, 'ordinary cards remain a meaningful choice under pressure');
  assert.ok(counts.get('S-A') < 510, 'attacks are not nearly automatic');
});

test('the default bot call also uses randomness without a special local-game option', t => {
  const view = projectState(table([['S-3', 'S-A', 'S-K'], ['C-9'], ['D-4', 'D-5']]), 'p0');
  const random = randomFrom(90210);
  if (globalThis.crypto?.getRandomValues) {
    t.mock.method(globalThis.crypto, 'getRandomValues', values => {
      values[0] = Math.floor(random() * 4294967296);
      return values;
    });
  } else {
    t.mock.method(Math, 'random', random);
  }
  const choices = new Set(Array.from({ length: 100 }, () => chooseBotAction(view, 'p0').cardId));
  assert.ok(choices.size > 1, 'omitting options must not restore the old always-first choice');
});

test('randomized choices respect stronger-attack defense, wild colors, declarations and immediate wins', () => {
  const defense = table([['H-2', 'H-A', 'X-R', 'D-3'], ['C-9'], ['D-4', 'D-5']], { top: 'X-B', currentSuit: 'H', pendingDraw: 10 });
  const blocked = table([['H-2', 'H-A', 'D-3'], ['C-9'], ['D-4', 'D-5']], { top: 'X-B', currentSuit: 'H', pendingDraw: 5 });
  const declaration = table([['S-3', 'S-K'], ['C-9'], ['D-4', 'D-5']]);
  const ending = table([['S-7'], ['C-9'], ['D-4', 'D-5']]);
  for (let seed = 1; seed <= 100; seed++) {
    const choose = state => chooseBotAction(projectState(state, 'p0'), 'p0', { random: randomFrom(seed * 919) });
    const counter = choose(defense);
    assert.equal(counter.cardId, 'X-R');
    assert.ok(SUITS.includes(counter.suit));
    assert.equal(applyAction(defense, 'p0', counter).pendingDraw, 17);
    assert.deepEqual(choose(blocked), { type: 'draw' });
    const declared = applyAction(declaration, 'p0', choose(declaration));
    assert.equal(declared.players[0].calledOne, true);
    assert.equal(declared.pendingOneId, null);
    const finished = applyAction(ending, 'p0', choose(ending));
    assert.equal(finished.status, 'finished');
    assert.equal(finished.winnerId, 'p0');
  }
});
