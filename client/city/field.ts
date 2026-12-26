// Who is on the field of a stadium and where the ball is, for each game (docs/events.md). Who draws it: audience.ts, client/three/shows.ts.
import { ballAt, playersAt, type Show } from '../../shared/city/audience.ts';
import { ballplayersAt, baseballAt } from '../../shared/city/baseball.ts';
import { gridBallAt, griddersAt } from '../../shared/city/gridiron.ts';

// Who is on the field and where the ball is, whatever they play. way: where they look or run; up: in cells.
export type Team = { x: number; z: number; who: string; doing: string; way: { x: number; z: number }; t: number }[];
export type Ball = { x: number; z: number; up: number; hidden?: boolean };
export function field(t: number, s: Show): { team: Team; ball: Ball } {
  if (s.sport) return { ball: (s.sport === 'baseball' ? baseballAt : gridBallAt)(t, s.seed), team: (s.sport === 'baseball' ? ballplayersAt : griddersAt)(t, s.seed).map((p, i) => ({ ...p, t: p.t ?? t * 1.7 + i * 0.13 })) };
  const ball = ballAt(t, s.seed);
  return { ball: { ...ball, up: ball.up * 0.35 }, team: playersAt(t, s).map((p, i) => ({ ...p, way: p.doing === 'run' ? p.way : { x: ball.x - p.x, z: ball.z - p.z }, t: t * 1.7 + i * 0.13 })) };
}
