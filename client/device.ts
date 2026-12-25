// A phone has a small part of a computer's memory, so it gets a lighter city (docs/phone.md): one side of it at a time, one
// painter, no 3D models, and no building pictures kept in the page. ?light=1 tries it on a computer, ?light=0 the whole city.
const has = typeof matchMedia === 'function';
export const TOUCH = has && matchMedia('(hover: none) and (pointer: coarse)').matches; // a finger, and no mouse
export const WINDOWS = typeof navigator === 'object' && navigator.userAgent.includes('Windows');
const asked = has ? new URLSearchParams(location.search).get('light') : null;
// A worker can't look for itself: whoever starts it says so in its name (app.ts).
export const PHONE = has ? asked ? asked !== '0' : TOUCH : (globalThis as { name?: unknown }).name === 'phone';
// The city's own pixels for each of the page's. A phone's screen has two or three, and a small screen is looked at from near:
// two are drawn there. The city's camera counts its own, the page's tags and cards the page's.
export const DENSE = PHONE && has ? Math.min(2, Math.max(1, devicePixelRatio)) : 1;
// A window as small as a phone's, upright or on its side: one thing at a time, and the buttons along the bottom (city/phone.css).
export const SMALL = '(max-width: 720px), (max-height: 480px)';
