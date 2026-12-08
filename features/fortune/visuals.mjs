// 운세 각 항목을 직관적인 그림(SVG 일러스트·성도·나침반·게이지)으로 그려 주는 모듈

// 12별자리 실제 형태 좌표 (0~100 viewBox 기준)
const CONSTELLATIONS = {
  aquarius: { stars: [[18,34],[32,28],[45,38],[58,26],[72,36],[82,50],[64,60],[44,64],[28,74]], lines: [[0,1],[1,2],[2,3],[3,4],[4,5],[4,6],[6,7],[7,8]] },
  pisces:   { stars: [[16,28],[28,42],[40,56],[52,66],[66,54],[78,40],[86,26],[24,24],[74,24]], lines: [[7,0],[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,8]] },
  aries:    { stars: [[20,44],[42,38],[64,46],[78,60]], lines: [[0,1],[1,2],[2,3]] },
  taurus:   { stars: [[20,24],[36,38],[46,48],[56,36],[72,22],[46,64],[64,74]], lines: [[0,1],[1,2],[2,3],[3,4],[2,5],[5,6]] },
  gemini:   { stars: [[28,22],[56,20],[32,42],[58,42],[28,66],[42,76],[58,68],[72,76]], lines: [[0,2],[2,4],[4,5],[1,3],[3,6],[6,7],[2,3]] },
  cancer:   { stars: [[48,22],[48,44],[26,68],[70,66],[48,80]], lines: [[0,1],[1,2],[1,3],[1,4]] },
  leo:      { stars: [[24,38],[34,24],[48,22],[52,36],[40,48],[66,52],[78,64],[58,72],[36,68]], lines: [[0,1],[1,2],[2,3],[3,4],[4,0],[4,5],[5,6],[6,7],[7,8],[8,4]] },
  virgo:    { stars: [[22,30],[38,38],[54,30],[70,22],[44,54],[62,56],[76,72],[32,72]], lines: [[0,1],[1,2],[2,3],[1,4],[4,5],[5,6],[4,7]] },
  libra:    { stars: [[50,22],[26,46],[74,46],[36,74],[64,74]], lines: [[0,1],[0,2],[1,2],[1,3],[2,4]] },
  scorpio:  { stars: [[20,24],[28,36],[22,48],[40,38],[52,46],[62,58],[70,70],[80,66],[82,54]], lines: [[0,3],[1,3],[2,3],[3,4],[4,5],[5,6],[6,7],[7,8]] },
  sagittarius: { stars: [[26,46],[42,30],[58,28],[70,42],[54,56],[36,64],[76,68],[22,68]], lines: [[0,1],[1,2],[2,3],[3,4],[4,0],[4,5],[3,6],[5,7]] },
  capricorn:{ stars: [[20,34],[42,38],[64,32],[80,26],[68,54],[50,70],[30,56]], lines: [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,0]] },
};

const DIRECTION_ANGLES = {
  '북쪽': 0,
  '동북쪽': 45,
  '동쪽': 90,
  '동남쪽': 135,
  '남쪽': 180,
  '서남쪽': 225,
  '서쪽': 270,
  '서북쪽': 315,
};

export function renderOverallGaugeSvg(score) {
  const r = 46;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, Number(score) || 0)) / 100;
  const dash = (c * pct).toFixed(1);
  return `
    <svg class="visual-gauge" viewBox="0 0 120 120" aria-hidden="true">
      <defs>
        <linearGradient id="gaugeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#cbb8f8"/>
          <stop offset="100%" stop-color="#f3d48c"/>
        </linearGradient>
      </defs>
      <circle cx="60" cy="60" r="${r}" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="8"/>
      <circle cx="60" cy="60" r="${r}" fill="none" stroke="url(#gaugeGrad)" stroke-width="8"
        stroke-linecap="round" stroke-dasharray="${dash} ${c.toFixed(1)}" transform="rotate(-90 60 60)"/>
      <text x="60" y="64" text-anchor="middle" fill="#f3d48c" font-size="26" font-weight="800">${score}</text>
      <text x="60" y="81" text-anchor="middle" fill="#b7b0cf" font-size="10" font-weight="600">점</text>
    </svg>
  `;
}

export function renderCompassSvg(directionName) {
  const angle = DIRECTION_ANGLES[directionName] ?? 0;
  return `
    <svg class="visual-compass" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="42" fill="rgba(255,255,255,0.04)" stroke="rgba(243,212,140,0.45)" stroke-width="1.5"/>
      <circle cx="50" cy="50" r="34" fill="none" stroke="rgba(255,255,255,0.12)" stroke-dasharray="2 4"/>
      <text x="50" y="18" text-anchor="middle" fill="#b7b0cf" font-size="8" font-weight="700">북</text>
      <text x="50" y="88" text-anchor="middle" fill="#b7b0cf" font-size="8" font-weight="700">남</text>
      <text x="15" y="53" text-anchor="middle" fill="#b7b0cf" font-size="8" font-weight="700">서</text>
      <text x="85" y="53" text-anchor="middle" fill="#b7b0cf" font-size="8" font-weight="700">동</text>
      <g transform="rotate(${angle} 50 50)">
        <polygon points="50,18 55,50 50,45 45,50" fill="#f3d48c"/>
        <polygon points="50,82 55,50 50,55 45,50" fill="rgba(203,184,248,0.45)"/>
        <circle cx="50" cy="50" r="3.5" fill="#fff"/>
      </g>
    </svg>
  `;
}

export function renderColorOrbSvg(hex) {
  return `
    <svg class="visual-orb" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id="orbGrad" cx="35%" cy="30%" r="65%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.85"/>
          <stop offset="45%" stop-color="${hex}" stop-opacity="0.95"/>
          <stop offset="100%" stop-color="${hex}" stop-opacity="0.25"/>
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="36" fill="${hex}" opacity="0.22"/>
      <circle cx="50" cy="50" r="26" fill="url(#orbGrad)" stroke="rgba(255,255,255,0.45)" stroke-width="1.5"/>
    </svg>
  `;
}

export function renderNumbersSvg(numbers) {
  return `
    <svg class="visual-numbers" viewBox="0 0 120 76" aria-hidden="true">
      <circle cx="38" cy="38" r="24" fill="rgba(203,184,248,0.16)" stroke="rgba(203,184,248,0.6)" stroke-width="1.5"/>
      <text x="38" y="45" text-anchor="middle" fill="#f7f4ff" font-size="18" font-weight="800">${numbers[0]}</text>
      <circle cx="82" cy="38" r="24" fill="rgba(243,212,140,0.16)" stroke="rgba(243,212,140,0.65)" stroke-width="1.5"/>
      <text x="82" y="45" text-anchor="middle" fill="#f3d48c" font-size="18" font-weight="800">${numbers[1]}</text>
    </svg>
  `;
}

export function renderZodiacMedallionSvg(zodiac) {
  const hanja = zodiac.branch.match(/\((.)\)/)?.[1] || '';
  return `
    <svg class="visual-medallion" viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r="52" fill="rgba(243,212,140,0.06)" stroke="rgba(243,212,140,0.45)" stroke-width="1.5"/>
      <circle cx="60" cy="60" r="42" fill="none" stroke="rgba(203,184,248,0.35)" stroke-dasharray="3 4"/>
      <text x="60" y="58" text-anchor="middle" font-size="34">${zodiac.emoji}</text>
      <text x="60" y="88" text-anchor="middle" fill="#f3d48c" font-size="13" font-weight="700">${hanja} · ${zodiac.name}</text>
    </svg>
  `;
}

export function renderConstellationSvg(star) {
  const data = CONSTELLATIONS[star.id] || CONSTELLATIONS.aquarius;
  const lines = data.lines.map(([a, b]) => {
    const [x1, y1] = data.stars[a];
    const [x2, y2] = data.stars[b];
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="rgba(203,184,248,0.65)" stroke-width="1.4"/>`;
  }).join('');
  const stars = data.stars.map(([x, y], i) => {
    const r = i === 0 || i === 2 ? 3 : 2;
    return `<circle cx="${x}" cy="${y}" r="${r + 3}" fill="rgba(243,212,140,0.2)"/><circle cx="${x}" cy="${y}" r="${r}" fill="#f3d48c"/>`;
  }).join('');
  return `
    <svg class="visual-constellation" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="46" fill="rgba(9,12,29,0.55)" stroke="rgba(255,255,255,0.16)" stroke-width="1.2"/>
      ${lines}
      ${stars}
    </svg>
  `;
}
