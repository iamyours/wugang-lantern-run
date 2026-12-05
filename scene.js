import * as THREE from './vendor/three.module.min.js';
import { bridges, dockZ, getRiverCenter, getRiverHalfWidth, mulberry32 } from './routes.js';

const TAU = Math.PI * 2;
const DEPTH = 0.52;
const FOG_COLOR = 0x543e70;
const FOG_DENSITY = 0.0049;
const PARCHMENT = ['#eed5ae', '#dcba8e', '#cfa378', '#e5c69c', '#c3936b'];
const SLATE = ['#466080', '#38506e', '#2b3e5a', '#213149', '#1b273c'];
const PLASTER = ['#dfd0bc', '#ece0ce', '#cfbea8', '#c3ae9a', '#e6d8c5'];
const PETAL = ['#ffc2d2', '#f79ab2', '#ea7b99', '#d25f82', '#b94c70'];
const BUSH = ['#23494e', '#2d5b5d', '#3a6f6b', '#447a70', '#1d3c43'];
const REED = ['#264f4d', '#36655a', '#487662', '#6e6452'];
const ROCK = ['#484962', '#5f5e76', '#767183', '#565770', '#8b838c'];
const WOOD = '#8a4725';
const RED = '#a93028';
const GOLD = '#f5c46c';

const colors = new Map();
const ink = color => {
  if (!colors.has(color)) colors.set(color, new THREE.Color(color));
  return colors.get(color);
};

class Paper {
  positions = [];
  colors = [];
  uv = [];

  _push(point, col, u, v) {
    this.positions.push(point[0], point[1], point[2]);
    this.colors.push(col.r, col.g, col.b);
    this.uv.push(u, v);
  }

  // Triplanar-aware face UVs so horizontal roofs/decks/canopies never streak
  face(first, second, third, color, shade = 1) {
    const base = ink(color);
    const r = base.r * shade, g = base.g * shade, b = base.b * shade;
    const ax = second[0] - first[0], ay = second[1] - first[1], az = second[2] - first[2];
    const bx = third[0] - first[0], by = third[1] - first[1], bz = third[2] - first[2];
    const nx = Math.abs(ay * bz - az * by);
    const ny = Math.abs(az * bx - ax * bz);
    const nz = Math.abs(ax * by - ay * bx);
    const horiz = ny >= nx && ny >= nz;
    const sideX = !horiz && nx >= nz;
    for (const p of [first, second, third]) {
      this.positions.push(p[0], p[1], p[2]);
      this.colors.push(r, g, b);
      if (horiz) this.uv.push(p[0] * 0.34, p[2] * 0.34);
      else if (sideX) this.uv.push(p[2] * 0.34, p[1] * 0.34);
      else this.uv.push(p[0] * 0.34, p[1] * 0.34);
    }
  }

  // Per-vertex colored face for warm translucent gradients (lotus petals, canopy glow, wake)
  faceV(p1, c1, p2, c2, p3, c3) {
    const col1 = ink(c1), col2 = ink(c2), col3 = ink(c3);
    const ax = p2[0] - p1[0], ay = p2[1] - p1[1], az = p2[2] - p1[2];
    const bx = p3[0] - p1[0], by = p3[1] - p1[1], bz = p3[2] - p1[2];
    const nx = Math.abs(ay * bz - az * by);
    const ny = Math.abs(az * bx - ax * bz);
    const nz = Math.abs(ax * by - ay * bx);
    const horiz = ny >= nx && ny >= nz;
    const sideX = !horiz && nx >= nz;
    const uvOf = p => horiz ? [p[0] * 0.34, p[2] * 0.34] : sideX ? [p[2] * 0.34, p[1] * 0.34] : [p[0] * 0.34, p[1] * 0.34];
    const u1 = uvOf(p1), u2 = uvOf(p2), u3 = uvOf(p3);
    this._push(p1, col1, u1[0], u1[1]);
    this._push(p2, col2, u2[0], u2[1]);
    this._push(p3, col3, u3[0], u3[1]);
  }

  quad(first, second, third, fourth, color, crease = color) {
    this.face(first, second, third, color, 1.02);
    this.face(first, third, fourth, crease, 0.96);
  }

  quadV(p1, c1, p2, c2, p3, c3, p4, c4) {
    this.faceV(p1, c1, p2, c2, p3, c3);
    this.faceV(p1, c1, p3, c3, p4, c4);
  }

  // Explicit [0,1] UV quad for textured shoji lattice windows
  uvQuad(p1, p2, p3, p4, color = '#ffffff') {
    const col = ink(color);
    this._push(p1, col, 0, 0);
    this._push(p2, col, 0, 1);
    this._push(p3, col, 1, 1);
    this._push(p1, col, 0, 0);
    this._push(p3, col, 1, 1);
    this._push(p4, col, 1, 0);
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

function box(paper, x, y, z, width, height, depth, color, top = color, rotY = 0) {
  const hw = width / 2, hh = height / 2, hd = depth / 2;
  const c = rotY ? Math.cos(rotY) : 1, s = rotY ? Math.sin(rotY) : 0;
  const pt = (lx, ly, lz) => rotY
    ? [x + lx * c - lz * s, y + ly, z + lx * s + lz * c]
    : [x + lx, y + ly, z + lz];
  const lfb = pt(-hw, -hh, -hd), lcb = pt(-hw, hh, -hd), rcb = pt(hw, hh, -hd), rfb = pt(hw, -hh, -hd);
  const lff = pt(-hw, -hh, hd), lcf = pt(-hw, hh, hd), rcf = pt(hw, hh, hd), rff = pt(hw, -hh, hd);
  paper.quad(lfb, lcb, rcb, rfb, color);
  paper.quad(lff, lfb, rfb, rff, color);
  paper.quad(rfb, rcb, rcf, rff, color);
  paper.quad(lff, lcf, lcb, lfb, color);
  paper.quad(rff, rcf, lcf, lff, color);
  paper.quad(lcb, lcf, rcf, rcb, top);
}

function prism(paper, x, y, z, radius, top, height, depth, sides, palette, twist = 0, leanX = 0, leanZ = 0) {
  for (let side = 0; side < sides; side++) {
    const angle = twist + side * TAU / sides, next = twist + (side + 1) * TAU / sides;
    const base = [x + radius * Math.cos(angle), y, z + radius * depth * Math.sin(angle)];
    const baseNext = [x + radius * Math.cos(next), y, z + radius * depth * Math.sin(next)];
    const peak = [x + leanX + top * Math.cos(angle), y + height, z + leanZ + top * depth * Math.sin(angle)];
    const peakNext = [x + leanX + top * Math.cos(next), y + height, z + leanZ + top * depth * Math.sin(next)];
    paper.quad(base, peak, peakNext, baseNext, palette[side % palette.length], palette[(side + 1) % palette.length]);
    if (top > 0.01) {
      paper.face(peak, [x + leanX, y + height, z + leanZ], peakNext, palette[(side + 2) % palette.length]);
    }
  }
}

function squarePostLamp(paper, light, x, y, z, size = 0.60) {
  box(paper, x, y - size * 0.48, z, size * 0.92, size * 0.16, size * 0.92, '#642f2d', '#b8704c');
  // Warm gradient glowing lantern pane (hotter cream core at bottom-center, golden amber at top)
  const w = size * 0.36, h = size * 0.42;
  const f1 = [x - w, y - h, z - w], f2 = [x - w, y + h, z - w], f3 = [x + w, y + h, z - w], f4 = [x + w, y - h, z - w];
  const b1 = [x - w, y - h, z + w], b2 = [x - w, y + h, z + w], b3 = [x + w, y + h, z + w], b4 = [x + w, y - h, z + w];
  light.quadV(f1, '#fff3bf', f2, '#ffbc48', f3, '#ffbc48', f4, '#fff3bf');
  light.quadV(b4, '#fff3bf', b3, '#ffbc48', b2, '#ffbc48', b1, '#fff3bf');
  light.quadV(f4, '#fff3bf', f3, '#ffbc48', b3, '#ffbc48', b4, '#fff3bf');
  light.quadV(b1, '#fff3bf', b2, '#ffbc48', f2, '#ffbc48', f1, '#fff3bf');
  for (const dx of [-0.38, 0.38]) {
    for (const dz of [-0.38, 0.38]) {
      box(paper, x + dx * size, y, z + dz * size, size * 0.09, size * 0.92, size * 0.09, '#5e282a');
    }
  }
  prism(paper, x, y + size * 0.42, z, size * 0.84, size * 0.12, size * 0.36, 1, 4, ['#50242a', '#7c3634'], Math.PI / 4);
}

function hangingLanternGeometries() {
  const cap = new Paper(), core = new Paper();
  box(cap, 0, -0.15, 0, 0.06, 0.34, 0.06, '#4f2428');
  prism(cap, 0, -0.44, 0, 0.48, 0.14, 0.18, 1, 8, ['#612630', '#8f3f36'], 0.2);
  // Sculpted glowing origami pumpkin-lantern body with incandescent waist gradient
  const sides = 8;
  for (let i = 0; i < sides; i++) {
    const a0 = 0.2 + i * TAU / sides, a1 = 0.2 + (i + 1) * TAU / sides;
    const pTop0 = [Math.cos(a0) * 0.38, -0.44, Math.sin(a0) * 0.38];
    const pTop1 = [Math.cos(a1) * 0.38, -0.44, Math.sin(a1) * 0.38];
    const pMid0 = [Math.cos(a0) * 0.56, -0.88, Math.sin(a0) * 0.56];
    const pMid1 = [Math.cos(a1) * 0.56, -0.88, Math.sin(a1) * 0.56];
    const pBot0 = [Math.cos(a0) * 0.34, -1.36, Math.sin(a0) * 0.34];
    const pBot1 = [Math.cos(a1) * 0.34, -1.36, Math.sin(a1) * 0.34];
    const topC = i % 2 ? '#f38c2c' : '#ff9f38';
    const midC = i % 2 ? '#ffdf78' : '#fff2b6';
    const botC = i % 2 ? '#ffb444' : '#ffc95c';
    core.quadV(pMid0, midC, pTop0, topC, pTop1, topC, pMid1, midC);
    core.quadV(pBot0, botC, pMid0, midC, pMid1, midC, pBot1, botC);
  }
  prism(cap, 0, -1.52, 0, 0.34, 0.40, 0.16, 1, 8, ['#7e352c', '#b4603c'], 0.2);
  box(cap, 0, -1.80, 0, 0.10, 0.48, 0.10, RED);
  return [cap.geometry(), core.geometry()];
}

function roof(paper, x, y, z, width, depth, height, palette = SLATE, rotY = 0) {
  const c = rotY ? Math.cos(rotY) : 1, s = rotY ? Math.sin(rotY) : 0;
  const xform = p => rotY
    ? [x + p[0] * c - p[2] * s, y + p[1], z + p[0] * s + p[2] * c]
    : [x + p[0], y + p[1], z + p[2]];
  const ends = [-1, -0.68, -0.34, 0, 0.34, 0.68, 1];
  // Coherent architectural ridge-to-eave slate shading (moonlit top -> deep twilight indigo eave)
  const rowCols = [palette[0], palette[1], palette[2]];
  const rowCreases = [palette[1], palette[2], palette[3]];
  for (const side of [-1, 1]) {
    for (let index = 0; index < ends.length - 1; index++) {
      const local = (u, row) => {
        const corner = Math.abs(u) ** 3.4;
        return [
          u * width * (0.70 + row * 0.32),
          height * ((1 - row) ** 1.82 + corner * (0.22 + 0.26 * row)),
          depth * side * row * (1 + corner * 0.18)
        ];
      };
      const bands = [[0, 0.35], [0.35, 0.72], [0.72, 1]];
      for (let b = 0; b < bands.length; b++) {
        const [row, next] = bands[b];
        const p1 = xform(local(ends[index], row));
        const p2 = xform(local(ends[index + 1], row));
        const p3 = xform(local(ends[index + 1], next));
        const p4 = xform(local(ends[index], next));
        const col = rowCols[b], crease = rowCreases[b];
        if (side === 1) paper.quad(p1, p4, p3, p2, col, crease);
        else paper.quad(p1, p2, p3, p4, col, crease);
        if (next === 1) {
          paper.quad(p4, p3, [p3[0], p3[1] - 0.16, p3[2]], [p4[0], p4[1] - 0.16, p4[2]], '#743835', '#582828');
        }
      }
    }
  }
  box(paper, x, y + height * 1.03, z, width * 1.48, height * 0.14, 0.28, palette[3], palette[0], rotY);
  for (const end of [-1, 1]) {
    const fx = end * width * 0.75;
    box(paper, x + fx * c, y + height * 1.16, z + fx * s, 0.25, height * 0.24, 0.24, '#8b4a42', GOLD, rotY);
  }
}

// Recessed textured Jiangnan shoji lattice window (zero thin z-fighting muntin boxes!)
function latticeWindow(paper, winPaper, x, y, z, width, height, faceAxis, sign, tint = '#ffffff', rotY = 0) {
  const c = rotY ? Math.cos(rotY) : 1, s = rotY ? Math.sin(rotY) : 0;
  const hw = width * 0.5, hh = height * 0.5;
  if (faceAxis === 'x') {
    box(paper, x, y, z, 0.18, height + 0.24, width + 0.26, '#5c262a', '#8c4438', rotY);
    const ox = -sign * 0.11;
    const pt = (ly, lz) => [x + ox * c - lz * s, y + ly, z + ox * s + lz * c];
    winPaper.uvQuad(pt(-hh, -hw), pt(hh, -hw), pt(hh, hw), pt(-hh, hw), tint);
  } else {
    box(paper, x, y, z, width + 0.26, height + 0.24, 0.18, '#5c262a', '#8c4438', rotY);
    const oz = -sign * 0.11;
    const pt = (lx, ly) => [x + lx * c - oz * s, y + ly, z + lx * s + oz * c];
    winPaper.uvQuad(pt(-hw, -hh), pt(-hw, hh), pt(hw, hh), pt(hw, -hh), tint);
  }
}

function pavilion(paper, winPaper, x, y, z, scale, tiers, side, options = {}) {
  const plasterUpper = Boolean(options.plaster);
  const rotY = options.rotY ?? 0;
  const c = rotY ? Math.cos(rotY) : 1, s = rotY ? Math.sin(rotY) : 0;
  const off = (lx, lz) => [x + lx * c - lz * s, z + lx * s + lz * c];

  for (let tier = 0; tier < tiers; tier++) {
    const size = scale * (1 - tier * 0.19), level = y + tier * scale * 2.68;
    box(paper, x, level + size * 0.10, z, size * 4.55, size * 0.40, size * 5.95, '#592b30', '#ad6d54', rotY);
    const wallColor = tier > 0 && plasterUpper ? '#ddd0bd' : tier % 2 ? '#b48265' : '#945247';
    box(paper, x, level + size * 1.24, z, size * 3.72, size * 2.46, size * 4.78, wallColor, '#d5a885', rotY);
    for (const dx of [-1.89, 0, 1.89]) {
      for (const dz of [-2.42, 2.42]) {
        const [px, pz] = off(dx * size, dz * size);
        box(paper, px, level + size * 1.30, pz, size * 0.22, size * 2.64, size * 0.22, '#62272c', '#984a3d', rotY);
      }
    }
    if (tier > 0) {
      const [rx, rz] = off(-side * size * 2.16, 0);
      box(paper, rx, level + size * 0.62, rz, 0.11, 0.11, size * 5.2, '#8b3932', '#be6e52', rotY);
      for (const dz of [-2.3, -1.15, 0, 1.15, 2.3]) {
        const [px, pz] = off(-side * size * 2.16, dz * size);
        box(paper, px, level + size * 0.35, pz, 0.12, size * 0.62, 0.12, '#692a2c', '#9c4c3f', rotY);
      }
    }
    for (const dz of [-1.22, 1.22]) {
      const [wx, wz] = off(-side * size * 1.86, dz * size);
      latticeWindow(paper, winPaper, wx, level + size * 1.34, wz, size * 1.72, size * 1.48, 'x', side, tier ? '#ffdfaa' : '#fff0c8', rotY);
    }
    const [fx, fz] = off(0, -size * 2.39);
    latticeWindow(paper, winPaper, fx, level + size * 1.40, fz, size * 2.68, size * 1.32, 'z', 1, '#ffe6b8', rotY);
    roof(paper, x, level + size * 2.46, z, size * 3.12, size * 3.08, size * 1.48, SLATE, rotY);
  }
}

function gableHouse(paper, winPaper, x, y, z, scale, side, rotY = 0) {
  const c = rotY ? Math.cos(rotY) : 1, s = rotY ? Math.sin(rotY) : 0;
  const off = (lx, lz) => [x + lx * c - lz * s, z + lx * s + lz * c];
  const w = scale * 3.85, h = scale * 3.35, d = scale * 5.45;
  box(paper, x, y + h * 0.5, z, w, h, d, PLASTER[0], PLASTER[1], rotY);
  box(paper, x, y + scale * 0.45, z, w * 1.05, scale * 0.92, d * 1.05, '#46495f', '#646377', rotY);
  for (const dz of [-d * 0.5, d * 0.5]) {
    const [gx, gz] = off(0, dz);
    box(paper, gx, y + h + scale * 0.56, gz, w * 1.06, scale * 1.18, scale * 0.36, PLASTER[2], SLATE[1], rotY);
    box(paper, gx, y + h + scale * 1.28, gz, w * 0.62, scale * 0.74, scale * 0.38, PLASTER[1], SLATE[1], rotY);
    box(paper, gx, y + h + scale * 1.70, gz, w * 0.70, scale * 0.18, scale * 0.54, SLATE[1], SLATE[0], rotY);
    box(paper, gx, y + h + scale * 1.18, gz, w * 1.14, scale * 0.16, scale * 0.50, SLATE[2], SLATE[0], rotY);
  }
  const [cx, cz] = off(-side * w * 0.52, 0);
  box(paper, cx, y + h * 0.54, cz, 0.22, 0.18, d * 1.04, '#642c2d', '#984b3e', rotY);
  for (const dz of [-1.35, 1.35]) {
    const [wx, wz] = off(-side * w * 0.50, dz * scale);
    latticeWindow(paper, winPaper, wx, y + h * 0.36, wz, scale * 1.50, scale * 1.18, 'x', side, '#ffedc2', rotY);
    latticeWindow(paper, winPaper, wx, y + h * 0.78, wz, scale * 1.38, scale * 0.98, 'x', side, '#ffdda8', rotY);
  }
  const [fx, fz] = off(0, -d * 0.50);
  latticeWindow(paper, winPaper, fx, y + h * 0.55, fz, scale * 2.15, scale * 1.28, 'z', 1, '#ffe4b4', rotY);
  roof(paper, x, y + h * 0.92, z, scale * 2.58, scale * 2.78, scale * 1.28, SLATE, rotY);
}

function waterfrontVeranda(paper, lampPaper, x, z, side, length, depth = 3.5) {
  const deckY = 0.64;
  box(paper, x, deckY, z, depth, 0.30, length, '#874c3b', '#c98e68');
  const waterEdgeX = x - side * (depth * 0.45);
  const railH = 1.06;
  for (let i = -2; i <= 2; i++) {
    const pz = z + (i / 2) * (length * 0.44);
    box(paper, waterEdgeX, -0.35, pz, 0.28, 2.0, 0.30, '#5a2d29');
    box(paper, x + side * depth * 0.35, -0.35, pz, 0.28, 2.0, 0.30, '#4f2726');
    box(paper, waterEdgeX, deckY + railH * 0.5, pz, 0.24, railH, 0.26, '#7b3930', '#bc7a58');
  }
  box(paper, waterEdgeX, deckY + railH, z, 0.22, 0.14, length * 0.96, '#964b3b', '#d19269');
  box(paper, waterEdgeX, deckY + railH * 0.52, z, 0.15, 0.10, length * 0.92, '#793830');
  for (const end of [-1, 1]) {
    const ez = z + end * length * 0.46;
    box(paper, x, deckY + railH, ez, depth * 0.90, 0.14, 0.18, '#964b3b', '#d19269');
    box(paper, waterEdgeX, deckY + railH + 0.12, ez, 0.36, 0.24, 0.38, '#773630', '#c88c66');
    squarePostLamp(paper, lampPaper, waterEdgeX, deckY + railH + 0.58, ez, 0.62);
  }
}

// Sculpted 3D mahogany limbs + layered notched origami sakura blossom fans (concept-A upper-left)
function sakuraCluster(paper, cx, cy, cz, radius, palette, yaw, pitch = 0) {
  const petals = 5;
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const topC = palette[0], midC = palette[1], deepC = palette[3];
  for (let i = 0; i < petals; i++) {
    const a = yaw + i * TAU / petals;
    const al = a - 0.46, ar = a + 0.46;
    const pt = (rad, dy, ang) => {
      const lx = Math.cos(ang) * rad;
      const lz = Math.sin(ang) * rad * 1.25;
      return [cx + lx, cy + dy * cp - lz * sp, cz + dy * sp + lz * cp];
    };
    const center = pt(0, radius * 0.22, a);
    const tip = pt(radius * 1.05, -radius * 0.08, a);
    const left = pt(radius * 0.68, radius * 0.05, al);
    const right = pt(radius * 0.68, radius * 0.05, ar);
    const under = pt(0, -radius * 0.34, a);
    paper.faceV(center, topC, left, midC, tip, i % 2 ? topC : midC);
    paper.faceV(center, topC, tip, midC, right, i % 2 ? midC : palette[2]);
    paper.faceV(under, deepC, right, palette[2], tip, deepC);
    paper.faceV(under, deepC, tip, deepC, left, palette[2]);
  }
}

function sakuraTree(paper, x, y, z, size, random, palette, overhangSide = 0) {
  const leanX = overhangSide ? -overhangSide * size * 0.85 : (random() - 0.5) * size * 0.45;
  const leanZ = (random() - 0.5) * size * 0.35;
  const trunkH = size * (overhangSide ? 2.65 : 2.25);
  // Sculpted 3D mahogany trunk
  prism(paper, x, y, z, size * 0.28, size * 0.14, trunkH * 0.58, 1, 5, ['#3a2330', '#583239', '#6e3f40'], 0.4, leanX * 0.5, leanZ * 0.5);
  prism(paper, x + leanX * 0.5, y + trunkH * 0.56, z + leanZ * 0.5, size * 0.16, size * 0.08, trunkH * 0.48, 1, 5, ['#4c2c34', '#6b3e3f', '#38222f'], 0.9, leanX * 0.55, leanZ * 0.5);

  const boughs = overhangSide ? 8 : 5;
  for (let b = 0; b < boughs; b++) {
    const frac = b / boughs;
    const angle = frac * TAU + random() * 0.45;
    const spread = size * (0.55 + random() * 0.72);
    const reachX = overhangSide ? -overhangSide * size * (0.75 + frac * 1.45) : Math.cos(angle) * spread;
    const bx = x + leanX * 0.75 + reachX + Math.cos(angle) * size * 0.42;
    const by = y + trunkH * (0.76 + random() * 0.34);
    const bz = z + Math.sin(angle) * spread * 1.25;
    // 3D tapered branch limb (never a flat 0-thickness quad)
    const sx = x + leanX * 0.65, sy = y + trunkH * 0.62, sz = z + leanZ * 0.5;
    prism(paper, sx, sy, sz, size * 0.09, size * 0.035, Math.max(0.4, by - sy), 1, 4, ['#4b2b34', '#6a3e40'], angle, bx - sx, bz - sz);

    const clusterR = size * (0.56 + random() * 0.42);
    sakuraCluster(paper, bx, by, bz, clusterR, palette, angle, (random() - 0.5) * 0.35);
    sakuraCluster(paper, bx + (overhangSide ? -overhangSide * clusterR * 0.45 : clusterR * 0.3), by + clusterR * 0.32, bz + (random() - 0.5) * clusterR * 0.6, clusterR * 0.76, palette, angle + 0.6, 0.18);
  }
}

function reedCluster(paper, x, z, count, random) {
  for (let i = 0; i < count; i++) {
    const rx = x + (random() - 0.5) * 1.6;
    const rz = z + (random() - 0.5) * 2.2;
    const h = 0.95 + random() * 1.25;
    const leanX = (random() - 0.5) * 0.40;
    const leanZ = (random() - 0.5) * 0.55;
    const w = 0.08 + random() * 0.04;
    const col = REED[i % REED.length];
    paper.quad([rx - w, -0.1, rz], [rx + w, -0.1, rz], [rx + leanX + w * 0.2, h, rz + leanZ], [rx + leanX - w * 0.2, h, rz + leanZ], col, REED[(i + 1) % REED.length]);
    if (i % 3 === 0) {
      box(paper, rx + leanX * 0.85, h * 0.84, rz + leanZ * 0.85, 0.12, 0.30, 0.12, '#623d34', '#855344');
    }
  }
}

// Grand origami arched bridge (14 bold triangular facets, deep barrel vault, crimson railing, 4 glowing post-lamps)
function bridge(land, lampPaper, z, hangingLamps, lampHalos, harbor = false) {
  const half = 20.4;
  const count = 14;
  const span = harbor ? 16.4 : 15.8;
  const upper = x => 2.25 + (harbor ? 8.2 : 11.8) * (1 - (x / half) ** 2);
  const lower = x => Math.abs(x) >= span ? -0.45 : -0.45 + (harbor ? 6.4 : 9.6) * Math.sqrt(1 - (x / span) ** 2);
  const depth = harbor ? 2.5 : 3.7;
  const positions = Array.from({ length: count + 1 }, (_, i) => -half + (2 * half * i) / count).concat([-span, span]).sort((a, b) => a - b);

  for (let i = 0; i < positions.length - 1; i++) {
    const left = positions[i], right = positions[i + 1];
    if (right - left < 0.05) continue;
    const topL = upper(left), topR = upper(right), lowL = lower(left), lowR = lower(right);
    const near = z - depth, far = z + depth;
    const midX = (left + right) * 0.5;
    const midY = (topL + topR + lowL + lowR) * 0.25;
    // Bold faceted origami stone triangles across front arch face (concept-A stone-cut look)
    const cA = PARCHMENT[i % PARCHMENT.length];
    const cB = PARCHMENT[(i + 1) % PARCHMENT.length];
    const cC = PARCHMENT[(i + 2) % PARCHMENT.length];
    const centerNear = [midX, midY, near - (i % 2 ? 0.12 : -0.05)];
    land.face([left, lowL, near], [left, topL, near], centerNear, cA, 1.04);
    land.face([left, topL, near], [right, topR, near], centerNear, cB, 1.06);
    land.face([right, topR, near], [right, lowR, near], centerNear, cC, 0.94);
    land.face([right, lowR, near], [left, lowL, near], centerNear, cB, 0.90);

    land.quad([right, lowR, far], [right, topR, far], [left, topL, far], [left, lowL, far], PARCHMENT[(i + 1) % 5], PARCHMENT[(i + 3) % 5]);
    // Deep shadowed arch underside vault
    land.quad([left, lowL, near], [right, lowR, near], [right, lowR, far], [left, lowL, far], '#5e434d', '#7a585c');
    // Roadway deck
    land.quad([left, topL, near], [left, topL, far], [right, topR, far], [right, topR, near], '#d8ae86', '#ead0aa');

    // Raised stone arch extrados voussoir rim
    if (Math.abs(midX) < span) {
      land.quad(
        [left, lowL, near - 0.16], [left, lowL + 0.62, near - 0.16],
        [right, lowR + 0.62, near - 0.16], [right, lowR, near - 0.16],
        i % 2 ? '#f0d8b2' : '#d2a87e', '#b98b66'
      );
    }
    // Bold crimson timber balustrade rails & uprights
    for (const rim of [near, far]) {
      for (const offset of [0.54, 1.18]) {
        land.quad([left, topL + offset, rim], [left, topL + offset + 0.22, rim], [right, topR + offset + 0.22, rim], [right, topR + offset, rim], '#b33b32', '#8f2c2a');
      }
      box(land, left, topL + 0.72, rim, 0.26, 1.56, 0.34, '#7a2b30', '#c46c56');
    }
  }
  // 4 prominent concept-A glowing square post-lanterns along the bridge parapet
  const lampXs = harbor ? [-13.8, -5.8, 5.8, 13.8] : [-14.2, -5.6, 5.6, 14.2];
  for (const x of lampXs) {
    const y = upper(x);
    box(land, x, y + 0.88, z - depth, 0.62, 1.82, 0.66, '#7f2f32', '#c87358');
    squarePostLamp(land, lampPaper, x, y + 2.26, z - depth, 1.12);
    lampHalos.push({ x, y: y + 2.30, z: z - depth, size: 3.4, reflection: true });
  }
  // 3 subtle hanging lanterns under arch
  for (const x of [-6.4, 0, 6.4]) {
    const ly = lower(x) + 0.12;
    hangingLamps.push({ x, y: ly, z: z - depth * 0.55, scale: 0.72, phase: z * 0.09 + x * 0.4 });
    lampHalos.push({ x, y: ly - 0.76, z: z - depth * 0.55, size: 2.5, reflection: true });
  }
}

function harbor(land, lampPaper, hangingLamps, lampHalos) {
  bridge(land, lampPaper, dockZ, hangingLamps, lampHalos, true);
  // Secondary receding inner-harbor arch silhouette framed right through the dock bridge!
  bridge(land, lampPaper, dockZ + 38, hangingLamps, lampHalos, true);
  for (const side of [-1, 1]) {
    const x = side * 17.8;
    box(land, x, 0.08, dockZ - 6, 4.4, 0.90, 18.5, '#824b3a', '#cc9366');
    for (const z of [dockZ - 13, dockZ - 6, dockZ + 1]) {
      box(land, x - side * 1.85, 0.64, z, 0.44, 2.28, 0.54, '#7d4636', '#d69c6c');
      squarePostLamp(land, lampPaper, x - side * 1.85, 2.12, z, 0.82);
      lampHalos.push({ x: x - side * 1.85, y: 2.16, z, size: 2.8, reflection: true });
    }
  }
  const x = 19.8, z = dockZ + 1;
  prism(land, x, -0.2, z, 4.4, 3.4, 1.9, 1, 9, ROCK);
  prism(land, x, 1.6, z, 2.68, 1.80, 10.2, 1, 9, PARCHMENT);
  prism(land, x, 7.1, z, 2.24, 2.10, 1.44, 1, 9, ['#a6453c', '#bc5d4c', '#82383b']);
  prism(land, x, 11.5, z, 2.55, 2.55, 0.48, 1, 9, SLATE);
  prism(lampPaper, x, 11.98, z, 1.62, 1.62, 2.22, 1, 9, ['#ffd078', '#ffe399', '#fff2c2']);
  for (let i = 0; i < 9; i++) {
    const angle = i * TAU / 9;
    box(land, x + Math.sin(angle) * 1.66, 13.04, z + Math.cos(angle) * 1.66, 0.18, 2.16, 0.18, '#7c3834');
  }
  prism(land, x, 14.15, z, 2.52, 0.28, 2.25, 1, 9, SLATE);
  prism(land, x, 16.30, z, 0.38, 0.08, 0.78, 1, 7, ['#c87f54', '#ecc07c']);
}

// Upgraded Hero Canopy Sampan: curved multi-strake woodgrain hull, warm backlit bamboo canopy,
// bold 3D beveled golden cloud transom medallion, sculpted boatman with wide dark hat & red ribbons
function sampan(wood, paper, light) {
  // 9-point gracefully curved hull perimeter
  const rimPts = [
    [-1.62, 0.62, -2.42], [1.62, 0.62, -2.42],
    [1.76, 0.65, -0.65], [1.56, 0.70, 1.15],
    [0.88, 0.78, 2.48], [0.0, 0.90, 3.38],
    [-0.88, 0.78, 2.48], [-1.56, 0.70, 1.15],
    [-1.76, 0.65, -0.65]
  ];
  const midPt = p => [p[0] * 0.87, 0.16, p[2] * 0.92];
  const lowPt = p => [p[0] * 0.70, -0.26, p[2] * 0.82];
  const inRim = p => [p[0] * 0.88, p[1] - 0.12, p[2] * 0.93];
  const inLow = p => [p[0] * 0.72, 0.12, p[2] * 0.84];

  for (let i = 0; i < rimPts.length; i++) {
    const a = rimPts[i], b = rimPts[(i + 1) % rimPts.length];
    // Two distinct angled hull plank strakes (richer sculpted curvature)
    wood.quad(midPt(a), midPt(b), b, a, i === 0 ? '#9c522c' : '#a85a32', '#834123');
    wood.quad(lowPt(a), lowPt(b), midPt(b), midPt(a), '#6e361f', '#592b1c');
    // Beveled warm honey-wood gunwale top rail
    wood.quad(a, b, inRim(b), inRim(a), '#ebb374', '#d49558');
    // Interior hull wall
    wood.quad(inRim(a), inRim(b), inLow(b), inLow(a), '#7c4128', '#623121');
  }
  // Transom decorative outer trim frame
  box(wood, 0, 0.60, -2.44, 3.24, 0.14, 0.12, '#e2a464', '#f2c388');
  box(wood, -1.56, 0.24, -2.30, 0.12, 0.72, 0.12, '#c8864c');
  box(wood, 1.56, 0.24, -2.30, 0.12, 0.72, 0.12, '#c8864c');

  // Interior floorboards & cross benches
  for (let p = -2; p <= 2; p++) {
    box(wood, p * 0.46, 0.18, -0.15, 0.42, 0.05, 3.9, p % 2 ? '#985532' : '#804428', '#bd7a4c');
  }
  box(wood, 0, 0.42, -0.68, 2.70, 0.09, 0.64, '#8d4a2c', '#d4965c');
  box(wood, 0, 0.46, 0.92, 2.38, 0.09, 0.56, '#8d4a2c', '#d4965c');

  // Four lacquered canopy support posts & eaves longitudinal beams
  for (const [px, pz] of [[-1.30, -1.78], [1.30, -1.78], [-1.24, 1.38], [1.24, 1.38]]) {
    box(wood, px, 1.48, pz, 0.17, 2.36, 0.20, '#783624', '#de9b60');
  }
  box(wood, -1.28, 2.26, -0.18, 0.15, 0.15, 3.55, '#863f2a', '#d8975d');
  box(wood, 1.28, 2.26, -0.18, 0.15, 0.15, 3.55, '#863f2a', '#d8975d');

  // Tall graceful arched origami bamboo canopy (7 facets across, warm backlit amber gradient inside)
  const fold = [[-1.82, 2.02], [-1.42, 2.48], [-0.82, 2.82], [0.0, 2.96], [0.82, 2.82], [1.42, 2.48], [1.82, 2.02]];
  const outerCols = ['#c58f5a', '#e3ba86', '#f2d5a4', '#f7dfb4', '#e8c492', '#cc9966'];
  const innerCols = ['#ffb44c', '#ffa33d', '#f08e32', '#f08e32', '#ffa33d', '#ffb44c'];
  for (let i = 0; i < fold.length - 1; i++) {
    for (let row = 0; row < 3; row++) {
      const z0 = -2.14 + row * 1.32, z1 = z0 + 1.32;
      const taper = row === 2 ? 0.92 : 1;
      const drop = row === 2 ? 0.10 : 0;
      const e0 = [fold[i][0], fold[i][1], z0];
      const e1 = [fold[i + 1][0], fold[i + 1][1], z0];
      const f0 = [fold[i][0] * taper, fold[i][1] - drop, z1];
      const f1 = [fold[i + 1][0] * taper, fold[i + 1][1] - drop, z1];
      paper.quad(e0, f0, f1, e1, outerCols[i], PARCHMENT[(i + row) % 5]);

      // Warm backlit inner bamboo ceiling (glowing brightly near the hanging lanterns)
      const ie0 = [fold[i][0] * 0.95, fold[i][1] - 0.08, z0 + 0.03];
      const ie1 = [fold[i + 1][0] * 0.95, fold[i + 1][1] - 0.08, z0 + 0.03];
      const if0 = [fold[i][0] * taper * 0.95, fold[i][1] - drop - 0.08, z1 - 0.03];
      const if1 = [fold[i + 1][0] * taper * 0.95, fold[i + 1][1] - drop - 0.08, z1 - 0.03];
      light.quadV(ie1, innerCols[i], if1, '#e89640', if0, '#e89640', ie0, innerCols[i]);
    }
    // Curved structural dark-wood canopy ribs
    for (const rz of [-2.08, -0.78, 0.52, 1.76]) {
      const p0 = fold[i], p1 = fold[i + 1];
      wood.quad(
        [p0[0] * 0.95, p0[1] - 0.09, rz - 0.05], [p1[0] * 0.95, p1[1] - 0.09, rz - 0.05],
        [p1[0] * 0.95, p1[1] - 0.17, rz + 0.05], [p0[0] * 0.95, p0[1] - 0.17, rz + 0.05],
        '#693022'
      );
    }
  }
  // Lantern hanging brackets extending cleanly from rear posts
  for (const side of [-1, 1]) {
    box(wood, side * 1.54, 2.12, -1.84, 0.62, 0.11, 0.14, '#763423', '#db9a5e');
  }

  // Seated boatman in traditional ivory-and-crimson hanfu robe & iconic wide dark faceted hat
  prism(paper, 0, 0.34, -0.68, 0.68, 0.36, 0.88, 0.92, 6, ['#f5e0bc', '#e8c69b', '#d4aa82'], 0.36);
  // Crimson lower sash & waist fold
  prism(paper, 0, 0.36, -0.68, 0.66, 0.58, 0.32, 0.92, 6, ['#b8322a', '#cf4838', '#962724'], 0.36);
  // Crisp origami flared sleeves
  for (const s of [-1, 1]) {
    paper.quad([s * 0.24, 1.08, -0.66], [s * 0.66, 0.52, -0.84], [s * 0.72, 0.42, -0.48], [s * 0.34, 0.96, -0.44], '#f7e4c4', '#dec096');
  }
  // Head & neck
  prism(paper, 0, 1.16, -0.64, 0.25, 0.23, 0.38, 0.95, 6, ['#c89476', '#e4b38c', '#f0c79e'], 0.12);
  // Iconic wide faceted charcoal-black origami hat with top knot & crimson band (concept-A!)
  prism(paper, 0, 1.46, -0.65, 0.78, 0.26, 0.46, 0.88, 8, ['#241e2c', '#3b303c', '#4b3e47', '#2f2634'], 0.22);
  prism(paper, 0, 1.90, -0.65, 0.28, 0.22, 0.28, 0.88, 6, ['#211b28', '#392e3a'], 0.22);
  prism(paper, 0, 1.66, -0.65, 0.56, 0.48, 0.12, 0.88, 8, ['#d94232', '#b02e2a'], 0.22);

  // Bold 3D beveled carved golden cloud emblem (祥云) proud of the stern transom (zero hairline flicker!)
  const cloud = [
    [-1.18, 0.12], [-0.82, 0.28], [-0.52, 0.20], [-0.30, 0.44], [0.0, 0.48],
    [0.30, 0.42], [0.52, 0.22], [0.82, 0.28], [1.18, 0.12],
    [0.82, 0.01], [0.46, 0.06], [0.22, -0.04], [-0.22, -0.04], [-0.46, 0.06], [-0.82, 0.01]
  ];
  const sternZ = y => -2.20 - y * 0.42;
  const frontPt = p => [p[0], p[1], sternZ(p[1]) - 0.08];
  const backPt = p => [p[0] * 1.04, p[1], sternZ(p[1]) + 0.02];
  const centerFront = [0, 0.20, sternZ(0.20) - 0.11];
  for (let i = 0; i < cloud.length; i++) {
    const a = cloud[i], b = cloud[(i + 1) % cloud.length];
    paper.face(centerFront, frontPt(a), frontPt(b), i % 2 ? '#fad586' : '#e6b25e');
    paper.quad(backPt(a), frontPt(a), frontPt(b), backPt(b), '#b87638', '#8f5528');
  }
  // Sculpted inner swirl boss in relief
  prism(paper, -0.04, 0.16, sternZ(0.20) - 0.10, 0.16, 0.11, 0.12, 0.6, 6, ['#ffe6a4', '#df9f4c'], 0.4);
}

function sampanRibbonGeometry() {
  const paper = new Paper();
  // Bold fluttering twin crimson ribbons streaming cleanly off the back of the hat
  paper.quad([-0.18, 0, 0], [-0.04, 0.02, -0.02], [-0.52, -0.78, -0.32], [-0.78, -0.60, -0.22], '#cf342c', '#ef634a');
  paper.quad([0.06, -0.02, -0.03], [0.20, 0.0, -0.02], [0.46, -0.68, -0.30], [0.20, -0.88, -0.24], '#b62a28', '#e24f3e');
  return paper.geometry();
}

// Radially symmetric sculpted origami lotus lantern with incandescent-core-to-amber petal gradients
// (Fixes 2.65:1 Z-stretch rotation shear bug!)
function lotus(golden = false) {
  const paper = new Paper();
  const baseRing = golden ? ['#d88d36', '#f7c54e', '#ffe484'] : ['#9c4b2e', '#de8a3e', '#f2b858'];
  const coreCol = golden ? '#ffffff' : '#fffbe0';
  const midCol = golden ? '#ffe268' : '#ffc548';
  const tipCol = golden ? '#ffa933' : '#e96e26';
  const sideCol = golden ? '#ffd24c' : '#ff9c34';

  // Sculpted hexagonal base cup
  prism(paper, 0, 0.02, 0, 0.72, 0.88, 0.20, 1.0, 6, baseRing, 0.52);

  // 6 large outer folded origami petals with luminous warm gradients
  for (let side = 0; side < 6; side++) {
    const angle = side * TAU / 6;
    const c = Math.cos(angle), s = Math.sin(angle);
    const pt = (x, y, z) => [x * c - z * s, y, x * s + z * c];
    const lower = pt(0.46, 0.18, 0);
    const left = pt(0.84, 0.78, -0.46);
    const crest = pt(1.12, side % 2 ? 1.56 : 1.38, 0);
    const right = pt(0.84, 0.78, 0.46);
    const fold = pt(0.98, 0.80, 0);
    paper.faceV(lower, coreCol, left, sideCol, fold, midCol);
    paper.faceV(left, sideCol, crest, tipCol, fold, midCol);
    paper.faceV(crest, tipCol, right, sideCol, fold, midCol);
    paper.faceV(right, sideCol, lower, coreCol, fold, midCol);
  }
  // 6 inner glowing crown petals
  for (let side = 0; side < 6; side++) {
    const angle = (side + 0.5) * TAU / 6;
    const c = Math.cos(angle), s = Math.sin(angle);
    const pt = (x, y, z) => [x * c - z * s, y, x * s + z * c];
    const base = pt(0.24, 0.22, 0);
    const l = pt(0.48, 0.78, -0.28);
    const top = pt(0.62, golden ? 1.48 : 1.18, 0);
    const r = pt(0.48, 0.78, 0.28);
    paper.faceV(base, coreCol, l, midCol, top, sideCol);
    paper.faceV(base, coreCol, top, sideCol, r, midCol);
  }
  // Incandescent luminous heart
  prism(paper, 0, 0.18, 0, 0.32, 0.20, 0.66, 1.0, 6, golden ? ['#ffffff', '#fffce0'] : ['#fffbe4', '#ffe99a']);
  return paper.geometry();
}

// Raised sculptural origami whirlpool (vortex eye cleanly ABOVE water surface so it NEVER submerges!)
function whirlpool(radius) {
  const pool = new Paper(), foam = new Paper();
  const palette = ['#061329', '#0b2444', '#113a5e', '#1a5376', '#2b7090', '#4f93ae'];
  const rings = palette.length;
  for (let ring = 0; ring < rings; ring++) {
    for (let i = 0; i < 36; i++) {
      const point = (step, band) => {
        const angle = step * TAU / 36;
        const frac = band / rings;
        const dist = radius * frac * (1 - (0.07 + band * 0.005) * Math.sin(angle * 5 + band * 0.68));
        // Cleanly above max water crest (+0.029): center eye at +0.068, rising to sculpted rim at +0.29, tapering back at outer edge +0.048
        const rimProfile = Math.sin(frac * Math.PI * 0.92);
        const y = 0.068 + 0.24 * (rimProfile ** 1.35) * (frac > 0.12 ? 1 : frac / 0.12);
        return [Math.cos(angle) * dist, y, Math.sin(angle) * dist];
      };
      const cInner = palette[ring];
      const cOuter = palette[Math.min(rings - 1, ring + 1)];
      pool.quadV(
        point(i, ring), cInner,
        point(i, ring + 1), cOuter,
        point(i + 1, ring + 1), cOuter,
        point(i + 1, ring), cInner
      );
    }
  }
  // Dramatic concept-A layered breaking origami foam spirals curving up around the dark abyss
  for (let strand = 0; strand < 7; strand++) {
    for (let i = 0; i < 24; i++) {
      const point = (step, edge) => {
        const t = step / 24;
        const angle = strand * TAU / 7 + t * 2.65;
        const taper = Math.sin(t * Math.PI) * (0.58 + 0.42 * Math.sin(step * 2.6) ** 2);
        const dist = radius * (0.30 + t * 0.74 + edge * 0.12 * taper);
        const crestLift = edge > 0 ? 0.18 * taper : 0.03 * taper;
        const baseH = 0.10 + 0.22 * Math.sin(Math.min(1, dist / radius) * Math.PI * 0.9);
        return [Math.cos(angle) * dist, baseH + crestLift, Math.sin(angle) * dist];
      };
      const crestCol = i % 3 === 0 ? '#ffffff' : '#e6f5fa';
      const troughCol = '#69adc5';
      foam.quadV(
        point(i, -0.9), troughCol,
        point(i, 0.35), crestCol,
        point(i + 1, 0.75), crestCol,
        point(i + 1, -0.45), '#9ad0e0'
      );
    }
  }
  return [pool.geometry(), foam.geometry()];
}

// Procedural Canvas Texture 1: Warm Washi Cardstock Albedo + Matching Tactile Bump Map
function washiTextures() {
  const albedo = document.createElement('canvas');
  const bump = document.createElement('canvas');
  albedo.width = albedo.height = bump.width = bump.height = 256;
  const aCtx = albedo.getContext('2d'), bCtx = bump.getContext('2d');
  const rnd = mulberry32(48001);

  // Neutral-warm paper pulp base (high brightness so multiplying with vertex colors keeps hues crisp)
  aCtx.fillStyle = '#f2ede5';
  aCtx.fillRect(0, 0, 256, 256);
  bCtx.fillStyle = '#b4b4b4';
  bCtx.fillRect(0, 0, 256, 256);

  // Soft watercolor pulp mottling clouds
  for (let i = 0; i < 160; i++) {
    const x = rnd() * 256, y = rnd() * 256, r = 10 + rnd() * 26;
    const warm = i % 2 === 0;
    const grad = aCtx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, warm ? 'rgba(255,249,238,0.16)' : 'rgba(182,164,158,0.14)');
    grad.addColorStop(1, 'rgba(240,235,228,0)');
    aCtx.fillStyle = grad;
    aCtx.fillRect(x - r, y - r, r * 2, r * 2);

    const bGrad = bCtx.createRadialGradient(x, y, 0, x, y, r);
    bGrad.addColorStop(0, warm ? 'rgba(235,235,235,0.20)' : 'rgba(110,110,110,0.20)');
    bGrad.addColorStop(1, 'rgba(180,180,180,0)');
    bCtx.fillStyle = bGrad;
    bCtx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Fine directional washi paper fibers & subtle mulberry flecks
  for (let i = 0; i < 1900; i++) {
    const x = rnd() * 256, y = rnd() * 256;
    const dx = (rnd() - 0.5) * 16, dy = (rnd() - 0.5) * 7;
    const light = i % 3 !== 0;
    aCtx.strokeStyle = light ? 'rgba(255,252,246,0.22)' : 'rgba(130,112,118,0.16)';
    aCtx.lineWidth = 0.7 + rnd() * 0.8;
    aCtx.beginPath(); aCtx.moveTo(x, y); aCtx.lineTo(x + dx, y + dy); aCtx.stroke();

    bCtx.strokeStyle = light ? 'rgba(245,245,245,0.28)' : 'rgba(72,72,72,0.26)';
    bCtx.lineWidth = 0.8;
    bCtx.beginPath(); bCtx.moveTo(x, y); bCtx.lineTo(x + dx, y + dy); bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(albedo);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 2;

  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = 2;
  return { map, bumpMap };
}

// Procedural Canvas Texture 2: Handcrafted Carved Cedar/Walnut Plank Grain (Hero Boat Hull)
function woodTextures() {
  const albedo = document.createElement('canvas');
  const bump = document.createElement('canvas');
  albedo.width = albedo.height = bump.width = bump.height = 256;
  const aCtx = albedo.getContext('2d'), bCtx = bump.getContext('2d');
  const rnd = mulberry32(61209);

  aCtx.fillStyle = '#ead9c6';
  aCtx.fillRect(0, 0, 256, 256);
  bCtx.fillStyle = '#bcbcbc';
  bCtx.fillRect(0, 0, 256, 256);

  // Horizontal plank bands + woodgrain rings
  for (let y = 0; y < 256; y += 32) {
    aCtx.fillStyle = (y / 32) % 2 ? 'rgba(255,245,232,0.10)' : 'rgba(138,94,68,0.10)';
    aCtx.fillRect(0, y, 256, 32);
    // Plank bevel seam
    aCtx.fillStyle = 'rgba(72,38,24,0.34)';
    aCtx.fillRect(0, y, 256, 2);
    aCtx.fillStyle = 'rgba(255,236,204,0.22)';
    aCtx.fillRect(0, y + 2, 256, 1.5);
    bCtx.fillStyle = 'rgba(40,40,40,0.65)';
    bCtx.fillRect(0, y, 256, 2);
  }
  for (let i = 0; i < 650; i++) {
    const y = rnd() * 256, amp = 1.2 + rnd() * 2.5, freq = 0.02 + rnd() * 0.04, ph = rnd() * TAU;
    aCtx.strokeStyle = i % 3 ? 'rgba(116,74,48,0.15)' : 'rgba(255,242,220,0.16)';
    aCtx.lineWidth = 0.8 + rnd() * 1.1;
    aCtx.beginPath();
    for (let x = 0; x <= 256; x += 16) {
      const py = y + Math.sin(x * freq + ph) * amp;
      if (x === 0) aCtx.moveTo(x, py); else aCtx.lineTo(x, py);
    }
    aCtx.stroke();
    bCtx.strokeStyle = i % 2 ? 'rgba(85,85,85,0.22)' : 'rgba(225,225,225,0.20)';
    bCtx.lineWidth = 0.9;
    bCtx.beginPath();
    bCtx.moveTo(0, y); bCtx.lineTo(256, y + (rnd() - 0.5) * 4);
    bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(albedo);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 2;

  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = 2;
  return { map, bumpMap };
}

// Procedural Canvas Texture 3: Glowing Jiangnan Shoji Lattice Window (matches concept-A windows!)
function shojiLatticeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const rnd = mulberry32(99103);

  // Warm interior lantern glow gradient across rice paper
  const grad = ctx.createRadialGradient(128, 148, 12, 128, 128, 165);
  grad.addColorStop(0, '#fff7cf');
  grad.addColorStop(0.45, '#ffd46e');
  grad.addColorStop(0.82, '#f59e3c');
  grad.addColorStop(1, '#d87628');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle paper fibers in lit shoji screen
  for (let i = 0; i < 320; i++) {
    const x = rnd() * 256, y = rnd() * 256;
    ctx.strokeStyle = i % 2 ? 'rgba(255,250,230,0.16)' : 'rgba(195,112,42,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rnd() - 0.5) * 18, y + (rnd() - 0.5) * 8); ctx.stroke();
  }

  // Crisp Jiangnan traditional timber latticework (outer frame + decorative upper fret + grid)
  ctx.strokeStyle = '#632624';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 242, 242);

  // Inner double border & central crossbars
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#732e28';
  ctx.strokeRect(24, 24, 208, 208);
  ctx.beginPath();
  // Vertical muntins
  for (const x of [88, 168]) { ctx.moveTo(x, 10); ctx.lineTo(x, 246); }
  // Horizontal muntins
  for (const y of [76, 164]) { ctx.moveTo(10, y); ctx.lineTo(246, y); }
  // Jiangnan corner fretwork accents (回字格)
  for (const [cx, cy] of [[56, 50], [200, 50], [128, 50]]) {
    ctx.rect(cx - 18, cy - 12, 36, 24);
  }
  ctx.stroke();

  // Warm rim highlight on lattice edges catching interior candlelight
  ctx.strokeStyle = 'rgba(255, 204, 112, 0.32)';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, 200, 200);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

function effectTexture(kind) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d'), random = mulberry32(4321);
  if (kind === 'moon') {
    const grad = ctx.createRadialGradient(56, 54, 6, 64, 64, 61);
    grad.addColorStop(0, '#fff7d4');
    grad.addColorStop(0.55, '#ffd88a');
    grad.addColorStop(0.90, '#f4a86e');
    grad.addColorStop(1, 'rgba(244,168,110,0)');
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(64, 64, 61, 0, TAU); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(64, 64, 58, 0, TAU); ctx.clip();
    for (let i = 0; i < 150; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(218,128,82,0.12)' : 'rgba(255,248,214,0.14)';
      ctx.beginPath(); ctx.ellipse(random() * 128, random() * 128, 4 + random() * 22, 2 + random() * 5, -0.2, 0, TAU); ctx.fill();
    }
    ctx.restore();
  } else if (kind === 'reflection') {
    // Smooth, organically feathered horizontal golden water-shimmer ripples (zero harsh barcode edges)
    for (let i = 0; i < 58; i++) {
      const t = i / 58;
      const y = 8 + t * 112;
      const env = Math.sin(t * Math.PI) * (1 - t * 0.52);
      const halfW = (10 + random() * 34) * env;
      const cx = 64 + (random() - 0.5) * 14 * env;
      const h = 1.6 + random() * 3.0;
      const g = ctx.createLinearGradient(cx - halfW, y, cx + halfW, y);
      const a = (0.28 + random() * 0.44) * env;
      const green = Math.floor(170 + (1 - t) * 65);
      const blue = Math.floor(62 + (1 - t) * 72);
      g.addColorStop(0, `rgba(255,${green},${blue},0)`);
      g.addColorStop(0.28, `rgba(255,${green},${blue},${a})`);
      g.addColorStop(0.5, `rgba(255,${Math.min(248, green + 25)},${Math.min(180, blue + 35)},${Math.min(0.92, a * 1.25)})`);
      g.addColorStop(0.72, `rgba(255,${green},${blue},${a})`);
      g.addColorStop(1, `rgba(255,${green},${blue},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(cx - halfW, y, halfW * 2, h);
    }
  } else if (kind === 'ring') {
    const grad = ctx.createRadialGradient(64, 64, 36, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255,235,175,0)');
    grad.addColorStop(0.55, 'rgba(255,224,148,0.82)');
    grad.addColorStop(0.78, 'rgba(176,232,238,0.40)');
    grad.addColorStop(1, 'rgba(255,220,140,0)');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 128, 128);
  } else {
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    const mist = kind === 'mist';
    gradient.addColorStop(0, mist ? 'rgba(218,188,220,0.46)' : 'rgba(255,216,128,0.78)');
    gradient.addColorStop(0.30, mist ? 'rgba(196,166,210,0.24)' : 'rgba(255,164,58,0.28)');
    gradient.addColorStop(0.68, mist ? 'rgba(158,132,188,0.08)' : 'rgba(238,110,32,0.08)');
    gradient.addColorStop(1, mist ? 'rgba(158,132,188,0)' : 'rgba(238,110,32,0)');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, 128, 128);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function buildBanks(root, route, paperMaterial, shojiMaterial, lampMaterial) {
  const random = mulberry32(97007);
  const lampHalos = [];
  const hangingLamps = [];
  const mistSlots = [];
  const strips = [];

  for (let strip = -24; strip < 584; strip += 48) {
    const paper = new Paper(), winLit = new Paper(), lampLit = new Paper();
    for (const side of [-1, 1]) {
      const bank = z => getRiverCenter(route, z) + side * getRiverHalfWidth(route, z);
      const step = (z, layer) => {
        // Sculpted stone seawall edge -> waterfront terrace -> rising hillside
        const widths = [-0.25, 0.25, 1.35, 4.4, 10.0, 20.5, 38, 86];
        const heights = [-0.45, 0.72, 1.24, 1.46, 3.05, 5.8, 8.8, 11.4];
        return [
          bank(z) + side * (widths[layer] + Math.sin(z * 0.43 + layer) * layer * 0.20),
          heights[layer] + Math.sin(z * 0.22 + layer) * layer * 0.13,
          z
        ];
      };
      const palette = ['#3d445c', '#53546c', '#5e5b73', '#495268', '#394c62', '#31435a', '#2c3d54', '#33405c'];
      for (let z = strip; z < strip + 48; z += 4) {
        for (let layer = 0; layer < 7; layer++) {
          const p1 = step(z, layer), p2 = step(z + 4, layer), p3 = step(z + 4, layer + 1), p4 = step(z, layer + 1);
          const color = palette[layer + (layer < 2 ? 0 : Math.floor(random() * 2))];
          if (side > 0) paper.quad(p1, p2, p3, p4, color, palette[layer]);
          else paper.quad(p1, p4, p3, p2, color, palette[layer]);
        }
      }

      // First-10-seconds frustum-verified Concept-A Hero Foreground Composition (z = 16..46)
      if (strip === -24) {
        if (side === -1) {
          const bNear = bank(20), bMid = bank(30);
          // Sweeping sculpted overhanging sakura boughs curving into upper-left corner of Frame 1!
          sakuraTree(paper, bNear - 0.8, 1.05, 18.5, 3.35, random, PETAL, -1);
          sakuraTree(paper, bNear - 1.8, 0.95, 8.5, 2.55, random, PETAL, -1);
          // Hero left waterfront pavilion + timber stilt pier INSIDE the 16:9 opening frame (z = 26..36)
          pavilion(paper, winLit, bMid - 2.6, 1.24, 31.5, 1.16, 1, -1, { rotY: 0.05 });
          waterfrontVeranda(paper, lampLit, bMid + 0.15, 30.2, -1, 12.2, 3.6);
          hangingLamps.push({ x: bMid - 0.55, y: 4.05, z: 26.8, scale: 0.86, phase: 0.4 });
          hangingLamps.push({ x: bMid - 0.55, y: 4.05, z: 34.4, scale: 0.78, phase: 1.7 });
          lampHalos.push({ x: bMid - 0.55, y: 3.15, z: 26.8, size: 2.8, reflection: true });
          lampHalos.push({ x: bMid - 0.55, y: 3.15, z: 34.4, size: 2.5, reflection: true });
          lampHalos.push({ x: bMid + 1.65, y: 2.28, z: 24.8, size: 2.4, reflection: true });
          lampHalos.push({ x: bMid + 1.65, y: 2.28, z: 35.6, size: 2.4, reflection: true });
          // Elevated second-row hillside pavilion climbing up behind left waterfront
          pavilion(paper, winLit, bMid - 9.4, 3.7, 36.5, 1.12, 2, -1, { plaster: true, rotY: -0.06 });
          // Foreground left shoreline boulder, lush teal leaves, reeds & blooming pink lotus
          prism(paper, bNear + 0.25, -0.32, 21.2, 1.75, 0.85, 1.48, 1.32, 6, ROCK, 0.6, -0.2);
          reedCluster(paper, bNear + 0.45, 17.5, 7, random);
          for (const [lx, lz, ls, bloom] of [[bNear + 1.35, 22.8, 0.84, true], [bNear + 2.1, 24.8, 0.60, false], [bNear + 1.5, 19.6, 0.65, false]]) {
            prism(paper, lx, 0.032, lz, ls, ls * 0.94, 0.03, 1.25, 7, BUSH, lz);
            if (bloom) prism(paper, lx, 0.062, lz, ls * 0.24, ls * 0.54, ls * 0.48, 1.1, 6, PETAL, lz);
          }
        } else {
          const bNear = bank(20), bMid = bank(30);
          // Hero right waterfront staggered two-story pavilion + stepped white-plaster merchant house
          pavilion(paper, winLit, bMid + 2.6, 1.24, 28.5, 1.08, 2, 1, { plaster: true, rotY: -0.05 });
          gableHouse(paper, winLit, bMid + 3.2, 1.24, 40.0, 1.02, 1, 0.04);
          waterfrontVeranda(paper, lampLit, bMid - 0.15, 29.0, 1, 10.8, 3.4);
          hangingLamps.push({ x: bMid + 0.72, y: 3.92, z: 25.4, scale: 0.78, phase: 2.3 });
          hangingLamps.push({ x: bMid + 0.72, y: 3.92, z: 32.8, scale: 0.74, phase: 3.1 });
          lampHalos.push({ x: bMid + 0.72, y: 3.05, z: 25.4, size: 2.6, reflection: true });
          lampHalos.push({ x: bMid + 0.72, y: 3.05, z: 32.8, size: 2.4, reflection: true });
          lampHalos.push({ x: bMid - 1.55, y: 2.28, z: 24.0, size: 2.3, reflection: true });
          // Three-tier hillside pagoda behind right waterfront (concept-A right skyline)
          pavilion(paper, winLit, bMid + 10.0, 4.1, 36.5, 1.04, 3, 1, { rotY: 0.06 });
          sakuraTree(paper, bNear + 1.6, 0.95, 18.0, 2.25, random, PETAL, 1);
          prism(paper, bNear - 0.15, -0.28, 20.5, 1.55, 0.72, 1.24, 1.25, 6, ROCK, 1.1, 0.2);
          prism(paper, bNear + 0.9, 0.44, 22.5, 1.28, 0.54, 1.08, 1.35, 6, BUSH, 0.4, 0.15);
          reedCluster(paper, bMid - 0.55, 34.5, 6, random);
        }
      }

      // Continuous organic river town (6 staggered slots per 48-unit strip)
      const slots = 6;
      for (let index = 0; index < slots; index++) {
        const z = strip + 3 + index * (48 / slots) + (random() - 0.5) * 2.4;
        if (strip === -24 && z > 14 && z < 43) continue;
        const x = bank(z);
        const nearArch = [...bridges, dockZ].some(arch => Math.abs(arch - z) < 8.5);
        const roll = random();
        const yaw = (random() - 0.5) * 0.14;

        if (!nearArch && (index % 2 === 0 || roll > 0.34)) {
          const size = 0.80 + random() * 0.44;
          const lot = x + side * (2.9 + random() * 1.8);
          const style = (index + Math.abs(Math.floor(strip / 48))) % 3;
          if (style === 0) {
            pavilion(paper, winLit, lot, 1.24, z, size, roll > 0.44 ? 2 : 1, side, { plaster: roll > 0.5, rotY: yaw });
          } else if (style === 1) {
            gableHouse(paper, winLit, lot, 1.22, z, size * 0.96, side, yaw);
          } else {
            pavilion(paper, winLit, lot, 1.24, z, size * 0.94, 2, side, { plaster: false, rotY: yaw });
          }

          if (index % 2 === 0) {
            const pierX = x + side * (0.20 + random() * 0.55);
            waterfrontVeranda(paper, lampLit, pierX, z - 0.4, side, 6.4 + random() * 2.2, 3.0);
            const postX = pierX - side * 1.35;
            lampHalos.push({ x: postX, y: 2.18, z: z - 3.2, size: 2.2, reflection: true });
            const hangX = lot - side * size * 2.10;
            const hangY = 1.24 + size * 2.50;
            hangingLamps.push({ x: hangX, y: hangY, z: z - 0.6, scale: 0.64, phase: z * 0.17 + side });
            lampHalos.push({ x: hangX, y: hangY - 0.68, z: z - 0.6, size: 2.3, reflection: true });
          }

          // Second & third hillside terrace roofs
          if (index === 1 || index === 4) {
            const highLot = lot + side * (7.0 + random() * 3.2);
            const tiers = index === 4 && roll > 0.4 ? 3 : 2;
            pavilion(paper, winLit, highLot, 3.4 + random() * 1.6, z + 3.5, 0.86 + random() * 0.28, tiers, side, { plaster: index === 1, rotY: -yaw });
          }
        } else {
          const isSakura = strip < 220 || index % 2 === 1 || roll > 0.44;
          const overhang = isSakura && index === 3 ? side : 0;
          sakuraTree(
            paper,
            x + side * (1.2 + random() * 3.0),
            0.84,
            z,
            isSakura ? 1.45 + random() * 0.95 : 0.95 + random() * 0.68,
            random,
            isSakura ? PETAL : BUSH,
            overhang
          );
          if (index === 5) {
            pavilion(paper, winLit, x + side * 11.2, 4.2, z + 2, 0.84, 2, side, { plaster: true, rotY: yaw });
          }
        }

        // Shoreline rocks, bushes, reeds & lotus pads
        const stoneX = x + side * 0.20;
        prism(paper, stoneX, -0.30, z + 2.6, 0.95 + random() * 0.65, 0.48, 0.56 + random() * 0.66, 1.32, 6, ROCK, random() * TAU, side * 0.20);
        if (index % 2 === 0) {
          prism(paper, stoneX + side * 1.25, 0.46, z + 3.2, 0.72 + random() * 0.34, 0.30, 0.64, 1.5, 5, BUSH, random() * TAU, 0.16);
        } else {
          reedCluster(paper, x - side * 0.18, z + 1.8, 4 + Math.floor(random() * 3), random);
        }
        for (let lily = 0; lily < (index % 2 ? 2 : 1); lily++) {
          const lilyX = x - side * (0.42 + random() * 0.95);
          const lilyZ = z - 3.0 + lily * 1.05;
          const size = 0.28 + random() * 0.44;
          prism(paper, lilyX, 0.032, lilyZ, size, size * 0.95, 0.025, 1.30, 6, BUSH, random() * TAU);
          if (lily === 1) prism(paper, lilyX, 0.058, lilyZ, size * 0.20, size * 0.48, size * 0.42, 1.15, 5, PETAL, random() * TAU);
        }
      }

      // Subtle bank-cove mist far enough downriver to never intersect foreground piers
      if (strip >= 72 && strip <= 504 && (strip / 48) % 2 === 0) {
        mistSlots.push({
          x: bank(strip + 24) - side * 3.0,
          y: 0.70,
          z: strip + 24,
          sx: 13.0,
          sy: 2.1,
          phase: strip * 0.07 + side * 2.1
        });
      }
    }
    const pMesh = new THREE.Mesh(paper.geometry(), paperMaterial);
    const wMesh = new THREE.Mesh(winLit.geometry(), shojiMaterial);
    const lMesh = new THREE.Mesh(lampLit.geometry(), lampMaterial);
    root.add(pMesh, wMesh, lMesh);
    strips.push({ z: strip, paper: pMesh, win: wMesh, lamp: lMesh });
  }
  return { lampHalos, hangingLamps, mistSlots, strips };
}

function mountainRidge(seed, distance, height, color, dark, baseTint) {
  const paper = new Paper(), random = mulberry32(seed);
  const points = [];
  for (let i = 0; i <= 40; i++) {
    const x = -280 + i * 14;
    const crown = 0.18 + Math.min(1, Math.abs(x + 6) / 150) * 0.80;
    const y = height * crown * (0.46 + random() * 0.54) + Math.sin(i * 0.85 + seed) * height * 0.11;
    points.push([x, y - 13, distance + random() * 10]);
  }
  for (let i = 0; i < points.length - 1; i++) {
    const first = points[i], second = points[i + 1];
    const mid = [first[0] * 0.52 + second[0] * 0.48, Math.min(first[1], second[1]) - height * 0.18, distance - 5];
    paper.faceV(first, color, second, color, mid, dark);
    paper.quadV(first, color, mid, dark, [second[0], -26, distance - 4], baseTint, [first[0], -26, distance - 2], baseTint);
    paper.faceV(mid, dark, second, color, [second[0], -26, distance - 4], baseTint);
  }
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false });
  return new THREE.Mesh(paper.geometry(), material);
}

// Sculpted Origami Water Shader: bold dark-teal facets, integrated warm amber bank window reflections,
// smooth continuous paper fiber grain, moon shimmer path, and strict crest cap (<= +0.029) to eliminate Z-fighting!
function createWater(root) {
  const rows = 76, columns = 14, step = 3.95;
  const position = new Float32Array(rows * columns * 18);
  const colors = new Float32Array(position.length);
  const metaAttr = new Float32Array(rows * columns * 12); // x: channelDepth (0=bank..1=center), y: shoreFoam
  const nodes = new Float32Array((rows + 1) * (columns + 1) * 3);
  const noise = new Float32Array(nodes.length);
  const random = mulberry32(8382);
  for (let i = 0; i < noise.length; i++) noise[i] = random();

  // Coherent deep twilight teal-jade origami palette (no noisy random checkerboarding)
  const inks = ['#0b3345', '#0e3c4f', '#12465a', '#165064', '#0d384b', '#144c60'].map(ink);
  const pigments = Uint8Array.from({ length: (rows + 1) * columns * 2 }, (_, idx) => (idx + Math.floor(random() * 2)) % inks.length);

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
    vertexColors: true,
    side: THREE.DoubleSide,
    vertexShader: `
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

      // Smooth continuous value noise for washi paper water texture (zero blocky floor squares!)
      float hash2(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x),
          mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        // Pure crisp flat origami facet normal (concept-A folded paper waves)
        vec3 N = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
        if (N.y < 0.0) N = -N;
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(vec3(-0.42, 0.56, 0.71));

        // Subtle facet slope contrast to accentuate folded paper ridges
        float ndl = max(dot(N, L), 0.0);
        float slopePop = clamp((1.0 - N.y) * 5.2, 0.0, 1.0);
        vec3 baseCol = mix(vColor * 1.15, vColor * 0.72, vMeta.x);
        vec3 col = baseCol * (0.62 + 0.64 * ndl) + vec3(0.04, 0.14, 0.17) * slopePop * ndl;

        // Soft twilight amethyst-rose Fresnel reflection toward the horizon
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);
        vec3 skyTint = mix(vec3(0.24, 0.25, 0.44), vec3(0.76, 0.48, 0.56), smoothstep(18.0, 118.0, vFogDepth));
        col = mix(col, skyTint, clamp(fresnel * 0.52, 0.0, 0.48));

        // Integrated warm amber-orange shoreline window & pier reflections on water facets (concept-A!)
        float bankProximity = smoothstep(0.62, 0.0, vMeta.x);
        float winCadence = 0.52 + 0.48 * sin(vWorldPos.z * 0.62 + sin(vWorldPos.z * 0.23) * 1.4);
        float waveBands = smoothstep(0.18, 0.92, 0.5 + 0.5 * sin(vWorldPos.z * 3.1 - uTime * 2.4 + N.x * 7.5 + vWorldPos.x * 0.45));
        float bankReflect = bankProximity * bankProximity * winCadence * (0.36 + 0.64 * waveBands);
        vec3 warmBank = mix(vec3(0.95, 0.44, 0.12), vec3(1.0, 0.78, 0.34), waveBands * (0.5 + 0.5 * ndl));
        col += warmBank * bankReflect * 0.62;

        // Crisp moonlight facet specular glints
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 32.0);
        col += vec3(1.0, 0.86, 0.66) * spec * 0.36;

        // Shimmering moon reflection ribbon
        float relZ = max(0.0, vWorldPos.z - cameraPosition.z);
        float targetX = cameraPosition.x + (uMoonX / 145.0) * relZ * 0.48;
        float distPath = abs(vWorldPos.x - targetX);
        float pathMask = exp(-distPath * distPath / (16.0 + relZ * 0.22)) * smoothstep(10.0, 50.0, relZ);
        float moonBars = smoothstep(0.26, 0.90, 0.5 + 0.5 * sin(vWorldPos.z * 3.5 - uTime * 2.4 + N.z * 6.0));
        col += vec3(1.0, 0.80, 0.54) * pathMask * moonBars * (0.24 + 0.28 * ndl);

        // Warm golden sampan lantern bounce on surrounding facets
        vec2 dBoat = vWorldPos.xz - uBoatPos.xz;
        float boatDistSq = dot(dBoat, dBoat);
        float boatWarm = exp(-boatDistSq * 0.036) * uBoatGlow;
        float boatRipple = 0.76 + 0.24 * sin(sqrt(boatDistSq) * 3.0 - uTime * 4.2);
        col += vec3(1.0, 0.66, 0.24) * boatWarm * boatRipple * 0.48;

        // Subtle shoreline paper foam edge
        float foamWave = 0.58 + 0.42 * sin(vWorldPos.z * 1.7 - uTime * 2.0 + vWorldPos.x);
        col = mix(col, vec3(0.54, 0.78, 0.84), vMeta.y * foamWave * 0.30);

        // Smooth continuous washi paper grain on water
        float paper = vnoise(vWorldPos.xz * 2.8) * 0.65 + vnoise(vWorldPos.xz * 9.5) * 0.35;
        col *= 0.93 + paper * 0.13;

        // Exponential twilight fog matching scene.fog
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
    const u = c / columns;
    const edgeDist = Math.min(u, 1 - u) * 2;
    colMeta[c * 2] = Math.min(1, edgeDist * 1.12);
    colMeta[c * 2 + 1] = edgeDist < 0.13 ? (1 - edgeDist / 0.13) : 0;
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
        for (let tri = 0; tri < columns * 2; tri++) {
          const color = inks[pigments[frozenRow * columns * 2 + tri]];
          const cOffset = (row * columns * 2 + tri) * 9;
          for (let v = 0; v < 9; v += 3) {
            colors[cOffset + v] = color.r; colors[cOffset + v + 1] = color.g; colors[cOffset + v + 2] = color.b;
          }
        }
      }
      geometry.attributes.color.needsUpdate = true;
      lastStart = start; lastRoute = route;
    }
    for (let row = 0; row <= rows; row++) {
      const baseZ = (start + row) * step;
      const rowIndex = ((start + row) % (rows + 1) + rows + 1) % (rows + 1);
      for (let col = 0; col <= columns; col++) {
        const index = (row * (columns + 1) + col) * 3;
        const seed = (rowIndex * (columns + 1) + col) * 3;
        const edge = col === 0 || col === columns;
        const px = centers[row] + widths[row] * ((col + (edge ? 0 : (noise[seed] - 0.5) * 0.62)) * 2 / columns - 1);
        const pz = baseZ + (edge ? 0 : (noise[seed + 1] - 0.5) * step * 0.56);
        nodes[index] = px;
        // Max crest = -0.045 + 0.048 + 0.026 = +0.029 (cleanly below reflections/wake/whirlpools!)
        nodes[index + 1] = -0.045
          + Math.sin(px * 0.44 + pz * 0.30 - time * 1.35) * 0.048
          + Math.cos(pz * 0.24 - px * 0.17 - time * 0.90) * 0.026;
        nodes[index + 2] = pz;
      }
    }
    offset = 0; metaOffset = 0;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const first = (row * (columns + 1) + col) * 3, second = first + 3, third = first + (columns + 1) * 3, fourth = third + 3;
        write(first, col); write(third, col); write(second, col + 1);
        write(second, col + 1); write(third, col); write(fourth, col + 1);
      }
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.aMeta.needsUpdate = true;
  };
}

function currentRibbon(item) {
  const paper = new Paper();
  for (let lane = -1; lane <= 1; lane++) {
    for (let i = 0; i < 22; i++) {
      const t = i / 22;
      const shift = lane * 0.28 + Math.sin(t * 4.5 + lane) * 0.10;
      const x = (shift + t * Math.sign(item.pushX) * 0.12) * item.width;
      const z = (t - 0.5) * item.length;
      const width = (0.09 + 0.08 * Math.sin(t * Math.PI)) * item.width;
      const y = 0.056 + (i % 3) * 0.008;
      paper.quadV(
        [x - width, y, z - 0.85], '#52b5b2',
        [x + width * 0.3, y, z - 0.48], '#b8ece8',
        [x + width, y, z + 1.35], '#d6f7f4',
        [x - width * 0.35, y, z + 0.45], '#6bc4be'
      );
    }
  }
  return paper.geometry();
}

// Concept-A sculpted curved paper-cut V-wake wings + crisp stern froth + bow prow collar
function createWake() {
  const paper = new Paper();
  for (const side of [-1, 1]) {
    for (let row = 0; row < 14; row++) {
      const t = row / 13;
      const x = side * (1.28 + t * 3.15 + t * t * 1.10);
      const z = 0.65 - row * 0.92;
      const w = 0.52 + t * 0.64;
      const crestH = 0.16 - t * 0.055;
      const innerC = row % 2 ? '#e9f4f2' : '#f7faf6';
      const outerC = row % 2 ? '#8bc2d2' : '#6ba5ba';
      const midC = '#c2e4ec';
      paper.quadV(
        [x - side * w * 0.52, 0.088, z - 0.55], outerC,
        [x - side * w * 0.24, 0.092, z + 0.95], midC,
        [x + side * w * 0.88, crestH, z + 0.22], innerC,
        [x + side * w * 0.44, 0.090, z - 0.96], outerC
      );
      if (row < 8) {
        const ix = side * (0.42 + row * 0.20);
        paper.quadV(
          [ix - side * 0.20, 0.086, z - 1.15], '#70aec2',
          [ix - side * 0.12, 0.092, z - 0.18], '#e2f3f5',
          [ix + side * 0.28, 0.115, z - 0.56], '#f4f9f7',
          [ix + side * 0.16, 0.086, z - 1.35], '#7eb8ca'
        );
      }
    }
    // Bow cutting collar right at the prow
    paper.quadV(
      [side * 0.08, 0.105, 3.36], '#f5f9f6',
      [side * 0.82, 0.115, 2.48], '#d8eef2',
      [side * 1.32, 0.095, 1.52], '#8cc4d4',
      [side * 0.64, 0.090, 1.88], '#b7dfe8'
    );
  }
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.88, depthWrite: false, side: THREE.DoubleSide
  });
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
  renderer.toneMappingExposure = 1.06;

  const scene = new THREE.Scene(), world = new THREE.Group(), landscape = new THREE.Group();
  scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);
  world.scale.set(-1, 1, DEPTH);
  scene.add(world, landscape);

  const camera = new THREE.PerspectiveCamera(44, 1, 0.12, 420);

  // Tactile procedural canvas materials (0 external requests)
  const washi = washiTextures();
  const woodTex = woodTextures();
  const shojiTex = shojiLatticeTexture();

  const paperMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true, map: washi.map, bumpMap: washi.bumpMap, bumpScale: 0.055,
    roughness: 0.90, metalness: 0.02, side: THREE.DoubleSide
  });
  const heroWoodMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true, map: woodTex.map, bumpMap: woodTex.bumpMap, bumpScale: 0.048,
    roughness: 0.78, metalness: 0.04, side: THREE.DoubleSide, transparent: true, forceSinglePass: true
  });
  const heroPaperMaterial = paperMaterial.clone();
  heroPaperMaterial.transparent = true;
  heroPaperMaterial.forceSinglePass = true;

  const lightMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const heroLit = new THREE.MeshBasicMaterial({ vertexColors: true, map: washi.map, side: THREE.DoubleSide, transparent: true, forceSinglePass: true });

  // Warm flickering candlelight uniforms shared by Shoji windows, lantern cores & floating lotuses
  const windowUniforms = {
    uTime: { value: 0 },
    uFogColor: { value: new THREE.Color(FOG_COLOR) },
    uFogDensity: { value: FOG_DENSITY }
  };

  // Textured Jiangnan shoji lattice window shader (zero z-fighting, authentic fretwork)
  const shojiMaterial = new THREE.ShaderMaterial({
    uniforms: { ...windowUniforms, uMap: { value: shojiTex } },
    vertexColors: true,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec3 vColor;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vFogDepth;
      void main() {
        vColor = color;
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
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
      varying vec3 vColor;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vFogDepth;
      void main() {
        vec3 tex = texture2D(uMap, vUv).rgb;
        float flicker = 0.94
          + 0.045 * sin(uTime * 2.4 + vWorldPos.x * 0.9 + vWorldPos.z * 0.65)
          + 0.025 * sin(uTime * 5.8 + vWorldPos.z * 1.7);
        vec3 col = tex * vColor * (1.22 * flicker);
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        col = mix(col, uFogColor, clamp(fogFactor * 0.72, 0.0, 0.82));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });

  // Glowing lantern & floating lotus shader (supports instancing, washi texture, warm breathing glow)
  const lanternGlowMaterial = new THREE.ShaderMaterial({
    uniforms: { ...windowUniforms, uMap: { value: washi.map } },
    vertexColors: true,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec3 vColor;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vFogDepth;
      void main() {
        vColor = color;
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
      varying vec3 vColor;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vFogDepth;
      void main() {
        vec3 grain = texture2D(uMap, vUv * 1.8).rgb;
        float flicker = 0.95
          + 0.04 * sin(uTime * 2.8 + vWorldPos.x * 1.1 + vWorldPos.z * 0.7)
          + 0.02 * sin(uTime * 6.1 + vWorldPos.z * 1.9);
        vec3 col = vColor * mix(vec3(1.0), grain * 1.08, 0.55) * (1.18 * flicker);
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        col = mix(col, uFogColor, clamp(fogFactor * 0.70, 0.0, 0.80));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });

  // Whirlpool material with polygonOffset + washi paper texture so vortex eye & foam stay razor-crisp
  const whirlpoolMat = new THREE.MeshBasicMaterial({
    vertexColors: true, map: washi.map, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
  });

  // Strictly <= 3 Three.js lights: Deep Twilight Hemisphere + Warm Moon Key/Rim + Hero Boat PointLight
  scene.add(new THREE.HemisphereLight(0x9a88d4, 0x17263a, 0.64));
  const key = new THREE.DirectionalLight(0xffcb96, 1.52);
  key.position.set(-34, 24, 30);
  scene.add(key);
  const boatLight = new THREE.PointLight(0xffa63e, 18, 18, 1.45);
  scene.add(boatLight);

  // Painterly twilight sky dome (amethyst -> orchid-rose -> warm peach horizon)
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
        vec3 zenith  = vec3(0.14, 0.10, 0.32);
        vec3 upper   = vec3(0.38, 0.21, 0.49);
        vec3 mid     = vec3(0.72, 0.37, 0.54);
        vec3 horizon = vec3(0.95, 0.62, 0.48);
        vec3 col = mix(horizon, mid, smoothstep(-0.04, 0.11, ray.y));
        col = mix(col, upper, smoothstep(0.09, 0.28, ray.y));
        col = mix(col, zenith, smoothstep(0.24, 0.56, ray.y));

        // Soft layered watercolor twilight clouds
        vec2 cUv = ray.xz / (max(0.16, ray.y + 0.20));
        float cloud = sin(cUv.x * 1.15 + uTime * 0.018) * cos(cUv.y * 0.95 - uTime * 0.012)
          + 0.45 * sin(cUv.x * 2.4 - cUv.y * 1.7 + uTime * 0.028);
        float cloudMask = smoothstep(0.18, 1.15, cloud) * smoothstep(-0.01, 0.10, ray.y) * smoothstep(0.46, 0.14, ray.y);
        float moonProx = pow(max(dot(ray, uMoonDir), 0.0), 4.5);
        vec3 cloudTint = mix(vec3(0.62, 0.38, 0.58), vec3(1.0, 0.80, 0.60), moonProx * 0.82 + smoothstep(0.24, 0.02, ray.y) * 0.42);
        col = mix(col, cloudTint, cloudMask * 0.32);

        // Warm atmospheric moon aura
        col += vec3(1.0, 0.75, 0.48) * pow(max(dot(ray, uMoonDir), 0.0), 16.0) * 0.42;

        // Delicate twinkling zenith twilight stars
        vec2 starCell = floor(ray.xz * 78.0);
        float starRnd = fract(sin(dot(starCell, vec2(127.1, 311.7))) * 43758.5453);
        if (starRnd > 0.988 && ray.y > 0.24) {
          vec2 starPos = fract(ray.xz * 78.0) - 0.5;
          float twinkle = 0.68 + 0.32 * sin(uTime * 2.2 + starRnd * 80.0);
          col += vec3(1.0, 0.95, 0.86) * smoothstep(0.22, 0.02, length(starPos)) * smoothstep(0.24, 0.44, ray.y) * twinkle * 0.58;
        }

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  }));
  sky.renderOrder = -10;
  scene.add(sky);

  const haloTexture = effectTexture('halo'), mistTexture = effectTexture('mist'), reflectionTexture = effectTexture('reflection'), ringTexture = effectTexture('ring');
  const shineMaterial = new THREE.SpriteMaterial({ map: haloTexture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.64, fog: false });
  const moon = sprite(new THREE.SpriteMaterial({ map: effectTexture('moon'), fog: false, depthWrite: false }), 18.5);
  const moonHalo = sprite(shineMaterial, 40);
  landscape.add(moonHalo, moon);

  // 4 layered misty twilight mountain ridges
  for (const [seed, dist, height, color, dark, base] of [
    [37, 305, 108, '#936a9a', '#825b90', '#aa7ea0'],
    [51, 266, 94,  '#765789', '#674b7d', '#8a6894'],
    [73, 226, 80,  '#564677', '#483c6b', '#665483'],
    [96, 186, 72,  '#383960', '#2d3053', '#46436a']
  ]) landscape.add(mountainRidge(seed, dist, height, color, dark, base));

  // Crisp distant hilltop pagoda silhouettes with warm glowing windows (concept-A upper-center & upper-right)
  const ridgePaper = new Paper(), ridgeLight = new Paper();
  const distantSilhouetteMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false });
  const distantGlowMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false });
  for (const [x, y, z, size, tiers, side] of [
    [20,  22, 212, 3.8, 3, -1],
    [-58, 18, 184, 3.6, 3, 1],
    [78,  15, 176, 4.1, 3, -1],
    [-26, 11, 224, 2.5, 2, 1],
    [54,  10, 232, 2.6, 2, -1]
  ]) {
    prism(ridgePaper, x, -8, z, 15, 8.5, y + 9, 0.6, 7, ['#3d3b61', '#4a456d', '#323356'], 0.7);
    pavilion(ridgePaper, ridgeLight, x, y, z, size, tiers, side);
  }
  const rCols = ridgePaper.colors;
  for (let i = 0; i < rCols.length; i += 3) {
    rCols[i] = rCols[i] * 0.36 + 0.16;
    rCols[i + 1] = rCols[i + 1] * 0.35 + 0.15;
    rCols[i + 2] = rCols[i + 2] * 0.52 + 0.26;
  }
  const rLightCols = ridgeLight.colors;
  for (let i = 0; i < rLightCols.length; i += 3) {
    rLightCols[i] = 1.0; rLightCols[i + 1] = 0.80; rLightCols[i + 2] = 0.42;
  }
  landscape.add(new THREE.Mesh(ridgePaper.geometry(), distantSilhouetteMat), new THREE.Mesh(ridgeLight.geometry(), distantGlowMat));

  // Soft horizon twilight mist band
  const horizonMist = new THREE.Mesh(
    new THREE.PlaneGeometry(340, 28),
    new THREE.MeshBasicMaterial({ map: mistTexture, transparent: true, opacity: 0.34, depthWrite: false, fog: false, side: THREE.DoubleSide })
  );
  horizonMist.position.set(0, 5.5, 172);
  landscape.add(horizonMist);

  const water = createWater(world);

  // Hero sampan: carved woodgrain hull + washi paper canopy/figure + backlit inner canopy + large swinging lanterns
  const heroWood = new Paper(), heroPaper = new Paper(), heroLight = new Paper();
  const hero = new THREE.Group();
  sampan(heroWood, heroPaper, heroLight);
  hero.add(
    new THREE.Mesh(heroWood.geometry(), heroWoodMaterial),
    new THREE.Mesh(heroPaper.geometry(), heroPaperMaterial),
    new THREE.Mesh(heroLight.geometry(), heroLit)
  );

  const [hangCapGeo, hangCoreGeo] = hangingLanternGeometries();
  const boatLanterns = [-1, 1].map(side => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 1.72, 2.10, -1.84);
    const cap = new THREE.Mesh(hangCapGeo, heroPaperMaterial);
    const core = new THREE.Mesh(hangCoreGeo, heroLit);
    cap.scale.setScalar(0.82);
    core.scale.setScalar(0.82);
    pivot.add(cap, core);
    hero.add(pivot);
    return pivot;
  });
  const ribbons = new THREE.Mesh(sampanRibbonGeometry(), heroPaperMaterial);
  ribbons.position.set(0, 1.66, -1.08);
  hero.add(ribbons);

  const wake = createWake();
  world.add(wake, hero);

  // Rotating harbor lighthouse volumetric beam
  const beaconPaper = new Paper();
  for (let i = 0; i < 6; i++) {
    const angle = i * TAU / 6, next = (i + 1) * TAU / 6;
    beaconPaper.quad([0, 0, 0], [38, Math.cos(angle) * 2.9, Math.sin(angle) * 4.2], [38, Math.cos(next) * 2.9, Math.sin(next) * 4.2], [0.08, 0, 0], '#ffc878');
  }
  const beam = new THREE.Mesh(beaconPaper.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.085, depthWrite: false, blending: THREE.AdditiveBlending }));
  beam.position.set(19.8, 13.1, dockZ + 1);
  world.add(beam);

  const stamp = new THREE.Object3D();
  const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  const swayQuat = new THREE.Quaternion(), swayEuler = new THREE.Euler();

  // Soft-feathered golden ripple reflection shader (NormalBlending prevents harsh additive whiteout)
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
        float trail = 1.0 - vUv.y;
        float wave = sin(vUv.y * 24.0 - uTime * 3.4 + vWorldPos.x * 0.55) * 0.056 * (0.30 + trail * 0.85)
          + sin(vUv.y * 46.0 + uTime * 2.1 + vWorldPos.z * 0.42) * 0.022;
        vec2 uv = vec2(clamp(vUv.x + wave, 0.02, 0.98), vUv.y);
        vec4 tex = texture2D(uMap, uv);
        float edgeFade = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x) * smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.90, vUv.y);
        float shimmer = 0.84 + 0.20 * sin(uTime * 3.9 + vWorldPos.z * 0.82 + vUv.y * 14.0);
        float fogFade = exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        float alpha = tex.a * edgeFade * 0.82 * shimmer * fogFade;
        if (alpha < 0.015) discard;
        vec3 warm = mix(vec3(1.0, 0.56, 0.16), vec3(1.0, 0.94, 0.64), vUv.y * 0.72);
        gl_FragColor = vec4(warm * 1.15, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });

  // Toned-down crisp halos (0.46 vs 0.78) so lantern origami silhouettes shine clearly
  const haloMaterial = new THREE.MeshBasicMaterial({ map: haloTexture, transparent: true, opacity: 0.46, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  haloMaterial.forceSinglePass = true;
  // Subtle under-arch lavender mist (0.26 vs 0.56)
  const mistInstMaterial = new THREE.MeshBasicMaterial({ map: mistTexture, transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide });
  mistInstMaterial.forceSinglePass = true;
  const ringInstMaterial = new THREE.MeshBasicMaterial({ map: ringTexture, transparent: true, opacity: 0.74, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  ringInstMaterial.forceSinglePass = true;

  const plane = new THREE.PlaneGeometry(1, 1);
  const lotusGeometry = lotus(false), goldenGeometry = lotus(true);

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

  // Pooled multi-color burst sparks / splashes (1 draw call)
  const particleCount = 112;
  const flecks = makeInstances(new THREE.OctahedronGeometry(0.15, 0), new THREE.MeshBasicMaterial({ color: '#ffffff' }), particleCount, world);
  const particles = Array.from({ length: particleCount }, () => ({ life: 0, maxLife: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, grav: 5.5, color: new THREE.Color('#ffd691') }));
  for (let i = 0; i < particleCount; i++) flecks.setColorAt(i, particles[i].color);

  // Pooled expanding water ripple rings (pickups, skims, hits, bridges — 1 draw call)
  const ringCount = 24;
  const ringsMesh = makeInstances(plane, ringInstMaterial, ringCount, world);
  const rings = Array.from({ length: ringCount }, () => ({ life: 0, maxLife: 1, x: 0, z: 0, startSize: 1, endSize: 6, color: new THREE.Color('#ffd880') }));
  for (let i = 0; i < ringCount; i++) ringsMesh.setColorAt(i, rings[i].color);
  const tmpColor = new THREE.Color();

  // Delicate drifting folded sakura petals (26 poetic petals instead of 52 oversized confetti)
  const petalPaper = new Paper();
  petalPaper.quad([0, -0.11, 0], [-0.15, 0.04, 0.03], [0, 0.12, 0.04], [0.13, 0.05, -0.03], '#df7e96', '#f7a8b0');
  petalPaper.face([-0.08, 0.02, 0.04], [0, 0.12, 0.04], [0, -0.04, 0.045], '#ffc6c8');
  const petalCount = 26;
  const blossoms = makeInstances(petalPaper.geometry(), lightMaterial, petalCount, world);
  const petalRotation = new THREE.Quaternion(), petalAngles = new THREE.Euler();
  const petalRandom = mulberry32(80529);
  const petalSeeds = Array.from({ length: petalCount }, () => ({ side: petalRandom() < 0.65 ? -1 : 1, edge: petalRandom(), height: petalRandom(), depth: petalRandom(), phase: petalRandom() * TAU, speed: 0.55 + petalRandom() * 0.55 }));

  // Delicate shoreline-hugging twilight fireflies (20 tiny embers along banks/reeds, never mid-river spam)
  const fireflyCount = 20;
  const fireflies = makeInstances(plane, haloMaterial, fireflyCount, scene);
  const ffRandom = mulberry32(31973);
  const ffSeeds = Array.from({ length: fireflyCount }, () => ({ side: ffRandom() < 0.5 ? -1 : 1, inset: ffRandom(), height: ffRandom(), depth: ffRandom(), phase: ffRandom() * TAU, size: 0.24 + ffRandom() * 0.24 }));

  let particleIndex = 0, ringIndex = 0, riverTown, glows, mirror, lotuses, goldens, currents, eddies;
  let bankLamps = [], hangingData = [], mistData = [], bankStrips = [];
  let hangCaps, hangCores, mistMesh;
  let route, settled = false, fovKick = 0, dxShake = 0, dyShake = 0, rollShake = 0;
  let glowPulse = 0, skimKick = 0, comboEmberTimer = 0;
  let xCamera = 0, zCamera = 0, bank = 0, lookLead = 0, screenWidth = 0, screenHeight = 0, baseFov = 44, clock = 0;

  function spawnParticles(x, y, z, count, { speedMin = 0.8, speedSpread = 2.2, vyBase = 1.6, grav = 5.2, life = 0.52, palette = ['#ffe39c', '#ffb64d', '#fff5cf'] } = {}) {
    for (let i = 0; i < count; i++) {
      const slot = particleIndex++ % particleCount;
      const particle = particles[slot];
      const angle = i * 2.39996 + clock * 3.7 + slot * 0.31;
      const speed = speedMin + ((i * 17) % 7) / 6 * speedSpread;
      particle.life = particle.maxLife = life + (i % 5) * 0.08;
      particle.x = x; particle.y = y; particle.z = z;
      particle.vx = Math.cos(angle) * speed;
      particle.vz = Math.sin(angle) * speed * 1.55;
      particle.vy = vyBase + speed * 0.82;
      particle.grav = grav;
      particle.color.set(palette[i % palette.length]);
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
        paperMaterial, lightMaterial, shojiMaterial, lanternGlowMaterial, whirlpoolMat,
        lotusGeometry, goldenGeometry, plane, reflectionMaterial, haloMaterial, mistInstMaterial,
        hangCapGeo, hangCoreGeo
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

    const built = buildBanks(riverTown, route, paperMaterial, shojiMaterial, lanternGlowMaterial);
    bankLamps = built.lampHalos;
    hangingData = built.hangingLamps;
    mistData = built.mistSlots;
    bankStrips = built.strips;

    const land = new Paper(), lit = new Paper();
    for (const z of bridges) bridge(land, lit, z, hangingData, bankLamps, false);
    harbor(land, lit, hangingData, bankLamps);
    riverTown.add(new THREE.Mesh(land.geometry(), paperMaterial), new THREE.Mesh(lit.geometry(), lanternGlowMaterial));

    // Soft lavender bridge-arch mist plumes tucked low beneath arches (concept-A!)
    for (const z of [...bridges, dockZ]) {
      for (const x of [-10, -3.5, 3.5, 10]) {
        mistData.push({ x, y: 0.85, z: z - 0.8, sx: 15.0, sy: 2.3, phase: z * 0.1 + x * 0.3 });
      }
    }
    bankLamps.push({ x: 19.8, y: 13.1, z: dockZ + 1, size: 10.5, reflection: false });

    hangCaps = makeInstances(hangCapGeo, paperMaterial, hangingData.length, riverTown);
    hangCores = makeInstances(hangCoreGeo, lanternGlowMaterial, hangingData.length, riverTown);
    mistMesh = makeInstances(plane, mistInstMaterial, mistData.length, riverTown);

    // Sculpted origami reefs with clean shoreline foam above water crests
    const reefs = new Paper(), reefFoam = new Paper();
    const rocks = mulberry32(72361);
    for (const item of route.reefs) {
      for (let part = 0; part < 6; part++) {
        const angle = part * TAU / 6 + rocks() * 0.3;
        const major = part === 0;
        const radius = item.radius * (major ? 0.82 : 0.34 + rocks() * 0.20);
        const x = item.x + (major ? 0 : Math.cos(angle) * item.radius * 0.48);
        const z = item.z + (major ? 0 : Math.sin(angle) * item.radius * 0.48);
        const height = radius * (0.56 + rocks() * 0.44);
        prism(reefs, x, -0.22, z, radius * 0.86, radius, 0.54 * height, 1, 6, ROCK, angle);
        prism(reefs, x, -0.22 + 0.54 * height, z, radius, radius * 0.36, height * 0.64, 1, 6, ROCK, angle, radius * 0.15);
      }
      for (let part = 0; part < 13; part++) {
        const angle = part * TAU / 13 + rocks() * 0.21;
        const point = (offset, width) => [item.x + Math.cos(angle + offset) * item.radius * width, 0.068, item.z + Math.sin(angle + offset) * item.radius * width];
        reefFoam.quad(point(0, 0.85), point(0.22, 1.12), point(0.46, 1.02), point(0.41, 0.92), '#cde8ee', '#7bb1be');
      }
    }
    riverTown.add(new THREE.Mesh(reefs.geometry(), paperMaterial), new THREE.Mesh(reefFoam.geometry(), lightMaterial));

    eddies = route.whirlpools.map(item => {
      const [base, spiral] = whirlpool(item.radius);
      const waterMesh = new THREE.Mesh(base, whirlpoolMat), foamMesh = new THREE.Mesh(spiral, whirlpoolMat);
      waterMesh.position.set(item.x, 0, item.z); foamMesh.position.copy(waterMesh.position);
      riverTown.add(waterMesh, foamMesh);
      return { water: waterMesh, foam: foamMesh, item };
    });

    currents = route.currents.map(item => {
      const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(currentRibbon(item), material);
      mesh.position.set(item.x, 0, item.z);
      riverTown.add(mesh);
      return mesh;
    });

    const goldenCount = route.lanterns.filter(item => item.kind === 'golden').length;
    lotuses = makeInstances(lotusGeometry, lanternGlowMaterial, route.lanterns.length - goldenCount, riverTown);
    goldens = makeInstances(goldenGeometry, lanternGlowMaterial, goldenCount, riverTown);
    mirror = makeInstances(plane, reflectionMaterial, route.lanterns.length + bankLamps.length, riverTown);
    glows = makeInstances(plane, haloMaterial, route.lanterns.length + bankLamps.length + 2, scene);
  }

  function resize() {
    screenWidth = canvas.clientWidth; screenHeight = canvas.clientHeight;
    if (!screenWidth || !screenHeight) return;
    camera.aspect = screenWidth / screenHeight;
    baseFov = camera.aspect < 1 ? 60 : 44;
    camera.fov = baseFov;
    camera.updateProjectionMatrix();
    renderer.setSize(screenWidth, screenHeight, false);
  }

  function reset(next) {
    if (route !== next) swapRoute(next);
    for (const particle of particles) particle.life = 0;
    for (const ring of rings) ring.life = 0;
    settled = false; fovKick = 0; dxShake = 0; dyShake = 0; rollShake = 0;
    bank = 0; lookLead = 0; glowPulse = 0; skimKick = 0;
  }

  function onEvent(event) {
    if (event.kind === 'hit') {
      if (!reducedMotion) {
        dxShake = 0.34; dyShake = 0.20; rollShake = (event.x >= 0 ? -1 : 1) * 0.06;
        spawnParticles(event.x, 0.38, event.z, 16, { speedMin: 1.0, speedSpread: 2.5, vyBase: 2.0, grav: 7.4, life: 0.46, palette: ['#cdeaf0', '#8ac4d4', '#ff9b7d'] });
        spawnRing(event.x, event.z, 1.4, 7.0, 0.52, '#ff9c7d');
      }
      return;
    }
    if (reducedMotion) return;
    if (event.kind === 'pickup') {
      const combo = event.combo ?? 1;
      glowPulse = Math.min(1.5, glowPulse + (event.golden ? 1.1 : 0.5 + combo * 0.09));
      spawnParticles(event.x, 0.55, event.z, event.golden ? 20 : 9 + combo * 2, {
        speedMin: 0.65, speedSpread: event.golden ? 2.9 : 2.0, vyBase: 1.7 + combo * 0.14, grav: 4.3, life: event.golden ? 0.68 : 0.48,
        palette: event.golden ? ['#fffbe0', '#ffdc5e', '#ffb347', '#ffffff'] : ['#ffe89e', '#ffc257', '#ff9b42']
      });
      spawnRing(event.x, event.z, 1.2, event.golden ? 8.4 : 5.4 + combo * 0.42, event.golden ? 0.72 : 0.48, event.golden ? '#fff0a6' : '#ffc966');
    } else if (event.kind === 'skim') {
      skimKick = 2.4;
      glowPulse = Math.min(1.4, glowPulse + 0.7);
      spawnParticles(event.x, 0.55, event.z, 16, {
        speedMin: 1.0, speedSpread: 2.7, vyBase: 1.9, grav: 4.6, life: 0.58,
        palette: ['#b5f2ee', '#ffe696', '#72d8dc', '#ffffff']
      });
      spawnRing(event.x, event.z, 1.5, 8.2, 0.62, '#8ee8e6');
    } else if (event.kind === 'leg_complete') {
      glowPulse = 1.4;
      spawnParticles(event.x, 3.2, event.z + 2, 22, {
        speedMin: 1.1, speedSpread: 3.1, vyBase: 0.9, grav: 2.6, life: 0.90,
        palette: ['#ffb8c8', '#ffe694', '#ffd078', '#fff4d4']
      });
      spawnRing(event.x, event.z, 2.0, 11.5, 0.82, '#ffe094');
    } else if (event.kind === 'win') {
      glowPulse = 1.7;
      spawnParticles(event.x, 0.8, event.z, 34, {
        speedMin: 1.1, speedSpread: 3.8, vyBase: 2.6, grav: 3.8, life: 1.05,
        palette: ['#fff6c2', '#ffd15c', '#ffb4c2', '#8ee6e2']
      });
      spawnRing(event.x, event.z, 2.2, 14.0, 0.95, '#ffe89e');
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
    bank += ((reducedMotion ? 0 : player.steer * 0.24) - bank) * blend;
    const curveAhead = getRiverCenter(route, Math.min(dockZ, z + 30)) - getRiverCenter(route, z);
    const targetLead = reducedMotion ? 0 : (heading * 2.0 + curveAhead * 0.26);
    lookLead += (targetLead - lookLead) * slowBlend;

    dxShake *= Math.exp(-elapsed * 8.5);
    dyShake *= Math.exp(-elapsed * 9.5);
    rollShake *= Math.exp(-elapsed * 7.5);
    glowPulse *= Math.exp(-elapsed * 3.8);
    skimKick *= Math.exp(-elapsed * 4.2);

    const portrait = camera.aspect < 1;
    const narrow = portrait ? Math.min(1, (1 - camera.aspect) / 0.57) : 0;
    const portraitPull = narrow * 10.8;

    const speedRatio = Math.max(-0.5, (player.speed - 0.22) / 0.08);
    const targetFovKick = state.phase === 'playing' && !state.paused && !reducedMotion
      ? Math.max(-1.4, Math.min(4.4, speedRatio * 2.2 + Math.max(0, player.throttle) * 1.2)) + skimKick
      : 0;
    fovKick += (targetFovKick - fovKick) * blend;
    if (Math.abs(camera.fov - baseFov - fovKick) > 0.025) {
      camera.fov = baseFov + fovKick;
      camera.updateProjectionMatrix();
    }

    const swellY = reducedMotion ? 0 : Math.sin(time * 1.42) * 0.058 + Math.cos(time * 0.85) * 0.032;
    const swellX = reducedMotion ? 0 : Math.sin(time * 0.70) * 0.072;
    const swellRoll = reducedMotion ? 0 : Math.sin(time * 1.08) * 0.009;
    const shakeX = Math.sin(time * 47) * dxShake;
    const shakeY = Math.cos(time * 61) * dyShake;

    // Intimate Concept-A camera: lower & closer so viewer looks right into the backlit canopy & down the lotus river
    camera.position.set(
      -xCamera * (1 - narrow * 0.42) + swellX + shakeX,
      3.48 + narrow * 2.85 + swellY + shakeY,
      zCamera * DEPTH - 7.65 - portraitPull
    );
    camera.lookAt(
      -xCamera * (0.68 - narrow * 0.45) - lookLead,
      1.58 + narrow * 0.20 + swellY * 0.35,
      (zCamera + 25) * DEPTH
    );
    camera.rotateZ(bank * 0.10 + swellRoll + rollShake);

    skyUniforms.uTime.value = time;
    windowUniforms.uTime.value = time;
    reflectionUniforms.uTime.value = time;
    sky.position.copy(camera.position);
    landscape.position.set(camera.position.x * 0.72, 0, camera.position.z);
    const moonX = portrait ? -18 : -46;
    moon.position.set(moonX, portrait ? 24 : 25, 134);
    moonHalo.position.copy(moon.position);
    moonHalo.position.z += 0.4;
    skyUniforms.uMoonDir.value.set(moonX, portrait ? 24 : 25, 134).normalize();

    const comboLevel = Math.max(0, player.combo - 1);
    const pitchWave = reducedMotion ? 0 : Math.sin(time * 2.3) * 0.024 - (player.brake ? 0.032 : player.throttle * 0.022);
    hero.position.set(x, 0.045 + (reducedMotion ? 0 : Math.sin(time * 3.1) * 0.055), z);
    hero.rotation.set(pitchWave, heading, -bank - rollShake * 1.35, 'YXZ');

    const invulnAlpha = player.invulnUntil > state.tick ? 0.56 + 0.34 * Math.sin(time * 24) : 1;
    heroWoodMaterial.opacity = heroPaperMaterial.opacity = heroLit.opacity = invulnAlpha;

    // Swinging rear boat lanterns & fluttering crimson hat ribbons
    const lanternSwayZ = reducedMotion ? 0 : (bank * 0.52 + Math.sin(time * 3.1) * 0.055);
    const lanternSwayX = reducedMotion ? 0 : (Math.cos(time * 2.4) * 0.045 + (player.speed - 0.22) * 0.65);
    for (let i = 0; i < boatLanterns.length; i++) {
      boatLanterns[i].rotation.set(lanternSwayX, 0, lanternSwayZ + (i === 0 ? 0.025 : -0.025));
    }
    ribbons.rotation.set(
      reducedMotion ? 0 : 0.14 + player.speed * 1.15 + Math.sin(time * 7.2) * 0.09,
      reducedMotion ? 0 : -bank * 0.85 + Math.cos(time * 5.0) * 0.14,
      0
    );

    const warmBoost = 1 + glowPulse * 0.80 + comboLevel * 0.14;
    boatLight.position.set(-x, 1.55, z * DEPTH - 0.90);
    boatLight.intensity = 18 * warmBoost;
    boatLight.color.setHex(comboLevel >= 3 ? 0xffbe56 : 0xffa63e);

    // Sculpted animated origami V-wake (no cheap donut wake stamps)
    wake.position.set(x, 0, z - 0.42);
    wake.rotation.y = heading * 0.65;
    const speedWake = Math.min(1.52, 0.68 + player.speed * 2.15);
    wake.scale.set(1 + Math.sin(time * 6.4) * 0.055, 1, speedWake);
    wake.material.opacity = state.result === 'capsize' ? 0.22 : Math.min(0.92, 0.76 + player.speed * 0.55);

    if (!reducedMotion && state.phase === 'playing' && !state.paused && elapsed > 0 && player.combo >= 3) {
      comboEmberTimer += elapsed;
      const interval = player.combo >= 5 ? 0.07 : 0.12;
      if (comboEmberTimer >= interval) {
        comboEmberTimer = 0;
        spawnParticles(x + Math.sin(time * 13) * 1.2, 1.05, z - 1.5, 1, {
          speedMin: 0.2, speedSpread: 0.65, vyBase: 0.75, grav: -0.55, life: 0.58,
          palette: player.combo >= 5 ? ['#fff6c6', '#ffd257'] : ['#ffe394', '#ffb84d']
        });
      }
    }

    beam.rotation.y = time * 0.52;
    water(route, z, time, -x, z * DEPTH, warmBoost, moonX);

    // Distance-cull riverbank strips
    for (let i = 0; i < bankStrips.length; i++) {
      const s = bankStrips[i];
      const vis = s.z + 52 > z - 24 && s.z < z + 265;
      s.paper.visible = s.win.visible = s.lamp.visible = vis;
    }

    for (const { item, water: wMesh, foam: fMesh } of eddies) {
      const vis = Math.abs(item.z - z) < 185;
      wMesh.visible = fMesh.visible = vis;
      if (vis) {
        wMesh.rotation.y = time * 0.48;
        fMesh.rotation.y = -time * 0.78;
      }
    }
    for (let i = 0; i < currents.length; i++) {
      const current = currents[i], item = route.currents[i];
      const vis = Math.abs(item.z - z) < 190;
      current.visible = vis;
      if (vis) {
        current.position.z = item.z + Math.sin(time * 2.2 + i) * 0.80;
        current.material.opacity = 0.24 + Math.sin(time * 2.4 + i) * 0.08;
      }
    }

    for (let i = 0; i < hangingData.length; i++) {
      const h = hangingData[i];
      const show = h.z - z < 195 && h.z - z > -28;
      if (!show) {
        place(hangCaps, i, h.x, -100, h.z, 0.001, 0.001, 0.001);
        place(hangCores, i, h.x, -100, h.z, 0.001, 0.001, 0.001);
      } else {
        const sway = reducedMotion ? 0 : Math.sin(time * 1.8 + h.phase) * 0.085;
        swayQuat.setFromEuler(swayEuler.set(sway * 0.32, 0, sway));
        place(hangCaps, i, h.x, h.y, h.z, h.scale, h.scale, h.scale, swayQuat);
        place(hangCores, i, h.x, h.y, h.z, h.scale, h.scale, h.scale, swayQuat);
      }
    }
    hangCaps.instanceMatrix.needsUpdate = hangCores.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < mistData.length; i++) {
      const m = mistData[i];
      const show = m.z - z < 235 && m.z - z > -30;
      const driftX = reducedMotion ? 0 : Math.sin(time * 0.26 + m.phase) * 3.2;
      const breathe = reducedMotion ? 1 : 0.94 + 0.09 * Math.sin(time * 0.52 + m.phase);
      place(mistMesh, i, m.x + driftX, show ? m.y : -100, m.z, m.sx * breathe, m.sy, 1);
    }
    mistMesh.instanceMatrix.needsUpdate = true;

    // Floating sculpted lotus lanterns (radially symmetric -> zero rotation distortion!), reflections at y=0.068
    let lotusIndex = 0, goldenIndex = 0;
    for (const item of state.lanterns) {
      const show = !item.collected && item.z - z < 238 && item.z - z > -34;
      const y = 0.048 + 0.042 * Math.cos(time * 2.3 + item.id);
      const golden = item.kind === 'golden';
      const size = golden ? 1.24 : 1.02;
      swayQuat.setFromEuler(swayEuler.set(0, reducedMotion ? 0 : time * (golden ? 0.42 : 0.15) + item.id, 0));
      place(golden ? goldens : lotuses, golden ? goldenIndex++ : lotusIndex++, item.x, show ? y : -100, item.z, size, size * 1.08, size, swayQuat);
      place(mirror, item.id, item.x, show ? 0.068 : -100, item.z - 0.65, 2.55 * size, 7.2 * size, 1, flat);
      const pulse = reducedMotion ? 1 : 0.95 + 0.06 * Math.sin(time * 3.2 + item.id * 1.7);
      place(glows, item.id, -item.x, show ? y + 0.56 : -100, item.z * DEPTH, 2.9 * size * pulse, 2.9 * size * pulse, 1, camera.quaternion);
    }
    const length = state.lanterns.length;
    for (let i = 0; i < bankLamps.length; i++) {
      const lamp = bankLamps[i], show = lamp.z - z < 195 && lamp.z - z > -28;
      const pulse = reducedMotion ? 1 : 0.95 + 0.06 * Math.sin(time * 2.6 + i * 1.3);
      place(mirror, length + i, lamp.x, show && lamp.reflection ? 0.068 : -100, lamp.z - 2.4, 2.15, 8.8 + lamp.y * 0.36, 1, flat);
      place(glows, length + i, -lamp.x, show ? lamp.y : -100, lamp.z * DEPTH, lamp.size * pulse, lamp.size * pulse, 1, camera.quaternion);
    }
    const boatHaloSize = 2.05 + glowPulse * 0.72 + comboLevel * 0.14;
    for (let i = -1; i <= 1; i += 2) {
      const slot = length + bankLamps.length + (i + 1) / 2;
      place(glows, slot, -(x + i * 1.72), hero.position.y + 1.38, (z - 1.84) * DEPTH, boatHaloSize, boatHaloSize, 1, camera.quaternion);
    }

    // Poetic sakura petals drifting mostly from left sakura boughs & banks
    blossoms.visible = !reducedMotion;
    if (blossoms.visible) {
      for (let i = 0; i < petalCount; i++) {
        const seed = petalSeeds[i], phase = seed.phase + time * 0.52 * seed.speed;
        const drift = seed.depth * 68 + Math.cos(phase) * 3.0 + time * 0.45;
        const petalZ = z - 8 + ((drift - z + 8) % 68 + 68) % 68;
        const hw = getRiverHalfWidth(route, petalZ);
        const petalX = getRiverCenter(route, petalZ) + seed.side * (hw * (0.45 + seed.edge * 0.55)) + Math.sin(phase) * 2.0;
        const y = 0.75 + seed.height * 6.2 + Math.sin(phase * 0.9 + seed.phase) * 0.36;
        petalRotation.setFromEuler(petalAngles.set(phase * 1.3, seed.phase + time * 0.32, phase * 1.0));
        place(blossoms, i, petalX, y, petalZ, 0.60, 0.60, 0.70, petalRotation);
      }
      blossoms.instanceMatrix.needsUpdate = true;
    }

    // Subtle shoreline-hugging twilight fireflies (never spamming mid-river)
    fireflies.visible = !reducedMotion;
    if (fireflies.visible) {
      for (let i = 0; i < fireflyCount; i++) {
        const f = ffSeeds[i];
        const phase = f.phase + time * 1.25;
        const fz = z - 6 + ((f.depth * 82 - z + 6) % 82 + 82) % 82;
        const hw = getRiverHalfWidth(route, fz);
        const fx = getRiverCenter(route, fz) + f.side * (hw - 1.8 + f.inset * 3.0) + Math.sin(phase * 0.7) * 0.9;
        const fy = 0.65 + f.height * 3.4 + Math.sin(phase) * 0.35;
        const blink = 0.30 + 0.70 * (0.5 + 0.5 * Math.sin(phase * 1.8 + i));
        const sz = f.size * blink;
        place(fireflies, i, -fx, fy, fz * DEPTH, sz, sz, 1, camera.quaternion);
      }
      fireflies.instanceMatrix.needsUpdate = true;
    }

    for (let i = 0; i < ringCount; i++) {
      const r = rings[i];
      if (r.life > 0) r.life -= elapsed;
      const t = r.life > 0 ? 1 - r.life / r.maxLife : 1;
      const sz = r.startSize + (r.endSize - r.startSize) * (1 - (1 - t) * (1 - t));
      const fade = r.life > 0 ? (1 - t) * (1 - t) : 0;
      tmpColor.copy(r.color).multiplyScalar(fade);
      ringsMesh.setColorAt(i, tmpColor);
      place(ringsMesh, i, r.x, r.life > 0 ? 0.092 : -100, r.z, sz, sz, 1, flat);
    }
    ringsMesh.instanceMatrix.needsUpdate = true;
    if (ringsMesh.instanceColor) ringsMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < particleCount; i++) {
      const particle = particles[i];
      if (particle.life > 0) {
        particle.life -= elapsed;
        particle.x += particle.vx * elapsed;
        particle.z += particle.vz * elapsed;
        particle.vy -= elapsed * particle.grav;
        particle.y += particle.vy * elapsed;
      }
      const norm = particle.life > 0 ? particle.life / particle.maxLife : 0;
      const size = Math.max(0.05, norm * 1.22);
      place(flecks, i, particle.x, particle.life > 0 ? Math.max(0.08, particle.y) : -100, particle.z, size, size, size * 1.25);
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
