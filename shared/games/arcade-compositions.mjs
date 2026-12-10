const partyGames = new Set([
  'croc', 'bottle', 'bomb', 'stopwatch', 'liar', 'king', 'truth', 'initial',
  'minority', 'mission', 'fingers', 'imagevote', 'updown', 'secretcount',
  'partyroulette', 'shapematch'
]);

// Decode only the selected instrument recording. The offline sample rate limits
// decoded memory on phones while Web Audio keeps the two ends sample-aligned.
export async function renderLoop(game, signal) {
  if (!/^[a-z_]+$/.test(game)) throw new Error('Unknown soundtrack');
  let revision = '20261127-ensemble1';
  if (partyGames.has(game)) revision = '20261205-party-drums1';
  else if (game === 'sacheonseong') revision = '20261127-tearoom1';
  const url = game === 'yut'
    ? '/games/yut/audio/yut-gugak-v1.wav?v=20261130-yut-gugak1'
    : '/shared/games/soundtracks/' + game + '.mp3?v=' + revision;
  const response = await fetch(url, {signal});
  if (!response.ok) throw new Error('Soundtrack unavailable');
  const encoded = await response.arrayBuffer();
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const decoder = new Offline(2, 1, 32000);
  const buffer = await decoder.decodeAudioData(encoded);
  return {buffer, loopEnd: buffer.duration};
}
