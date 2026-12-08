// Local vector fallback keeps a playable card visible when an image request fails.
const SUITS={spades:'♠',hearts:'♥',clubs:'♣',diamonds:'♦'};
const CENTERS = {
  hearts: { path: 'M0 84C-18 68-90 19-90-28c0-26 18-44 42-44 22 0 38 12 48 30 10-18 26-30 48-30 24 0 42 18 42 44C90 19 18 68 0 84Z', ink: '#D45286', size: 88, wide: 73, baseline: 26, wideBaseline: 20 },
  diamonds: { path: 'M0-90 94 0 0 90-94 0Z', ink: '#D45286', size: 87, wide: 72, baseline: 29, wideBaseline: 25 },
  clubs: { path: 'M0-92C-25-92-44-73-44-50Q-44-38-36-26Q-45-30-54-30C-77-30-93-12-93 10C-93 35-75 53-52 53Q-28 53-11 40Q-14 63-29 80H29Q14 63 11 40Q28 53 52 53C75 53 93 35 93 10C93-12 77-30 54-30Q45-30 36-26Q44-38 44-50C44-73 25-92 0-92Z', ink: '#80A534', size: 79, wide: 68, baseline: 18, wideBaseline: 28 },
  spades: { path: 'M0-91C-18-64-90-22-90 15c0 23 17 40 40 40 18 0 32-6 42-13Q-12 64-28 80H28Q12 64 8 42c10 7 24 13 42 13 23 0 40-17 40-40C90-22 18-64 0-91Z', ink: '#80A534', size: 82, wide: 70, baseline: 18, wideBaseline: 17 },
};
const PIPS = {
  1: [[0, 0]],
  2: [[0, -95], [0, 95]],
  3: [[0, -95], [0, 0], [0, 95]],
  4: [[-52, -95], [52, -95], [-52, 95], [52, 95]],
  5: [[-52, -95], [52, -95], [0, 0], [-52, 95], [52, 95]],
  6: [[-52, -95], [52, -95], [-52, 0], [52, 0], [-52, 95], [52, 95]],
  7: [[-52, -95], [52, -95], [0, -48], [-52, 0], [52, 0], [-52, 95], [52, 95]],
  8: [[-52, -95], [52, -95], [0, -48], [-52, 0], [52, 0], [0, 48], [-52, 95], [52, 95]],
  9: [[-52, -105], [52, -105], [-52, -35], [52, -35], [0, 0], [-52, 35], [52, 35], [-52, 105], [52, 105]],
  10: [[-52, -105], [52, -105], [0, -70], [-52, -35], [52, -35], [-52, 35], [52, 35], [0, 70], [-52, 105], [52, 105]],
};
const BACK='<g transform="translate(57.882353 105.882353) scale(.242647059)"><path fill="#245A48" d="M100 0H354Q369 0 381 12L499 130Q512 143 512 165V428Q512 512 428 512H84Q0 512 0 428V100Q0 0 100 0Z"/><path fill="#FFF" d="M346 37Q346 22 358 31L476 149Q485 161 470 161H395Q346 161 346 112Z"/><path d="M108 290Q256 420 404 290" fill="none" stroke="#FFF" stroke-width="60" stroke-linecap="round"/></g>';
export function cardFallback(card, design = 'pastel') {
  const frame = '<rect x=".5" y=".5" width="239" height="335" rx="12" fill="#fff" stroke="#c8cec8"/>';
  const svg = '<svg class="card-fallback" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 336" aria-hidden="true" focusable="false">';
  if (!CENTERS[card?.suit] || !card.rank) return svg + frame + BACK + '</svg>';

  const rank = Number(card.rank);
  const label = {1:'A', 11:'J', 12:'Q', 13:'K'}[rank] || String(rank);
  const suit = SUITS[card.suit];
  const red = card.suit === 'hearts' || card.suit === 'diamonds';
  const color = red ? '#b23745' : '#111';
  const corner = `<text x="14" y="37" font-size="34">${label}</text><text x="17" y="62" font-size="25">${suit}</text>`;
  const {path, ink, size, wide, baseline, wideBaseline} = CENTERS[card.suit];
  const prominent = design === 'centered' || design === 'pattern';
  const markColor = prominent ? (red ? '#99394b' : '#29383e') : ink;
  const mark = `<g opacity="${prominent ? 1 : .35}" transform="translate(120 168)"><path d="${path}" fill="${markColor}"/><text y="${rank === 10 ? wideBaseline : baseline}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="${rank === 10 ? wide : size}" font-weight="700" fill="#fff8e8">${label}</text></g>`;

  let positions = PIPS[rank] || [];
  if (design === 'pattern' && rank > 10) positions = PIPS[4];
  if (design === 'pattern' && rank === 1) positions = [[0, -104]];
  const pips = positions.map(([x, y]) =>
    `<text transform="translate(${120+x} ${168+y})${y>0?' rotate(180)':''}" text-anchor="middle" dominant-baseline="central" font-size="68">${suit}</text>`
  ).join('');
  const original = rank > 10
    ? `<rect x="46" y="69" width="148" height="198" rx="8" fill="none" stroke="currentColor"/><text x="120" y="166" text-anchor="middle" font-size="94">${label}</text><text x="120" y="231" text-anchor="middle" font-size="66">${suit}</text>`
    : pips;
  const faces = {
    classic: original,
    centered: mark,
    pastel: mark + original,
    pattern: `<g opacity=".35" fill="${ink}">${pips}</g>` + mark
  };
  return svg + frame + `<g fill="${color}" color="${color}" font-family="Georgia,Times New Roman,serif">${faces[design] || faces.pastel}${corner}<g transform="rotate(180 120 168)">${corner}</g></g></svg>`;
}
