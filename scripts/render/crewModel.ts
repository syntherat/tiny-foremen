// One of the building crew standing (scripts/render/townsfolk.ts), as big as in the cities, for pictures that need somebody for scale.
import { pose } from './castMoves.ts';
import { group, MADE } from './made.ts';
import { CREW, linger, townsperson } from './townsfolk.ts';

const SIZE = 0.28; // road cells to one unit of a person, as client/city/bigSite.ts shows them
CREW.forEach((f, i) => {
  MADE[`person-${f.who}`] = () => { const p = townsperson(f); pose(p, linger(f, 0.1 + i * 0.3)); p.group.scale.multiplyScalar(SIZE); return group(p.group); }; // in a group: whoever places it sets its size
});
