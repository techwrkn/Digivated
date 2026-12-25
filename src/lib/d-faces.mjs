// Ready-made profile pictures: the D from the logo in six moods. Picking one is as good as a photo.
import { BLUE, INK, PAPER, ROCKET } from './brand.mjs';

const look = (x, y) => `<circle cx="${50 + x}" cy="${46.4 + y}" r="8" fill="currentColor"/>`;
const lid = bend => `<path d="M39 46.4q11 ${bend} 22 0" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"/>`;

export const D_FACES = [
  { id: 'cobalt', name: 'Curious blue D', paper: '#d5ecfd', body: BLUE, eye: look(6, -4) },
  { id: 'orange', name: 'Winking orange D', paper: '#ffe2cb', body: '#e7701b', eye: lid(-13) },
  { id: 'green', name: 'Content green D', paper: '#d3f2e2', body: '#109a62', eye: lid(13) },
  { id: 'violet', name: 'Daydreaming violet D', paper: '#e5ddff', body: '#7b5cf0', eye: look(-5, -5) },
  { id: 'ink', name: 'Focused black D', paper: '#e1e6ee', body: INK, eye: look(0, 5) },
  { id: 'night', name: 'Night owl D', paper: INK, body: PAPER, eye: look(5, 4) },
];

/** A square SVG of one face. The D looks up over the bottom edge, like the Ds on The Floor. */
export const faceSvg = face => `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 48 48"><rect width="48" height="48" fill="${face.paper}"/><g transform="translate(8 13)scale(.32)" color="${face.body}"><path fill="currentColor" d="${ROCKET}"/><path fill="currentColor" d="M0 90H100V115H0Z"/>${face.eye}</g></svg>`;
