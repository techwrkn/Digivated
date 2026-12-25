// Ready-made profile pictures: the D from the logo in six moods. Picking one is as good as a photo.
const eye = (x, y, dx, dy, ball, pupil) => `<circle cx="${x}" cy="${y}" r="4.6" fill="${ball}"/><circle cx="${x + dx}" cy="${y + dy}" r="2.3" fill="${pupil}"/>`;
const shut = (x, color, bend) => `<path d="M${x - 3.4} 13.6q3.4 ${bend} 6.8 0" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/>`;
const pair = (dx, dy, ball = '#fff', pupil = '#0e1116') => eye(8.7, 13.6, dx, dy, ball, pupil) + eye(19.5, 13.6, dx, dy, ball, pupil);

export const D_FACES = [
  { id: 'cobalt', name: 'Curious cobalt D', paper: '#dbe3ff', body: '#2443d8', eyes: pair(1.9, -1) },
  { id: 'orange', name: 'Winking orange D', paper: '#ffe2cb', body: '#e7701b', eyes: eye(8.7, 13.6, 1.4, .6, '#fff', '#0e1116') + shut(19.5, '#fff', -3.6) },
  { id: 'green', name: 'Content green D', paper: '#d3f2e2', body: '#109a62', eyes: shut(8.7, '#fff', 3.6) + shut(19.5, '#fff', 3.6) },
  { id: 'violet', name: 'Daydreaming violet D', paper: '#e5ddff', body: '#7b5cf0', eyes: pair(-1.4, -1.7) },
  { id: 'ink', name: 'Focused black D', paper: '#e3e6ec', body: '#0e1116', eyes: pair(0, 1.4) },
  { id: 'night', name: 'Night owl D', paper: '#0e1116', body: '#fff', eyes: pair(1.6, 1.2, '#0e1116', '#fff') },
];

/** A square SVG of one face. The D sits a little low, as if looking over the edge. */
export const faceSvg = face => `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 48 48"><rect width="48" height="48" fill="${face.paper}"/><g transform="translate(9.6 9.6)"><path fill="${face.body}" d="M0 2H16.5A13 13 0 0 1 16.5 28H0Z"/>${face.eyes}</g></svg>`;
