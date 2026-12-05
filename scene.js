import * as THREE from './vendor/three.module.min.js';
import { bridges, dockZ, getRiverCenter, getRiverHalfWidth, mulberry32 } from './routes.js';

const TAU = Math.PI * 2;
const DEPTH = 0.52;
const FOG_COLOR = 0x4b3564;
const FOG_DENSITY = 0.0064;
const PARCHMENT = ['#c59874', '#e8cda4', '#f3dab1', '#d6aa84', '#b68266'];
const SLATE = ['#2c3d58', '#3c5472', '#496682', '#354966', '#232e47'];
const PLASTER = ['#d9c3aa', '#e8d4bc', '#cbb39b', '#bfa28f', '#dfd0ba'];
const PETAL = ['#d9748b', '#f7a1ad', '#ffb4be', '#bd587a', '#ee889d'];
const BUSH = ['#264c4f', '#326060', '#3f7670', '#486e6b', '#55806c'];
const REED = ['#2b5450', '#3d695b', '#527862', '#7d6e58'];
const ROCK = ['#4d4c63', '#6b687c', '#827680', '#5e5d75', '#9d9390'];
const WOOD = '#8a4624';
const DARK_WOOD = '#592c27';
const RED = '#a92f26';
const GOLD = '#f2be6b';
const GARLAND_ZS = [44, 128, 250, 430];

const colors = new Map();
const ink = color => {
  if (!colors.has(color)) colors.set(color, new THREE.Color(color));
  return colors.get(color);
};

class Paper {
  positions = [];
  colors = [];
  uv = [];

  face(first, second, third, color) {
    const { r, g, b } = ink(color);
    for (const [x, y, z] of [first, second, third]) {
      this.positions.push(x, y, z);
      this.colors.push(r, g, b);
      this.uv.push((x + z * 0.37) * 0.32, (y + z * 0.61) * 0.41);
    }
  }

  quad(first, second, third, fourth, color, crease = color) {
    this.face(first, second, third, color);
    this.face(first, third, fourth, crease);
  }

  geometry() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geometry.computeVertexNormals();
    return geometry;
  }
}

function box(paper, x, y, z, width, height, depth, color, top = color) {
  const left = x - width / 2, right = x + width / 2, floor = y - height / 2, ceil = y + height / 2, back = z - depth / 2, front = z + depth / 2;
  paper.quad([left, floor, back], [left, ceil, back], [right, ceil, back], [right, floor, back], color);
  paper.quad([left, floor, front], [left, floor, back], [right, floor, back], [right, floor, front], color);
  paper.quad([right, floor, back], [right, ceil, back], [right, ceil, front], [right, floor, front], color);
  paper.quad([left, floor, front], [left, ceil, front], [left, ceil, back], [left, floor, back], color);
  paper.quad([right, floor, front], [right, ceil, front], [left, ceil, front], [left, floor, front], color);
  paper.quad([left, ceil, back], [left, ceil, front], [right, ceil, front], [right, ceil, back], top);
}

function prism(paper, x, y, z, radius, top, height, depth, sides, palette, twist = 0, lean = 0) {
  for (let side = 0; side < sides; side++) {
    const angle = twist + side * TAU / sides, next = twist + (side + 1) * TAU / sides;
    const base = [x + radius * Math.cos(angle), y, z + radius * depth * Math.sin(angle)];
    const baseNext = [x + radius * Math.cos(next), y, z + radius * depth * Math.sin(next)];
    const peak = [x + lean + top * Math.cos(angle), y + height, z + top * depth * Math.sin(angle)];
    const peakNext = [x + lean + top * Math.cos(next), y + height, z + top * depth * Math.sin(next)];
    paper.quad(base, peak, peakNext, baseNext, palette[side % palette.length], palette[(side + 2) % palette.length]);
    paper.face(peak, [x + lean, y + height, z], peakNext, palette[(side + 1) % palette.length]);
  }
}

function squarePostLamp(paper, light, x, y, z, size = 0.56) {
  box(paper, x, y - size * 0.48, z, size * 0.88, size * 0.16, size * 0.88, '#6e3533', '#a65e46');
  box(light, x, y, z, size * 0.72, size * 0.84, size * 0.72, '#ffcf6e', '#ffe8a8');
  for (const dx of [-0.37, 0.37]) {
    for (const dz of [-0.37, 0.37]) {
      box(paper, x + dx * size, y, z + dz * size, size * 0.08, size * 0.9, size * 0.08, '#692f2f');
    }
  }
  prism(paper, x, y + size * 0.42, z, size * 0.78, size * 0.14, size * 0.34, 1, 4, ['#5d292d', '#8a3d38'], Math.PI / 4);
}

function glowLamp(paper, light, x, y, z, size) {
  prism(paper, x, y - size * 0.58, z, size * 0.33, size * 0.38, size * 0.15, 1, 6, ['#8c3c31', '#c26f43'], 0.3);
  prism(light, x, y - size * 0.43, z, size * 0.34, size * 0.54, size * 0.52, 1, 6, ['#ffa447', '#ffd16d', '#ffeba6'], 0.3);
  prism(light, x, y + size * 0.09, z, size * 0.54, size * 0.37, size * 0.40, 1, 6, ['#ff9338', '#ffc45e', '#ffda80'], 0.3);
  prism(paper, x, y + size * 0.48, z, size * 0.44, size * 0.12, size * 0.16, 1, 6, ['#6e2b36', '#b05445'], 0.3);
  box(paper, x, y - size * 0.80, z, size * 0.09, size * 0.46, size * 0.09, RED);
}

function hangingLanternGeometries() {
  const cap = new Paper(), core = new Paper();
  box(cap, 0, -0.18, 0, 0.06, 0.38, 0.06, '#5c2a2c');
  prism(cap, 0, -0.45, 0, 0.44, 0.14, 0.17, 1, 8, ['#6d2a34', '#9e473c'], 0.2);
  prism(core, 0, -0.84, 0, 0.52, 0.38, 0.40, 1, 8, ['#ff9a3b', '#ffc860', '#ffe399'], 0.2);
  prism(core, 0, -1.34, 0, 0.34, 0.52, 0.50, 1, 8, ['#ffa647', '#ffd473', '#ffefa8'], 0.2);
  prism(cap, 0, -1.50, 0, 0.32, 0.38, 0.16, 1, 8, ['#8f3e32', '#be6d42'], 0.2);
  box(cap, 0, -1.78, 0, 0.09, 0.48, 0.09, RED);
  return [cap.geometry(), core.geometry()];
}

function bannerGeometry() {
  const paper = new Paper();
  // Tapered cloth pennant anchored at y=0 hanging down to y=-2.2
  const segs = 5;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const y0 = -t0 * 2.1, y1 = -t1 * 2.1;
    const w0 = 0.38 * (1 - t0 * 0.22), w1 = 0.38 * (1 - t1 * 0.22);
    const col = i === 0 || i === segs - 1 ? '#e5b265' : i % 2 ? '#b4352d' : '#942828';
    paper.quad([-w0, y0, 0], [w0, y0, 0], [w1, y1, 0], [-w1, y1, 0], col, '#7c2123');
  }
  box(paper, 0, 0.02, 0, 0.92, 0.08, 0.08, '#5f2d27');
  return paper.geometry();
}

function roof(paper, x, y, z, width, depth, height, palette = SLATE) {
  const ends = [-1, -0.67, -0.34, 0, 0.34, 0.67, 1];
  for (const side of [-1, 1]) {
    for (let index = 0; index < ends.length - 1; index++) {
      const area = (u, row) => {
        const corner = Math.abs(u) ** 3.6;
        return [
          x + u * width * (0.71 + row * 0.30),
          y + height * ((1 - row) ** 1.85 + corner * (0.20 + 0.22 * row)),
          z + depth * side * row * (1 + corner * 0.18)
        ];
      };
      for (const [row, next] of [[0, 0.35], [0.35, 0.72], [0.72, 1]]) {
        const first = area(ends[index], row), second = area(ends[index + 1], row), third = area(ends[index + 1], next), fourth = area(ends[index], next);
        const color = palette[(index + Math.round(row * 7)) % palette.length];
        if (side === 1) paper.quad(first, fourth, third, second, color, palette[(index + 1) % palette.length]);
        else paper.quad(first, second, third, fourth, color, palette[(index + 1) % palette.length]);
        if (next === 1) paper.quad(fourth, third, [third[0], third[1] - 0.14, third[2]], [fourth[0], fourth[1] - 0.14, fourth[2]], '#7c3f3d');
      }
    }
  }
  box(paper, x, y + height * 1.03, z, width * 1.50, height * 0.13, 0.26, palette[4], palette[1]);
  for (const end of [-1, 1]) {
    box(paper, x + end * width * 0.76, y + height * 1.15, z, 0.24, height * 0.22, 0.22, '#915046', GOLD);
  }
}

function latticeWindow(paper, light, x, y, z, width, height, faceAxis, sign, warmColor = '#ffca5c') {
  if (faceAxis === 'x') {
    box(paper, x, y, z, 0.12, height + 0.18, width + 0.20, '#6a2e30');
    box(light, x - sign * 0.075, y, z, 0.035, height, width, warmColor);
    for (const u of [-0.34, 0, 0.34]) {
      box(paper, x - sign * 0.105, y, z + u * width, 0.04, height + 0.02, 0.08, '#7d3830');
    }
    for (const v of [-0.30, 0, 0.30]) {
      box(paper, x - sign * 0.105, y + v * height, z, 0.04, 0.075, width + 0.02, '#7d3830');
    }
  } else {
    box(paper, x, y, z, width + 0.20, height + 0.18, 0.12, '#6a2e30');
    box(light, x, y, z - sign * 0.075, width, height, 0.035, warmColor);
    for (const u of [-0.34, 0, 0.34]) {
      box(paper, x + u * width, y, z - sign * 0.105, 0.08, height + 0.02, 0.04, '#7d3830');
    }
    for (const v of [-0.30, 0, 0.30]) {
      box(paper, x, y + v * height, z - sign * 0.105, width + 0.02, 0.075, 0.04, '#7d3830');
    }
  }
}

function pavilion(paper, light, x, y, z, scale, tiers, side, options = {}) {
  const plasterUpper = Boolean(options.plaster);
  for (let tier = 0; tier < tiers; tier++) {
    const size = scale * (1 - tier * 0.19), level = y + tier * scale * 2.68;
    box(paper, x, level + size * 0.1, z, size * 4.5, size * 0.38, size * 5.9, '#623237', '#b4745c');
    const wallColor = tier > 0 && plasterUpper ? '#d8c2aa' : tier % 2 ? '#b68568' : '#9c5a4d';
    box(paper, x, level + size * 1.24, z, size * 3.7, size * 2.45, size * 4.75, wallColor, '#d5a885');
    for (const dx of [-1.88, 0, 1.88]) {
      for (const dz of [-2.4, 2.4]) box(paper, x + dx * size, level + size * 1.3, z + dz * size, size * 0.20, size * 2.62, size * 0.20, '#6e2d31');
    }
    if (tier > 0) {
      // Recessed balcony railing on upper floors
      const railX = x - side * size * 2.15;
      box(paper, railX, level + size * 0.62, z, 0.10, 0.10, size * 5.2, '#913c35');
      for (const dz of [-2.3, -1.15, 0, 1.15, 2.3]) {
        box(paper, railX, level + size * 0.35, z + dz * size, 0.11, size * 0.62, 0.11, '#712d2e');
      }
    }
    for (const dz of [-1.22, 1.22]) {
      latticeWindow(paper, light, x - side * size * 1.86, level + size * 1.34, z + dz * size, size * 1.66, size * 1.42, 'x', side, tier ? '#ffc166' : '#ffcf5c');
    }
    latticeWindow(paper, light, x, level + size * 1.42, z - size * 2.37, size * 2.65, size * 1.28, 'z', 1, '#ffc66b');
    roof(paper, x, level + size * 2.46, z, size * 3.08, size * 3.05, size * 1.44);
  }
}

function gableHouse(paper, light, x, y, z, scale, side) {
  // Jiangnan horse-head stepped white-plaster gable house (马头墙)
  const w = scale * 3.8, h = scale * 3.3, d = scale * 5.4;
  box(paper, x, y + h * 0.5, z, w, h, d, PLASTER[0], PLASTER[1]);
  // Dark stone base plinth
  box(paper, x, y + scale * 0.45, z, w * 1.04, scale * 0.9, d * 1.04, '#505268', '#6c6a7d');
  // Stepped gable coping walls front & back
  for (const dz of [-d * 0.5, d * 0.5]) {
    box(paper, x, y + h + scale * 0.55, z + dz, w * 1.06, scale * 1.15, scale * 0.35, PLASTER[2], SLATE[0]);
    box(paper, x, y + h + scale * 1.25, z + dz, w * 0.62, scale * 0.72, scale * 0.38, PLASTER[1], SLATE[0]);
    box(paper, x, y + h + scale * 1.66, z + dz, w * 0.68, scale * 0.18, scale * 0.52, SLATE[1], SLATE[3]);
    box(paper, x, y + h + scale * 1.15, z + dz, w * 1.12, scale * 0.16, scale * 0.48, SLATE[0], SLATE[2]);
  }
  // Timber cornice & warm riverside windows
  box(paper, x - side * w * 0.52, y + h * 0.54, z, 0.22, 0.18, d * 1.04, '#6d3030');
  for (const dz of [-1.35, 1.35]) {
    latticeWindow(paper, light, x - side * w * 0.5, y + h * 0.36, z + dz * scale, scale * 1.45, scale * 1.15, 'x', side, '#ffca62');
    latticeWindow(paper, light, x - side * w * 0.5, y + h * 0.78, z + dz * scale, scale * 1.35, scale * 0.95, 'x', side, '#ffb95c');
  }
  latticeWindow(paper, light, x, y + h * 0.55, z - d * 0.5, scale * 2.1, scale * 1.25, 'z', 1, '#ffc469');
  roof(paper, x, y + h * 0.92, z, scale * 2.55, scale * 2.75, scale * 1.25, SLATE);
}

function waterfrontVeranda(paper, light, x, z, side, length, depth = 3.5) {
  // Concept-A style timber stilt pier deck with railings & square corner post-lanterns
  const deckY = 0.62;
  box(paper, x, deckY, z, depth, 0.28, length, '#8d5240', '#c88c66');
  const waterEdgeX = x - side * (depth * 0.45);
  const railH = 1.05;
  // Vertical stilts plunging down into water
  for (let i = -2; i <= 2; i++) {
    const pz = z + (i / 2) * (length * 0.44);
    box(paper, waterEdgeX, -0.35, pz, 0.26, 2.0, 0.28, '#66342e');
    box(paper, x + side * depth * 0.35, -0.35, pz, 0.26, 2.0, 0.28, '#582c2a');
    // Balustrade uprights
    box(paper, waterEdgeX, deckY + railH * 0.5, pz, 0.22, railH, 0.24, '#7d3b32', '#bc7a58');
  }
  // Horizontal top & mid balustrade rails
  box(paper, waterEdgeX, deckY + railH, z, 0.20, 0.14, length * 0.96, '#964c3d', '#cf9067');
  box(paper, waterEdgeX, deckY + railH * 0.52, z, 0.14, 0.10, length * 0.92, '#7d3b32');
  // End rails
  for (const end of [-1, 1]) {
    const ez = z + end * length * 0.46;
    box(paper, x, deckY + railH, ez, depth * 0.9, 0.14, 0.18, '#964c3d', '#cf9067');
    box(paper, waterEdgeX, deckY + railH + 0.12, ez, 0.34, 0.24, 0.36, '#7a3832', '#c88c66');
    squarePostLamp(paper, light, waterEdgeX, deckY + railH + 0.56, ez, 0.58);
  }
}

function sakuraTree(paper, x, y, z, size, random, palette, overhangSide = 0) {
  const leanX = overhangSide ? -overhangSide * size * 0.65 : size * 0.28;
  prism(paper, x, y, z, size * 0.24, size * 0.09, size * 2.45, 1, 5, ['#39293b', '#694244', '#864f45'], 0.4, leanX);
  const branches = overhangSide ? 9 : 6;
  for (let branch = 0; branch < branches; branch++) {
    const angle = branch * TAU / branches + random() * 0.4;
    const spread = size * (0.52 + random() * 0.68);
    const height = y + size * (1.75 + random() * 0.95);
    const biasX = overhangSide ? -overhangSide * size * (0.65 + random() * 1.15) : 0;
    const atX = x + Math.cos(angle) * spread + biasX;
    const atZ = z + Math.sin(angle) * spread * 1.35;
    paper.quad(
      [x + leanX * 0.5 - size * 0.12, y + size * 1.25, z],
      [x + leanX * 0.5 + size * 0.16, y + size * 1.25, z],
      [atX + size * 0.06, height, atZ],
      [atX - size * 0.06, height, atZ],
      '#704146', '#4d3140'
    );
    const crown = size * (0.44 + random() * 0.48);
    prism(paper, atX, height - size * 0.20, atZ, crown * 0.78, crown * 1.08, crown * 0.36, 1.32, 6, palette, angle);
    prism(paper, atX, height - size * 0.20 + crown * 0.36, atZ, crown * 1.08, crown * 0.35, crown * 0.76, 1.32, 6, palette, angle + 0.35, crown * 0.18);
  }
}

function reedCluster(paper, x, z, count, random) {
  for (let i = 0; i < count; i++) {
    const rx = x + (random() - 0.5) * 1.7;
    const rz = z + (random() - 0.5) * 2.4;
    const h = 1.0 + random() * 1.35;
    const leanX = (random() - 0.5) * 0.45;
    const leanZ = (random() - 0.5) * 0.6;
    const w = 0.09 + random() * 0.05;
    const col = REED[i % REED.length];
    paper.quad([rx - w, -0.1, rz], [rx + w, -0.1, rz], [rx + leanX + w * 0.2, h, rz + leanZ], [rx + leanX - w * 0.2, h, rz + leanZ], col, REED[(i + 1) % REED.length]);
    if (i % 3 === 0) {
      box(paper, rx + leanX * 0.85, h * 0.84, rz + leanZ * 0.85, 0.12, 0.32, 0.12, '#694338', '#8a5948');
    }
  }
}

function riverGarland(paper, z, route, hangingLamps, lampHalos) {
  const center = getRiverCenter(route, z);
  const half = getRiverHalfWidth(route, z) + 0.6;
  const postHeight = 10.2;
  for (const side of [-1, 1]) {
    const px = center + side * half;
    box(paper, px, postHeight * 0.45, z, 0.52, postHeight, 0.58, '#6e2c2e', '#9c453a');
    box(paper, px - side * 0.55, postHeight - 0.3, z, 1.5, 0.28, 0.52, '#8b3733', GOLD);
    roof(paper, px, postHeight + 0.15, z, 1.65, 1.45, 0.92, SLATE);
  }
  const segs = 10;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const x0 = center + (t0 * 2 - 1) * half, x1 = center + (t1 * 2 - 1) * half;
    const sag0 = Math.sin(t0 * Math.PI) * 2.0, sag1 = Math.sin(t1 * Math.PI) * 2.0;
    const y0 = postHeight - 0.5 - sag0, y1 = postHeight - 0.5 - sag1;
    paper.quad([x0, y0, z - 0.05], [x0, y0 + 0.10, z - 0.05], [x1, y1 + 0.10, z - 0.05], [x1, y1, z - 0.05], '#7b3532', '#a8473c');
    if (i >= 1 && i <= segs - 1 && i % 2 === 1) {
      const lx = (x0 + x1) * 0.5, ly = (y0 + y1) * 0.5;
      hangingLamps.push({ x: lx, y: ly, z, scale: 0.72, phase: z * 0.13 + i * 0.9 });
      lampHalos.push({ x: lx, y: ly - 0.75, z, size: 3.1, reflection: i === 3 || i === 7 });
    }
  }
}

function bridge(land, light, z, hangingLamps, lampHalos, harbor = false) {
  const half = 19.6;
  const count = 28;
  const span = harbor ? 16.2 : 15.6;
  const upper = x => 2.15 + (harbor ? 7.6 : 10.6) * (1 - (x / half) ** 2);
  const lower = x => Math.abs(x) >= span ? -0.45 : -0.45 + (harbor ? 6.0 : 8.7) * Math.sqrt(1 - (x / span) ** 2);
  const depth = harbor ? 2.4 : 3.5;
  const positions = Array.from({ length: count + 1 }, (_, index) => -half + (2 * half * index) / count).concat([-span, span]).sort((first, second) => first - second);
  for (let index = 0; index < positions.length - 1; index++) {
    const left = positions[index], right = positions[index + 1];
    const topLeft = upper(left), topRight = upper(right), lowLeft = lower(left), lowRight = lower(right);
    const near = z - depth, far = z + depth;
    land.quad([left, lowLeft, near], [left, topLeft, near], [right, topRight, near], [right, lowRight, near], PARCHMENT[index % 5], PARCHMENT[(index + 2) % 5]);
    land.quad([right, lowRight, far], [right, topRight, far], [left, topLeft, far], [left, lowLeft, far], PARCHMENT[(index + 1) % 5], PARCHMENT[(index + 4) % 5]);
    land.quad([left, lowLeft, near], [right, lowRight, near], [right, lowRight, far], [left, lowLeft, far], '#8a6155', '#a67262');
    land.quad([left, topLeft, near], [left, topLeft, far], [right, topRight, far], [right, topRight, near], '#d8ab84', '#e8c4a2');
    // Arch rim stone voussoirs
    if (Math.abs((left + right) * 0.5) < span) {
      land.quad([left, lowLeft, near - 0.14], [left, lowLeft + 0.55, near - 0.14], [right, lowRight + 0.55, near - 0.14], [right, lowRight, near - 0.14], index % 2 ? '#ead2ab' : '#caa07d', '#b88c6c');
    }
    for (const rim of [near, far]) {
      for (const offset of [0.48, 1.05]) land.quad([left, topLeft + offset, rim], [left, topLeft + offset + 0.18, rim], [right, topRight + offset + 0.18, rim], [right, topRight + offset, rim], '#aa453b', RED);
      if (index % 2 === 0) box(land, left, topLeft + 0.68, rim, 0.25, 1.48, 0.32, '#7d2f33', '#c87760');
    }
  }
  const lampXs = harbor ? [-14, -6.2, 6.2, 14] : [-15.2, -9.2, -3.5, 3.5, 9.2, 15.2];
  for (const x of lampXs) {
    const y = upper(x);
    box(land, x, y + 0.80, z - depth, 0.52, 1.62, 0.56, '#843436', '#be6a58');
    squarePostLamp(land, light, x, y + 1.98, z - depth, 0.92);
    lampHalos.push({ x, y: y + 2.02, z: z - depth, size: 5.2, reflection: true });
  }
  // Hanging glowing lanterns suspended right under the stone arch
  for (const x of [-6.8, 0, 6.8]) {
    const ly = lower(x) + 0.08;
    hangingLamps.push({ x, y: ly, z: z - depth * 0.55, scale: 0.78, phase: z * 0.09 + x * 0.4 });
    lampHalos.push({ x, y: ly - 0.82, z: z - depth * 0.55, size: 3.8, reflection: true });
  }
}

function harbor(land, light, hangingLamps, lampHalos) {
  bridge(land, light, dockZ, hangingLamps, lampHalos, true);
  // Secondary silhouette inner-harbor bridge receding behind the dock
  bridge(land, light, dockZ + 36, hangingLamps, lampHalos, true);
  for (const side of [-1, 1]) {
    const x = side * 17.7;
    box(land, x, 0.05, dockZ - 6, 4.2, 0.86, 18, '#8a523f', '#ce9666');
    for (const z of [dockZ - 13, dockZ - 6, dockZ + 1]) {
      box(land, x - side * 1.85, 0.62, z, 0.42, 2.25, 0.52, '#834d3a', '#d79f6e');
      squarePostLamp(land, light, x - side * 1.85, 2.06, z, 0.78);
      lampHalos.push({ x: x - side * 1.85, y: 2.1, z, size: 3.8, reflection: true });
    }
  }
  const x = 19.7, z = dockZ + 1;
  prism(land, x, -0.2, z, 4.3, 3.3, 1.9, 1, 9, ROCK);
  prism(land, x, 1.6, z, 2.65, 1.78, 10.2, 1, 9, PARCHMENT);
  prism(land, x, 7.1, z, 2.22, 2.08, 1.42, 1, 9, ['#a8473e', '#bf604f', '#853a3d']);
  prism(land, x, 11.5, z, 2.5, 2.5, 0.48, 1, 9, SLATE);
  prism(light, x, 11.98, z, 1.6, 1.6, 2.2, 1, 9, ['#ffc876', '#ffdc8b', '#ffe8ab']);
  for (let index = 0; index < 9; index++) {
    const angle = index * TAU / 9;
    box(land, x + Math.sin(angle) * 1.64, 13.04, z + Math.cos(angle) * 1.64, 0.18, 2.15, 0.18, '#843e39');
  }
  prism(land, x, 14.15, z, 2.45, 0.28, 2.2, 1, 9, SLATE);
  prism(land, x, 16.25, z, 0.36, 0.08, 0.76, 1, 7, ['#c87f54', '#e6b274']);
}

function sampan(wood, light) {
  const bow = [[-1.62, 0.54, -2.42], [1.62, 0.54, -2.42], [1.38, 0.62, 1.52], [0.0, 0.82, 3.24], [-1.38, 0.62, 1.52]];
  for (let index = 0; index < bow.length; index++) {
    const first = bow[index], second = bow[(index + 1) % bow.length];
    const low = point => [point[0] * 0.73, -0.28, point[2] * 0.83];
    const rim = point => [point[0] * 0.90, point[1] - 0.14, point[2] * 0.94];
    wood.quad(low(first), low(second), second, first, WOOD, '#a65834');
    wood.quad(first, second, rim(second), rim(first), '#e6ab70', '#c48454');
    wood.quad(rim(first), rim(second), low(second), low(first), '#6a382e', '#9c5636');
    wood.face(rim(first), rim(second), [0, 0.22, 0], '#a35f39');
  }
  // Interior plank floorboards & cross benches
  for (let p = -2; p <= 2; p++) {
    box(wood, p * 0.44, 0.25, -0.2, 0.39, 0.04, 3.6, p % 2 ? '#9a5836' : '#85472c', '#b97448');
  }
  box(wood, 0, 0.42, -0.68, 2.45, 0.08, 0.58, '#8a482c', '#cc8d58');
  box(wood, 0, 0.44, 0.85, 2.25, 0.08, 0.52, '#8a482c', '#cc8d58');
  // Four lacquered canopy support posts with cross-beams
  for (const [x, z] of [[-1.16, -1.75], [1.16, -1.75], [-1.14, 1.38], [1.14, 1.38]]) {
    box(wood, x, 1.40, z, 0.16, 2.20, 0.22, '#7d3b29', '#e2a067');
  }
  box(wood, -1.15, 2.15, -0.18, 0.14, 0.14, 3.4, '#88432d', '#d6975f');
  box(wood, 1.15, 2.15, -0.18, 0.14, 0.14, 3.4, '#88432d', '#d6975f');
  // Arched faceted bamboo/papercraft canopy with warm inner ribs
  const fold = [[-1.72, 1.92], [-1.22, 2.38], [-0.54, 2.74], [0.54, 2.74], [1.22, 2.38], [1.72, 1.92]];
  for (let index = 0; index < fold.length - 1; index++) {
    for (let row = 0; row < 3; row++) {
      const edge = point => [point[0], point[1], -2.06 + row * 1.28];
      const front = point => [point[0] * (row === 2 ? 0.90 : 1), point[1] - (row === 2 ? 0.11 : 0), -0.78 + row * 1.28];
      wood.quad(edge(fold[index]), front(fold[index]), front(fold[index + 1]), edge(fold[index + 1]), ['#c09060', '#e8ca96', '#f4d9ac', '#dbb07e', '#e7bf8b'][index], PARCHMENT[(index + row) % 5]);
      // Warm backlit inner bamboo lining
      const inE = point => [point[0] * 0.94, point[1] - 0.08, -2.02 + row * 1.26];
      const inF = point => [point[0] * (row === 2 ? 0.85 : 0.94), point[1] - 0.08 - (row === 2 ? 0.11 : 0), -0.76 + row * 1.26];
      light.quad(inE(fold[index + 1]), inF(fold[index + 1]), inF(fold[index]), inE(fold[index]), '#d9934c', '#e6a65d');
    }
    // Curved arch ribs
    for (const rz of [-2.02, -0.76, 0.50, 1.72]) {
      const p0 = fold[index], p1 = fold[index + 1];
      wood.quad([p0[0] * 0.95, p0[1] - 0.09, rz - 0.05], [p1[0] * 0.95, p1[1] - 0.09, rz - 0.05], [p1[0] * 0.95, p1[1] - 0.16, rz + 0.05], [p0[0] * 0.95, p0[1] - 0.16, rz + 0.05], '#7a3b2a');
    }
  }
  // Lantern crossbars extending outward from rear canopy posts
  for (const side of [-1, 1]) {
    box(wood, side * 1.36, 1.98, -1.82, 0.56, 0.10, 0.12, '#7d3a29', '#d2935c');
  }
  // Seated boatman silhouette in traditional hanfu robe & wide dark faceted hat
  prism(wood, 0, 0.26, -0.68, 0.62, 0.36, 0.84, 0.92, 6, ['#e2be96', '#f4dbb4', '#c59d82'], 0.36);
  prism(wood, 0, 0.34, -0.68, 0.60, 0.55, 0.22, 0.92, 6, [RED, '#ce5442'], 0.36);
  // Flowing sleeves
  for (const s of [-1, 1]) {
    wood.quad([s * 0.28, 0.98, -0.68], [s * 0.56, 0.52, -0.82], [s * 0.64, 0.42, -0.52], [s * 0.32, 0.88, -0.45], '#f1d6ad', '#d7b088');
  }
  prism(wood, 0, 1.06, -0.63, 0.24, 0.23, 0.40, 0.95, 6, ['#a87762', '#d4a37c', '#edbf94'], 0.12);
  // Faceted black hat with crown knot and crimson headband
  prism(wood, 0, 1.38, -0.64, 0.68, 0.25, 0.44, 0.84, 8, ['#28212f', '#44353d', '#514141'], 0.28);
  prism(wood, 0, 1.78, -0.64, 0.26, 0.22, 0.22, 0.84, 6, ['#231c29', '#3c2e38'], 0.28);
  prism(wood, 0, 1.56, -0.64, 0.50, 0.42, 0.10, 0.84, 8, ['#d24f3c', '#af3a3c'], 0.28);
  // Ornate carved golden cloud relief (祥云) on the stern
  const badge = [[-1.22, 0.09], [-0.72, 0.22], [-0.52, 0.14], [-0.32, 0.37], [-0.08, 0.37], [0.18, 0.24], [0.26, 0.29], [0.49, 0.20], [0.69, 0.22], [1.22, 0.09], [0.74, 0.02], [0.43, 0.05], [0.24, -0.05], [-0.14, -0.06], [-0.46, 0.04], [-0.80, 0.02]];
  for (let index = 0; index < badge.length; index++) {
    const edge = point => [point[0], point[1], -2.17 - point[1] * 0.49];
    wood.face([0, 0.14, -2.25], edge(badge[index]), edge(badge[(index + 1) % badge.length]), index % 2 ? '#f6ca84' : '#d69e5a');
  }
  for (let index = 0; index < 23; index++) {
    const point = (step, offset) => {
      const angle = step * 0.225, radius = 0.022 + step * 0.0072 + offset;
      const y = 0.17 + Math.sin(angle) * radius * 0.68;
      return [-0.12 + Math.cos(angle) * radius, y, -2.19 - y * 0.49];
    };
    wood.quad(point(index, 0), point(index + 1, 0), point(index + 1, 0.025), point(index, 0.022), '#7e4730');
  }
}

function sampanRibbonGeometry() {
  const paper = new Paper();
  paper.quad([-0.14, 0, 0], [-0.04, 0.01, -0.02], [-0.42, -0.68, -0.24], [-0.66, -0.54, -0.17], '#c23732', '#ea6650');
  paper.quad([0.07, -0.01, -0.04], [0.18, -0.01, -0.02], [0.38, -0.60, -0.24], [0.15, -0.78, -0.20], '#af2a30', '#d85042');
  return paper.geometry();
}

function lotus(golden = false) {
  const paper = new Paper();
  const petals = golden ? ['#ffe68e', '#ffdc4f', '#f9be45', '#fff4c2', '#fff8d8'] : ['#ffcf6b', '#ffb24a', '#ee783c', '#ffe288', '#fff0bc'];
  // Outer base ring
  prism(paper, 0, 0.01, 0, 0.76, 0.96, 0.18, 1.44, 6, golden ? ['#d48642', '#fecf58', '#ffe68a'] : ['#a8543a', '#eea450', '#f4c46d'], 0.63);
  // Outer 6 large folded petals
  for (let side = 0; side < 6; side++) {
    const angle = side * TAU / 6;
    const point = (x, y, z) => [x * Math.cos(angle) - z * Math.sin(angle), y, (x * Math.sin(angle) + z * Math.cos(angle)) * 1.38];
    const lower = point(0.54, 0.19, 0), left = point(0.80, 0.78, -0.45), crest = point(1.06, side % 2 ? 1.50 : 1.30, 0), right = point(0.80, 0.78, 0.45), fold = point(0.99, 0.80, 0);
    paper.face(lower, left, fold, petals[0]); paper.face(left, crest, fold, petals[1]);
    paper.face(crest, right, fold, petals[2]); paper.face(right, lower, fold, petals[3]);
    paper.face(left, point(0.82, 0.82, -0.42), crest, petals[4]);
  }
  // Inner crown petals for richer silhouette
  for (let side = 0; side < 6; side++) {
    const angle = (side + 0.5) * TAU / 6;
    const point = (x, y, z) => [x * Math.cos(angle) - z * Math.sin(angle), y, (x * Math.sin(angle) + z * Math.cos(angle)) * 1.36];
    const base = point(0.30, 0.24, 0), l = point(0.46, 0.74, -0.26), top = point(0.56, golden ? 1.38 : 1.12, 0), r = point(0.46, 0.74, 0.26);
    paper.face(base, l, top, petals[3]);
    paper.face(base, top, r, petals[4]);
  }
  // Glowing incandescent core
  prism(paper, 0, 0.16, 0, 0.34, 0.22, 0.68, 1, 7, golden ? ['#fffce0', '#ffffff'] : ['#fff3bf', '#fff9df']);
  return paper.geometry();
}

function whirlpool(radius) {
  const pool = new Paper(), foam = new Paper();
  const palette = ['#081833', '#0e2d4d', '#144464', '#1d5b7b', '#307793', '#5a99b2'];
  for (let ring = 0; ring < palette.length; ring++) {
    for (let index = 0; index < 40; index++) {
      const point = (step, band) => {
        const angle = step * TAU / 40;
        const frac = band / palette.length;
        const dist = radius * frac * (1 - (0.08 + band * 0.005) * Math.sin(angle * 6 + band * 0.62));
        // Recessed vortex center dipping slightly below water plane
        const y = -0.14 + 0.40 * (frac ** 1.65);
        return [Math.cos(angle) * dist, y, Math.sin(angle) * dist];
      };
      pool.quad(point(index, ring), point(index, ring + 1), point(index + 1, ring + 1), point(index + 1, ring), palette[ring], palette[Math.max(0, ring - (index % 3 === 0 ? 1 : 0))]);
    }
  }
  // Dramatic crisp papercraft swirling white/cyan wave crests (concept-A right side)
  for (let strand = 0; strand < 7; strand++) {
    for (let index = 0; index < 26; index++) {
      const point = (step, edge) => {
        const t = step / 26;
        const angle = strand * TAU / 7 + t * 2.45;
        const taper = Math.sin(t * Math.PI) * (0.55 + 0.45 * Math.sin(step * 2.9) ** 2);
        const dist = radius * (0.36 + t * 0.70 + edge * 0.11 * taper);
        const ridgeLift = edge > 0 ? 0.11 * taper : 0.02 * taper;
        return [Math.cos(angle) * dist, 0.04 + 0.25 * (dist / radius) ** 1.7 + ridgeLift, Math.sin(angle) * dist];
      };
      foam.quad(point(index, -1), point(index, 0.3), point(index + 1, 0.7), point(index + 1, -0.45), index % 3 ? '#d4eef7' : '#f5f6eb', '#7eb5cc');
    }
  }
  return [pool.geometry(), foam.geometry()];
}

function paperGrain() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d'), random = mulberry32(48001);
  const pixels = context.createImageData(256, 256);
  for (let index = 0; index < pixels.data.length; index += 4) {
    const value = Math.round(166 + random() * 62);
    pixels.data.set([value, value, value, 255], index);
  }
  context.putImageData(pixels, 0, 0);
  for (let index = 0; index < 1400; index++) {
    const x = random() * 256, y = random() * 256;
    context.strokeStyle = index % 3 ? 'rgba(255,248,237,.16)' : 'rgba(65,45,58,.14)';
    context.beginPath(); context.moveTo(x, y); context.lineTo(x + random() * 13 - 6, y + random() * 5 - 2.5); context.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 2;
  return texture;
}

function effectTexture(kind) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d'), random = mulberry32(4321);
  if (kind === 'moon') {
    const grad = context.createRadialGradient(58, 56, 8, 64, 64, 60);
    grad.addColorStop(0, '#fff2c2');
    grad.addColorStop(0.55, '#ffd485');
    grad.addColorStop(0.92, '#f5a56c');
    grad.addColorStop(1, 'rgba(245,165,108,0)');
    context.fillStyle = grad; context.beginPath(); context.arc(64, 64, 60, 0, TAU); context.fill();
    context.save(); context.beginPath(); context.arc(64, 64, 57, 0, TAU); context.clip();
    for (let index = 0; index < 180; index++) {
      context.fillStyle = index % 2 ? 'rgba(226,134,86,.13)' : 'rgba(255,245,198,.14)';
      context.beginPath(); context.ellipse(random() * 128, random() * 128, 3 + random() * 24, 2 + random() * 5, -0.22, 0, TAU); context.fill();
    }
    context.restore();
  } else if (kind === 'reflection') {
    for (let index = 0; index < 82; index++) {
      const y = index * 1.38 + 6;
      const t = index / 82;
      const taper = Math.sin(t * Math.PI) * (1 - t * 0.65);
      const width = (6 + random() * 88) * taper;
      const g = Math.floor(155 + (1 - t) * 90);
      const b = Math.floor(55 + (1 - t) * 85);
      const alpha = (0.18 + random() * 0.72) * taper;
      context.fillStyle = `rgba(255,${g},${b},${alpha})`;
      context.fillRect(64 - width / 2 + (random() - 0.5) * 20, y, width, 0.9 + random() * 2.6);
    }
  } else if (kind === 'ring') {
    const grad = context.createRadialGradient(64, 64, 34, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255,235,175,0)');
    grad.addColorStop(0.52, 'rgba(255,220,140,0.85)');
    grad.addColorStop(0.75, 'rgba(180,235,240,0.45)');
    grad.addColorStop(1, 'rgba(255,220,140,0)');
    context.fillStyle = grad; context.fillRect(0, 0, 128, 128);
  } else {
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    const mist = kind === 'mist';
    gradient.addColorStop(0, mist ? 'rgba(218,186,216,.52)' : 'rgba(255,214,122,.82)');
    gradient.addColorStop(0.28, mist ? 'rgba(198,166,208,.32)' : 'rgba(255,168,62,.32)');
    gradient.addColorStop(0.65, mist ? 'rgba(164,136,188,.11)' : 'rgba(241,116,34,.10)');
    gradient.addColorStop(1, mist ? 'rgba(164,136,188,0)' : 'rgba(241,116,34,0)');
    context.fillStyle = gradient; context.fillRect(0, 0, 128, 128);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function buildBanks(root, route, paperMaterial, lightMaterial) {
  const random = mulberry32(97007);
  const lampHalos = [];
  const hangingLamps = [];
  const banners = [];
  const mistSlots = [];
  const strips = [];

  for (let strip = -24; strip < 584; strip += 48) {
    const paper = new Paper(), lit = new Paper();
    for (const side of [-1, 1]) {
      const bank = z => getRiverCenter(route, z) + side * getRiverHalfWidth(route, z);
      const step = (z, layer) => {
        const widths = [-0.35, 0.35, 1.55, 4.6, 10.2, 20.5, 38, 86];
        const heights = [-0.35, 0.55, 1.18, 1.42, 2.85, 5.4, 8.2, 10.6];
        return [
          bank(z) + side * (widths[layer] + Math.sin(z * 0.47 + layer) * layer * 0.22),
          heights[layer] + Math.sin(z * 0.21 + layer) * layer * 0.14,
          z
        ];
      };
      const palette = ['#646078', '#8d7a82', '#6a657a', '#575c6e', '#445a6b', '#3d5266', '#384a62', '#3f4c68'];
      for (let z = strip; z < strip + 48; z += 4) {
        for (let layer = 0; layer < 7; layer++) {
          const first = step(z, layer), second = step(z + 4, layer), third = step(z + 4, layer + 1), fourth = step(z, layer + 1);
          const color = palette[layer + (Math.floor(random() * 2))];
          if (side > 0) paper.quad(first, second, third, fourth, color, palette[layer]);
          else paper.quad(first, fourth, third, second, color, palette[layer]);
        }
      }

      // First-10-seconds hero foreground composition (frustum-aligned to match reference/concept-A.png!)
      if (strip === -24) {
        if (side === -1) {
          // Left foreground (z=14..28 sits right inside the 16:9 left frame on start screen!)
          const b0 = bank(22);
          // Hero overhanging sakura boughs sweeping gracefully into upper-left corner of frame 1
          sakuraTree(paper, b0 - 1.6, 0.90, 15.5, 2.85, random, PETAL, -1);
          sakuraTree(paper, b0 - 2.2, 0.85, 2.0, 2.35, random, PETAL, -1);
          // Ornate waterfront veranda pavilion with warm lattice windows & stilt pier
          pavilion(paper, lit, b0 - 3.3, 1.25, 24.5, 1.12, 1, -1);
          waterfrontVeranda(paper, lit, b0 - 0.35, 23.5, -1, 11.2, 3.8);
          hangingLamps.push({ x: b0 - 1.15, y: 3.92, z: 20.0, scale: 0.78, phase: 0.4 });
          hangingLamps.push({ x: b0 - 1.15, y: 3.92, z: 27.6, scale: 0.72, phase: 1.7 });
          lampHalos.push({ x: b0 - 1.15, y: 3.05, z: 20.0, size: 3.9, reflection: true });
          lampHalos.push({ x: b0 - 1.15, y: 3.05, z: 27.6, size: 3.5, reflection: true });
          lampHalos.push({ x: b0 + 1.25, y: 2.25, z: 18.2, size: 3.0, reflection: true });
          lampHalos.push({ x: b0 + 1.25, y: 2.25, z: 28.8, size: 3.0, reflection: true });
          // Second-row elevated hillside pavilion behind left foreground
          pavilion(paper, lit, b0 - 10.2, 3.6, 30, 1.08, 2, -1, { plaster: true });
          // Left shoreline rocks, reeds, and blooming pink lotus visible right beside left pier
          prism(paper, b0 + 0.9, -0.30, 14.5, 1.75, 0.82, 1.38, 1.35, 6, ROCK, 0.6, -0.2);
          reedCluster(paper, b0 + 1.1, 11.0, 8, random);
          for (const [lx, lz, ls, bloom] of [[b0 + 2.1, 16.2, 0.78, true], [b0 + 3.0, 18.4, 0.56, false], [b0 + 2.2, 12.6, 0.62, false]]) {
            prism(paper, lx, 0.02, lz, ls, ls * 0.94, 0.03, 1.45, 7, BUSH, lz);
            if (bloom) prism(paper, lx, 0.05, lz, ls * 0.22, ls * 0.50, ls * 0.46, 1.2, 6, PETAL, lz);
          }
        } else {
          // Right foreground: staggered warm-lit river town pavilions + hillside pagoda + teal bushes
          const b0 = bank(22);
          pavilion(paper, lit, b0 + 3.2, 1.22, 21.5, 1.04, 2, 1, { plaster: true });
          gableHouse(paper, lit, b0 + 3.8, 1.25, 33.0, 0.98, 1);
          waterfrontVeranda(paper, lit, b0 + 0.35, 22.0, 1, 9.6, 3.4);
          hangingLamps.push({ x: b0 + 1.35, y: 3.78, z: 18.4, scale: 0.72, phase: 2.3 });
          hangingLamps.push({ x: b0 + 1.35, y: 3.78, z: 25.8, scale: 0.68, phase: 3.1 });
          lampHalos.push({ x: b0 + 1.35, y: 2.95, z: 18.4, size: 3.6, reflection: true });
          lampHalos.push({ x: b0 + 1.35, y: 2.95, z: 25.8, size: 3.4, reflection: true });
          lampHalos.push({ x: b0 - 1.15, y: 2.25, z: 17.5, size: 3.0, reflection: true });
          // Hillside tiered tower behind right town
          pavilion(paper, lit, b0 + 10.8, 4.1, 29, 1.02, 3, 1);
          sakuraTree(paper, b0 + 2.2, 0.9, 12.5, 2.05, random, PETAL, 1);
          prism(paper, b0 - 0.6, -0.25, 14.0, 1.5, 0.68, 1.15, 1.3, 6, ROCK, 1.1, 0.2);
          prism(paper, b0 + 0.7, 0.42, 15.8, 1.2, 0.50, 1.0, 1.4, 6, BUSH, 0.4, 0.15);
          reedCluster(paper, b0 - 0.9, 27.5, 7, random);
        }
      }

      // Dense continuous river town along both banks (6 building/prop slots per 48-unit strip!)
      const slots = 6;
      for (let index = 0; index < slots; index++) {
        const z = strip + 3 + index * (48 / slots) + (random() - 0.5) * 2.5;
        if (strip === -24 && z > 10 && z < 34) continue;
        const x = bank(z);
        const nearArch = [...bridges, dockZ].some(arch => Math.abs(arch - z) < 7.5);
        const nearGarland = GARLAND_ZS.some(gz => Math.abs(gz - z) < 3.5);
        const roll = random();

        if (!nearArch && !nearGarland && (index % 2 === 0 || roll > 0.34)) {
          const size = 0.78 + random() * 0.46;
          const lot = x + side * (3.2 + random() * 1.9);
          const style = (index + Math.abs(Math.floor(strip / 48))) % 3;
          if (style === 0) {
            pavilion(paper, lit, lot, 1.24, z, size, roll > 0.45 ? 2 : 1, side, { plaster: roll > 0.5 });
          } else if (style === 1) {
            gableHouse(paper, lit, lot, 1.22, z, size * 0.96, side);
          } else {
            pavilion(paper, lit, lot, 1.24, z, size * 0.92, 2, side, { plaster: false });
          }

          // Waterfront stilt veranda / pier extending over water
          if (index % 2 === 0) {
            const pierX = x + side * (0.25 + random() * 0.65);
            waterfrontVeranda(paper, lit, pierX, z - 0.5, side, 6.2 + random() * 2.2, 3.0);
            const postX = pierX - side * 1.35;
            lampHalos.push({ x: postX, y: 2.15, z: z - 3.2, size: 2.8, reflection: true });
            // Swaying hanging lantern from pavilion eave
            const hangX = lot - side * size * 2.15;
            const hangY = 1.24 + size * 2.48;
            hangingLamps.push({ x: hangX, y: hangY, z: z - 0.6, scale: 0.62, phase: z * 0.17 + side });
            lampHalos.push({ x: hangX, y: hangY - 0.68, z: z - 0.6, size: 3.0, reflection: true });
          } else if (roll > 0.48) {
            // Waving vertical shop pennant / banner
            banners.push({
              x: lot - side * size * 2.25,
              y: 1.24 + size * 2.55,
              z: z - 1.2,
              scale: 0.85 + random() * 0.35,
              phase: z * 0.23 + side * 1.3
            });
          }

          // Second & third terrace hillside architecture for rich layered rooftops!
          if (index === 1 || index === 4) {
            const highLot = lot + side * (7.2 + random() * 3.5);
            const tiers = index === 4 && roll > 0.4 ? 3 : 2;
            pavilion(paper, lit, highLot, 3.2 + random() * 1.6, z + 3.5, 0.85 + random() * 0.30, tiers, side, { plaster: index === 1 });
          }
        } else {
          // Lush sakura groves & dark-teal papercraft trees (with periodic overhanging foreground framing!)
          const isSakura = strip < 220 || index % 2 === 1 || roll > 0.42;
          const overhang = isSakura && index === 3 ? side : 0;
          sakuraTree(
            paper,
            x + side * (1.3 + random() * 3.2),
            0.80,
            z,
            isSakura ? 1.35 + random() * 1.05 : 0.85 + random() * 0.72,
            random,
            isSakura ? PETAL : BUSH,
            overhang
          );
          if (index === 5) {
            // Hillside backdrop tree or small ridge pavilion
            pavilion(paper, lit, x + side * 11.5, 4.1, z + 2, 0.82, 2, side, { plaster: true });
          }
        }

        // Shoreline rocks, bushes, reeds & lotus pads
        const stoneX = x + side * 0.15;
        prism(paper, stoneX, -0.28, z + 2.8, 0.95 + random() * 0.68, 0.48, 0.55 + random() * 0.68, 1.35, 6, ROCK, random() * TAU, side * 0.22);
        if (index % 2 === 0) {
          prism(paper, stoneX + side * 1.25, 0.45, z + 3.3, 0.68 + random() * 0.35, 0.28, 0.62, 1.6, 5, BUSH, random() * TAU, 0.18);
        } else {
          reedCluster(paper, x - side * 0.25, z + 1.8, 4 + Math.floor(random() * 4), random);
        }
        for (let lily = 0; lily < (index % 2 ? 3 : 1); lily++) {
          const lilyX = x - side * (0.40 + random() * 1.05);
          const lilyZ = z - 3.2 + lily * 0.95;
          const size = 0.24 + random() * 0.48;
          prism(paper, lilyX, 0.018, lilyZ, size, size * 0.95, 0.025, 1.48, 6, BUSH, random() * TAU);
          if (lily === 2) prism(paper, lilyX, 0.044, lilyZ, size * 0.18, size * 0.46, size * 0.40, 1.2, 5, PETAL, random() * TAU);
        }
      }

      // Soft bank-hugging twilight mist pockets
      if (strip >= -24 && strip <= 520) {
        mistSlots.push({
          x: bank(strip + 24) - side * 2.2,
          y: 0.72,
          z: strip + 24,
          sx: 13.5,
          sy: 2.4,
          phase: strip * 0.07 + side * 2.1,
          speed: 0.35 * -side
        });
      }
    }
    const pMesh = new THREE.Mesh(paper.geometry(), paperMaterial);
    const lMesh = new THREE.Mesh(lit.geometry(), lightMaterial);
    root.add(pMesh, lMesh);
    strips.push({ z: strip, paper: pMesh, lit: lMesh });
  }
  return { lampHalos, hangingLamps, banners, mistSlots, strips };
}

function mountainRidge(seed, distance, height, color, dark, baseTint) {
  const paper = new Paper(), random = mulberry32(seed);
  const points = [];
  for (let index = 0; index <= 40; index++) {
    const x = -280 + index * 14;
    const crown = 0.20 + Math.min(1, Math.abs(x + 8) / 155) * 0.78;
    const y = height * crown * (0.44 + random() * 0.56) + Math.sin(index * 0.87 + seed) * height * 0.11;
    points.push([x, y - 13, distance + random() * 12]);
  }
  for (let index = 0; index < points.length - 1; index++) {
    const first = points[index], second = points[index + 1];
    const mid = [first[0] * 0.52 + second[0] * 0.48, Math.min(first[1], second[1]) - height * 0.18, distance - 6];
    paper.face(first, second, mid, color);
    paper.quad(first, mid, [second[0], -26, distance - 4], [first[0], -26, distance - 2], index % 2 ? dark : baseTint, baseTint);
    paper.face(mid, second, [second[0], -26, distance - 4], index % 2 ? baseTint : dark);
  }
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false });
  return new THREE.Mesh(paper.geometry(), material);
}

function createWater(root) {
  const rows = 96, columns = 18, step = 3.15;
  const position = new Float32Array(rows * columns * 18);
  const colors = new Float32Array(position.length);
  const metaAttr = new Float32Array(rows * columns * 12); // x: depth(0=bank..1=center), y: edgeFoam
  const nodes = new Float32Array((rows + 1) * (columns + 1) * 3);
  const noise = new Float32Array(nodes.length);
  const random = mulberry32(8382);
  for (let index = 0; index < noise.length; index++) noise[index] = random();
  const inks = ['#092e40', '#0e4155', '#134e63', '#0b3a4e', '#10465a', '#1b5d72', '#0d3648', '#175468'].map(ink);
  const pigments = Uint8Array.from({ length: (rows + 1) * columns * 2 }, () => Math.floor(random() * inks.length));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aMeta', new THREE.BufferAttribute(metaAttr, 2).setUsage(THREE.DynamicDrawUsage));

  const uniforms = {
    uTime: { value: 0 },
    uFogColor: { value: new THREE.Color(FOG_COLOR) },
    uFogDensity: { value: FOG_DENSITY },
    uBoatPos: { value: new THREE.Vector3(0, 0, 0) },
    uBoatGlow: { value: 1.0 },
    uMoonX: { value: -44.0 }
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec3 color;
      attribute vec2 aMeta;
      varying vec3 vColor;
      varying vec3 vWorldPos;
      varying vec2 vMeta;
      varying float vFogDepth;
      void main() {
        vColor = color;
        vMeta = aMeta;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vec4 mvPos = viewMatrix * worldPos;
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uBoatPos;
      uniform float uBoatGlow;
      uniform float uMoonX;
      varying vec3 vColor;
      varying vec3 vWorldPos;
      varying vec2 vMeta;
      varying float vFogDepth;

      void main() {
        // Crisp papercraft flat facet normal via screen-space derivatives
        vec3 N = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
        if (N.y < 0.0) N = -N;
        // Subtle animated liquid micro-ripple perturbation
        float r1 = sin(vWorldPos.x * 1.45 + vWorldPos.z * 2.1 - uTime * 2.2);
        float r2 = cos(vWorldPos.x * 2.3 - vWorldPos.z * 1.65 - uTime * 1.7);
        vec3 rippleN = normalize(N + vec3(r1 * 0.085, 0.0, r2 * 0.095));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(vec3(-0.34, 0.52, 0.78));

        // Base deep teal-jade modulated by channel depth
        vec3 deepCol = mix(vColor * 1.18, vColor * 0.78, vMeta.x);
        float ndl = max(dot(rippleN, L), 0.0);
        float facetShade = 0.66 + 0.56 * ndl;
        vec3 col = deepCol * facetShade;

        // Twilight sky Fresnel reflection (soft plum-rose sheen at grazing distance)
        float fresnel = pow(1.0 - max(dot(rippleN, V), 0.0), 3.2);
        vec3 skyTint = mix(vec3(0.28, 0.25, 0.44), vec3(0.76, 0.46, 0.52), smoothstep(20.0, 120.0, vFogDepth));
        col = mix(col, skyTint, clamp(fresnel * 0.58, 0.0, 0.55));

        // Crisp faceted moonlight specular glints on wave crests
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(rippleN, H), 0.0), 38.0);
        col += vec3(1.0, 0.84, 0.64) * spec * 0.42;

        // Shimmering moon reflection path across water toward moon azimuth
        float relZ = max(0.0, vWorldPos.z - cameraPosition.z);
        float targetX = cameraPosition.x + (uMoonX / 145.0) * relZ * 0.48;
        float distPath = abs(vWorldPos.x - targetX);
        float pathMask = exp(-distPath * distPath / (18.0 + relZ * 0.25)) * smoothstep(8.0, 48.0, relZ);
        float moonBars = smoothstep(0.22, 0.88, sin(vWorldPos.z * 3.8 - uTime * 2.7 + r1 * 1.8) * 0.5 + 0.5);
        col += vec3(1.0, 0.78, 0.52) * pathMask * moonBars * (0.28 + 0.28 * ndl);

        // Warm golden boat lantern bounce on water surrounding the sampan
        vec2 dBoat = vWorldPos.xz - uBoatPos.xz;
        float boatDistSq = dot(dBoat, dBoat);
        float boatWarm = exp(-boatDistSq * 0.042) * uBoatGlow;
        float boatRipple = 0.72 + 0.28 * sin(sqrt(boatDistSq) * 3.2 - uTime * 4.5);
        col += vec3(1.0, 0.64, 0.22) * boatWarm * boatRipple * 0.46;

        // Subtle papercraft shoreline foam crease along the banks
        float foamWave = 0.6 + 0.4 * sin(vWorldPos.z * 1.8 - uTime * 2.1 + vWorldPos.x);
        col = mix(col, vec3(0.56, 0.78, 0.82), vMeta.y * foamWave * 0.34);

        // Subtle paper grain so water harmonizes with folded papercraft banks
        float grain = fract(sin(dot(floor(vWorldPos.xz * 12.0), vec2(12.9898, 78.233))) * 43758.5453);
        col *= 0.96 + grain * 0.07;

        // Exponential fog matching scene.fog
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });

  const surface = new THREE.Mesh(geometry, material);
  surface.frustumCulled = false;
  root.add(surface);
  const centers = new Float64Array(rows + 1), widths = new Float64Array(rows + 1);
  const colMeta = new Float32Array((columns + 1) * 2);
  for (let c = 0; c <= columns; c++) {
    const u = c / columns; // 0..1 across river
    const edgeDist = Math.min(u, 1 - u) * 2; // 0 at bank, 1 at center
    colMeta[c * 2] = Math.min(1, edgeDist * 1.15);
    colMeta[c * 2 + 1] = edgeDist < 0.14 ? (1 - edgeDist / 0.14) : 0;
  }

  let lastStart, lastRoute, offset = 0, metaOffset = 0;

  function write(index, colIdx) {
    position[offset++] = nodes[index]; position[offset++] = nodes[index + 1]; position[offset++] = nodes[index + 2];
    metaAttr[metaOffset++] = colMeta[colIdx * 2];
    metaAttr[metaOffset++] = colMeta[colIdx * 2 + 1];
  }

  return (route, z, time, boatWorldX, boatWorldZ, boatGlow, moonX) => {
    uniforms.uTime.value = time;
    uniforms.uBoatPos.value.set(boatWorldX, 0, boatWorldZ);
    uniforms.uBoatGlow.value = boatGlow;
    uniforms.uMoonX.value = moonX;

    const start = Math.floor((z - 34) / step);
    if (lastStart !== start || route !== lastRoute) {
      for (let row = 0; row <= rows; row++) {
        centers[row] = getRiverCenter(route, (start + row) * step);
        widths[row] = getRiverHalfWidth(route, (start + row) * step) + 0.85;
        if (row === rows) continue;
        const frozenRow = ((start + row) % (rows + 1) + rows + 1) % (rows + 1);
        for (let triangle = 0; triangle < columns * 2; triangle++) {
          const color = inks[pigments[frozenRow * columns * 2 + triangle]];
          const cOffset = (row * columns * 2 + triangle) * 9;
          for (let vertex = 0; vertex < 9; vertex += 3) {
            colors[cOffset + vertex] = color.r; colors[cOffset + vertex + 1] = color.g; colors[cOffset + vertex + 2] = color.b;
          }
        }
      }
      geometry.attributes.color.needsUpdate = true;
      lastStart = start; lastRoute = route;
    }
    for (let row = 0; row <= rows; row++) {
      const baseZ = (start + row) * step;
      const rowIndex = ((start + row) % (rows + 1) + rows + 1) % (rows + 1);
      for (let column = 0; column <= columns; column++) {
        const index = (row * (columns + 1) + column) * 3;
        const seed = (rowIndex * (columns + 1) + column) * 3;
        const edge = column === 0 || column === columns;
        const px = centers[row] + widths[row] * ((column + (edge ? 0 : (noise[seed] - 0.5) * 0.66)) * 2 / columns - 1);
        const pz = baseZ + (edge ? 0 : (noise[seed + 1] - 0.5) * step * 0.62);
        nodes[index] = px;
        nodes[index + 1] = -0.04
          + Math.sin(px * 0.48 + pz * 0.32 - time * 1.35) * 0.072
          + Math.cos(pz * 0.26 - px * 0.18 - time * 0.92) * 0.042;
        nodes[index + 2] = pz;
      }
    }
    offset = 0; metaOffset = 0;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const first = (row * (columns + 1) + column) * 3, second = first + 3, third = first + (columns + 1) * 3, fourth = third + 3;
        write(first, column); write(third, column); write(second, column + 1);
        write(second, column + 1); write(third, column); write(fourth, column + 1);
      }
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.aMeta.needsUpdate = true;
  };
}

function currentRibbon(item) {
  const paper = new Paper();
  for (let lane = -1; lane <= 1; lane++) {
    for (let index = 0; index < 24; index++) {
      const t = index / 24;
      const shift = lane * 0.29 + Math.sin(t * 4.5 + lane) * 0.11;
      const x = (shift + t * Math.sign(item.pushX) * 0.12) * item.width;
      const z = (t - 0.5) * item.length;
      const width = (0.095 + 0.085 * Math.sin(t * Math.PI)) * item.width;
      const y = 0.045 + (index % 3) * 0.018;
      paper.quad([x - width, y, z - 0.9], [x + width * 0.3, y, z - 0.52], [x + width, y, z + 1.4], [x - width * 0.35, y, z + 0.45], '#ace2df', '#5bc2b3');
    }
  }
  return paper.geometry();
}

function createWake() {
  const paper = new Paper();
  // Dramatic concept-A folded curved white/cyan V-wake wings + inner frothy stern wash + bow collar
  for (const side of [-1, 1]) {
    for (let row = 0; row < 12; row++) {
      const t = row / 11;
      const x = side * (0.95 + t * 2.95 + t * t * 0.9);
      const z = 0.42 - row * 0.96;
      const w = 0.45 + t * 0.52;
      const color = row % 2 ? '#b6dbe2' : '#eef1e6';
      const crease = row % 3 === 0 ? '#79b2c5' : '#96c6d3';
      paper.quad(
        [x - side * w * 0.55, 0.08, z - 0.52],
        [x - side * w * 0.28, 0.06, z + 0.92],
        [x + side * w * 0.85, 0.145 - t * 0.05, z + 0.18],
        [x + side * w * 0.42, 0.07, z - 0.95],
        color, crease
      );
      if (row < 7) {
        // Inner stern froth ribbons
        const ix = side * (0.35 + row * 0.16);
        paper.quad(
          [ix - side * 0.18, 0.065, z - 1.1],
          [ix - side * 0.12, 0.065, z - 0.2],
          [ix + side * 0.24, 0.09, z - 0.55],
          [ix + side * 0.14, 0.065, z - 1.35],
          '#d8ecef', '#7db3c6'
        );
      }
    }
    // Bow cutting ripple collar right at the prow
    paper.quad(
      [side * 0.06, 0.09, 3.22],
      [side * 0.72, 0.10, 2.38],
      [side * 1.15, 0.08, 1.55],
      [side * 0.55, 0.07, 1.85],
      '#eef3eb', '#95c9d6'
    );
  }
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.86, depthWrite: false, side: THREE.DoubleSide });
  return new THREE.Mesh(paper.geometry(), material);
}

function sprite(material, size) {
  const object = new THREE.Sprite(material);
  object.scale.set(size, size, 1);
  return object;
}

export function createScene(canvas, { reducedMotion = false } = {}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch { return null; }
  renderer.setPixelRatio(Math.min(2, globalThis.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene(), world = new THREE.Group(), landscape = new THREE.Group();
  scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);
  world.scale.set(-1, 1, DEPTH);
  scene.add(world, landscape);

  const camera = new THREE.PerspectiveCamera(46, 1, 0.12, 420);
  const grain = paperGrain();
  const paperMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0.02, bumpMap: grain, bumpScale: 0.044, side: THREE.DoubleSide });
  const lightMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });

  // Warm flickering candlelight shader for architectural lit windows & hanging lantern cores
  const windowUniforms = {
    uTime: { value: 0 },
    uFogColor: { value: new THREE.Color(FOG_COLOR) },
    uFogDensity: { value: FOG_DENSITY }
  };
  const windowLightMaterial = new THREE.ShaderMaterial({
    uniforms: windowUniforms,
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec3 color;
      varying vec3 vColor;
      varying vec3 vWorldPos;
      varying float vFogDepth;
      void main() {
        vColor = color;
        vec4 localPos = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          localPos = instanceMatrix * localPos;
        #endif
        vec4 worldPos = modelMatrix * localPos;
        vWorldPos = worldPos.xyz;
        vec4 mvPos = viewMatrix * worldPos;
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec3 vColor;
      varying vec3 vWorldPos;
      varying float vFogDepth;
      void main() {
        float flicker = 0.92
          + 0.055 * sin(uTime * 2.6 + vWorldPos.x * 1.13 + vWorldPos.z * 0.71)
          + 0.03 * sin(uTime * 6.3 + vWorldPos.z * 1.9);
        vec3 col = vColor * (1.16 * flicker);
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        col = mix(col, uFogColor, clamp(fogFactor * 0.78, 0.0, 0.85));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });

  // Strictly <= 3 Three.js lights: Hemisphere + Directional Moonlight + Hero Boat PointLight
  scene.add(new THREE.HemisphereLight(0xc2b2f5, 0x3b2a4a, 1.18));
  const key = new THREE.DirectionalLight(0xffcfa0, 1.38);
  key.position.set(-22, 24, 14);
  scene.add(key);
  const boatLight = new THREE.PointLight(0xffa846, 15, 14, 1.6);
  scene.add(boatLight);

  // Rich twilight sky dome with procedural watercolor clouds, horizon rose glow, and zenith stars
  const skyUniforms = {
    uTime: { value: 0 },
    uMoonDir: { value: new THREE.Vector3(-0.34, 0.17, 0.92).normalize() }
  };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(385, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: `varying vec3 vDir;
      void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uMoonDir;
      varying vec3 vDir;
      void main() {
        vec3 ray = normalize(vDir);
        vec3 zenith  = vec3(0.16, 0.11, 0.34);
        vec3 upper   = vec3(0.39, 0.21, 0.49);
        vec3 mid     = vec3(0.73, 0.35, 0.53);
        vec3 horizon = vec3(0.95, 0.59, 0.44);
        vec3 col = mix(horizon, mid, smoothstep(-0.04, 0.12, ray.y));
        col = mix(col, upper, smoothstep(0.10, 0.28, ray.y));
        col = mix(col, zenith, smoothstep(0.24, 0.58, ray.y));

        // Soft luminous twilight clouds drifting gently across the sky
        vec2 cUv = ray.xz / (max(0.14, ray.y + 0.18));
        float cloud = sin(cUv.x * 1.4 + uTime * 0.025) * cos(cUv.y * 1.2 - uTime * 0.015)
          + 0.5 * sin(cUv.x * 3.1 - cUv.y * 2.2 + uTime * 0.04)
          + 0.25 * cos(cUv.x * 5.7 + cUv.y * 4.1);
        float cloudMask = smoothstep(0.25, 1.15, cloud) * smoothstep(-0.02, 0.10, ray.y) * smoothstep(0.50, 0.14, ray.y);
        float moonProx = pow(max(dot(ray, uMoonDir), 0.0), 5.0);
        vec3 cloudTint = mix(vec3(0.64, 0.38, 0.58), vec3(1.0, 0.78, 0.58), moonProx * 0.85 + smoothstep(0.25, 0.02, ray.y) * 0.45);
        col = mix(col, cloudTint, cloudMask * 0.38);

        // Warm peach-gold atmospheric moon glow
        col += vec3(1.0, 0.72, 0.46) * pow(max(dot(ray, uMoonDir), 0.0), 14.0) * 0.45;

        // Delicate twinkling zenith twilight stars
        vec2 starCell = floor(ray.xz * 75.0);
        float starRnd = fract(sin(dot(starCell, vec2(127.1, 311.7))) * 43758.5453);
        if (starRnd > 0.986 && ray.y > 0.22) {
          vec2 starPos = fract(ray.xz * 75.0) - 0.5;
          float d = length(starPos);
          float twinkle = 0.65 + 0.35 * sin(uTime * 2.5 + starRnd * 80.0);
          col += vec3(1.0, 0.94, 0.85) * smoothstep(0.24, 0.02, d) * smoothstep(0.22, 0.44, ray.y) * twinkle * 0.65;
        }

        // Paper grain
        float g = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        col *= 0.98 + g * 0.04;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  }));
  sky.renderOrder = -10;
  scene.add(sky);

  const haloTexture = effectTexture('halo'), mistTexture = effectTexture('mist'), reflectionTexture = effectTexture('reflection'), ringTexture = effectTexture('ring');
  const shineMaterial = new THREE.SpriteMaterial({ map: haloTexture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.82, fog: false });
  const moon = sprite(new THREE.SpriteMaterial({ map: effectTexture('moon'), fog: false, depthWrite: false }), 17.5);
  const moonHalo = sprite(shineMaterial, 42);
  landscape.add(moonHalo, moon);

  // 4 atmospheric layered mountain ridges (far hazy rose-violet -> near deep indigo-teal)
  for (const [seed, dist, height, color, dark, base] of [
    [37, 305, 108, '#966c9a', '#865d90', '#a97b9e'],
    [51, 266, 94,  '#7b5b8c', '#6c5081', '#8d6a95'],
    [73, 226, 80,  '#5c4a7b', '#4d416f', '#6b5785'],
    [96, 186, 72,  '#3d3d64', '#313456', '#4a466d']
  ]) landscape.add(mountainRidge(seed, dist, height, color, dark, base));

  // Distant hilltop pagoda silhouettes (fog: false so crisp twilight silhouettes & warm glowing windows read clearly!)
  const ridgePaper = new Paper(), ridgeLight = new Paper();
  const distantSilhouetteMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false });
  const distantGlowMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false });
  for (const [x, y, z, size, tiers, side] of [
    [22,  21, 212, 3.6, 3, -1],  // Central-left ridge pagoda like concept-A!
    [-58, 17, 184, 3.5, 3, 1],   // Right hilltop pagoda under the moon like concept-A!
    [76,  15, 176, 4.2, 3, -1],  // Far left ridge temple
    [-26, 11, 224, 2.5, 2, 1],   // Distant mid-right shrine
    [52,  10, 232, 2.6, 2, -1]   // Distant mid-left shrine
  ]) {
    prism(ridgePaper, x, -8, z, 15, 8.5, y + 9, 0.6, 7, ['#413e63', '#4e486f', '#363659'], 0.7);
    pavilion(ridgePaper, ridgeLight, x, y, z, size, tiers, side);
  }
  // Tint distant pagoda paper slightly toward twilight silhouette palette for aerial perspective
  const rCols = ridgePaper.colors;
  for (let i = 0; i < rCols.length; i += 3) {
    rCols[i] = rCols[i] * 0.42 + 0.16;
    rCols[i + 1] = rCols[i + 1] * 0.40 + 0.15;
    rCols[i + 2] = rCols[i + 2] * 0.56 + 0.25;
  }
  landscape.add(new THREE.Mesh(ridgePaper.geometry(), distantSilhouetteMat), new THREE.Mesh(ridgeLight.geometry(), distantGlowMat));

  // Horizon twilight haze band separating water & distant ridges
  const horizonMist = new THREE.Mesh(
    new THREE.PlaneGeometry(340, 32),
    new THREE.MeshBasicMaterial({ map: mistTexture, transparent: true, opacity: 0.46, depthWrite: false, fog: false, side: THREE.DoubleSide })
  );
  horizonMist.position.set(0, 6, 172);
  landscape.add(horizonMist);

  const water = createWater(world);

  // Hero sampan + swinging hanging lanterns + fluttering hat ribbons
  const heroPaper = new Paper(), heroLight = new Paper();
  const hero = new THREE.Group();
  sampan(heroPaper, heroLight);
  const heroMaterial = paperMaterial.clone(), heroLit = lightMaterial.clone();
  heroMaterial.transparent = heroLit.transparent = true;
  heroMaterial.forceSinglePass = heroLit.forceSinglePass = true;
  hero.add(new THREE.Mesh(heroPaper.geometry(), heroMaterial), new THREE.Mesh(heroLight.geometry(), heroLit));

  const [hangCapGeo, hangCoreGeo] = hangingLanternGeometries();
  const boatLanterns = [-1, 1].map(side => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 1.54, 1.98, -1.82);
    const cap = new THREE.Mesh(hangCapGeo, heroMaterial);
    const core = new THREE.Mesh(hangCoreGeo, heroLit);
    cap.scale.setScalar(0.56);
    core.scale.setScalar(0.56);
    pivot.add(cap, core);
    hero.add(pivot);
    return pivot;
  });
  const ribbons = new THREE.Mesh(sampanRibbonGeometry(), heroMaterial);
  ribbons.position.set(0, 1.56, -1.02);
  hero.add(ribbons);

  const wake = createWake();
  world.add(wake, hero);

  // Rotating harbor lighthouse volumetric beam
  const beaconPaper = new Paper();
  for (let index = 0; index < 6; index++) {
    const angle = index * TAU / 6, next = (index + 1) * TAU / 6;
    beaconPaper.quad([0, 0, 0], [38, Math.cos(angle) * 2.9, Math.sin(angle) * 4.2], [38, Math.cos(next) * 2.9, Math.sin(next) * 4.2], [0.08, 0, 0], '#ffc878');
  }
  const beam = new THREE.Mesh(beaconPaper.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.095, depthWrite: false, blending: THREE.AdditiveBlending }));
  beam.position.set(19.7, 13.1, dockZ + 1);
  world.add(beam);

  const stamp = new THREE.Object3D();
  const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  const swayQuat = new THREE.Quaternion(), swayEuler = new THREE.Euler();

  // Animated shimmering reflection shader (1 instanced draw call for ALL lantern & window reflections!)
  const reflectionUniforms = {
    uMap: { value: reflectionTexture },
    uTime: { value: 0 },
    uFogColor: { value: new THREE.Color(FOG_COLOR) },
    uFogDensity: { value: FOG_DENSITY }
  };
  const reflectionMaterial = new THREE.ShaderMaterial({
    uniforms: reflectionUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vFogDepth;
      void main() {
        vUv = uv;
        vec4 localPos = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          localPos = instanceMatrix * localPos;
        #endif
        vec4 worldPos = modelMatrix * localPos;
        vWorldPos = worldPos.xyz;
        vec4 mvPos = viewMatrix * worldPos;
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uTime;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vFogDepth;
      void main() {
        float wave = sin(vUv.y * 28.0 - uTime * 3.8 + vWorldPos.x * 0.65) * 0.068 * (0.35 + vUv.y * 0.85)
          + sin(vUv.y * 54.0 + uTime * 2.4 + vWorldPos.z * 0.45) * 0.025;
        vec2 uv = vec2(clamp(vUv.x + wave, 0.02, 0.98), vUv.y);
        vec4 tex = texture2D(uMap, uv);
        float shimmer = 0.80 + 0.24 * sin(uTime * 4.4 + vWorldPos.z * 0.85 + vUv.y * 16.0);
        float fogFade = exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        float alpha = tex.a * 0.86 * shimmer * fogFade;
        if (alpha < 0.01) discard;
        vec3 warm = mix(tex.rgb, vec3(1.0, 0.85, 0.46), (1.0 - vUv.y) * 0.35);
        gl_FragColor = vec4(warm * 1.15, alpha);
      }
    `
  });

  const haloMaterial = new THREE.MeshBasicMaterial({ map: haloTexture, transparent: true, opacity: 0.78, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  haloMaterial.forceSinglePass = true;
  const mistInstMaterial = new THREE.MeshBasicMaterial({ map: mistTexture, transparent: true, opacity: 0.56, depthWrite: false, side: THREE.DoubleSide });
  mistInstMaterial.forceSinglePass = true;
  const ringInstMaterial = new THREE.MeshBasicMaterial({ map: ringTexture, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  ringInstMaterial.forceSinglePass = true;

  // Waving banner shader (1 instanced draw call for all riverside shop pennants!)
  const bannerUniforms = {
    uTime: { value: 0 },
    uFogColor: { value: new THREE.Color(FOG_COLOR) },
    uFogDensity: { value: FOG_DENSITY }
  };
  const bannerMaterial = new THREE.ShaderMaterial({
    uniforms: bannerUniforms,
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec3 color;
      varying vec3 vColor;
      varying float vFogDepth;
      uniform float uTime;
      void main() {
        vColor = color;
        vec3 p = position;
        float hang = clamp(-p.y / 2.1, 0.0, 1.0);
        vec4 localOrigin = vec4(0.0, 0.0, 0.0, 1.0);
        #ifdef USE_INSTANCING
          localOrigin = instanceMatrix * localOrigin;
        #endif
        vec4 worldOrigin = modelMatrix * localOrigin;
        float sway = sin(uTime * 2.9 + worldOrigin.z * 0.45 - hang * 3.6) * hang * 0.24;
        p.x += sway;
        p.z += cos(uTime * 2.1 + worldOrigin.x * 0.5 - hang * 2.8) * hang * 0.14;
        vec4 localPos = vec4(p, 1.0);
        #ifdef USE_INSTANCING
          localPos = instanceMatrix * localPos;
        #endif
        vec4 worldPos = modelMatrix * localPos;
        vec4 mvPos = viewMatrix * worldPos;
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec3 vColor;
      varying float vFogDepth;
      void main() {
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        vec3 col = mix(vColor * 0.92, uFogColor, clamp(fogFactor, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });

  const plane = new THREE.PlaneGeometry(1, 1);
  const lotusGeometry = lotus(), goldenGeometry = lotus(true);
  const bannerGeo = bannerGeometry();

  function makeInstances(geometry, material, count, parent) {
    const instances = new THREE.InstancedMesh(geometry, material, Math.max(1, count));
    instances.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    instances.frustumCulled = false;
    parent.add(instances);
    return instances;
  }

  function place(mesh, index, x, y, z, width, height, depth, quaternion) {
    stamp.position.set(x, y, z); stamp.scale.set(width, height, depth);
    if (quaternion) stamp.quaternion.copy(quaternion);
    else stamp.quaternion.identity();
    stamp.updateMatrix(); mesh.setMatrixAt(index, stamp.matrix);
  }

  // Pooled multi-color burst sparks / embers / splash droplets (1 draw call)
  const particleCount = 128;
  const flecks = makeInstances(new THREE.OctahedronGeometry(0.18, 0), new THREE.MeshBasicMaterial({ color: '#ffffff' }), particleCount, world);
  const particles = Array.from({ length: particleCount }, () => ({ life: 0, maxLife: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, grav: 5.5, color: new THREE.Color('#ffd691') }));
  for (let i = 0; i < particleCount; i++) flecks.setColorAt(i, particles[i].color);

  // Pooled expanding water ripple rings (pickups, skims, hits, wake pulses — 1 draw call)
  const ringCount = 28;
  const ringsMesh = makeInstances(plane, ringInstMaterial, ringCount, world);
  const rings = Array.from({ length: ringCount }, () => ({ life: 0, maxLife: 1, x: 0, z: 0, startSize: 1, endSize: 6, color: new THREE.Color('#ffd880') }));
  for (let i = 0; i < ringCount; i++) ringsMesh.setColorAt(i, rings[i].color);

  // Pooled curved wake trail foam crescents (1 draw call)
  const wakeTrailCount = 24;
  const wakeTrailMesh = makeInstances(plane, new THREE.MeshBasicMaterial({ map: ringTexture, color: '#ffffff', transparent: true, opacity: 0.46, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }), wakeTrailCount, world);
  const wakeTrails = Array.from({ length: wakeTrailCount }, () => ({ life: 0, maxLife: 1, x: 0, z: 0, size: 1.5 }));
  const tmpColor = new THREE.Color();
  for (let i = 0; i < wakeTrailCount; i++) wakeTrailMesh.setColorAt(i, tmpColor.set('#8ad4e2'));
  let wakeTrailIndex = 0, wakeTimer = 0;

  // Drifting folded papercraft sakura petals (1 draw call)
  const petalPaper = new Paper();
  petalPaper.quad([0, -0.13, 0], [-0.18, 0.05, 0.03], [0, 0.14, 0.04], [0.15, 0.06, -0.035], '#df7e96', '#f7a8b0');
  petalPaper.face([-0.10, 0.024, 0.044], [0, 0.14, 0.04], [0, -0.04, 0.047], '#ffc6c4');
  const petalCount = 52;
  const blossoms = makeInstances(petalPaper.geometry(), lightMaterial, petalCount, world);
  const petalRotation = new THREE.Quaternion(), petalAngles = new THREE.Euler();
  const petalRandom = mulberry32(80529);
  const petalSeeds = Array.from({ length: petalCount }, () => ({ across: petalRandom(), height: petalRandom(), depth: petalRandom(), phase: petalRandom() * TAU, speed: 0.7 + petalRandom() * 0.7 }));

  // Warm twilight fireflies / floating embers (1 draw call)
  const fireflyCount = 64;
  const fireflies = makeInstances(plane, haloMaterial, fireflyCount, scene);
  const ffRandom = mulberry32(31973);
  const ffSeeds = Array.from({ length: fireflyCount }, () => ({ across: ffRandom(), height: ffRandom(), depth: ffRandom(), phase: ffRandom() * TAU, size: 0.42 + ffRandom() * 0.52 }));

  let particleIndex = 0, ringIndex = 0, riverTown, glows, mirror, lotuses, goldens, currents, eddies;
  let bankLamps = [], hangingData = [], bannerData = [], mistData = [], bankStrips = [];
  let hangCaps, hangCores, bannerMesh, mistMesh;
  let route, settled = false, fovKick = 0, dxShake = 0, dyShake = 0, rollShake = 0;
  let glowPulse = 0, skimKick = 0, comboEmberTimer = 0;
  let xCamera = 0, zCamera = 0, bank = 0, lookLead = 0, screenWidth = 0, screenHeight = 0, baseFov = 46, clock = 0;

  function spawnParticles(x, y, z, count, { speedMin = 0.8, speedSpread = 2.4, vyBase = 1.6, grav = 5.2, life = 0.55, palette = ['#ffe39c', '#ffb64d', '#fff5cf'] } = {}) {
    for (let index = 0; index < count; index++) {
      const slot = particleIndex++ % particleCount;
      const particle = particles[slot];
      const angle = index * 2.39996 + clock * 3.7 + slot * 0.31;
      const speed = speedMin + ((index * 17) % 7) / 6 * speedSpread;
      particle.life = particle.maxLife = life + (index % 5) * 0.085;
      particle.x = x; particle.y = y; particle.z = z;
      particle.vx = Math.cos(angle) * speed;
      particle.vz = Math.sin(angle) * speed * 1.65;
      particle.vy = vyBase + speed * 0.85;
      particle.grav = grav;
      particle.color.set(palette[index % palette.length]);
      flecks.setColorAt(slot, particle.color);
    }
    if (flecks.instanceColor) flecks.instanceColor.needsUpdate = true;
  }

  function spawnRing(x, z, startSize, endSize, life, hexColor) {
    const slot = ringIndex++ % ringCount;
    const ring = rings[slot];
    ring.life = ring.maxLife = life;
    ring.x = x; ring.z = z;
    ring.startSize = startSize; ring.endSize = endSize;
    ring.color.set(hexColor);
    ringsMesh.setColorAt(slot, ring.color);
    if (ringsMesh.instanceColor) ringsMesh.instanceColor.needsUpdate = true;
  }

  function swapRoute(next) {
    if (riverTown) {
      const retained = new Set([
        paperMaterial, lightMaterial, windowLightMaterial, lotusGeometry, goldenGeometry,
        plane, reflectionMaterial, haloMaterial, mistInstMaterial, bannerMaterial,
        hangCapGeo, hangCoreGeo, bannerGeo
      ]);
      riverTown.traverse(object => {
        if (object.isInstancedMesh) object.dispose();
        if (object.geometry && !retained.has(object.geometry)) object.geometry.dispose();
        if (object.material && !retained.has(object.material)) object.material.dispose();
      });
      world.remove(riverTown);
      if (glows) { scene.remove(glows); glows.dispose(); }
    }
    route = next;
    riverTown = new THREE.Group();
    world.add(riverTown);

    const built = buildBanks(riverTown, route, paperMaterial, windowLightMaterial);
    bankLamps = built.lampHalos;
    hangingData = built.hangingLamps;
    bannerData = built.banners;
    mistData = built.mistSlots;
    bankStrips = built.strips;

    const land = new Paper(), lit = new Paper();
    for (const z of bridges) bridge(land, lit, z, hangingData, bankLamps, false);
    harbor(land, lit, hangingData, bankLamps);
    for (const gz of GARLAND_ZS) riverGarland(land, gz, route, hangingData, bankLamps);
    riverTown.add(new THREE.Mesh(land.geometry(), paperMaterial), new THREE.Mesh(lit.geometry(), windowLightMaterial));

    // Add rich layered bridge-arch mist plumes
    for (const z of [...bridges, dockZ]) {
      for (const x of [-12, -4, 4, 12]) {
        mistData.push({ x, y: 1.05 + Math.abs(x) * 0.03, z: z - 1.2, sx: 17.5, sy: 2.9, phase: z * 0.1 + x * 0.3, speed: x < 0 ? 0.42 : -0.42 });
      }
    }
    bankLamps.push({ x: 19.7, y: 13.1, z: dockZ + 1, size: 13.5, reflection: false });

    // Instanced swaying hanging lanterns (2 draw calls total for all hanging lanterns!)
    hangCaps = makeInstances(hangCapGeo, paperMaterial, hangingData.length, riverTown);
    hangCores = makeInstances(hangCoreGeo, windowLightMaterial, hangingData.length, riverTown);

    // Instanced waving cloth shop banners (1 draw call total!)
    bannerMesh = makeInstances(bannerGeo, bannerMaterial, bannerData.length, riverTown);
    for (let i = 0; i < bannerData.length; i++) {
      const b = bannerData[i];
      place(bannerMesh, i, b.x, b.y, b.z, b.scale, b.scale, b.scale);
    }
    bannerMesh.instanceMatrix.needsUpdate = true;

    // Instanced drifting twilight mist plumes (1 draw call total!)
    mistMesh = makeInstances(plane, mistInstMaterial, mistData.length, riverTown);

    // Faceted papercraft reefs with crisp shoreline foam
    const reefs = new Paper(), reefFoam = new Paper();
    const rocks = mulberry32(72361);
    for (const item of route.reefs) {
      for (let part = 0; part < 6; part++) {
        const angle = part * TAU / 6 + rocks() * 0.3;
        const major = part === 0;
        const radius = item.radius * (major ? 0.80 : 0.32 + rocks() * 0.20);
        const x = item.x + (major ? 0 : Math.cos(angle) * item.radius * 0.48), z = item.z + (major ? 0 : Math.sin(angle) * item.radius * 0.48);
        const height = radius * (0.52 + rocks() * 0.44);
        prism(reefs, x, -0.22, z, radius * 0.85, radius, 0.54 * height, 1, 6, ROCK, angle);
        prism(reefs, x, -0.22 + 0.54 * height, z, radius, radius * 0.38, height * 0.62, 1, 6, ROCK, angle, radius * 0.16);
      }
      for (let part = 0; part < 13; part++) {
        const angle = part * TAU / 13 + rocks() * 0.21;
        const point = (offset, width) => [item.x + Math.cos(angle + offset) * item.radius * width, 0.08, item.z + Math.sin(angle + offset) * item.radius * width];
        reefFoam.quad(point(0, 0.84), point(0.22, 1.12), point(0.46, 1.02), point(0.41, 0.92), '#b8dce2', '#73a9b6');
      }
    }
    riverTown.add(new THREE.Mesh(reefs.geometry(), paperMaterial), new THREE.Mesh(reefFoam.geometry(), lightMaterial));

    eddies = route.whirlpools.map(item => {
      const [base, spiral] = whirlpool(item.radius);
      const waterMesh = new THREE.Mesh(base, lightMaterial), foamMesh = new THREE.Mesh(spiral, lightMaterial);
      waterMesh.position.set(item.x, 0, item.z); foamMesh.position.copy(waterMesh.position);
      riverTown.add(waterMesh, foamMesh);
      return { water: waterMesh, foam: foamMesh, item };
    });

    currents = route.currents.map(item => {
      const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(currentRibbon(item), material);
      mesh.position.set(item.x, 0.04, item.z);
      riverTown.add(mesh);
      return mesh;
    });

    const goldenCount = route.lanterns.filter(item => item.kind === 'golden').length;
    lotuses = makeInstances(lotusGeometry, lightMaterial, route.lanterns.length - goldenCount, riverTown);
    goldens = makeInstances(goldenGeometry, lightMaterial, goldenCount, riverTown);
    mirror = makeInstances(plane, reflectionMaterial, route.lanterns.length + bankLamps.length, riverTown);
    glows = makeInstances(plane, haloMaterial, route.lanterns.length + bankLamps.length + 2, scene);
  }

  function resize() {
    screenWidth = canvas.clientWidth; screenHeight = canvas.clientHeight;
    if (!screenWidth || !screenHeight) return;
    camera.aspect = screenWidth / screenHeight;
    baseFov = camera.aspect < 1 ? 62 : 46;
    camera.fov = baseFov;
    camera.updateProjectionMatrix();
    renderer.setSize(screenWidth, screenHeight, false);
  }

  function reset(next) {
    if (route !== next) swapRoute(next);
    for (const particle of particles) particle.life = 0;
    for (const ring of rings) ring.life = 0;
    for (const wt of wakeTrails) wt.life = 0;
    settled = false; fovKick = 0; dxShake = 0; dyShake = 0; rollShake = 0;
    bank = 0; lookLead = 0; glowPulse = 0; skimKick = 0;
  }

  function onEvent(event) {
    if (event.kind === 'hit') {
      if (!reducedMotion) {
        dxShake = 0.36; dyShake = 0.22; rollShake = (event.x >= 0 ? -1 : 1) * 0.065;
        spawnParticles(event.x, 0.35, event.z, 18, { speedMin: 1.1, speedSpread: 2.8, vyBase: 2.1, grav: 7.5, life: 0.48, palette: ['#cdeaf0', '#8ac4d4', '#ff9b7d'] });
        spawnRing(event.x, event.z, 1.4, 7.2, 0.55, '#ff9c7d');
      }
      return;
    }
    if (reducedMotion) return;
    if (event.kind === 'pickup') {
      const combo = event.combo ?? 1;
      glowPulse = Math.min(1.6, glowPulse + (event.golden ? 1.15 : 0.55 + combo * 0.1));
      spawnParticles(event.x, 0.55, event.z, event.golden ? 22 : 10 + combo * 2, {
        speedMin: 0.7, speedSpread: event.golden ? 3.2 : 2.2, vyBase: 1.8 + combo * 0.15, grav: 4.2, life: event.golden ? 0.72 : 0.52,
        palette: event.golden ? ['#fff9d4', '#ffdc5e', '#ffb347', '#ffffff'] : ['#ffe79e', '#ffc257', '#ff9b42']
      });
      spawnRing(event.x, event.z, 1.2, event.golden ? 8.8 : 5.8 + combo * 0.45, event.golden ? 0.75 : 0.52, event.golden ? '#fff0a6' : '#ffc966');
    } else if (event.kind === 'skim') {
      skimKick = 2.6;
      glowPulse = Math.min(1.5, glowPulse + 0.75);
      spawnParticles(event.x, 0.55, event.z, 18, {
        speedMin: 1.1, speedSpread: 2.9, vyBase: 2.0, grav: 4.5, life: 0.62,
        palette: ['#b5f2ee', '#ffe696', '#72d8dc', '#ffffff']
      });
      spawnRing(event.x, event.z, 1.5, 8.5, 0.65, '#8ee8e6');
    } else if (event.kind === 'leg_complete') {
      glowPulse = 1.45;
      spawnParticles(event.x, 3.2, event.z + 2, 26, {
        speedMin: 1.2, speedSpread: 3.4, vyBase: 1.0, grav: 2.6, life: 0.95,
        palette: ['#ffb4c2', '#ffe694', '#ffd078', '#fff4d4']
      });
      spawnRing(event.x, event.z, 2.0, 12.0, 0.85, '#ffe094');
    } else if (event.kind === 'win') {
      glowPulse = 1.8;
      spawnParticles(event.x, 0.8, event.z, 40, {
        speedMin: 1.2, speedSpread: 4.2, vyBase: 2.8, grav: 3.8, life: 1.1,
        palette: ['#fff6c2', '#ffd15c', '#ffb0be', '#8ee6e2']
      });
      spawnRing(event.x, event.z, 2.2, 14.5, 1.0, '#ffe89e');
    }
  }

  function draw(state, position, elapsed) {
    if (!route || !screenWidth || !screenHeight) return false;
    const player = state.players[state.selfId];
    const { x, z, heading } = position;
    const time = reducedMotion ? 0 : (clock += elapsed);
    const blend = 1 - Math.exp(-elapsed * 6.5);
    const slowBlend = 1 - Math.exp(-elapsed * 3.2);

    if (!settled) { xCamera = x; zCamera = z; settled = true; }
    xCamera += (x - xCamera) * blend;
    zCamera += (z - zCamera) * blend;
    bank += ((reducedMotion ? 0 : player.steer * 0.25) - bank) * blend;
    // River-curve + steering look-ahead so winding bends & bridges frame naturally
    const curveAhead = getRiverCenter(route, Math.min(dockZ, z + 30)) - getRiverCenter(route, z);
    const targetLead = reducedMotion ? 0 : (heading * 2.1 + curveAhead * 0.28);
    lookLead += (targetLead - lookLead) * slowBlend;

    dxShake *= Math.exp(-elapsed * 8.5);
    dyShake *= Math.exp(-elapsed * 9.5);
    rollShake *= Math.exp(-elapsed * 7.5);
    glowPulse *= Math.exp(-elapsed * 3.8);
    skimKick *= Math.exp(-elapsed * 4.2);

    const portrait = camera.aspect < 1;
    const narrow = portrait ? Math.min(1, (1 - camera.aspect) / 0.57) : 0;
    const portraitPull = narrow * 13;

    // Velocity-responsive FOV (reacts smoothly to cruise, surge, current boosts, brake, and skims)
    const speedRatio = Math.max(-0.5, (player.speed - 0.22) / 0.08);
    const targetFovKick = state.phase === 'playing' && !state.paused && !reducedMotion
      ? Math.max(-1.6, Math.min(4.8, speedRatio * 2.4 + Math.max(0, player.throttle) * 1.4)) + skimKick
      : 0;
    fovKick += (targetFovKick - fovKick) * blend;
    if (Math.abs(camera.fov - baseFov - fovKick) > 0.025) {
      camera.fov = baseFov + fovKick;
      camera.updateProjectionMatrix();
    }

    // Gentle living water swell bob/sway even at cruise & title screen
    const swellY = reducedMotion ? 0 : Math.sin(time * 1.45) * 0.075 + Math.cos(time * 0.88) * 0.04;
    const swellX = reducedMotion ? 0 : Math.sin(time * 0.72) * 0.09;
    const swellRoll = reducedMotion ? 0 : Math.sin(time * 1.12) * 0.012;

    const shakeX = Math.sin(time * 47) * dxShake;
    const shakeY = Math.cos(time * 61) * dyShake;

    camera.position.set(
      -xCamera * (1 - narrow * 0.43) + swellX + shakeX,
      4.56 + narrow * 3.2 + swellY + shakeY,
      zCamera * DEPTH - 8.8 - portraitPull
    );
    camera.lookAt(
      -xCamera * (0.68 - narrow * 0.46) - lookLead,
      1.18 + swellY * 0.35,
      (zCamera + 23) * DEPTH
    );
    camera.rotateZ(bank * 0.11 + swellRoll + rollShake);

    // Update sky, moon, and parallax distant landscape
    skyUniforms.uTime.value = time;
    windowUniforms.uTime.value = time;
    reflectionUniforms.uTime.value = time;
    bannerUniforms.uTime.value = time;
    sky.position.copy(camera.position);
    landscape.position.set(camera.position.x * 0.72, 0, camera.position.z);
    const moonX = portrait ? -18 : -47;
    moon.position.set(moonX, portrait ? 24 : 25, 134);
    moonHalo.position.copy(moon.position);
    moonHalo.position.z += 0.4;
    skyUniforms.uMoonDir.value.set(moonX, portrait ? 24 : 25, 134).normalize();

    // Hero sampan bob, pitch, roll, swinging lanterns, fluttering ribbons
    const comboLevel = Math.max(0, player.combo - 1); // 0..4
    const pitchWave = reducedMotion ? 0 : Math.sin(time * 2.4) * 0.028 - (player.brake ? 0.035 : player.throttle * 0.025);
    hero.position.set(x, 0.035 + (reducedMotion ? 0 : Math.sin(time * 3.3) * 0.068), z);
    hero.rotation.set(pitchWave, heading, -bank - rollShake * 1.4, 'YXZ');

    // Fair smooth invulnerability shimmer instead of harsh flashing
    if (player.invulnUntil > state.tick) {
      heroMaterial.opacity = heroLit.opacity = 0.56 + 0.34 * Math.sin(time * 24);
    } else {
      heroMaterial.opacity = heroLit.opacity = 1;
    }

    // Physically swinging rear boat lanterns & fluttering hat ribbons
    const lanternSwayZ = reducedMotion ? 0 : (bank * 0.55 + Math.sin(time * 3.2) * 0.06);
    const lanternSwayX = reducedMotion ? 0 : (Math.cos(time * 2.5) * 0.05 + (player.speed - 0.22) * 0.7);
    for (let i = 0; i < boatLanterns.length; i++) {
      boatLanterns[i].rotation.set(lanternSwayX, 0, lanternSwayZ + (i === 0 ? 0.03 : -0.03));
    }
    ribbons.rotation.set(
      reducedMotion ? 0 : 0.12 + player.speed * 1.1 + Math.sin(time * 7.5) * 0.09,
      reducedMotion ? 0 : -bank * 0.8 + Math.cos(time * 5.2) * 0.14,
      0
    );

    // Dynamic hero boat light + combo warmth escalation
    const warmBoost = 1 + glowPulse * 0.85 + comboLevel * 0.16;
    boatLight.position.set(-x, 1.45, z * DEPTH - 0.85);
    boatLight.intensity = 14.5 * warmBoost;
    boatLight.color.setHex(comboLevel >= 3 ? 0xffbf58 : 0xffa846);

    // Dynamic layered V-wake + curved trailing wake foam rings
    wake.position.set(x, -0.02, z - 0.45);
    wake.rotation.y = heading * 0.68;
    const speedWake = Math.min(1.58, 0.64 + player.speed * 2.25);
    wake.scale.set(1 + Math.sin(time * 6.8) * 0.07, 1, speedWake);
    wake.material.opacity = state.result === 'capsize' ? 0.25 : Math.min(0.92, 0.72 + player.speed * 0.65);

    if (!reducedMotion && state.phase === 'playing' && !state.paused && elapsed > 0) {
      wakeTimer += elapsed;
      if (wakeTimer >= 0.085) {
        wakeTimer = 0;
        const slot = wakeTrailIndex++ % wakeTrailCount;
        const wt = wakeTrails[slot];
        wt.life = wt.maxLife = 1.15;
        wt.x = x - Math.sin(heading) * 2.2;
        wt.z = z - Math.cos(heading) * 2.2;
        wt.size = 1.55 + player.speed * 2.4;
      }
      // Combo >= 3 leaves glowing golden lantern embers trailing behind the sampan!
      if (player.combo >= 3) {
        comboEmberTimer += elapsed;
        const interval = player.combo >= 5 ? 0.05 : 0.095;
        if (comboEmberTimer >= interval) {
          comboEmberTimer = 0;
          spawnParticles(x + (Math.sin(time * 13) * 1.3), 1.05, z - 1.5, 1, {
            speedMin: 0.2, speedSpread: 0.7, vyBase: 0.8, grav: -0.6, life: 0.65,
            palette: player.combo >= 5 ? ['#fff5be', '#ffd257', '#ffa63e'] : ['#ffe394', '#ffb84d']
          });
        }
      }
    }
    for (let i = 0; i < wakeTrailCount; i++) {
      const wt = wakeTrails[i];
      if (wt.life > 0) wt.life -= elapsed;
      const t = wt.life > 0 ? 1 - wt.life / wt.maxLife : 1;
      const sz = wt.size * (0.75 + t * 1.45);
      const fade = wt.life > 0 ? Math.sin(t * Math.PI) * (1 - t * 0.35) : 0;
      tmpColor.set(comboLevel >= 3 ? '#f3d9a2' : '#94d5e2').multiplyScalar(fade);
      wakeTrailMesh.setColorAt(i, tmpColor);
      place(wakeTrailMesh, i, wt.x, wt.life > 0 ? 0.055 : -100, wt.z, sz, sz * 0.72, 1, flat);
    }
    wakeTrailMesh.instanceMatrix.needsUpdate = true;
    if (wakeTrailMesh.instanceColor) wakeTrailMesh.instanceColor.needsUpdate = true;

    // Rotating harbor beacon & animated water surface
    beam.rotation.y = time * 0.56;
    water(route, z, time, -x, z * DEPTH, warmBoost, moonX);

    // Distance-cull riverbank town strips beyond fog horizon or well behind camera
    for (let i = 0; i < bankStrips.length; i++) {
      const s = bankStrips[i];
      const vis = s.z + 52 > z - 24 && s.z < z + 265;
      s.paper.visible = s.lit.visible = vis;
    }

    // Distance-culled swirling whirlpools & flowing currents
    for (const { item, water: wMesh, foam: fMesh } of eddies) {
      const vis = Math.abs(item.z - z) < 185;
      wMesh.visible = fMesh.visible = vis;
      if (vis) {
        wMesh.rotation.y = time * 0.45;
        fMesh.rotation.y = -time * 0.72;
      }
    }
    for (let index = 0; index < currents.length; index++) {
      const current = currents[index], item = route.currents[index];
      const vis = Math.abs(item.z - z) < 190;
      current.visible = vis;
      if (vis) {
        current.position.z = item.z + Math.sin(time * 2.2 + index) * 0.85;
        current.material.opacity = 0.24 + Math.sin(time * 2.4 + index) * 0.095;
      }
    }

    // Swaying hanging lanterns along banks, garlands & bridges (2 instanced draw calls)
    for (let i = 0; i < hangingData.length; i++) {
      const h = hangingData[i];
      const show = h.z - z < 195 && h.z - z > -28;
      if (!show) {
        place(hangCaps, i, h.x, -100, h.z, 0.001, 0.001, 0.001);
        place(hangCores, i, h.x, -100, h.z, 0.001, 0.001, 0.001);
      } else {
        const sway = reducedMotion ? 0 : Math.sin(time * 1.85 + h.phase) * 0.095;
        swayQuat.setFromEuler(swayEuler.set(sway * 0.35, 0, sway));
        place(hangCaps, i, h.x, h.y, h.z, h.scale, h.scale, h.scale, swayQuat);
        place(hangCores, i, h.x, h.y, h.z, h.scale, h.scale, h.scale, swayQuat);
      }
    }
    hangCaps.instanceMatrix.needsUpdate = hangCores.instanceMatrix.needsUpdate = true;

    // Drifting translucent twilight mist plumes (1 instanced draw call)
    for (let i = 0; i < mistData.length; i++) {
      const m = mistData[i];
      const show = m.z - z < 235 && m.z - z > -30;
      const driftX = reducedMotion ? 0 : Math.sin(time * 0.28 + m.phase) * 3.8;
      const breathe = reducedMotion ? 1 : 0.92 + 0.12 * Math.sin(time * 0.55 + m.phase);
      place(mistMesh, i, m.x + driftX, show ? m.y : -100, m.z, m.sx * breathe, m.sy, 1);
    }
    mistMesh.instanceMatrix.needsUpdate = true;

    // Floating lotus lanterns, shimmering water reflections, and additive warm halos
    let lotusIndex = 0, goldenIndex = 0;
    for (const item of state.lanterns) {
      const show = !item.collected && item.z - z < 238 && item.z - z > -34;
      const y = 0.045 + 0.055 * Math.cos(time * 2.4 + item.id);
      const golden = item.kind === 'golden';
      const size = golden ? 1.26 : 0.94;
      swayQuat.setFromEuler(swayEuler.set(0, reducedMotion ? 0 : time * (golden ? 0.45 : 0.16) + item.id, 0));
      place(golden ? goldens : lotuses, golden ? goldenIndex++ : lotusIndex++, item.x, show ? y : -100, item.z, size, size, size, swayQuat);
      place(mirror, item.id, item.x, show ? 0.062 : -100, item.z - 0.58, 2.75 * size, 6.6 * size, 1, flat);
      const pulse = reducedMotion ? 1 : 0.93 + 0.09 * Math.sin(time * 3.4 + item.id * 1.7);
      place(glows, item.id, -item.x, show ? y + 0.54 : -100, item.z * DEPTH, 3.6 * size * pulse, 3.6 * size * pulse, 1, camera.quaternion);
    }
    const length = state.lanterns.length;
    for (let index = 0; index < bankLamps.length; index++) {
      const lamp = bankLamps[index], show = lamp.z - z < 195 && lamp.z - z > -28;
      const pulse = reducedMotion ? 1 : 0.94 + 0.08 * Math.sin(time * 2.8 + index * 1.3);
      place(mirror, length + index, lamp.x, show && lamp.reflection ? 0.062 : -100, lamp.z - 2.6, 2.35, 9.6 + lamp.y * 0.42, 1, flat);
      place(glows, length + index, -lamp.x, show ? lamp.y : -100, lamp.z * DEPTH, lamp.size * pulse, lamp.size * pulse, 1, camera.quaternion);
    }
    const boatHaloSize = (1.95 + glowPulse * 0.85 + comboLevel * 0.18);
    for (let index = -1; index <= 1; index += 2) {
      const slot = length + bankLamps.length + (index + 1) / 2;
      place(glows, slot, -(x + index * 1.54), hero.position.y + 1.46, (z - 1.84) * DEPTH, boatHaloSize, boatHaloSize, 1, camera.quaternion);
    }

    // Drifting sakura petals throughout the river (richer near sakura banks & bridges)
    blossoms.visible = !reducedMotion;
    if (blossoms.visible) {
      for (let index = 0; index < petalCount; index++) {
        const seed = petalSeeds[index], phase = seed.phase + time * 0.58 * seed.speed;
        const drift = seed.depth * 74 + Math.cos(phase) * 3.6 + time * 0.52;
        const petalZ = z - 12 + ((drift - z + 12) % 74 + 74) % 74;
        const petalX = getRiverCenter(route, petalZ) + (seed.across - 0.5) * 29 + Math.sin(phase) * 2.4;
        const y = 0.40 + seed.height * 7.6 + Math.sin(phase * 0.9 + seed.phase) * 0.42;
        petalRotation.setFromEuler(petalAngles.set(phase * 1.4, seed.phase + time * 0.35, phase * 1.1));
        place(blossoms, index, petalX, y, petalZ, 1.12, 1.12, 1.3, petalRotation);
      }
      blossoms.instanceMatrix.needsUpdate = true;
    }

    // Warm twilight fireflies / floating embers bobbing softly across water & reeds
    fireflies.visible = !reducedMotion;
    if (fireflies.visible) {
      for (let i = 0; i < fireflyCount; i++) {
        const f = ffSeeds[i];
        const phase = f.phase + time * 1.35;
        const fz = z - 8 + ((f.depth * 88 - z + 8) % 88 + 88) % 88;
        const bankSpread = (f.across - 0.5) * 28;
        const fx = getRiverCenter(route, fz) + bankSpread + Math.sin(phase * 0.7) * 1.5;
        const fy = 0.45 + f.height * 4.4 + Math.sin(phase) * 0.45;
        const blink = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(phase * 1.9 + i));
        const sz = f.size * blink;
        place(fireflies, i, -fx, fy, fz * DEPTH, sz, sz, 1, camera.quaternion);
      }
      fireflies.instanceMatrix.needsUpdate = true;
    }

    // Expanding luminous water ripple rings with smooth fade-out
    for (let i = 0; i < ringCount; i++) {
      const r = rings[i];
      if (r.life > 0) r.life -= elapsed;
      const t = r.life > 0 ? 1 - r.life / r.maxLife : 1;
      const sz = r.startSize + (r.endSize - r.startSize) * (1 - (1 - t) * (1 - t));
      const fade = r.life > 0 ? (1 - t) * (1 - t) : 0;
      tmpColor.copy(r.color).multiplyScalar(fade);
      ringsMesh.setColorAt(i, tmpColor);
      place(ringsMesh, i, r.x, r.life > 0 ? 0.08 : -100, r.z, sz, sz, 1, flat);
    }
    ringsMesh.instanceMatrix.needsUpdate = true;
    if (ringsMesh.instanceColor) ringsMesh.instanceColor.needsUpdate = true;

    // Pooled burst particles (pickups, skims, splashes, bridge showers, combo embers)
    for (let index = 0; index < particleCount; index++) {
      const particle = particles[index];
      if (particle.life > 0) {
        particle.life -= elapsed;
        particle.x += particle.vx * elapsed;
        particle.z += particle.vz * elapsed;
        particle.vy -= elapsed * particle.grav;
        particle.y += particle.vy * elapsed;
      }
      const norm = particle.life > 0 ? particle.life / particle.maxLife : 0;
      const size = Math.max(0.06, norm * 1.35);
      place(flecks, index, particle.x, particle.life > 0 ? Math.max(0.05, particle.y) : -100, particle.z, size, size, size * 1.35);
    }

    flecks.instanceMatrix.needsUpdate = lotuses.instanceMatrix.needsUpdate = goldens.instanceMatrix.needsUpdate = mirror.instanceMatrix.needsUpdate = glows.instanceMatrix.needsUpdate = true;
    renderer.render(scene, camera);
    return true;
  }

  return {
    draw, resize, reset, onEvent,
    setReducedMotion(value) { reducedMotion = value; },
    getStats() {
      return {
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        pixelRatio: renderer.getPixelRatio(),
        fov: camera.fov
      };
    }
  };
}
