// peri · https://github.com/IraSoro/peri/tree/6e2bde5a730bbba89b8f45cd681fccd47cd12e6e/
// MIT. Converted getAverageLengthOfCycle to JS for supplied complete intervals and one open cycle. · Full license in NOTICES.txt
export function getAverageLengthOfCycle(cycles, maxDisplayedCycles) {
  const displayedCycles = cycles.slice(0, maxDisplayedCycles);
  const length = displayedCycles.length;

  if (length <= 1) {
    // NOTE: If there is only one cycle in history (the current one), then its length is at least 28 or more
    return length === 0 ? 0 : displayedCycles[0].cycleLength;
  }

  const sum = displayedCycles.reduce((prev, current) => prev + current.cycleLength, 0);

  //NOTE: We subtract 1 because the length of the current cycle is 0 (i.e. cycles[0].cycleLength = 0) and we don't need to take it into account in the calculation.
  return Math.round(sum / (length - 1));
}
