import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {cardAsset, CARD_DESIGNS, DEFAULT_DECK} from '../cards.js';

test('all four decks provide every rank and share the hidden card back', async () => {
  const designs = Object.keys(CARD_DESIGNS);
  assert.equal(designs.length, 4);
  const back = {up: false};
  for (const design of designs) assert.equal(cardAsset(back, design), cardAsset(back));
  for (const [suit, letter] of Object.entries({hearts:'H', diamonds:'D', spades:'S', clubs:'C'})) {
    for (let rank = 1; rank <= 13; rank++) {
      const card = {suit, rank, up:true};
      const face = ({1:'A', 10:'T', 11:'J', 12:'Q', 13:'K'})[rank] || String(rank);
      const urls = designs.map(design => cardAsset(card, design));
      assert.equal(new Set(urls).size, 4);
      assert.equal(cardAsset(card), cardAsset(card, DEFAULT_DECK));
      for (const url of urls) {
        const source = await readFile(new URL(url), 'utf8');
        assert.ok(source.includes(`face="${face}${letter}"`), url);
      }
    }
  }
});
