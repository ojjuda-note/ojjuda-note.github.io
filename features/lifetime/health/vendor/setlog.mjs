// setlog · https://github.com/laurinlibossek/setlog/tree/3b9bf3b462385d55cf4c30d9b2a768cafc3795d2/
// MIT. Extracted set validation and training volume utilities. Using external load or repetitions only. · Full license in NOTICES.txt
export const WEIGHT_CATS = new Set(['barbell', 'dumbbell', 'machine', 'weighted_bw', 'assisted_bw']);
export const usesWeight = (cat) => WEIGHT_CATS.has(cat);
export const usesReps = (cat) => usesWeight(cat) || cat === 'reps';
export const usesDistance = (cat) => cat === 'cardio';
export const usesTime = (cat) => cat === 'cardio' || cat === 'duration';
/** Categories where "heavier is better" records make sense */
export const hasLoadRecords = (cat) => usesWeight(cat) && cat !== 'assisted_bw';
/** The fields a set of this category is logged with: w(eight), r(eps), d(istance), t(ime). */
export function loggedFields(cat) {
  if (usesWeight(cat)) return ['w', 'r'];
  if (cat === 'reps') return ['r'];
  if (cat === 'cardio') return ['d', 't'];
  return ['t'];
}

// Settings that change the math. The store keeps these in sync (syncCalc in store.js).
export const calcOpts = {
  formula: 'epley',
  dumbbellTwice: false, // volume counts both dumbbells
  bwWeighted: false, // weighted bodyweight volume = reps × (body weight + added weight)
  bwAssisted: false, // assisted bodyweight volume = reps × (body weight − assistance)
  bodyweightAt: () => null, // (timestamp) -> kg or null
};
export function configureCalc(o) { Object.assign(calcOpts, o); }

export const isWorking = (s) => s.type !== 'warmup';

/** Is a canonical set (numbers) complete enough to be saved? */
export function setIsValid(s, cat) {
  if (usesWeight(cat)) return s.r > 0 && s.w !== null && s.w !== undefined && s.w >= 0;
  if (cat === 'reps') return s.r > 0;
  if (cat === 'cardio') return (s.d > 0) || (s.t > 0);
  if (cat === 'duration') return s.t > 0;
  return false;
}

/** Does this category count towards volume (with the current settings)? */
export const countsVolume = (cat) => hasLoadRecords(cat) || (cat === 'assisted_bw' && calcOpts.bwAssisted);

/** The weight one rep of a set moves, for volume. `at` = when it was done (for body weight). */
export function volumeLoad(s, cat, at) {
  const w = s.w || 0;
  if (cat === 'dumbbell') return calcOpts.dumbbellTwice ? w * 2 : w;
  if (cat === 'weighted_bw') return w + ((calcOpts.bwWeighted && calcOpts.bodyweightAt(at)) || 0);
  if (cat === 'assisted_bw') {
    const bw = calcOpts.bwAssisted ? calcOpts.bodyweightAt(at) : null;
    return bw ? Math.max(0, bw - w) : 0;
  }
  return hasLoadRecords(cat) ? w : 0;
}

export function setVolume(s, cat, at) {
  if (!countsVolume(cat)) return 0;
  return volumeLoad(s, cat, at) * (s.r || 0);
}
