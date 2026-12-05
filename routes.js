export const bridges = [175, 355];
export const dockZ = 535;
export const routeNames = Object.freeze({ daily: 'Daily', 'east-gate': 'East Gate', 'twin-arches': 'Twin Arches', 'moonlit-mist': 'Moonlit Mist' });
export const routeIds = Object.keys(routeNames);
const bounds = [0, ...bridges, dockZ];
const widths = [14.5, 13.5, 15];
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const smooth = value => { const t = clamp(value, 0, 1); return t * t * (3 - 2 * t); };
const bankSlope = route => Math.abs(route.meander ?? 5.5) * (0.026 + 1.5 / 25) + 1.5 * 1.5 / 32;

export function mulberry32(seedInt) {
  let seed = seedInt | 0;
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), seed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(text) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193);
  return hash >>> 0;
}

export function parseSeed(value) {
  if (typeof value !== 'string') return null;
  const match = /^(?:WG-)?(\d{4})(\d{2})(\d{2})$/i.exec(value) ?? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const iso = `${match[1]}-${match[2]}-${match[3]}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === iso ? `WG-${match[1]}${match[2]}${match[3]}` : null;
}

export function parseSeedFromLocation(location) {
  for (const part of [location?.search, location?.hash]) {
    const value = new URLSearchParams((part ?? '').replace(/^[?#]+/, '')).get('seed');
    const seed = parseSeed(value);
    if (seed) return seed;
  }
  return null;
}

export function dailySeed(dateStr = new Date().toISOString().slice(0, 10)) {
  const seed = parseSeed(dateStr);
  if (!seed) throw new RangeError('Expected a UTC date or WG-YYYYMMDD seed');
  return seed;
}

export function getRiverCenter(route, z) {
  if (z <= 20 || z >= 515) return 0;
  let envelope = smooth((z - 20) / 34) * smooth((515 - z) / 29);
  for (const arch of bridges) envelope *= smooth((Math.abs(z - arch) - 6) / 25);
  return envelope * (route.meander ?? 5.5) * Math.sin(z * 0.026 + (route.phase ?? 0));
}

export function getRiverHalfWidth(route, z) {
  return widths[0] + (widths[1] - widths[0]) * smooth((z - 159) / 32)
    + (widths[2] - widths[1]) * smooth((z - 339) / 32);
}

const stages = [
  { reefs: [81, 110, 147], whirlpools: [55], currents: [53], lights: [12, 20, 28, 36, 49, 62, 76, 92, 106, 123, 140, 159] },
  { reefs: [197, 217, 254, 296, 328], whirlpools: [234, 278], currents: [233, 273], lights: [184, 195, 208, 223, 239, 252, 264, 281, 295, 311, 326, 344] },
  { reefs: [377, 401, 420, 461, 486, 510], whirlpools: [388, 444], currents: [393, 443], lights: [364, 376, 389, 403, 416, 430, 446, 460, 474, 488, 503, 521] }
];

const authored = {
  'east-gate': { phase: -0.9, meander: 4.6, lane: [[6.8, 4, -6.7, 6.1], [-6.4, 6.6, 6.9, -4, -6.2, 5.7, -5.8], [6.4, -7, -6, 5, 7.1, -4.8, 7, -6]], sweep: [0, 1, 3, 0, -4, -5, -2, 2, 4, 5, 2, 0], current: 1 },
  'twin-arches': { phase: 0.8, meander: 5.5, lane: [[6.4, -5, 4, -5], [6.6, -6.8, -6.4, 6.3, -7, -5.6, 6.7], [-7.4, 7.4, 6.8, -6.8, -6.4, 4.4, -6.7, 6.5]], sweep: [2, 4, 5, 2, -3, -6, -4, 1, 5, 6, 2, -1], current: 1.55 },
  'moonlit-mist': { phase: 2.8, meander: 4.9, lane: [[7.4, 4.6, 2.8, -6.8], [-7.2, 7, 4.2, 3.1, -7.1, -3, 5.2], [7.1, -7.2, -4.4, 4.9, 6.4, -2.8, 5.1, -5.5]], sweep: [-4, -5, -4, 0, 4, 6, 4, 0, -4, -5, -2, 1], current: 0.82 }
};

export function getRoute(routeId = 'daily', dateStr) {
  if (!Object.hasOwn(routeNames, routeId)) throw new RangeError(`Unknown route: ${routeId}`);
  const seed = routeId === 'daily' ? dailySeed(dateStr) : routeId;
  const random = mulberry32(hashSeed(seed));
  const plan = authored[routeId];
  const route = { id: routeId, seed, phase: plan?.phase ?? random() * Math.PI * 2, meander: plan?.meander ?? 4.4 + random() * 1.1, lanterns: [], reefs: [], whirlpools: [], currents: [] };
  const center = z => getRiverCenter(route, z);
  for (const [leg, section] of stages.entries()) {
    const hazards = [];
    for (const [kind, points] of [['whirlpools', section.whirlpools], ['reefs', section.reefs]]) {
      for (const point of points) {
        const z = point + (plan ? 0 : (random() - 0.5) * 2.4);
        const vortex = kind === 'whirlpools';
        const lane = plan?.lane[leg][hazards.length] ?? (random() < 0.5 ? -1 : 1) * (vortex ? 6 + random() * 1.15 : 3 + random() * 4.15);
        const radius = vortex ? 5 + random() * 1.2 : 2 + random() * 0.8;
        const laneLimit = getRiverHalfWidth(route, z) - Math.hypot(1, bankSlope(route)) * radius - 0.1;
        const item = { id: route[kind].length, leg, x: center(z) + clamp(lane, -laneLimit, laneLimit), z, radius };
        if (vortex) item.eyeRadius = radius * 0.35;
        route[kind].push(item);
        hazards.push(item);
      }
    }
    for (const [index, z] of section.currents.entries()) {
      const starter = leg === 0;
      const vortex = route.whirlpools.find(item => item.leg === leg && Math.abs(item.z - z) < 13);
      route.currents.push({ id: route.currents.length, leg, z, x: starter ? 1.6 : vortex?.x ?? center(z), length: starter ? 60 : 20 + random() * 7, width: starter ? 9 : 6.7, pushX: starter ? 0 : (index ? -1 : 1) * 0.017 * (plan?.current ?? 0.9 + random() * 0.5), boostZ: starter ? 0.034 : 0.018 + random() * 0.012 });
    }
    for (const [index, point] of section.lights.entries()) {
      const starter = leg === 0 && index < 4;
      const z = point + (starter || plan ? 0 : (random() - 0.5) * 2.2);
      const vortex = route.whirlpools.find(item => item.leg === leg && Math.abs(z - item.z) < (leg ? 3.5 : 6.1));
      const golden = !starter && (Boolean(vortex) || index === (leg ? 10 : 8));
      const riverX = center(z);
      const line = plan?.sweep[(index + leg * 3) % 12] ?? Math.sin(index * 0.66 + route.phase + leg) * (4 + random() * 3);
      const target = starter ? [0.35, 0.84, 0.25, -0.65][index] : vortex ? vortex.x - Math.sign(vortex.x - center(vortex.z)) * (vortex.eyeRadius + 1.75) : riverX + line;
      const lineLimit = starter ? 2.5 : 10.6;
      let x = clamp(target, riverX - lineLimit, riverX + lineLimit);
      const safe = candidate => route.reefs.every(reef => Math.hypot(reef.x - candidate, reef.z - z) >= reef.radius + 1.3)
        && route.whirlpools.every(whirl => Math.hypot(whirl.x - candidate, whirl.z - z) >= whirl.eyeRadius + 1.3);
      for (let offset = 0.5; !safe(x) && offset <= 22; offset += 0.5) {
        for (const sign of [-1, 1]) {
          const candidate = target + offset * sign;
          if (Math.abs(candidate - riverX) <= 10.6 && safe(candidate)) { x = candidate; break; }
        }
      }
      route.lanterns.push({ id: leg * 12 + index, leg, x, z, kind: golden ? 'golden' : 'lotus' });
    }
  }
  return route;
}

export function validateRoute(route) {
  const errors = [];
  const add = reason => { if (!errors.includes(reason)) errors.push(reason); };
  const hazards = [...route.reefs, ...route.whirlpools];
  const counts = [[12, 12, 12], [3, 5, 6], [1, 2, 2], [1, 2, 2]];
  const lists = [route.lanterns, route.reefs, route.whirlpools, route.currents];
  lists.forEach((items, kind) => {
    if (items.length !== counts[kind].reduce((sum, count) => sum + count, 0) || items.some((item, index) => item.id !== index || !Number.isInteger(item.leg) || item.leg < 0 || item.leg > 2 || !Number.isFinite(item.x) || !Number.isFinite(item.z) || item.z <= bounds[item.leg] || item.z >= bounds[item.leg + 1])) add('Invalid entity IDs, positions, or counts');
    for (let leg = 0; leg < 3; leg++) if (items.filter(item => item.leg === leg).length !== counts[kind][leg]) add(`Invalid counts in leg ${leg + 1}`);
  });
  for (const [index, z] of [12, 20, 28, 36].entries()) {
    const item = route.lanterns[index];
    if (!item || item.z !== z || Math.abs(item.x - getRiverCenter(route, z)) > 2.500000001) add('Invalid starter line');
  }
  for (const item of hazards) {
    if (!Number.isFinite(item.radius) || item.z - item.radius < 44 || bounds.some(z => Math.abs(z - item.z) - item.radius < 10)) add('Hazard inside landmark clearance');
  }
  if (route.reefs.some(item => item.radius < 2 || item.radius > 2.8) || route.whirlpools.some(item => item.radius < 5 || item.radius > 6.2 || item.eyeRadius !== item.radius * 0.35)) add('Invalid hazard radius');
  for (const item of route.lanterns) {
    if (!['lotus', 'golden'].includes(item.kind) || Math.abs(item.x - getRiverCenter(route, item.z)) >= getRiverHalfWidth(route, item.z)) add('Invalid lantern');
    if (route.reefs.some(reef => Math.hypot(item.x - reef.x, item.z - reef.z) < reef.radius)) add('Lantern inside reef');
  }
  let clearance = Infinity;
  const halfStep = 0.0625;
  if (route.currents.some(item => ![item.length, item.width, item.pushX, item.boostZ].every(Number.isFinite) || item.length <= 0 || item.width <= 0)) add('Invalid current');
  const edgeMargin = halfStep * bankSlope(route);
  for (let z = 0; z <= dockZ; z += halfStep * 2) {
    const center = getRiverCenter(route, z);
    const width = getRiverHalfWidth(route, z) - edgeMargin;
    const left = center - width;
    const right = center + width;
    const spans = [];
    for (const item of hazards) {
      const dz = Math.max(0, Math.abs(item.z - z) - halfStep);
      if (dz > item.radius) continue;
      const dx = Math.sqrt(item.radius ** 2 - dz ** 2);
      const low = item.x - dx, high = item.x + dx;
      if (low < left || high > right) add('Hazard outside channel');
      spans.push([low, high]);
    }
    spans.sort((first, second) => first[0] - second[0]);
    let cursor = left, widest = 0;
    for (const [low, high] of spans) { widest = Math.max(widest, low - cursor); cursor = Math.max(cursor, high); }
    clearance = Math.min(clearance, Math.max(widest, right - cursor));
  }
  if (clearance < 7.5) add('Passage narrower than 7.5 units');
  return { valid: errors.length === 0, errors, clearance };
}
