// The colours of the strings of lights along the roofs, and of the curtains of them down the walls, at Christmas, and at
// New Year (docs/christmas.md). client/three/fairy.ts hangs them.
import { type Feast } from '../../shared/city/season.ts';

export const COLOURS: Record<Feast, string[]> = { // the last two are for what hangs: warm and icy white
  christmas: ['255,62,62', '255,196,70', '52,214,112', '70,165,255', '255,110,195', '255,222,150', '176,222,255'],
  newyear: ['255,190,70', '255,236,190', '255,206,110', '205,226,255', '255,214,130', '255,205,105', '214,230,255'],
};
export const NONE = /^(parking|lot|signal|station|platform|airport|apron|fair|roads|made|solar|wind|barn|field|industrial-detail-tank)/;
export const GROUNDS = /^(football|ballpark|arena|stadium|grounds|oval|stands)/; // always lit, always with curtains

