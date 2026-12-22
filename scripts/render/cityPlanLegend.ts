// The zone colours of the city plan sheet, in ZONES order, for the page and the script alike.
import { ZONES } from '../../shared/city/cityPlan.ts';
import { ZONE_COLOUR } from './cityPlanColours.ts';

export const ZONE_COLOUR_LIST = ZONES.map((z) => ZONE_COLOUR[z]);
