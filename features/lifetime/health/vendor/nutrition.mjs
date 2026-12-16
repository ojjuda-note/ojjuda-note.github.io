// calorie-tracker · https://github.com/CodeJetNet/calorie-tracker/tree/eb180edc2820bd85017b8a7e6e56b6ccb09509cd/
// MIT. JS extraction of scale, sum and round3. No targets or network lookups. · Full license in NOTICES.txt
export const round3 = (x) => Math.round(x * 1000) / 1000;

export function scale(per100, grams) {
  const out = {};
  for (const [k, v] of Object.entries(per100)) out[k] = round3((v * grams) / 100);
  return out;
}

export function sum(items) {
  const out = {};
  for (const n of items) for (const [k, v] of Object.entries(n)) out[k] = round3((out[k] ?? 0) + v);
  return out;
}
