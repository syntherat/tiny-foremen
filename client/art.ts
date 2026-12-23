// People come in 8 directions, numbered 0-7 clockwise from N (up-right on screen, -y):
//   0 = N, 2 = E, 3 = towards you, 4 = S, 6 = W.

// Which of the 8 directions a step of (dx, dy) tiles goes: 0 = up the y axis,
// 2 = along x, 4 = down y, 6 = back along x, and the diagonals in between.
export function directionOf(dx: number, dy: number): number {
  return ((Math.round(Math.atan2(dx, -dy) / (Math.PI / 4)) % 8) + 8) % 8;
}

export const TOWARDS_YOU = 3;
