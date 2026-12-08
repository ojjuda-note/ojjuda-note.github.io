// Local vector fallback keeps a playable card visible when an image request fails.
const SUITS={spades:'♠',hearts:'♥',clubs:'♣',diamonds:'♦'};
const CENTERS = {
  hearts: { path: 'M0 84C-18 68-90 19-90-28c0-26 18-44 42-44 22 0 38 12 48 30 10-18 26-30 48-30 24 0 42 18 42 44C90 19 18 68 0 84Z', ink: '#99394b', size: 88, wide: 73, baseline: 26, wideBaseline: 20 },
  diamonds: { path: 'M0-90 94 0 0 90-94 0Z', ink: '#99394b', size: 87, wide: 72, baseline: 29, wideBaseline: 25 },
  clubs: { path: 'M0-92C-25-92-44-73-44-50Q-44-38-36-26Q-45-30-54-30C-77-30-93-12-93 10C-93 35-75 53-52 53Q-28 53-11 40Q-14 63-29 80H29Q14 63 11 40Q28 53 52 53C75 53 93 35 93 10C93-12 77-30 54-30Q45-30 36-26Q44-38 44-50C44-73 25-92 0-92Z', ink: '#29383e', size: 79, wide: 68, baseline: 18, wideBaseline: 28 },
  spades: { path: 'M0-91C-18-64-90-22-90 15c0 23 17 40 40 40 18 0 32-6 42-13-2 14-8 25-20 38h56C16 72 10 58 8 42c10 7 24 13 42 23 23 0 40-17 40-40C90-22 18-64 0-91Z', ink: '#29383e', size: 82, wide: 70, baseline: 18, wideBaseline: 17 },
};
const BACK='<g transform="translate(57.882353 105.882353) scale(.242647059)"><path fill="#245A48" d="M100 0H354Q369 0 381 12L499 130Q512 143 512 165V428Q512 512 428 512H84Q0 512 0 428V100Q0 0 100 0Z"/><path fill="#FFF" d="M346 37Q346 22 358 31L476 149Q485 161 470 161H395Q346 161 346 112Z"/><path d="M108 290Q256 420 404 290" fill="none" stroke="#FFF" stroke-width="60" stroke-linecap="round"/></g>';
export function cardFallback(card){
  const back=!card?.up&&!card?.rank,suit=SUITS[card?.suit]||'',rank=Number(card?.rank),label={1:'A',11:'J',12:'Q',13:'K'}[rank]||String(rank),color=['hearts','diamonds'].includes(card?.suit)?'#b23745':'#111';
  const corner=`<text x="14" y="37" font-size="34">${label}</text><text x="17" y="62" font-size="25">${suit}</text>`;
  let center = '';
  if (!back && CENTERS[card.suit]) {
    const {path, ink, size, wide, baseline, wideBaseline} = CENTERS[card.suit];
    const fontSize = rank === 10 ? wide : size;
    const y = rank === 10 ? wideBaseline : baseline;
    center = `<g transform="translate(120 168)"><path d="${path}" fill="${ink}"/><text y="${y}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="700" fill="#fff8e8">${label}</text></g>`;
  }
  return `<svg class="card-fallback" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 336" aria-hidden="true" focusable="false"><rect x=".5" y=".5" width="239" height="335" rx="12" fill="#fff" stroke="#c8cec8"/>${back?BACK:`<g fill="${color}" color="${color}" font-family="Georgia,Times New Roman,serif">${corner}<g transform="rotate(180 120 168)">${corner}</g>${center}</g>`}</svg>`;
}
