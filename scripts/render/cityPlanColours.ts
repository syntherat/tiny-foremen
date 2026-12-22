// Zone colours on the city plan sheet (scripts/render-city-plans.ts).
import type { Zone } from '../../shared/city/cityPlan.ts';

export const ZONE_COLOUR: Record<Zone, string> = {
  downtown: '#5b6375', commercial: '#e2a14a', urbanResidential: '#d9805f', residential: '#f0cf8a',
  entertainment: '#c46aa8', education: '#6f9fd8', civic: '#4fb0ad', waterfront: '#7fd0e0',
  industrial: '#9a8cb3', village: '#c9b36a', farmland: '#e9e2b4',
};
