// DeltaSleep · https://github.com/ntufar/DeltaSleep/tree/4b92c3f46328fd36a1eadb0064e83ecaa8360954/
// MIT. Kotlin port to JS, input is local clock minutes instead of epoch time. · Full license in NOTICES.txt
const DAY_BOUNDARY_HOUR = 18;
const REGULARITY_WINDOW_MIN = 30;
export function minutesSinceDayBoundary(localMinutes) {
  const mins = localMinutes - DAY_BOUNDARY_HOUR * 60;
  return ((mins % 1440) + 1440) % 1440;
}
export function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a,b)=>a-b);
  const mid = Math.floor(sorted.length/2);
  return sorted.length%2 ? sorted[mid] : (sorted[mid-1]+sorted[mid])/2;
}
export function regularityScore(bedtimeMinutes) {
  if (!bedtimeMinutes.length) return null;
  const medianBed = Math.floor(median(bedtimeMinutes));
  const inside = bedtimeMinutes.filter(it=>Math.abs(it-medianBed)<=REGULARITY_WINDOW_MIN).length;
  return inside / bedtimeMinutes.length;
}

// opentracks · https://github.com/OpenTracksApp/OpenTracks/tree/3c23a9f5400c7b5b914a221469d76cc019a18296/
// Apache-2.0. Adapted Java metric speed conversion, GPS distance, moving time and maximum speed to JS. Separate pause filters. · Full license in NOTICES.txt
// Copyright 2009 Google Inc.
export const speed = (meters,ms) => ms > 0 ? meters / (ms/1000) : 0;
export const toKMH = mps => mps * 3600 / 1000;
export const toPace = mps => mps > 0 ? Math.round(1/(mps/1000)) : 0;
export function updateMoving(segment, distance, elapsedMs) {
  segment.distance += distance;
  segment.ms += elapsedMs;
  const currentSpeed = speed(distance,elapsedMs);
  if (currentSpeed > segment.maxSpeed) segment.maxSpeed = currentSpeed;
}
