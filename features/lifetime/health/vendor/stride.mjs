// stride · https://github.com/avlisodraude/stride/tree/d92a6f9aca0042bc4c61697b7e4fa975c827bdfe/
// MIT. Adapted timeAt, buildSplits and formatPace to JS. Omitted heart rate and elevation, added split seconds. · Full license in NOTICES.txt
function timeAt(x, cumDist, cumTime, edge = 'split') {
  const n = cumDist.length;
  // Splits retain the activity's initial/final stationary time. Best efforts
  // start at departure and end at arrival, excluding pauses outside the effort.
  if (edge === 'split') {
    if (x <= cumDist[0]) return cumTime[0];
    if (x >= cumDist[n - 1]) return cumTime[n - 1];
  }

  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cumDist[mid] < x || (edge === 'departure' && cumDist[mid] === x)) lo = mid + 1;
    else hi = mid;
  }
  if (lo === 0) return cumTime[0];
  if (lo === n) return cumTime[n - 1];
  const segLen = cumDist[lo] - cumDist[lo - 1];
  const f = segLen > 0 ? (x - cumDist[lo - 1]) / segLen : 0;
  return cumTime[lo - 1] + f * (cumTime[lo] - cumTime[lo - 1]);
}

export function buildSplits(cumDist, cumTime, splitDistanceM = 1000) {
  const total = cumDist[cumDist.length - 1];
  const splits = [];
  const roundedTotal = Math.round(total);
  // Rounded cumulative boundaries preserve total distance even for mile splits.
  let numSplits = Math.ceil(total / splitDistanceM);
  if (numSplits > 0 && Math.round((numSplits - 1) * splitDistanceM) >= roundedTotal) numSplits--;
  if (roundedTotal === 0) numSplits = 0;
  if (numSplits > 100_000)
    throw new Error('Too many splits: increase splitDistanceM (maximum 100000 splits).');
  for (let k = 0; k < numSplits; k++) {
    const start = k * splitDistanceM;
    // Fold any sub-metre tail into the last represented split, retaining its
    // time and sensor/elevation attribution. All emitted distances are > 0.
    const end = k === numSplits - 1 ? total : start + splitDistanceM;
    const t0 = timeAt(start, cumDist, cumTime);
    const t1 = timeAt(end, cumDist, cumTime);
    splits.push({
      km: k + 1,
      index: k + 1,
      targetDistanceM: splitDistanceM,
      isPartial: Math.round(end) < Math.round(start + splitDistanceM),
      distanceM: Math.round(end) - Math.round(start),
      paceSecPerKm: Math.round((t1 - t0) / ((end - start) / 1000)),
      seconds: t1 - t0,
    });
  }

  return splits;
}

export function formatPace(secPerKm, units = 'metric') {
  const adjusted = units === 'imperial' ? secPerKm * 1.60934 : secPerKm;
  // Round to whole seconds first, then split, so 479.6s → 8:00 (not 7:60).
  const totalSec = Math.round(adjusted);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  const unit = units === 'imperial' ? '/mi' : '/km';
  return `${min}:${sec.toString().padStart(2, '0')}${unit}`;
}
