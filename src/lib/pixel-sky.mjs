// Generators for the homepage sky: a pixel mosaic band, a cloud floor and a shaded
// pixel rocket. Everything is deterministic, so the server render is identical on
// every build, and tiles of one colour merge into a single path to keep the DOM small.

export const SKY = {
  // Light to deep. The band uses the deep end at its top edge and fades to the light end.
  blue: ['#eef6ff', '#dceeff', '#c6e2ff', '#a6cfff', '#84b6ff', '#659bfa', '#487ef1', '#3566dc'],
  warm: ['#fff3e8', '#ffe6d0', '#ffd5b2', '#ffc193'],
  cloud: ['#ffffff', '#fbfdff', '#f2f8ff', '#e8f3fd', '#ddeefc'],
};

export function random(seed) {
  let s = seed % 2147483647 || 1;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

// Smooth 1D noise from a few sines with seeded phases, in 0..1.
function waves(rand, count = 4) {
  const parts = Array.from({ length: count }, (_, i) => ({ f: (i + 1) * (0.9 + rand() * 0.8), p: rand() * Math.PI * 2, a: 1 / (i + 1) }));
  const total = parts.reduce((n, w) => n + w.a, 0);
  return t => 0.5 + parts.reduce((n, w) => n + Math.sin(t * Math.PI * 2 * w.f + w.p) * w.a, 0) / total / 2;
}

const square = (x, y, size) => `M${x} ${y}h${size}v${size}h-${size}Z`;

// The same tiles as strokes through their middles. Drawn with a line as wide as a tile, it is the same picture in a third of the text.
function strokes(tiles, size) {
  let line = '', run = 0, end = null;
  for (const { x, y } of [...tiles].sort((a, b) => a.y - b.y || a.x - b.x)) {
    if (end?.y === y && end.x === x) run += size;
    else {
      line += (run ? 'h' + run : '') + (end?.y === y ? `m${x - end.x} 0` : `M${x} ${y + size / 2}`);
      run = size;
    }
    end = { x: x + size, y };
  }
  return line + (run ? 'h' + run : '');
}

function mergeByFill(tiles, size) {
  const byFill = new Map();
  for (const t of tiles) byFill.set(t.fill, [...(byFill.get(t.fill) || []), t]);
  return [...byFill].map(([fill, some]) => ({ fill, d: some.map(t => square(t.x, t.y, size)).join(''), line: strokes(some, size) }));
}

/**
 * Top band: dense along the upper edge, dithering out downward, with two soft warm
 * cloud banks and a calmer middle so the headline below it stays the focus.
 */
export function mosaicBand({ cols = 144, rows = 12, step = 10, size = 8, seed = 23, twinkle = 0.07 } = {}) {
  const rand = random(seed);
  const edge = waves(rand, 5);
  const warmth = waves(rand, 3);
  const rowGroups = [];
  const twinkles = [];
  for (let r = 0; r < rows; r++) {
    const tiles = [];
    const depth = r / (rows - 1);
    for (let c = 0; c < cols; c++) {
      const t = c / (cols - 1);
      const centre = Math.exp(-Math.pow((t - 0.5) / 0.16, 2));
      // Rows reach further down where the edge noise is high; the middle stays lighter.
      const reach = 0.67 + 0.54 * edge(t) - 0.36 * centre;
      const p = Math.pow(Math.max(0, 1 - depth / reach), 1.35);
      if (rand() > p) continue;
      const shade = Math.min(SKY.blue.length - 1, Math.max(0, Math.round((1 - depth / reach) * 6.2 + (rand() - 0.5) * 2.2 - centre * 1.4)));
      // Warm tiles gather into two soft banks rather than scattering across the band.
      const warmBank = Math.exp(-Math.pow((t - 0.22) / 0.075, 2)) + Math.exp(-Math.pow((t - 0.79) / 0.085, 2));
      const isWarm = depth > 0.18 && warmBank * (0.55 + 0.45 * warmth(t)) > 0.39 + rand() * 0.34;
      const fill = isWarm ? SKY.warm[Math.min(3, Math.max(0, Math.round(shade * 0.5)))] : SKY.blue[shade];
      const tile = { x: c * step, y: r * step, fill };
      if (rand() < twinkle && depth > 0.15) twinkles.push({ ...tile, delay: Math.round(rand() * 9000), length: 5200 + Math.round(rand() * 4200) });
      else tiles.push(tile);
    }
    rowGroups.push({ row: r, paths: mergeByFill(tiles, size) });
  }
  return { rows: rowGroups, twinkles, width: cols * step - (step - size), height: rows * step - (step - size), size };
}

/** Bottom floor: pale tiles, solid along the ground and thinning upward in soft hills. */
export function cloudFloor({ cols = 144, rows = 5, step = 10, size = 8, seed = 41, clear = [] } = {}) {
  const rand = random(seed);
  const hills = waves(rand, 4);
  const tiles = [];
  for (let r = 0; r < rows; r++) {
    const height = rows - 1 - r; // 0 = ground row
    for (let c = 0; c < cols; c++) {
      const t = c / (cols - 1);
      const top = 1.2 + hills(t) * (rows - 0.8);
      if (height > top || (height > 0 && rand() > Math.min(1, (top - height) * 0.75))) continue;
      if (clear.some(([a, b]) => c >= a && c <= b) && height > 0) continue;
      const shade = Math.min(SKY.cloud.length - 1, Math.max(0, Math.round(height * 0.9 + rand() * 1.6)));
      tiles.push({ x: c * step, y: r * step, fill: SKY.cloud[shade] });
    }
  }
  return { paths: mergeByFill(tiles, size), width: cols * step - (step - size), height: rows * step - (step - size), size };
}

/**
 * Shaded pixel rocket, 19 x 26 pixels plus a flame. Light comes from the upper left:
 * a white body that cools toward the right, a blue nose and fins, and a glass cockpit.
 */
export function pixelRocket() {
  const W = 19, c = 9;
  const ink = '#1c3b58';
  const body = ['#ffffff', '#ffffff', '#f2f7fc', '#dde9f4', '#c4d7e8'];
  const accent = ['#a9d9ff', '#69acff', '#387df5', '#255adf', '#1641b8'];
  const metal = ['#a3b4c5', '#7f93a8', '#61758b'];
  const nose = [0, 1, 2, 3, 3, 4, 4, 5, 5];
  const width = r => (r < nose.length ? nose[r] : r < 22 ? 5 : r === 22 ? 4 : 3);
  const finReach = { 15: 1, 16: 1, 17: 2, 18: 2, 19: 3, 20: 3, 21: 3, 22: 4, 23: 4 };
  const px = new Map();
  const set = (x, y, fill) => px.set(x + ',' + y, { x, y, fill });
  const tone = (palette, dx, half) => {
    const k = half ? dx / half : 0;
    return palette[k <= -0.45 ? 0 : k <= -0.05 ? 1 : k <= 0.35 ? 2 : k <= 0.7 ? 3 : 4];
  };
  // Fins first, so the body draws over their inner edge.
  for (const [row, reach] of Object.entries(finReach)) {
    const y = +row;
    for (const side of [-1, 1]) {
      for (let i = 1; i <= reach; i++) {
        const x = c + side * (5 + i);
        const edge = i === reach || y === 15 || y === 23 || (y > 15 && reach > (finReach[y - 1] || 0) && i > (finReach[y - 1] || 0));
        set(x, y, edge ? ink : accent[side < 0 ? 1 : 3]);
      }
    }
  }
  for (let y = 0; y < 26; y++) {
    const hw = width(y);
    for (let dx = -hw; dx <= hw; dx++) {
      const x = c + dx;
      const edge = Math.abs(dx) === hw || y === 0 || (y === 22 && Math.abs(dx) >= 4) || y === 25;
      if (edge) { set(x, y, ink); continue; }
      if (y >= 23) { set(x, y, metal[dx < -1 ? 0 : dx < 1 ? 1 : 2]); continue; }
      if (y < 8) { set(x, y, tone(accent, dx, hw)); continue; }
      if (y === 8) { set(x, y, accent[dx < 0 ? 3 : 4]); continue; }   // band under the nose
      if (y === 20) { set(x, y, accent[dx < -1 ? 1 : dx < 2 ? 2 : 3]); continue; } // lower stripe
      set(x, y, tone(body, dx, hw));
    }
  }
  // Specular glint on the nose.
  set(c - 1, 2, '#d6efff'); set(c - 2, 4, '#d6efff'); set(c - 2, 5, '#c2e6ff'); set(c - 3, 6, '#c2e6ff');
  // Cockpit: measured from pixel centres so the ring stays round at this size.
  const wy = 13;
  for (let y = wy - 3; y <= wy + 3; y++) for (let x = c - 3; x <= c + 3; x++) {
    const d = Math.hypot(x - c, y - wy);
    if (d > 3.2) continue;
    const light = (x - c) + (y - wy);
    if (d > 2.3) set(x, y, ink);
    else if (d > 1.5) set(x, y, light < 0 ? '#e5eef6' : '#b4c6d7');
    else set(x, y, light < -0.5 ? '#e4f6ff' : light < 1 ? '#a6dbff' : '#6cbaf1');
  }
  set(c - 1, wy - 1, '#ffffff');
  const pixels = [...px.values()];
  const inks = mergeByFill(pixels, 1);
  const flame = (rows) => rows.flatMap(([y, from, to, fill]) => Array.from({ length: to - from + 1 }, (_, i) => ({ x: c + from + i, y, fill })));
  const flames = {
    long: mergeByFill(flame([[26, -2, 2, '#ffb15e'], [27, -2, 2, '#ffd27e'], [27, -1, 1, '#fff2c2'], [28, -1, 1, '#ffb15e'], [28, 0, 0, '#fff2c2'], [29, -1, 1, '#ff9550'], [30, 0, 0, '#ff8a48'], [31, 0, 0, '#ffb15e']]), 1),
    short: mergeByFill(flame([[26, -2, 2, '#ffd27e'], [26, -1, 1, '#fff2c2'], [27, -1, 1, '#ffb15e'], [28, 0, 0, '#ff9550']]), 1),
  };
  return { width: W, height: 26, inks, flames };
}
