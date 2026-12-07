import {dot, rad, transform} from './astro.js';
import {Rotation_GAL_EQJ} from './vendor/astronomy-2.1.19.js';

const [galacticX, galacticY] = Rotation_GAL_EQJ().rot;

function planeVector(longitude) {
 const x = Math.cos(longitude), y = Math.sin(longitude);
 return galacticX.map((value, i) => x * value + y * galacticY[i]);
}

const plane = Array.from({length: 181}, (_, i) => planeVector(2 * i * rad));

export function milkyWayAt(basis) {
 // Project the observer's zenith onto the galactic plane to find its highest point.
 const zenith = basis[2];
 const longitude = Math.atan2(dot(zenith, galacticY), dot(zenith, galacticX));
 const vec = planeVector(longitude);
 return {milkyWay: true, name: '은하수', vec, local: transform(basis, vec),
  path: plane.map(point => transform(basis, point))};
}
