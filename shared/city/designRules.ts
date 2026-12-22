// Catalogue constraints only. These do not grant construction or change a world's level.
import type { CityPlot, Zone } from './cityPlan.ts';

export const STYLES = ['traditional', 'contemporary', 'coastal', 'industrial', 'green', 'metropolitan', 'experimental'] as const;
export type Style = typeof STYLES[number];
export type DevelopmentLevel = 0 | 1 | 2 | 3 | 4;
export type KindRules = {
  family: string;
  preferred: readonly Zone[];
  neighbours: readonly Zone[];
};
export type VariantRules = {
  primary: Style;
  secondary: readonly Style[];
  minLevel: DevelopmentLevel;
};
export type DesignRules = KindRules & VariantRules;

// Edge eligibility requires actual contact with a preferred district. Spacing, road access
// and reserved-site checks are separate conditions for placing a building.
export function zoneFit(rules: KindRules, zone: Zone, touching: readonly Zone[]) {
  if (rules.preferred.includes(zone)) return 'preferred';
  if (rules.neighbours.includes(zone) && touching.some(z => rules.preferred.includes(z))) return 'edge';
  return undefined;
}

export function matchesStyle(rules: VariantRules, style: Style) {
  return rules.primary === style || rules.secondary.includes(style);
}

export function unlocked(rules: VariantRules, level: DevelopmentLevel) {
  return level >= rules.minLevel;
}

// Width follows the street. A quarter turn rotates the entire plot, including its entrance.
export function fitsPlot(design: { width: number; depth: number }, { front, rect }: Pick<CityPlot, 'front' | 'rect'>) {
  const sideways = front === 'E' || front === 'W';
  return design.width <= (sideways ? rect.h : rect.w) && design.depth <= (sideways ? rect.w : rect.h);
}
