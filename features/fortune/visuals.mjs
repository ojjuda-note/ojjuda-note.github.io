// 운세 각 항목을 고퀄리티 천체/타로 무드 그래픽(SVG 발광·나침반·보석·모래시계·성도)으로 그려 주는 모듈

const CONSTELLATIONS = {
  aquarius:    { stars: [[18,34],[32,28],[45,38],[58,26],[72,36],[82,50],[64,60],[44,64],[28,74]], lines: [[0,1],[1,2],[2,3],[3,4],[4,5],[4,6],[6,7],[7,8]] },
  pisces:      { stars: [[16,28],[28,42],[40,56],[52,66],[66,54],[78,40],[86,26],[24,24],[74,24]], lines: [[7,0],[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,8]] },
  aries:       { stars: [[20,44],[42,38],[64,46],[78,60]], lines: [[0,1],[1,2],[2,3]] },
  taurus:      { stars: [[20,24],[36,38],[46,48],[56,36],[72,22],[46,64],[64,74]], lines: [[0,1],[1,2],[2,3],[3,4],[2,5],[5,6]] },
  gemini:      { stars: [[28,22],[56,20],[32,42],[58,42],[28,66],[42,76],[58,68],[72,76]], lines: [[0,2],[2,4],[4,5],[1,3],[3,6],[6,7],[2,3]] },
  cancer:      { stars: [[48,22],[48,44],[26,68],[70,66],[48,80]], lines: [[0,1],[1,2],[1,3],[1,4]] },
  leo:         { stars: [[24,38],[34,24],[48,22],[52,36],[40,48],[66,52],[78,64],[58,72],[36,68]], lines: [[0,1],[1,2],[2,3],[3,4],[4,0],[4,5],[5,6],[6,7],[7,8],[8,4]] },
  virgo:       { stars: [[22,30],[38,38],[54,30],[70,22],[44,54],[62,56],[76,72],[32,72]], lines: [[0,1],[1,2],[2,3],[1,4],[4,5],[5,6],[4,7]] },
  libra:       { stars: [[50,22],[26,46],[74,46],[36,74],[64,74]], lines: [[0,1],[0,2],[1,2],[1,3],[2,4]] },
  scorpio:     { stars: [[20,24],[28,36],[22,48],[40,38],[52,46],[62,58],[70,70],[80,66],[82,54]], lines: [[0,3],[1,3],[2,3],[3,4],[4,5],[5,6],[6,7],[7,8]] },
  sagittarius: { stars: [[26,46],[42,30],[58,28],[70,42],[54,56],[36,64],[76,68],[22,68]], lines: [[0,1],[1,2],[2,3],[3,4],[4,0],[4,5],[3,6],[5,7]] },
  capricorn:   { stars: [[20,34],[42,38],[64,32],[80,26],[68,54],[50,70],[30,56]], lines: [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,0]] },
};

const DIRECTION_ANGLES = {
  '북쪽': 0, '동북쪽': 45, '동쪽': 90, '동남쪽': 135,
  '남쪽': 180, '서남쪽': 225, '서쪽': 270, '서북쪽': 315,
};

function starFlare(cx, cy, r = 4, fill = '#f3d48c') {
  return `
    <path d="M${cx},${cy - r} Q${cx},${cy} ${cx + r},${cy} Q${cx},${cy} ${cx},${cy + r} Q${cx},${cy} ${cx - r},${cy} Q${cx},${cy} ${cx},${cy - r}Z" fill="${fill}"/>
  `;
}

export function renderOverallGaugeSvg(score) {
  const num = Math.max(0, Math.min(100, Number(score) || 0));
  const r = 44;
  const c = 2 * Math.PI * r;
  const pct = num / 100;
  const dash = (c * pct).toFixed(1);
  const angleRad = (pct * 360 - 90) * (Math.PI / 180);
  const tipX = (64 + r * Math.cos(angleRad)).toFixed(1);
  const tipY = (64 + r * Math.sin(angleRad)).toFixed(1);

  let ticks = '';
  for (let i = 0; i < 24; i++) {
    const a = (i * 15) * (Math.PI / 180);
    const r1 = i % 6 === 0 ? 54 : 56;
    const r2 = 59;
    ticks += `<line x1="${(64 + r1 * Math.cos(a)).toFixed(1)}" y1="${(64 + r1 * Math.sin(a)).toFixed(1)}" x2="${(64 + r2 * Math.cos(a)).toFixed(1)}" y2="${(64 + r2 * Math.sin(a)).toFixed(1)}" stroke="rgba(243,212,140,${i % 6 === 0 ? 0.55 : 0.2})" stroke-width="${i % 6 === 0 ? 1.4 : 0.9}"/>`;
  }

  return `
    <svg class="visual-gauge" viewBox="0 0 128 128" aria-hidden="true">
      <defs>
        <linearGradient id="gaugeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#cbb8f8"/>
          <stop offset="55%" stop-color="#e8c8b0"/>
          <stop offset="100%" stop-color="#f3d48c"/>
        </linearGradient>
        <radialGradient id="gaugeGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#cbb8f8" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="#cbb8f8" stop-opacity="0"/>
        </radialGradient>
        <filter id="softGlow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.4" result="blur"/>
          <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
      </defs>
      <circle cx="64" cy="64" r="56" fill="url(#gaugeGlow)"/>
      ${ticks}
      <circle cx="64" cy="64" r="36" fill="none" stroke="rgba(255,255,255,0.08)" stroke-dasharray="2 3"/>
      <circle cx="64" cy="64" r="${r}" fill="none" stroke="rgba(255,255,255,0.10)" stroke-width="7"/>
      <circle cx="64" cy="64" r="${r}" fill="none" stroke="url(#gaugeGrad)" stroke-width="7"
        stroke-linecap="round" stroke-dasharray="${dash} ${c.toFixed(1)}" transform="rotate(-90 64 64)" filter="url(#softGlow)"/>
      <circle cx="${tipX}" cy="${tipY}" r="4.5" fill="#fff7dd" filter="url(#softGlow)"/>
      ${starFlare(20, 22, 3.2)}
      ${starFlare(108, 102, 2.8, '#cbb8f8')}
      <text x="64" y="69" text-anchor="middle" fill="#f7e2aa" font-size="27" font-weight="800">${num}</text>
      <text x="64" y="85" text-anchor="middle" fill="#b7b0cf" font-size="10" font-weight="600" letter-spacing="1">SCORE</text>
    </svg>
  `;
}

export function renderCompassSvg(directionName) {
  const angle = DIRECTION_ANGLES[directionName] ?? 0;
  let ticks = '';
  for (let i = 0; i < 16; i++) {
    const a = (i * 22.5) * (Math.PI / 180);
    const r1 = i % 4 === 0 ? 34 : 37;
    const r2 = 41;
    ticks += `<line x1="${(50 + r1 * Math.cos(a)).toFixed(1)}" y1="${(50 + r1 * Math.sin(a)).toFixed(1)}" x2="${(50 + r2 * Math.cos(a)).toFixed(1)}" y2="${(50 + r2 * Math.sin(a)).toFixed(1)}" stroke="rgba(243,212,140,${i % 4 === 0 ? 0.7 : 0.25})" stroke-width="${i % 4 === 0 ? 1.2 : 0.8}"/>`;
  }

  return `
    <svg class="visual-compass" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id="compBg" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="rgba(243,212,140,0.16)"/>
          <stop offset="100%" stop-color="rgba(16,20,44,0.6)"/>
        </radialGradient>
        <filter id="compGlow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="1.8" result="b"/>
          <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
      </defs>
      <circle cx="50" cy="50" r="44" fill="url(#compBg)" stroke="rgba(243,212,140,0.55)" stroke-width="1.3"/>
      <circle cx="50" cy="50" r="33" fill="none" stroke="rgba(203,184,248,0.22)" stroke-dasharray="1.5 3"/>
      ${ticks}
      <!-- 중앙 컴퍼스 로즈 -->
      <polygon points="50,28 53,47 50,50 47,47" fill="rgba(255,255,255,0.14)"/>
      <polygon points="50,72 53,53 50,50 47,53" fill="rgba(255,255,255,0.10)"/>
      <polygon points="28,50 47,47 50,50 47,53" fill="rgba(255,255,255,0.10)"/>
      <polygon points="72,50 53,47 50,50 53,53" fill="rgba(255,255,255,0.14)"/>
      <text x="50" y="21" text-anchor="middle" fill="#e9e2ff" font-size="8" font-weight="700">북</text>
      <text x="50" y="85" text-anchor="middle" fill="#e9e2ff" font-size="8" font-weight="700">남</text>
      <text x="17" y="53" text-anchor="middle" fill="#e9e2ff" font-size="8" font-weight="700">서</text>
      <text x="83" y="53" text-anchor="middle" fill="#e9e2ff" font-size="8" font-weight="700">동</text>
      <g transform="rotate(${angle} 50 50)" filter="url(#compGlow)">
        <polygon points="50,15 55.5,50 50,44 44.5,50" fill="#f3d48c"/>
        <polygon points="50,83 54,50 50,55 46,50" fill="rgba(203,184,248,0.45)"/>
        <circle cx="50" cy="50" r="4" fill="#fff7dd" stroke="#f3d48c" stroke-width="1"/>
      </g>
    </svg>
  `;
}

export function renderColorOrbSvg(hex) {
  return `
    <svg class="visual-orb" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id="gemAura" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="${hex}" stop-opacity="0.55"/>
          <stop offset="100%" stop-color="${hex}" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="gemBody" x1="20%" y1="10%" x2="80%" y2="90%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.9"/>
          <stop offset="35%" stop-color="${hex}"/>
          <stop offset="100%" stop-color="#18122b" stop-opacity="0.75"/>
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r="44" fill="url(#gemAura)"/>
      <!-- 컷팅된 보석 실루엣 -->
      <polygon points="50,14 76,34 68,78 32,78 24,34" fill="url(#gemBody)" stroke="rgba(255,255,255,0.55)" stroke-width="1.3"/>
      <polygon points="50,14 63,36 50,56 37,36" fill="rgba(255,255,255,0.28)"/>
      <polygon points="37,36 50,56 32,78 24,34" fill="rgba(255,255,255,0.12)"/>
      <polygon points="63,36 76,34 68,78 50,56" fill="rgba(0,0,0,0.18)"/>
      ${starFlare(76, 22, 4.5, '#fff')}
      ${starFlare(22, 72, 3, '#f3d48c')}
    </svg>
  `;
}

export function renderNumbersSvg(numbers) {
  return `
    <svg class="visual-numbers" viewBox="0 0 124 78" aria-hidden="true">
      <defs>
        <radialGradient id="sphereA" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.85"/>
          <stop offset="35%" stop-color="#a78bfa" stop-opacity="0.8"/>
          <stop offset="100%" stop-color="#312456" stop-opacity="0.95"/>
        </radialGradient>
        <radialGradient id="sphereB" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stop-color="#fffdf2" stop-opacity="0.9"/>
          <stop offset="35%" stop-color="#f3d48c" stop-opacity="0.85"/>
          <stop offset="100%" stop-color="#5c4318" stop-opacity="0.95"/>
        </radialGradient>
      </defs>
      <circle cx="38" cy="40" r="27" fill="rgba(167,139,250,0.18)"/>
      <circle cx="38" cy="40" r="22" fill="url(#sphereA)" stroke="rgba(203,184,248,0.7)" stroke-width="1.3"/>
      <text x="38" y="47" text-anchor="middle" fill="#ffffff" font-size="18" font-weight="800">${numbers[0]}</text>
      <circle cx="86" cy="40" r="27" fill="rgba(243,212,140,0.18)"/>
      <circle cx="86" cy="40" r="22" fill="url(#sphereB)" stroke="rgba(243,212,140,0.8)" stroke-width="1.3"/>
      <text x="86" y="47" text-anchor="middle" fill="#fffdf2" font-size="18" font-weight="800">${numbers[1]}</text>
      ${starFlare(62, 14, 4, '#f3d48c')}
      ${starFlare(18, 18, 2.6, '#cbb8f8')}
    </svg>
  `;
}

export function renderTimeHourglassSvg() {
  return `
    <svg class="visual-mini" viewBox="0 0 80 80" aria-hidden="true">
      <defs>
        <linearGradient id="hgGold" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#f7e2aa"/>
          <stop offset="100%" stop-color="#c99c4a"/>
        </linearGradient>
      </defs>
      <circle cx="40" cy="40" r="34" fill="rgba(203,184,248,0.08)" stroke="rgba(255,255,255,0.12)" stroke-width="1"/>
      <line x1="25" y1="18" x2="55" y2="18" stroke="url(#hgGold)" stroke-width="2.5" stroke-linecap="round"/>
      <line x1="25" y1="62" x2="55" y2="62" stroke="url(#hgGold)" stroke-width="2.5" stroke-linecap="round"/>
      <path d="M28,19 C28,33 38,37 40,40 C42,37 52,33 52,19 Z" fill="rgba(255,255,255,0.08)" stroke="rgba(243,212,140,0.65)" stroke-width="1.4"/>
      <path d="M28,61 C28,47 38,43 40,40 C42,43 52,47 52,61 Z" fill="rgba(255,255,255,0.08)" stroke="rgba(243,212,140,0.65)" stroke-width="1.4"/>
      <path d="M32,59 L48,59 C46,53 42,50 40,50 C38,50 34,53 32,59 Z" fill="#f3d48c" opacity="0.85"/>
      <line x1="40" y1="40" x2="40" y2="52" stroke="#f3d48c" stroke-width="1.2" stroke-dasharray="1.5 2"/>
      ${starFlare(58, 26, 3.2, '#f3d48c')}
    </svg>
  `;
}

export function renderItemCharmSvg() {
  return `
    <svg class="visual-mini" viewBox="0 0 80 80" aria-hidden="true">
      <circle cx="40" cy="40" r="34" fill="rgba(243,212,140,0.08)" stroke="rgba(243,212,140,0.25)" stroke-width="1"/>
      <circle cx="40" cy="40" r="24" fill="none" stroke="rgba(203,184,248,0.28)" stroke-dasharray="2 3"/>
      <polygon points="40,17 56,40 40,63 24,40" fill="rgba(203,184,248,0.22)" stroke="#f3d48c" stroke-width="1.5"/>
      <polygon points="40,23 50,40 40,57 30,40" fill="rgba(243,212,140,0.24)"/>
      ${starFlare(40, 40, 6.5, '#fff7dd')}
      ${starFlare(21, 23, 3, '#cbb8f8')}
      ${starFlare(59, 57, 3, '#f3d48c')}
    </svg>
  `;
}

export function renderZodiacMedallionSvg(zodiac) {
  const hanja = zodiac.branch.match(/\((.)\)/)?.[1] || '';
  let dots = '';
  for (let i = 0; i < 12; i++) {
    const a = (i * 30 - 90) * (Math.PI / 180);
    dots += `<circle cx="${(60 + 49 * Math.cos(a)).toFixed(1)}" cy="${(60 + 49 * Math.sin(a)).toFixed(1)}" r="${i === 0 ? 2.2 : 1.2}" fill="rgba(243,212,140,${i === 0 ? 0.95 : 0.4})"/>`;
  }
  return `
    <svg class="visual-medallion" viewBox="0 0 120 120" aria-hidden="true">
      <defs>
        <radialGradient id="medGlow" cx="50%" cy="45%" r="55%">
          <stop offset="0%" stop-color="rgba(243,212,140,0.28)"/>
          <stop offset="70%" stop-color="rgba(167,139,250,0.10)"/>
          <stop offset="100%" stop-color="rgba(9,12,29,0.4)"/>
        </radialGradient>
      </defs>
      <circle cx="60" cy="60" r="54" fill="url(#medGlow)" stroke="rgba(243,212,140,0.55)" stroke-width="1.5"/>
      <circle cx="60" cy="60" r="43" fill="none" stroke="rgba(203,184,248,0.35)" stroke-dasharray="2 3"/>
      ${dots}
      <text x="60" y="54" text-anchor="middle" fill="rgba(243,212,140,0.16)" font-size="44" font-weight="900">${hanja}</text>
      <text x="60" y="61" text-anchor="middle" font-size="34">${zodiac.emoji}</text>
      <rect x="28" y="76" width="64" height="19" rx="9.5" fill="rgba(13,17,40,0.85)" stroke="rgba(243,212,140,0.45)" stroke-width="1"/>
      <text x="60" y="89" text-anchor="middle" fill="#f7e2aa" font-size="11" font-weight="700">${hanja} · ${zodiac.name}</text>
    </svg>
  `;
}

export function renderConstellationSvg(star) {
  const data = CONSTELLATIONS[star.id] || CONSTELLATIONS.aquarius;
  const lines = data.lines.map(([a, b]) => {
    const [x1, y1] = data.stars[a];
    const [x2, y2] = data.stars[b];
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="rgba(203,184,248,0.78)" stroke-width="1.5" stroke-linecap="round"/>`;
  }).join('');
  const stars = data.stars.map(([x, y], i) => {
    if (i === 0 || i === 2) {
      return `<circle cx="${x}" cy="${y}" r="5.5" fill="rgba(243,212,140,0.22)"/>${starFlare(x, y, 5, '#fff7dd')}`;
    }
    return `<circle cx="${x}" cy="${y}" r="3.5" fill="rgba(203,184,248,0.22)"/><circle cx="${x}" cy="${y}" r="1.9" fill="#f3d48c"/>`;
  }).join('');
  return `
    <svg class="visual-constellation" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id="skyDisc" cx="45%" cy="40%" r="60%">
          <stop offset="0%" stop-color="#2b265c"/>
          <stop offset="100%" stop-color="#090c1d"/>
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="46" fill="url(#skyDisc)" stroke="rgba(243,212,140,0.45)" stroke-width="1.3"/>
      <circle cx="50" cy="50" r="41" fill="none" stroke="rgba(255,255,255,0.10)" stroke-dasharray="1 3"/>
      <circle cx="26" cy="20" r="0.8" fill="rgba(255,255,255,0.45)"/>
      <circle cx="76" cy="22" r="0.9" fill="rgba(255,255,255,0.4)"/>
      <circle cx="18" cy="68" r="0.8" fill="rgba(255,255,255,0.4)"/>
      <circle cx="78" cy="76" r="0.9" fill="rgba(255,255,255,0.45)"/>
      ${lines}
      ${stars}
    </svg>
  `;
}
