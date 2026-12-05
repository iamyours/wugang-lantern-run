import * as THREE from './vendor/three.module.min.js';
import { bridges, dockZ, getRiverCenter, getRiverHalfWidth, mulberry32 } from './routes.js';

const TAU = Math.PI * 2;
const DEPTH = 0.52;
const SKY = ['#3b2a66', '#804988', '#e2846c'];
const PARCHMENT = ['#c39977', '#e8cfa8', '#f2d9b0', '#d5ab87', '#b78469'];
const SLATE = ['#35455e', '#4b6480', '#53718b', '#435674', '#2c354e'];
const PETAL = ['#d8798d', '#f7a4ac', '#ffaab4', '#b85a7b', '#ed8b9f'];
const BUSH = ['#355858', '#426e6a', '#51867d', '#547771', '#638c73'];
const ROCK = ['#54546b', '#747184', '#8b7d84', '#69677f', '#aaa099'];
const WOOD = '#8f4c28';
const RED = '#a83226';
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

function glowLamp(paper, light, x, y, z, size) {
  prism(paper, x, y - size * 0.58, z, size * 0.33, size * 0.38, size * 0.15, 1, 6, ['#9a4838', '#c8794a'], 0.3);
  prism(light, x, y - size * 0.43, z, size * 0.34, size * 0.52, size * 0.52, 1, 6, ['#ffa64f', '#ffce6e', '#ffe59b'], 0.3);
  prism(light, x, y + size * 0.09, z, size * 0.52, size * 0.37, size * 0.40, 1, 6, ['#ff9a3f', '#ffc661', '#ffd67a'], 0.3);
  prism(paper, x, y + size * 0.48, z, size * 0.43, size * 0.12, size * 0.16, 1, 6, ['#7a313d', '#b65e4b'], 0.3);
  box(paper, x, y - size * 0.78, z, size * 0.09, size * 0.43, size * 0.09, RED);
}

function roof(paper, x, y, z, width, depth, height, palette = SLATE) {
  const ends = [-1, -0.67, -0.34, 0, 0.34, 0.67, 1];
  for (const side of [-1, 1]) {
    for (let index = 0; index < ends.length - 1; index++) {
      const area = (u, row) => {
        const corner = Math.abs(u) ** 4;
        return [x + u * width * (0.71 + row * 0.29), y + height * ((1 - row) ** 1.8 + corner * (0.18 + 0.19 * row)), z + depth * side * row * (1 + corner * 0.16)];
      };
      for (const [row, next] of [[0, 0.35], [0.35, 0.72], [0.72, 1]]) {
        const first = area(ends[index], row), second = area(ends[index + 1], row), third = area(ends[index + 1], next), fourth = area(ends[index], next);
        const color = palette[(index + Math.round(row * 7)) % palette.length];
        if (side === 1) paper.quad(first, fourth, third, second, color, palette[(index + 1) % palette.length]);
        else paper.quad(first, second, third, fourth, color, palette[(index + 1) % palette.length]);
        if (next === 1) paper.quad(fourth, third, [third[0], third[1] - 0.12, third[2]], [fourth[0], fourth[1] - 0.12, fourth[2]], '#82484d');
      }
    }
  }
  box(paper, x, y + height * 1.03, z, width * 1.48, height * 0.12, 0.24, palette[4], palette[1]);
}

function pavilion(paper, light, x, y, z, scale, tiers, side) {
  for (let tier = 0; tier < tiers; tier++) {
    const size = scale * (1 - tier * 0.2), level = y + tier * scale * 2.65;
    box(paper, x, level + size * 0.1, z, size * 4.4, size * 0.38, size * 5.8, '#69383d', '#b97962');
    box(paper, x, level + size * 1.24, z, size * 3.65, size * 2.45, size * 4.65, tier % 2 ? '#bb8c6f' : '#a96658', '#daaf8d');
    for (const dx of [-1.85, 0, 1.85]) {
      for (const dz of [-2.35, 2.35]) box(paper, x + dx * size, level + size * 1.3, z + dz * size, size * 0.19, size * 2.59, size * 0.18, '#763437');
    }
    for (const dz of [-1.2, 1.2]) {
      const windowZ = z + dz * size;
      const windowX = x - side * size * 1.85;
      box(paper, windowX, level + size * 1.34, windowZ, 0.10, size * 1.57, size * 1.83, '#763437');
      box(light, windowX - side * 0.073, level + size * 1.34, windowZ, 0.03, size * 1.37, size * 1.63, tier ? '#ffc169' : '#ffcb59');
      for (const bar of [-0.43, 0, 0.43]) {
        box(paper, windowX - side * 0.10, level + size * 1.34, windowZ + bar * size, 0.04, size * 1.4, 0.09 * size, '#884135');
        box(paper, windowX - side * 0.10, level + size * (1.34 + bar), windowZ, 0.04, size * 0.075, 1.66 * size, '#884135');
      }
    }
    box(light, x, level + size * 1.43, z - size * 2.34, size * 2.8, size * 1.25, 0.08, '#ffc56e');
    for (const dx of [-1.05, -0.35, 0.35, 1.05]) box(paper, x + dx * size, level + size * 1.42, z - size * 2.41, 0.1 * size, size * 1.3, 0.06, '#804239');
    roof(paper, x, level + size * 2.46, z, size * 3.02, size * 3.0, size * 1.39);
  }
}

function tree(paper, x, y, z, size, random, palette) {
  prism(paper, x, y, z, size * 0.19, size * 0.073, size * 2.15, 1, 5, ['#392d3e', '#704a49', '#8d5549'], 0.4, size * 0.28);
  for (let branch = 0; branch < 6; branch++) {
    const angle = branch * TAU / 6 + random() * 0.45;
    const spread = size * (0.43 + random() * 0.55);
    const height = y + size * (1.66 + random() * 0.82);
    const atX = x + Math.cos(angle) * spread, atZ = z + Math.sin(angle) * spread * 1.35;
    paper.quad([x - size * 0.12, y + size, z], [x + size * 0.18, y + size, z], [atX + size * 0.05, height, atZ], [atX - size * 0.05, height, atZ], '#75464b', '#533745');
    const crown = size * (0.36 + random() * 0.42);
    prism(paper, atX, height - size * 0.21, atZ, crown * 0.74, crown, crown * 0.33, 1.27, 5, palette, angle);
    prism(paper, atX, height - size * 0.21 + crown * 0.33, atZ, crown, crown * 0.34, crown * 0.72, 1.27, 5, palette, angle, crown * 0.2);
  }
}

function bridge(land, light, z, harbor = false) {
  const half = 19.3;
  const count = 24;
  const span = harbor ? 16.2 : 15.4;
  const upper = x => 2.05 + (harbor ? 7.0 : 9.7) * (1 - (x / half) ** 2);
  const lower = x => Math.abs(x) >= span ? -0.42 : -0.42 + (harbor ? 5.7 : 8.3) * Math.sqrt(1 - (x / span) ** 2);
  const depth = harbor ? 2.2 : 3.2;
  const positions = Array.from({ length: count + 1 }, (_, index) => -half + (2 * half * index) / count).concat([-span, span]).sort((first, second) => first - second);
  for (let index = 0; index < positions.length - 1; index++) {
    const left = positions[index], right = positions[index + 1];
    const topLeft = upper(left), topRight = upper(right), lowLeft = lower(left), lowRight = lower(right);
    const near = z - depth, far = z + depth;
    land.quad([left, lowLeft, near], [left, topLeft, near], [right, topRight, near], [right, lowRight, near], PARCHMENT[index % 5], PARCHMENT[(index + 2) % 5]);
    land.quad([right, lowRight, far], [right, topRight, far], [left, topLeft, far], [left, lowLeft, far], PARCHMENT[(index + 1) % 5], PARCHMENT[(index + 4) % 5]);
    land.quad([left, lowLeft, near], [right, lowRight, near], [right, lowRight, far], [left, lowLeft, far], '#916a5c', '#ac7868');
    land.quad([left, topLeft, near], [left, topLeft, far], [right, topRight, far], [right, topRight, near], '#d6a881', '#e6c1a0');
    for (const rim of [near, far]) {
      for (const offset of [0.51, 1.04]) land.quad([left, topLeft + offset, rim], [left, topLeft + offset + 0.16, rim], [right, topRight + offset + 0.16, rim], [right, topRight + offset, rim], '#a8493f', RED);
      if (index % 2 === 0) box(land, left, topLeft + 0.67, rim, 0.23, 1.42, 0.30, '#843639', '#c87760');
    }
  }
  for (const x of [-14, -6.1, 6.1, 14]) {
    const y = upper(x);
    box(land, x, y + 0.74, z - depth, 0.46, 1.52, 0.51, '#883d3f', '#b96558');
    glowLamp(land, light, x, y + 1.98, z - depth, 0.96);
  }
}

function harbor(land, light) {
  bridge(land, light, dockZ, true);
  for (const side of [-1, 1]) {
    const x = side * 17.7;
    box(land, x, 0.03, dockZ - 6, 4, 0.82, 17, '#8e5642', '#cd9565');
    for (const z of [dockZ - 12, dockZ - 6, dockZ + 1]) {
      box(land, x - side * 1.8, 0.58, z, 0.41, 2.2, 0.51, '#87513d', '#d79f6e');
      glowLamp(land, light, x - side * 1.8, 1.92, z, 0.8);
    }
  }
  const x = 19.7, z = dockZ + 1;
  prism(land, x, -0.2, z, 4.1, 3.2, 1.8, 1, 9, ROCK);
  prism(land, x, 1.5, z, 2.6, 1.74, 10.0, 1, 9, PARCHMENT);
  prism(land, x, 7.0, z, 2.16, 2.04, 1.38, 1, 9, ['#a84c43', '#bd6251', '#883f41']);
  prism(land, x, 11.3, z, 2.4, 2.4, 0.47, 1, 9, SLATE);
  prism(light, x, 11.78, z, 1.56, 1.56, 2.13, 1, 9, ['#ffc474', '#ffd787', '#ffe1a0']);
  for (let index = 0; index < 9; index++) {
    const angle = index * TAU / 9;
    box(land, x + Math.sin(angle) * 1.6, 12.82, z + Math.cos(angle) * 1.6, 0.17, 2.1, 0.17, '#87433d');
  }
  prism(land, x, 13.93, z, 2.34, 0.28, 2.1, 1, 9, SLATE);
  prism(land, x, 15.93, z, 0.35, 0.08, 0.72, 1, 7, ['#c57d54', '#dfa86d']);
}

function sampan(wood, light) {
  const bow = [[-1.60, 0.52, -2.4], [1.60, 0.52, -2.4], [1.36, 0.59, 1.5], [0.0, 0.76, 3.18], [-1.36, 0.59, 1.5]];
  for (let index = 0; index < bow.length; index++) {
    const first = bow[index], second = bow[(index + 1) % bow.length];
    const low = point => [point[0] * 0.74, -0.28, point[2] * 0.83];
    const rim = point => [point[0] * 0.91, point[1] - 0.15, point[2] * 0.94];
    wood.quad(low(first), low(second), second, first, WOOD, '#a95c37');
    wood.quad(first, second, rim(second), rim(first), '#e2a66c', '#c18356');
    wood.quad(rim(first), rim(second), low(second), low(first), '#6e3c32', '#a35c3b');
    wood.face(rim(first), rim(second), [0, 0.23, 0], '#aa663e');
  }
  for (const [x, z] of [[-1.15, -1.73], [1.15, -1.73], [-1.13, 1.36], [1.13, 1.36]]) box(wood, x, 1.38, z, 0.15, 2.16, 0.22, '#86442e', '#e2a067');
  const fold = [[-1.68, 1.94], [-1.18, 2.37], [-0.52, 2.70], [0.52, 2.70], [1.18, 2.37], [1.68, 1.94]];
  for (let index = 0; index < fold.length - 1; index++) {
    for (let row = 0; row < 3; row++) {
      const edge = point => [point[0], point[1], -2.04 + row * 1.27];
      const front = point => [point[0] * (row === 2 ? 0.9 : 1), point[1] - (row === 2 ? 0.11 : 0), -0.77 + row * 1.27];
      wood.quad(edge(fold[index]), front(fold[index]), front(fold[index + 1]), edge(fold[index + 1]), ['#bd8f61', '#e6c896', '#f2d6a8', '#d9af7d', '#e5bd8a'][index], PARCHMENT[(index + row) % 5]);
    }
  }
  for (const x of [-1.48, 1.48]) glowLamp(wood, light, x, 1.48, -1.82, 0.54);
  prism(wood, 0, 0.23, -0.68, 0.58, 0.35, 0.82, 0.91, 6, ['#d3ad86', '#f0d3a7', '#b18c79'], 0.36);
  prism(wood, 0, 0.31, -0.68, 0.56, 0.52, 0.18, 0.91, 6, [RED, '#cc5c46'], 0.36);
  prism(wood, 0, 1.03, -0.63, 0.24, 0.23, 0.4, 0.95, 6, ['#a87762', '#d4a37c', '#edbf94'], 0.12);
  prism(wood, 0, 1.35, -0.64, 0.64, 0.235, 0.42, 0.83, 7, ['#2d2633', '#4b3940', '#584644'], 0.28);
  prism(wood, 0, 1.54, -0.64, 0.47, 0.39, 0.085, 0.83, 7, ['#ce5643', '#af3f40'], 0.28);
  wood.quad([-0.13, 1.57, -1.0], [-0.04, 1.58, -1.02], [-0.35, 0.97, -1.21], [-0.57, 1.09, -1.14], '#b63a35', '#e0634f');
  wood.quad([0.08, 1.56, -1.05], [0.19, 1.56, -1.03], [0.34, 1.03, -1.22], [0.13, 0.84, -1.18], '#a82c31', '#cf4e40');
  const badge = [[-1.18, 0.09], [-0.71, 0.20], [-0.51, 0.13], [-0.32, 0.34], [-0.08, 0.34], [0.16, 0.22], [0.24, 0.26], [0.47, 0.18], [0.66, 0.20], [1.18, 0.09], [0.72, 0.03], [0.42, 0.05], [0.23, -0.04], [-0.13, -0.05], [-0.44, 0.04], [-0.78, 0.03]];
  for (let index = 0; index < badge.length; index++) {
    const edge = point => [point[0], point[1], -2.155 - point[1] * 0.49];
    wood.face([0, 0.13, -2.23], edge(badge[index]), edge(badge[(index + 1) % badge.length]), index % 2 ? '#f0c183' : '#cc985d');
  }
  for (let index = 0; index < 23; index++) {
    const point = (step, offset) => {
      const angle = step * 0.225, radius = 0.021 + step * 0.007 + offset;
      const y = 0.16 + Math.sin(angle) * radius * 0.68;
      return [-0.12 + Math.cos(angle) * radius, y, -2.173 - y * 0.49];
    };
    wood.quad(point(index, 0), point(index + 1, 0), point(index + 1, 0.024), point(index, 0.02), '#854e37');
  }
}

function lotus(golden = false) {
  const paper = new Paper();
  const petals = golden ? ['#ffe085', '#ffd84d', '#f8bc49', '#fff0b8', '#fff4cb'] : ['#ffcc68', '#ffb04d', '#ed7940', '#ffdf83', '#ffeab0'];
  prism(paper, 0, 0.01, 0, 0.71, 0.91, 0.19, 1.45, 6, golden ? ['#cf8246', '#fec958', '#ffe184'] : ['#ab593e', '#eea654', '#f0bf69'], 0.63);
  for (let side = 0; side < 6; side++) {
    const angle = side * TAU / 6;
    const point = (x, y, z) => [x * Math.cos(angle) - z * Math.sin(angle), y, (x * Math.sin(angle) + z * Math.cos(angle)) * 1.38];
    const lower = point(0.53, 0.20, 0), left = point(0.78, 0.75, -0.43), crest = point(1.02, side % 2 ? 1.44 : 1.24, 0), right = point(0.78, 0.76, 0.43), fold = point(0.96, 0.78, 0);
    paper.face(lower, left, fold, petals[0]); paper.face(left, crest, fold, petals[1]);
    paper.face(crest, right, fold, petals[2]); paper.face(right, lower, fold, petals[3]);
    paper.face(left, point(0.80, 0.79, -0.40), crest, petals[4]);
  }
  prism(paper, 0, 0.16, 0, 0.30, 0.22, 0.63, 1, 7, golden ? ['#fff9d4', '#fffef4'] : ['#fff0b3', '#fff6d7']);
  return paper.geometry();
}

function whirlpool(radius) {
  const pool = new Paper(), foam = new Paper();
  const colors = ['#122a4d', '#164560', '#225674', '#296a82', '#44859b', '#6c9fb3'];
  for (let ring = 0; ring < colors.length; ring++) {
    for (let index = 0; index < 36; index++) {
      const point = (step, band) => {
        const angle = step * TAU / 36;
        const dist = radius * band / 6 * (1 - (0.072 + band * 0.004) * Math.sin(angle * 6 + band * 0.56));
        return [Math.cos(angle) * dist, 0.071 + 0.19 * (band / 6) ** 2, Math.sin(angle) * dist];
      };
      pool.quad(point(index, ring), point(index, ring + 1), point(index + 1, ring + 1), point(index + 1, ring), colors[ring], colors[Math.max(0, ring - (index % 3 === 0 ? 1 : 0))]);
    }
  }
  for (let strand = 0; strand < 6; strand++) {
    for (let index = 0; index < 23; index++) {
      const point = (step, edge) => {
        const t = step / 23;
        const angle = strand * TAU / 6 + t * 2.15;
        const taper = Math.sin(t * Math.PI) * (0.6 + 0.4 * Math.sin(step * 3.2) ** 2);
        const dist = radius * (0.44 + t * 0.62 + edge * 0.09 * taper);
        return [Math.cos(angle) * dist, 0.119 + 0.19 * (dist / radius) ** 2 + 0.021 * taper, Math.sin(angle) * dist];
      };
      foam.quad(point(index, -1), point(index, 0.2), point(index + 1, 0.6), point(index + 1, -0.5), index % 3 ? '#c1dfeb' : '#edecd9', '#81b4cc');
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
    const value = Math.round(168 + random() * 58);
    pixels.data.set([value, value, value, 255], index);
  }
  context.putImageData(pixels, 0, 0);
  for (let index = 0; index < 1100; index++) {
    const x = random() * 256, y = random() * 256;
    context.strokeStyle = index % 3 ? 'rgba(255,248,237,.13)' : 'rgba(73,54,61,.12)';
    context.beginPath(); context.moveTo(x, y); context.lineTo(x + random() * 11 - 5, y + random() * 4 - 2); context.stroke();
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
    context.fillStyle = '#ffd791'; context.beginPath(); context.arc(64, 64, 59, 0, TAU); context.fill();
    context.save(); context.clip();
    for (let index = 0; index < 160; index++) {
      context.fillStyle = index % 2 ? 'rgba(241,155,100,.12)' : 'rgba(255,238,169,.12)';
      context.beginPath(); context.ellipse(random() * 128, random() * 128, 3 + random() * 22, 2 + random() * 4, -0.23, 0, TAU); context.fill();
    }
    context.restore();
  } else if (kind === 'reflection') {
    for (let index = 0; index < 68; index++) {
      const height = index * 1.55 + 9;
      const taper = Math.sin(index / 68 * Math.PI) * (1 - index / 100);
      const width = (4 + random() * 74) * taper;
      context.fillStyle = `rgba(255,${Math.floor(150 + taper * 80)},73,${(0.12 + random() * 0.64) * taper})`;
      context.fillRect(64 - width / 2 + (random() - 0.5) * 25, height, width, 0.7 + random() * 3);
    }
  } else {
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    const mist = kind === 'mist';
    gradient.addColorStop(0, mist ? 'rgba(213,174,203,.58)' : 'rgba(255,205,109,.72)');
    gradient.addColorStop(0.25, mist ? 'rgba(212,171,205,.36)' : 'rgba(255,168,62,.24)');
    gradient.addColorStop(0.62, mist ? 'rgba(180,147,191,.14)' : 'rgba(241,116,34,.085)');
    gradient.addColorStop(1, mist ? 'rgba(180,147,191,0)' : 'rgba(241,116,34,0)');
    context.fillStyle = gradient; context.fillRect(0, 0, 128, 128);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function buildBanks(root, route, paperMaterial, lightMaterial) {
  const random = mulberry32(97007);
  const decorations = [];
  for (let strip = -18; strip < 584; strip += 48) {
    const paper = new Paper(), lit = new Paper();
    for (const side of [-1, 1]) {
      const bank = z => getRiverCenter(route, z) + side * getRiverHalfWidth(route, z);
      const step = (z, layer) => {
        const widths = [-0.25, 0.54, 1.83, 4.8, 10.2, 20, 38, 85];
        const heights = [-0.27, 0.25, 1.03, 1.31, 2.45, 4.7, 7.2, 8.9];
        return [bank(z) + side * (widths[layer] + Math.sin(z * 0.51 + layer) * layer * 0.2), heights[layer] + Math.sin(z * 0.22 + layer) * layer * 0.1, z];
      };
      const palette = ['#777187', '#a38a89', '#797282', '#666977', '#526775', '#4b606f', '#43566b', '#4a5870'];
      for (let z = strip; z < strip + 48; z += 4) {
        for (let layer = 0; layer < 7; layer++) {
          const first = step(z, layer), second = step(z + 4, layer), third = step(z + 4, layer + 1), fourth = step(z, layer + 1);
          const color = palette[layer + (Math.floor(random() * 2))];
          if (side > 0) paper.quad(first, second, third, fourth, color, palette[layer]);
          else paper.quad(first, fourth, third, second, color, palette[layer]);
        }
      }
      for (let index = 0; index < 4; index++) {
        const z = strip + 3 + index * 12 + (random() - 0.5) * 4;
        const x = bank(z);
        const building = ![...bridges, dockZ].some(arch => Math.abs(arch - z) < 8);
        if (building && (index === 0 || index === 2 || (index === 1 && random() > 0.42))) {
          const size = 0.78 + random() * 0.55;
          const lot = x + side * (3.25 + random() * 2.2);
          pavilion(paper, lit, lot, 1.23, z, size, index === 2 ? 2 : 1, side);
          const pierX = x - side * (0.38 + random());
          box(paper, pierX, 0.33, z - 1, 3.2, 0.3, 6.5, '#975e54', '#c3876c');
          for (const dz of [-3.1, 1.8]) {
            box(paper, pierX - side * 1.24, 0.35, z + dz, 0.29, 1.7, 0.33, '#914c43', '#c78c64');
            glowLamp(paper, lit, pierX - side * 1.24, 1.22, z + dz, 0.47);
          }
          decorations.push({ x: pierX - side * 1.24, y: 1.2, z: z - 3.1, size: 2.6, reflection: true });
          if (index === 2) pavilion(paper, lit, lot + side * 9, 3.4, z + 6, 0.89, 3, side);
        } else {
          const large = strip < 185 || index % 2 === 1;
          tree(paper, x + side * (1.5 + random() * 4), 0.77, z, large ? 1.23 + random() * 1.09 : 0.7 + random() * 0.74, random, large ? PETAL : BUSH);
        }
        const stoneX = x + side * 0.2;
        prism(paper, stoneX, -0.28, z + 3.7, 0.97 + random() * 0.63, 0.49, 0.56 + random() * 0.67, 1.36, 6, ROCK, random() * TAU, side * 0.23);
        prism(paper, stoneX + side * 1.4, 0.5, z + 4.18, 0.61, 0.23, 0.58, 1.71, 5, BUSH, random() * TAU, 0.2);
        for (let lily = 0; lily < (index % 2 ? 3 : 1); lily++) {
          const lilyX = x - side * (0.36 + random() * 0.84);
          const lilyZ = z - 4.2 + lily * 0.8;
          const size = 0.20 + random() * 0.49;
          prism(paper, lilyX, 0.017, lilyZ, size, size * 0.96, 0.025, 1.51, 6, BUSH, random() * TAU);
          if (lily === 2) prism(paper, lilyX, 0.042, lilyZ, size * 0.18, size * 0.43, size * 0.36, 1.2, 5, PETAL, random() * TAU);
        }
      }
    }
    root.add(new THREE.Mesh(paper.geometry(), paperMaterial), new THREE.Mesh(lit.geometry(), lightMaterial));
  }
  return decorations;
}

function mountainRidge(seed, distance, height, color, dark) {
  const paper = new Paper(), random = mulberry32(seed);
  const points = [];
  for (let index = 0; index <= 36; index++) {
    const x = -248 + index * 14;
    const crown = 0.17 + Math.min(1, Math.abs(x + 6) / 150) * 0.74;
    const y = height * crown * (0.42 + random() * 0.58) + Math.sin(index * 0.93 + seed) * height * 0.09;
    points.push([x, y - 12, distance + random() * 11]);
  }
  for (let index = 0; index < points.length - 1; index++) {
    const first = points[index], second = points[index + 1];
    const mid = [first[0] * 0.52 + second[0] * 0.48, Math.min(first[1], second[1]) - height * 0.18, distance - 6];
    paper.face(first, second, mid, color);
    paper.quad(first, mid, [second[0], -25, distance - 4], [first[0], -25, distance - 2], index % 2 ? dark : color);
    paper.face(mid, second, [second[0], -25, distance - 4], index % 2 ? color : dark);
  }
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false });
  return new THREE.Mesh(paper.geometry(), material);
}

function createWater(root, grain) {
  const rows = 92, columns = 10, step = 3.35;
  const position = new Float32Array(rows * columns * 18);
  const colors = new Float32Array(position.length);
  const uv = new Float32Array(rows * columns * 12);
  const nodes = new Float32Array((rows + 1) * (columns + 1) * 3);
  const noise = new Float32Array(nodes.length);
  const random = mulberry32(8382);
  for (let index = 0; index < noise.length; index++) noise[index] = random();
  const inks = ['#0f3d4f', '#1a5c70', '#1c5468', '#125064', '#14495b', '#246477', '#144354', '#21586a'].map(ink);
  const pigments = Uint8Array.from({ length: (rows + 1) * columns * 2 }, () => Math.floor(random() * inks.length));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage));
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.99, bumpMap: grain, bumpScale: 0.052, flatShading: true, side: THREE.DoubleSide });
  const surface = new THREE.Mesh(geometry, material);
  surface.frustumCulled = false;
  root.add(surface);
  const centers = new Float64Array(rows + 1), widths = new Float64Array(rows + 1);
  let lastStart, lastRoute, offset = 0, uvOffset = 0;

  function write(index) {
    position[offset++] = nodes[index]; position[offset++] = nodes[index + 1]; position[offset++] = nodes[index + 2];
    uv[uvOffset++] = nodes[index] * 0.35; uv[uvOffset++] = nodes[index + 2] * 0.44;
  }

  return (route, z, time) => {
    const start = Math.floor((z - 35) / step);
    if (lastStart !== start || route !== lastRoute) {
      for (let row = 0; row <= rows; row++) {
        centers[row] = getRiverCenter(route, (start + row) * step);
        widths[row] = getRiverHalfWidth(route, (start + row) * step) + 0.7;
        if (row === rows) continue;
        const frozenRow = ((start + row) % (rows + 1) + rows + 1) % (rows + 1);
        for (let triangle = 0; triangle < columns * 2; triangle++) {
          const color = inks[pigments[frozenRow * columns * 2 + triangle]];
          const offset = (row * columns * 2 + triangle) * 9;
          for (let vertex = 0; vertex < 9; vertex += 3) {
            colors[offset + vertex] = color.r; colors[offset + vertex + 1] = color.g; colors[offset + vertex + 2] = color.b;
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
        const px = centers[row] + widths[row] * ((column + (edge ? 0 : (noise[seed] - 0.5) * 0.69)) * 2 / columns - 1);
        const pz = baseZ + (edge ? 0 : (noise[seed + 1] - 0.5) * step * 0.65);
        nodes[index] = px;
        nodes[index + 1] = -0.035 + Math.sin(px * 0.46 + pz * 0.3 - time * 1.1) * 0.053 + Math.cos(pz * 0.28 + px * 0.10 - time * 0.8) * 0.032;
        nodes[index + 2] = pz;
      }
    }
    offset = 0; uvOffset = 0;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const first = (row * (columns + 1) + column) * 3, second = first + 3, third = first + (columns + 1) * 3, fourth = third + 3;
        write(first); write(third); write(second); write(second); write(third); write(fourth);
      }
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.uv.needsUpdate = true;
  };
}

function currentRibbon(item) {
  const paper = new Paper();
  for (let lane = -1; lane <= 1; lane++) {
    for (let index = 0; index < 21; index++) {
      const t = index / 21;
      const shift = lane * 0.29 + Math.sin(t * 4 + lane) * 0.11;
      const x = (shift + t * Math.sign(item.pushX) * 0.11) * item.width;
      const z = (t - 0.5) * item.length;
      const width = (0.09 + 0.08 * Math.sin(t * Math.PI)) * item.width;
      const y = 0.04 + (index % 3) * 0.018;
      paper.quad([x - width, y, z - 0.9], [x + width * 0.3, y, z - 0.52], [x + width, y, z + 1.35], [x - width * 0.35, y, z + 0.43], '#a1d6d3', '#5abbaa');
    }
  }
  return paper.geometry();
}

function createWake() {
  const paper = new Paper();
  for (const side of [-1, 1]) {
    for (let row = 0; row < 9; row++) {
      const x = side * (0.86 + row * 0.24), z = 0.24 - row * 0.93;
      const color = row % 2 ? '#a5cbd2' : '#e1e1d4';
      paper.quad([x - side * 0.27, 0.09, z - 0.49], [x - side * 0.19, 0.07, z + 0.85], [x + side * 0.47, 0.138, z + 0.15], [x + side * 0.28, 0.07, z - 0.82], color, '#6da3b6');
    }
  }
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.83, depthWrite: false, side: THREE.DoubleSide });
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
  const scene = new THREE.Scene(), world = new THREE.Group(), landscape = new THREE.Group();
  scene.fog = new THREE.FogExp2(0x523f6e, 0.0085);
  world.scale.set(-1, 1, DEPTH);
  scene.add(world, landscape);
  const camera = new THREE.PerspectiveCamera(46, 1, 0.12, 395);
  const grain = paperGrain();
  const paperMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, bumpMap: grain, bumpScale: 0.041, side: THREE.DoubleSide });
  const lightMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  scene.add(new THREE.HemisphereLight(0xdad0ff, 0x6a475c, 2.06));
  const key = new THREE.DirectionalLight(0xffe0b8, 2.15);
  key.position.set(-14, 19, -7);
  scene.add(key);
  const boatLight = new THREE.PointLight(0xffb65e, 9.5, 7, 2);
  scene.add(boatLight);

  const sky = new THREE.Mesh(new THREE.SphereGeometry(365, 20, 14), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { zenith: { value: ink(SKY[0]) }, middle: { value: ink(SKY[1]) }, horizon: { value: ink(SKY[2]) } },
    vertexShader: `varying vec3 direction;
      void main() { direction = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 zenith; uniform vec3 middle; uniform vec3 horizon; varying vec3 direction;
      void main() {
        vec3 ray = normalize(direction);
        vec3 shade = mix(horizon, middle, smoothstep(-0.08, 0.15, ray.y));
        shade = mix(shade, zenith, smoothstep(0.10, 0.43, ray.y));
        float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233))) * 43758.5453);
        gl_FragColor = vec4(shade * (0.98 + grain * 0.04), 1.0);
        #include <colorspace_fragment>
      }`
  }));
  sky.renderOrder = -10;
  scene.add(sky);

  const haloTexture = effectTexture('halo'), mistTexture = effectTexture('mist'), reflectionTexture = effectTexture('reflection');
  const mistMaterial = new THREE.SpriteMaterial({ map: mistTexture, transparent: true, depthWrite: false, opacity: 0.63, fog: false });
  const shineMaterial = new THREE.SpriteMaterial({ map: haloTexture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.75, fog: false });
  const moon = sprite(new THREE.SpriteMaterial({ map: effectTexture('moon'), fog: false, depthWrite: false }), 13.5);
  const moonHalo = sprite(shineMaterial, 29);
  landscape.add(moonHalo, moon);
  for (const [seed, dist, height, color, dark] of [[51, 271, 90, '#8c6b95', '#825e8d'], [73, 232, 76, '#6b5685', '#5c507b'], [96, 193, 81, '#4f4673', '#424064']]) landscape.add(mountainRidge(seed, dist, height, color, dark));
  const ridgePaper = new Paper(), ridgeLight = new Paper();
  for (const [x, y, z, size, side] of [[-63, 13, 183, 4.5, -1], [55, 12, 158, 3.8, 1], [-28, 7.6, 172, 2.1, -1]]) {
    prism(ridgePaper, x, -6, z, 15, 9, y + 8, 0.6, 7, ['#585577', '#655a7e', '#485474'], 0.7);
    pavilion(ridgePaper, ridgeLight, x, y, z, size, 3, side);
  }
  landscape.add(new THREE.Mesh(ridgePaper.geometry(), paperMaterial), new THREE.Mesh(ridgeLight.geometry(), lightMaterial));

  const water = createWater(world, grain);
  const heroPaper = new Paper(), heroLight = new Paper();
  const hero = new THREE.Group();
  sampan(heroPaper, heroLight);
  const heroMaterial = paperMaterial.clone(), heroLit = lightMaterial.clone();
  heroMaterial.transparent = heroLit.transparent = true;
  heroMaterial.forceSinglePass = heroLit.forceSinglePass = true;
  hero.add(new THREE.Mesh(heroPaper.geometry(), heroMaterial), new THREE.Mesh(heroLight.geometry(), heroLit));
  const wake = createWake();
  world.add(wake, hero);
  const beaconPaper = new Paper();
  for (let index = 0; index < 6; index++) {
    const angle = index * TAU / 6, next = (index + 1) * TAU / 6;
    beaconPaper.quad([0, 0, 0], [36, Math.cos(angle) * 2.7, Math.sin(angle) * 4], [36, Math.cos(next) * 2.7, Math.sin(next) * 4], [0.08, 0, 0], '#ffc374');
  }
  const beam = new THREE.Mesh(beaconPaper.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.079, depthWrite: false, blending: THREE.AdditiveBlending }));
  beam.position.set(19.7, 12.9, dockZ + 1);
  world.add(beam);

  const stamp = new THREE.Object3D(), flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  const reflectionMaterial = new THREE.MeshBasicMaterial({ map: reflectionTexture, transparent: true, opacity: 0.64, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const haloMaterial = new THREE.MeshBasicMaterial({ map: haloTexture, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  reflectionMaterial.forceSinglePass = haloMaterial.forceSinglePass = true;
  const plane = new THREE.PlaneGeometry(1, 1);
  const lotusGeometry = lotus(), goldenGeometry = lotus(true);
  const particleCount = 72;
  const flecks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.19, 0), new THREE.MeshBasicMaterial({ color: '#ffd691' }), particleCount);
  flecks.frustumCulled = false;
  flecks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  world.add(flecks);
  const particles = Array.from({ length: particleCount }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }));
  let particleIndex = 0, riverTown, glows, mirror, lotuses, goldens, currents, eddies, bankLamps, route, settled = false, kick = 0, dxShake = 0;
  let xCamera = 0, zCamera = 0, bank = 0, screenWidth = 0, screenHeight = 0, baseFov = 46, clock = 0;

  function makeInstances(geometry, material, count, parent) {
    const instances = new THREE.InstancedMesh(geometry, material, count);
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

  const petalPaper = new Paper();
  petalPaper.quad([0, -0.12, 0], [-0.16, 0.045, 0.03], [0, 0.13, 0.04], [0.13, 0.059, -0.035], '#df869c', '#f5a7ab');
  petalPaper.face([-0.09, 0.024, 0.044], [0, 0.13, 0.04], [0, -0.04, 0.047], '#ffc0be');
  const petalCount = 24;
  const blossoms = makeInstances(petalPaper.geometry(), lightMaterial, petalCount, world);
  const petalRotation = new THREE.Quaternion(), petalAngles = new THREE.Euler();
  const petalRandom = mulberry32(80529);
  const petalSeeds = Array.from({ length: petalCount }, () => ({ across: petalRandom(), height: petalRandom(), depth: petalRandom(), phase: petalRandom() * TAU }));

  function swapRoute(next) {
    if (riverTown) {
      const retained = new Set([paperMaterial, lightMaterial, lotusGeometry, goldenGeometry, plane, reflectionMaterial, haloMaterial]);
      riverTown.traverse(object => {
        if (object.isInstancedMesh) object.dispose();
        if (object.geometry && !retained.has(object.geometry)) object.geometry.dispose();
        if (object.material && !retained.has(object.material) && object.material !== mistMaterial) object.material.dispose();
      });
      world.remove(riverTown); scene.remove(glows); glows.dispose();
    }
    route = next;
    riverTown = new THREE.Group();
    world.add(riverTown);
    bankLamps = buildBanks(riverTown, route, paperMaterial, lightMaterial);
    const land = new Paper(), lit = new Paper();
    for (const z of bridges) bridge(land, lit, z);
    harbor(land, lit);
    riverTown.add(new THREE.Mesh(land.geometry(), paperMaterial), new THREE.Mesh(lit.geometry(), lightMaterial));
    for (const z of [...bridges, dockZ]) {
      for (const x of [-12, 0, 12]) {
        const mist = sprite(mistMaterial, 18.4);
        mist.position.set(x, 0.92 + Math.abs(x) * 0.034, z - 1);
        mist.scale.y = 2.65;
        riverTown.add(mist);
      }
      for (const x of [-14, -6.1, 6.1, 14]) {
        const harborArch = z === dockZ;
        const y = 2.05 + (harborArch ? 7 : 9.7) * (1 - (x / 19.3) ** 2) + 1.98;
        bankLamps.push({ x, y, z: z - (harborArch ? 2.2 : 3.2), size: 4.8, reflection: true });
      }
    }
    bankLamps.push({ x: 19.7, y: 13, z: dockZ + 1, size: 11.5, reflection: false });
    const reefs = new Paper(), reefFoam = new Paper();
    const rocks = mulberry32(72361);
    for (const item of route.reefs) {
      for (let part = 0; part < 5; part++) {
        const angle = part * TAU / 5 + rocks() * 0.3;
        const major = part === 0;
        const radius = item.radius * (major ? 0.78 : 0.30 + rocks() * 0.19);
        const x = item.x + (major ? 0 : Math.cos(angle) * item.radius * 0.47), z = item.z + (major ? 0 : Math.sin(angle) * item.radius * 0.47);
        const height = radius * (0.47 + rocks() * 0.40);
        prism(reefs, x, -0.21, z, radius * 0.83, radius, 0.53 * height, 1, 6, ROCK, angle);
        prism(reefs, x, -0.21 + 0.53 * height, z, radius, radius * 0.41, height * 0.6, 1, 6, ROCK, angle, radius * 0.17);
      }
      for (let part = 0; part < 11; part++) {
        const angle = part * TAU / 11 + rocks() * 0.21;
        const point = (offset, width) => [item.x + Math.cos(angle + offset) * item.radius * width, 0.076, item.z + Math.sin(angle + offset) * item.radius * width];
        reefFoam.quad(point(0, 0.83), point(0.21, 1.07), point(0.46, 1.0), point(0.41, 0.92), '#9bbfc6', '#72a4b0');
      }
    }
    riverTown.add(new THREE.Mesh(reefs.geometry(), paperMaterial), new THREE.Mesh(reefFoam.geometry(), lightMaterial));
    eddies = route.whirlpools.map(item => {
      const [base, spiral] = whirlpool(item.radius);
      const water = new THREE.Mesh(base, lightMaterial), foam = new THREE.Mesh(spiral, lightMaterial);
      water.position.set(item.x, 0, item.z); foam.position.copy(water.position);
      riverTown.add(water, foam);
      return { water, foam, item };
    });
    currents = route.currents.map(item => {
      const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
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
    settled = false; kick = 0; dxShake = 0; bank = 0;
  }

  function onEvent(event) {
    if (event.kind === 'hit' && !reducedMotion) dxShake = 0.3;
    if (!['pickup', 'skim', 'win'].includes(event.kind) || reducedMotion) return;
    const count = event.kind === 'win' ? 28 : event.golden ? 12 : 7;
    for (let index = 0; index < count; index++) {
      const particle = particles[particleIndex++ % particleCount];
      const angle = index * 2.39996 + event.tick * 0.74;
      const speed = 0.65 + (index % 5) * 0.47;
      particle.life = 0.44 + (index % 6) * 0.075;
      particle.x = event.x; particle.z = event.z; particle.y = 0.45;
      particle.vx = Math.cos(angle) * speed; particle.vz = Math.sin(angle) * speed * 1.7; particle.vy = 1.4 + speed;
    }
  }

  function draw(state, position, elapsed) {
    if (!route || !screenWidth || !screenHeight) return false;
    const player = state.players[state.selfId];
    const { x, z, heading } = position;
    const time = reducedMotion ? 0 : clock += elapsed;
    const blend = 1 - Math.exp(-elapsed * 7);
    if (!settled) { xCamera = x; zCamera = z; settled = true; }
    xCamera += (x - xCamera) * blend; zCamera += (z - zCamera) * blend;
    bank += ((reducedMotion ? 0 : player.steer * 0.24) - bank) * blend;
    dxShake *= Math.exp(-elapsed * 10);
    const portrait = camera.aspect < 1;
    const narrow = portrait ? Math.min(1, (1 - camera.aspect) / 0.57) : 0;
    const portraitPull = narrow * 13;
    const surgeFov = state.phase === 'playing' && !state.paused && !player.brake && !reducedMotion ? Math.max(0, player.throttle) * 3 : 0;
    kick += (surgeFov - kick) * blend;
    if (Math.abs(camera.fov - baseFov - kick) > 0.025) { camera.fov = baseFov + kick; camera.updateProjectionMatrix(); }
    camera.position.set(-xCamera * (1 - narrow * 0.43) + Math.sin(time * 91) * dxShake, 4.52 + narrow * 3.2, zCamera * DEPTH - 8.8 - portraitPull);
    camera.lookAt(-xCamera * (0.69 - narrow * 0.46) - heading * 1.39, 1.15, (zCamera + 22) * DEPTH);
    camera.rotateZ(bank * 0.10);
    sky.position.copy(camera.position);
    landscape.position.set(camera.position.x * 0.75, 0, camera.position.z);
    moon.position.set(portrait ? -17 : -48, portrait ? 22 : 23, 134); moonHalo.position.copy(moon.position); moonHalo.position.z += 0.3;
    hero.position.set(x, 0.032 + Math.sin(time * 3.4) * 0.062, z);
    hero.rotation.set(Math.sin(time * 2.2) * 0.024, heading, -bank, 'YXZ');
    heroMaterial.opacity = heroLit.opacity = player.invulnUntil > state.tick && Math.floor(state.tick / 4) % 2 ? 0.43 : 1;
    boatLight.position.set(-x, 1.24, z * DEPTH - 0.9);
    wake.position.set(x, -0.022, z - 0.48); wake.rotation.y = heading * 0.64;
    wake.scale.set(1 + Math.sin(time * 7) * 0.066, 1, Math.min(1.5, 0.63 + player.speed * 2.12));
    wake.material.opacity = state.result === 'capsize' ? 0.27 : 0.79;
    beam.rotation.y = time * 0.59;
    water(route, z, time);
    for (const { item, water, foam } of eddies) {
      water.visible = foam.visible = Math.abs(item.z - z) < 174;
      water.rotation.y = time * 0.38; foam.rotation.y = -time * 0.61;
    }
    for (let index = 0; index < currents.length; index++) {
      const current = currents[index], item = route.currents[index];
      current.position.z = item.z + Math.sin(time * 1.9 + index) * 0.7;
      current.material.opacity = 0.24 + Math.sin(time * 2.1 + index) * 0.085;
    }
    let lotusIndex = 0, goldenIndex = 0;
    for (const item of state.lanterns) {
      const show = !item.collected && item.z - z < 227 && item.z - z > -33;
      const y = 0.04 + 0.046 * Math.cos(time * 2.35 + item.id);
      const golden = item.kind === 'golden';
      const size = golden ? 1.22 : 0.91;
      place(golden ? goldens : lotuses, golden ? goldenIndex++ : lotusIndex++, item.x, show ? y : -100, item.z, size, size, size);
      place(mirror, item.id, item.x, show ? 0.061 : -100, item.z - 0.51, 2.46 * size, 5.8 * size, 1, flat);
      place(glows, item.id, -item.x, show ? y + 0.52 : -100, item.z * DEPTH, 3.25 * size, 3.25 * size, 1, camera.quaternion);
    }
    const length = state.lanterns.length;
    for (let index = 0; index < bankLamps.length; index++) {
      const lamp = bankLamps[index], show = lamp.z - z < 187 && lamp.z - z > -28;
      place(mirror, length + index, lamp.x, show && lamp.reflection ? 0.061 : -100, lamp.z - 2.7, 2.1, 8.95 + lamp.y * 0.4, 1, flat);
      place(glows, length + index, -lamp.x, show ? lamp.y : -100, lamp.z * DEPTH, lamp.size, lamp.size, 1, camera.quaternion);
    }
    for (let index = -1; index <= 1; index += 2) {
      const slot = length + bankLamps.length + (index + 1) / 2;
      place(glows, slot, -(x + index * 1.47), hero.position.y + 1.45, (z - 1.88) * DEPTH, 1.72, 1.72, 1, camera.quaternion);
    }
    blossoms.visible = !reducedMotion && (z < 181 || Math.abs(z - bridges[1]) < 20);
    if (blossoms.visible) {
      for (let index = 0; index < petalCount; index++) {
        const seed = petalSeeds[index], phase = seed.phase + time * 0.52;
        const drift = seed.depth * 63 + Math.cos(phase) * 3.2 + time * 0.41;
        const petalZ = z - 10 + ((drift - z + 10) % 63 + 63) % 63;
        const petalX = getRiverCenter(route, petalZ) + (seed.across - 0.5) * 26 + Math.sin(phase) * 2.2;
        const y = 0.45 + seed.height * 7.1 + Math.sin(phase * 0.9 + seed.phase) * 0.36;
        petalRotation.setFromEuler(petalAngles.set(phase * 1.35, seed.phase + time * 0.31, phase));
        place(blossoms, index, petalX, y, petalZ, 1.05, 1.05, 1.25, petalRotation);
      }
      blossoms.instanceMatrix.needsUpdate = true;
    }
    for (let index = 0; index < particleCount; index++) {
      const particle = particles[index];
      if (particle.life > 0) {
        particle.life -= elapsed; particle.x += particle.vx * elapsed; particle.z += particle.vz * elapsed;
        particle.vy -= elapsed * 5.5; particle.y += particle.vy * elapsed;
      }
      const size = Math.max(0.08, particle.life * 1.75);
      place(flecks, index, particle.x, particle.life > 0 ? particle.y : -100, particle.z, size, size, size * 1.4);
    }
    flecks.instanceMatrix.needsUpdate = lotuses.instanceMatrix.needsUpdate = goldens.instanceMatrix.needsUpdate = mirror.instanceMatrix.needsUpdate = glows.instanceMatrix.needsUpdate = true;
    renderer.render(scene, camera);
    return true;
  }

  return { draw, resize, reset, onEvent, setReducedMotion(value) { reducedMotion = value; }, getStats() { return { drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles, pixelRatio: renderer.getPixelRatio(), fov: camera.fov }; } };
}
