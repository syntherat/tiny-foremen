// Day and night: a colour in the light of the hour, and how a lamp's light falls off.

export const through = (color: number, tint: number): number => {
  let out = 0;
  for (const s of [16, 8, 0]) out |= Math.round(((color >> s) & 255) * ((tint >> s) & 255) / 255) << s;
  return out;
};

export const SOFT = [[0, 1], [0.35, 0.8], [0.7, 0.22], [1, 0]] as const; // how its light falls off

