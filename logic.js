import { bridges, dockZ, getRoute, getRiverCenter, getRiverHalfWidth, parseSeed, routeIds } from './routes.js';

export const meta = { minPlayers: 1, maxPlayers: 1, tickRate: 30, serverTick: true };
export const config = {
  duration: 90 * 30, legDuration: 30 * 30, bridges, dockZ, targetLanterns: 36,
  boat: { cruiseSpeed: 0.22, surgeMultiplier: 1.3, brakeMultiplier: 0.5, maxHeading: 0.74, turnRate: 0.062, headingReturn: 0.08, accel: 0.14, maxHearts: 3, invulnTicks: 45 },
  scoring: { lotus: 100, golden: 200, skim: 50, maxCombo: 5, comboWindowTicks: 135, timeBonusPerSec: 15, heartBonus: 150 },
  pickupRadius: 2.6, reefHitScale: 0.82
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export function setup(ctx = {}, players = [], options = {}) {
  const selfId = players[0] ?? 'player-1';
  const route = getRoute(options.routeId ?? 'east-gate', options.seed ?? ctx.dateStr);
  const boat = { id: selfId, x: 0, z: 0, heading: 0, speed: config.boat.cruiseSpeed, throttle: 0, steer: 0, brake: false, connected: true, lanterns: 0, score: 0, hearts: 3, combo: 0, comboTicks: 0, invulnUntil: 0, slowUntil: 0, collisionCount: 0 };
  const tick = ctx.tick ?? 0;
  return { selfId, players: { [selfId]: boat }, routeId: route.id, seed: route.seed, route, lanterns: route.lanterns.map(item => ({ ...item, collected: false })), whirlpools: route.whirlpools.map(item => ({ ...item, entered: false, skimmed: false, eyeHit: false })), phase: options.ready ? 'ready' : 'playing', result: null, score: 0, best: options.best ?? 0, combo: 0, currentLeg: 0, legGrades: [null, null, null], legStats: Array.from({ length: 3 }, () => ({ collected: 0, hits: 0 })), timeLeft: config.duration, events: [], serial: 0, tick, startTick: tick, paused: false };
}

function emit(state, kind, player, extra = {}) {
  state.events.push({ id: ++state.serial, kind, x: player.x, z: player.z, tick: state.tick, ...extra });
  if (state.events.length > 60) state.events.shift();
}

export function validateAction(state, id, action) {
  if (!action || typeof action !== 'object' || id !== state.selfId) return false;
  switch (action.type) {
    case 'restart': return true;
    case 'select_route': return (state.phase === 'ready' || Boolean(state.result)) && routeIds.includes(action.routeId) && (action.routeId !== 'daily' || action.seed == null || Boolean(parseSeed(action.seed)));
    case 'start': return !state.result;
    case 'toggle_pause': case 'collect_all': case 'complete_run': case 'force_loss': return state.phase === 'playing';
    case 'input': return !state.result && [action.throttle, action.steer].every(value => Number.isFinite(value) && Math.abs(value) <= 1);
    case 'brake': return !state.result && typeof action.down === 'boolean';
    default: return false;
  }
}

export function gradeLeg(collected, hits, total = 12) {
  const ratio = collected / total;
  if (ratio >= 0.85 && hits === 0) return 'S';
  if (ratio >= 0.70 || (ratio >= 0.85 && hits === 1)) return 'A';
  return ratio >= 0.45 ? 'B' : 'C';
}

function addScore(state, player, gain) {
  player.score += gain;
  state.score = player.score;
}

function pickup(state, player, item) {
  item.collected = true;
  player.lanterns++;
  state.legStats[item.leg].collected++;
  player.comboTicks = config.scoring.comboWindowTicks;
  state.combo = player.combo = Math.min(config.scoring.maxCombo, player.combo + 1);
  const gain = config.scoring[item.kind] * player.combo;
  addScore(state, player, gain);
  emit(state, 'pickup', player, { gain, combo: player.combo, lanterns: player.lanterns, lanternId: item.id, golden: item.kind === 'golden', x: item.x, z: item.z });
}

function settle(state, player, result, extra) {
  state.result = result;
  state.phase = result === 'win' ? 'win' : 'loss';
  emit(state, result, player, { score: state.score, ...extra });
}

function hit(state, player, reason) {
  if (state.tick < player.invulnUntil) return;
  player.hearts = Math.max(0, player.hearts - 1);
  state.combo = player.combo = player.comboTicks = 0;
  player.invulnUntil = state.tick + config.boat.invulnTicks;
  player.slowUntil = state.tick + 18;
  player.collisionCount++;
  state.legStats[state.currentLeg].hits++;
  emit(state, 'hit', player, { reason, hearts: player.hearts });
  if (!player.hearts) settle(state, player, 'capsize');
}

function finishLeg(state, player, recover) {
  const leg = state.currentLeg;
  const { hits, collected } = state.legStats[leg];
  const grade = state.legGrades[leg] = gradeLeg(collected, hits);
  const restored = recover && hits === 0 && player.hearts < config.boat.maxHearts;
  if (restored) { player.hearts++; emit(state, 'heart_restore', player, { leg, hearts: player.hearts }); }
  if (recover) state.currentLeg++;
  emit(state, 'leg_complete', player, { leg, grade, restored });
}

function progress(state, player) {
  while (state.currentLeg < 2 && player.z >= config.bridges[state.currentLeg]) finishLeg(state, player, true);
  if (player.z >= config.dockZ) {
    player.z = config.dockZ;
    finishLeg(state, player, false);
    const bonus = Math.ceil(state.timeLeft / meta.tickRate) * config.scoring.timeBonusPerSec + player.hearts * config.scoring.heartBonus;
    addScore(state, player, bonus);
    settle(state, player, 'win', { bonus });
  } else if (!state.timeLeft) settle(state, player, 'timeout');
}

function clampToBanks(route, player) {
  const center = getRiverCenter(route, player.z);
  const width = getRiverHalfWidth(route, player.z) - 1.4;
  const bounded = clamp(player.x, center - width, center + width);
  if (player.x !== bounded) {
    const inward = Math.sign(center - bounded);
    if (inward * player.heading < 0) player.heading *= -0.24;
    player.x = bounded;
  }
}

function advance(state, player) {
  const boat = config.boat;
  state.tick++;
  state.timeLeft = Math.max(0, config.duration - (state.tick - state.startTick));
  if (player.comboTicks > 0 && --player.comboTicks === 0) state.combo = player.combo = 0;
  const forward = boat.cruiseSpeed * (player.brake ? boat.brakeMultiplier : player.throttle > 0 ? 1 + player.throttle * (boat.surgeMultiplier - 1) : 1 + player.throttle * (1 - boat.brakeMultiplier));
  player.speed += (forward * (state.tick < player.slowUntil ? 0.45 : 1) - player.speed) * boat.accel;
  if (Math.abs(player.steer) < 0.05) player.heading *= 1 - boat.headingReturn;
  else player.heading = clamp(player.heading + player.steer * boat.turnRate * (player.brake ? 1.18 : 1), -boat.maxHeading, boat.maxHeading);
  let pushX = 0, boostZ = 0;
  for (const current of state.route.currents) {
    if (Math.abs(player.x - current.x) <= current.width / 2 && Math.abs(player.z - current.z) <= current.length / 2) {
      pushX += current.pushX;
      boostZ += current.boostZ;
    }
  }
  const lastZ = player.z;
  player.x += Math.sin(player.heading) * player.speed + pushX;
  player.z += Math.cos(player.heading) * player.speed + boostZ;
  clampToBanks(state.route, player);
  for (const whirl of state.whirlpools) {
    const dx = whirl.x - player.x, dz = whirl.z - player.z;
    const distance = Math.hypot(dx, dz);
    if (distance < whirl.radius) {
      whirl.entered = true;
      const pull = (1 - distance / whirl.radius) * 0.014;
      player.x += dx * pull;
      player.z = Math.max(lastZ, player.z + dz * pull);
      if (distance < whirl.eyeRadius && state.tick >= player.invulnUntil) {
        whirl.eyeHit = true;
        hit(state, player, 'whirlpool');
        if (state.result) return;
      }
    } else if (distance >= whirl.radius + 0.5 && whirl.entered) {
      if (!whirl.skimmed && !whirl.eyeHit) {
        whirl.skimmed = true;
        const gain = config.scoring.skim * Math.max(1, player.combo);
        addScore(state, player, gain);
        emit(state, 'skim', player, { gain, whirlpoolId: whirl.id });
      }
      whirl.entered = false;
    }
  }
  clampToBanks(state.route, player);
  if (state.tick >= player.invulnUntil) {
    for (const reef of state.route.reefs) {
      if (Math.hypot(reef.x - player.x, reef.z - player.z) < reef.radius * config.reefHitScale + 0.9) {
        hit(state, player, 'reef');
        if (state.result) return;
        break;
      }
    }
  }
  for (const item of state.lanterns) {
    if (!item.collected && Math.abs(item.z - player.z) < config.pickupRadius && Math.hypot(item.x - player.x, item.z - player.z) < config.pickupRadius) pickup(state, player, item);
  }
  progress(state, player);
}

export function applyAction(state, id, action) {
  const player = state.players[state.selfId];
  if (id == null) {
    if (action?.type === 'tick' && state.phase === 'playing' && !state.paused) advance(state, player);
    return state;
  }
  if (action?.type === 'input' && Number.isFinite(action.steer) && Number.isFinite(action.throttle) && (Math.abs(action.steer) > 1 || Math.abs(action.throttle) > 1)) {
    action = { type: 'input', steer: clamp(action.steer, -1, 1), throttle: clamp(action.throttle, -1, 1) };
  }
  if (!validateAction(state, id, action)) return state;
  switch (action.type) {
    case 'restart': return setup({}, [id], { routeId: state.routeId, seed: state.seed, best: Math.max(state.best, state.score) });
    case 'select_route': return setup({}, [id], { routeId: action.routeId, seed: action.seed, ready: true });
    case 'start': if (state.phase === 'ready') state.phase = 'playing'; break;
    case 'input': player.throttle = action.throttle; player.steer = action.steer; break;
    case 'brake': player.brake = action.down; break;
    case 'toggle_pause': state.paused = !state.paused; emit(state, state.paused ? 'pause' : 'resume', player); break;
    case 'collect_all': for (const item of state.lanterns) if (!item.collected) pickup(state, player, item); break;
    case 'complete_run': player.z = config.dockZ; progress(state, player); break;
    case 'force_loss': player.hearts = 0; settle(state, player, 'capsize'); break;
  }
  return state;
}

export function isGameOver(state) { return { over: Boolean(state.result), winners: state.result === 'win' ? [state.selfId] : [] }; }
export function viewFor(state) { return { ...state, rules: config }; }
export function summarize(state) {
  const player = state.players[state.selfId];
  return { phase: state.phase, result: state.result, lanterns: player.lanterns, score: state.score, combo: player.combo, timeLeft: state.timeLeft, collisions: player.collisionCount, hearts: player.hearts, legGrades: state.legGrades, routeId: state.routeId, seed: state.seed, tick: state.tick };
}

export function referenceRoute() {
  const state = setup();
  const player = state.players[state.selfId];
  const steps = [];
  while (!state.result) {
    const next = state.route.lanterns.find(item => item.z > player.z + 4);
    const target = next && next.z < player.z + 24 ? next.x : getRiverCenter(state.route, player.z + 8);
    let x = target;
    for (const item of [...state.route.reefs, ...state.route.whirlpools]) {
      if (item.z < player.z - 4 || item.z > player.z + 17) continue;
      const safe = (item.eyeRadius ?? item.radius * config.reefHitScale + 0.9) + 2;
      if (Math.abs(player.x - item.x) < safe || Math.abs(x - item.x) < safe) {
        x = item.x + safe * (player.x < item.x ? -1 : 1);
      }
    }
    const heading = clamp((x - player.x) * 0.15, -0.59, 0.59);
    const action = { type: 'input', throttle: 1, steer: clamp((heading - player.heading) * 5, -1, 1) };
    steps.push({ fromTick: state.tick + 1, toTick: state.tick + 1, action });
    applyAction(state, state.selfId, action);
    advance(state, player);
  }
  return steps;
}
