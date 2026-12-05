import { applyAction, config, meta, setup, summarize, validateAction, viewFor } from './logic.js';
import { dailySeed, parseSeedFromLocation, routeIds, routeNames, validateRoute } from './routes.js';
import { createScene } from './scene.js';
import { createAudio } from './audio.js';
import { createSDK } from './sdk.js';
import { copyText, downloadShareCard, formatShareText } from './share.js';

const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map(element => [element.id, element]));
const routeButtons = [...document.querySelectorAll('[data-route]')];
const archPips = [...ui.arches.children];
const heartPips = [...ui.hearts.children];
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const sdk = createSDK();
sdk.init();
const audio = createAudio();
const today = dailySeed();
const urlSeed = sdk.hasOutboundLinksAllowed() ? parseSeedFromLocation(location) : null;
const bestKey = (route, seed) => `wugang.best.${route === 'daily' ? seed : route}`;
const readBest = (route, seed) => {
  const value = Number(sdk.storage.getItem(bestKey(route, seed)));
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
};
for (const button of routeButtons) {
  const badge = document.createElement('small');
  badge.className = 'route-best'; badge.hidden = true;
  button.append(badge);
}
let state = setup({}, [], { routeId: 'daily', seed: urlSeed ?? today, ready: true, best: readBest('daily', urlSeed ?? today) });
let scene;
try { scene = createScene(ui.game, { reducedMotion: motion.matches }); } catch { scene = null; }
const number = new Intl.NumberFormat('en-US');
const liveKeys = new Set(['a', 'd', 'w', 's', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' ']);
const frameStep = 1000 / meta.tickRate;
const keys = new Set();
let pointer = null, testInput = null, lastFrame, accumulator = 0, eventId = 0, toastUntil = 0, finished = false, blocked = false, transitioning = false;
let muted = sdk.storage.getItem('wugang.muted') === '1';
let rendered = false, fps = 0, frames = 0, fpsFrom = 0;
const previous = { x: 0, z: 0, heading: 0 }, position = { ...previous };
const player = () => state.players[state.selfId];
const active = () => !blocked && !transitioning && state.phase === 'playing' && !state.paused;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const text = (node, value) => { if (node.textContent !== value) node.textContent = value; };
const attribute = (node, name, value) => { if (node.getAttribute(name) !== value) node.setAttribute(name, value); };

function triggerFlash(kind) {
  if (!ui.atmosphere || motion.matches) return;
  delete ui.atmosphere.dataset.flash;
  void ui.atmosphere.offsetWidth;
  ui.atmosphere.dataset.flash = kind;
}

function updateMute() {
  const silent = muted || sdk.isMutedByHost();
  audio.setMuted(silent);
  if (ui.mute.getAttribute('aria-pressed') !== String(silent)) {
    ui.mute.setAttribute('aria-pressed', String(silent));
    ui.mute.setAttribute('aria-label', silent ? 'Unmute' : 'Mute');
    ui.mute.title = silent ? 'Unmute (M)' : 'Mute (M)';
    ui.mute.firstElementChild.textContent = silent ? '🔇' : '🔊';
  }
}

function clearInput() {
  keys.clear(); testInput = null;
  if (pointer) {
    const id = pointer.id;
    pointer = null;
    if (ui.game.hasPointerCapture(id)) ui.game.releasePointerCapture(id);
  }
  state = applyAction(state, state.selfId, { type: 'input', throttle: 0, steer: 0 });
  state = applyAction(state, state.selfId, { type: 'brake', down: false });
}

function snapPosition() {
  const boat = player();
  previous.x = boat.x; previous.z = boat.z; previous.heading = boat.heading;
}

function activate({ gesture = false, focus = false } = {}) {
  if (blocked || transitioning || state.result) return;
  if (gesture) audio.unlock();
  if (state.paused) state = applyAction(state, state.selfId, { type: 'toggle_pause' });
  else if (state.phase === 'ready') state = applyAction(state, state.selfId, { type: 'start' });
  sdk.gameplayStart(); audio.setActive(true); updateMute();
  if (focus) ui.game.focus({ preventScroll: true });
  updateHUD();
}

function pause(reason, focus = false) {
  clearInput(); accumulator = 0; snapPosition(); audio.suspend();
  if (state.phase === 'playing' && !state.paused) {
    state = applyAction(state, state.selfId, { type: 'toggle_pause' });
    sdk.gameplayStop(reason);
  }
  updateHUD();
  if (focus && !ui.paused.hidden) ui.resume.focus({ preventScroll: true });
}

function togglePause() {
  if (state.phase !== 'playing' || blocked) return;
  if (state.paused) activate({ gesture: true, focus: true });
  else pause('pause', true);
}

function toggleMute() {
  muted = !muted;
  sdk.storage.setItem('wugang.muted', muted ? '1' : '0');
  if (!muted && active()) audio.unlock();
  updateMute();
}

function chooseRoute(routeId, seed = routeId === 'daily' ? urlSeed ?? today : undefined) {
  const next = applyAction(state, state.selfId, { type: 'select_route', routeId, seed });
  if (next === state) return false;
  changeState(next);
  return true;
}

function changeState(next) {
  clearInput();
  state = next;
  state.best = Math.max(next.best, readBest(next.routeId, next.seed));
  if (ui.settlement.open) ui.settlement.close();
  ui['share-status'].textContent = '';
  ui['copy-manual'].hidden = true;
  finished = false; eventId = 0; accumulator = 0; toastUntil = 0;
  snapPosition(); scene?.reset(state.route);
  renderRouteBests();
  updateHUD();
}

function renderRouteBests() {
  for (const button of routeButtons) {
    const best = readBest(button.dataset.route, state.routeId === 'daily' ? state.seed : urlSeed ?? today);
    const badge = button.lastElementChild;
    badge.hidden = best === 0;
    badge.textContent = best ? `Best ${number.format(best)}` : '';
  }
}

function rematch(reason = 'rematch', routeId, gesture = false) {
  if (blocked || transitioning || (!state.result && reason !== 'diagnostic')) return;
  if (gesture) audio.unlock();
  const restart = () => {
    if (blocked) return;
    transitioning = false;
    if (routeId) chooseRoute(routeId, routeId === 'daily' ? today : undefined);
    else changeState(applyAction(state, state.selfId, { type: 'restart' }));
    activate({ gesture, focus: gesture });
  };
  const nextDaily = routeId === 'daily' || state.routeId === 'daily';
  if (!nextDaily && state.result && ['rematch', 'next-route'].includes(reason)) {
    transitioning = true;
    sdk.commercialBreak({ routeId: state.routeId, reason, onBreak(on) { if (on) { clearInput(); audio.suspend(); } updateMute(); } }).then(restart, restart);
  } else restart();
}

function updateHUD() {
  const boat = player();
  const seconds = Math.ceil(state.timeLeft / meta.tickRate);
  ui.hud.hidden = blocked;
  ui.welcome.hidden = blocked || state.phase !== 'ready';
  ui['controls-hint'].hidden = blocked || state.paused || Boolean(state.result);
  ui.paused.hidden = blocked || !state.paused;
  ui.pause.disabled = blocked || state.phase !== 'playing';
  attribute(ui.pause, 'aria-pressed', String(state.paused));
  attribute(ui.pause, 'aria-label', state.paused ? 'Resume' : 'Pause');
  text(ui.pause.firstElementChild, state.paused ? '▶' : '❚❚');
  text(ui.leg, `Leg ${state.currentLeg + 1}/3`);
  text(ui.timer, `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
  ui.timer.classList.toggle('urgent', seconds < 15 && !state.result && !state.paused);
  text(ui.lanterns, `${boat.lanterns}/36`);
  ui.combo.hidden = boat.combo < 2;
  text(ui.combo, `×${boat.combo}`);
  ui.combo.dataset.tier = String(boat.combo);
  ui.combo.style.setProperty('--combo-pct', String(clamp(boat.comboTicks / config.scoring.comboWindowTicks, 0, 1)));
  if (ui.atmosphere) ui.atmosphere.dataset.combo = boat.combo >= 3 ? String(boat.combo) : '0';
  document.body.classList.toggle('sailing', state.phase === 'playing' && !state.paused && !state.result && state.tick > 90);
  text(ui.score, number.format(state.score));
  attribute(ui.hearts, 'aria-label', `${boat.hearts} of 3 hearts`);
  archPips.forEach((pip, index) => pip.classList.toggle('done', Boolean(state.legGrades[index])));
  heartPips.forEach((pip, index) => pip.classList.toggle('empty', index >= boat.hearts));
  for (const button of routeButtons) attribute(button, 'aria-pressed', String(button.dataset.route === state.routeId));
  ui.toast.hidden = blocked || state.paused || Boolean(state.result) || state.tick >= toastUntil;
}

function settle() {
  if (finished || blocked) return;
  finished = true;
  clearInput();
  snapPosition();
  sdk.gameplayStop(state.result); audio.setActive(false);
  if (state.result === 'win') sdk.happyTime('harbor');
  const result = summarize(state);
  const newBest = result.score > state.best;
  state.best = Math.max(state.best, result.score);
  if (newBest) sdk.storage.setItem(bestKey(state.routeId, state.seed), state.best);
  ui['result-title'].textContent = { win: 'Harbor Reached!', timeout: 'Time Up', capsize: 'Hull Damaged' }[result.result];
  ui['result-route'].textContent = result.routeId === 'daily' ? result.seed : routeNames[result.routeId];
  ui['result-score'].textContent = number.format(result.score);
  ui['result-best'].textContent = newBest ? 'NEW BEST!' : `Best: ${number.format(state.best)}`;
  ui['result-lanterns'].textContent = `${result.lanterns}/36 lanterns`;
  ui['result-hearts'].textContent = '♥'.repeat(result.hearts) + '♡'.repeat(3 - result.hearts);
  ui['result-hearts'].setAttribute('aria-label', `${result.hearts} of 3 hearts`);
  ui['leg-grades'].replaceChildren(...result.legGrades.map((grade, index) => {
    const stamp = document.createElement('span'), label = document.createElement('small'), value = document.createElement('b');
    stamp.className = 'stamp'; stamp.dataset.grade = grade ?? '—';
    label.textContent = `Leg ${index + 1}`;
    value.textContent = grade ?? '—';
    stamp.append(label, value);
    return stamp;
  }));
  ui['save-card'].hidden = !sdk.hasOutboundLinksAllowed();
  ui['challenge-link'].hidden = state.routeId !== 'daily' || !sdk.hasOutboundLinksAllowed();
  if (!ui.settlement.open) ui.settlement.showModal();
  updateHUD();
}

function handleEvents() {
  for (const event of state.events) {
    if (event.id <= eventId) continue;
    eventId = event.id;
    scene?.onEvent(event); audio.cue(event.kind, event);
    let toast, toastKind = 'pickup';
    if (event.kind === 'pickup') {
      toast = `+${number.format(event.gain)}${event.golden ? ' · Golden lotus' : ''}`;
      toastKind = event.golden ? 'golden' : 'pickup';
      if (event.golden) triggerFlash('golden');
      ui.combo.classList.remove('pop');
      if (!motion.matches) { void ui.combo.offsetWidth; ui.combo.classList.add('pop'); }
    } else if (event.kind === 'skim') {
      toast = `Skim +${number.format(event.gain)}`;
      toastKind = 'skim';
      triggerFlash('skim');
    } else if (event.kind === 'leg_complete') {
      if (event.grade === 'S') sdk.happyTime(`leg-${event.leg + 1}`);
      toast = `Leg ${event.leg + 1} · ${event.grade}${event.restored ? '  ·  Heart restored ♥' : ''}`;
      toastKind = 'bridge';
      triggerFlash('bridge');
    } else if (event.kind === 'heart_restore') {
      toast = 'Heart restored ♥';
      toastKind = 'golden';
    } else if (event.kind === 'hit') {
      toast = event.reason === 'reef' ? 'Reef hit · −1 ♥' : 'Vortex eye · −1 ♥';
      toastKind = 'hit';
      triggerFlash('hit');
    }
    if (toast) {
      ui.toast.dataset.kind = toastKind;
      ui.toast.textContent = toast;
      toastUntil = state.tick + (event.kind === 'leg_complete' ? 66 : 30);
    }
  }
  if (state.result) settle();
}

function input() {
  if (testInput) return testInput;
  const held = (...values) => values.some(value => keys.has(value));
  let steer = Number(held('d', 'arrowright')) - Number(held('a', 'arrowleft'));
  let throttle = Number(held('w', 'arrowup')) - Number(held('s', 'arrowdown'));
  let brake = keys.has(' ');
  if (pointer) {
    const relative = difference => clamp(Math.sign(difference) * Math.max(0, Math.abs(difference) - 6) / 84, -1, 1);
    steer = relative(pointer.dx);
    throttle = relative(-pointer.dy);
    brake ||= pointer.dy > 45;
  }
  return { steer, throttle, brake };
}

function simulate() {
  snapPosition();
  const { steer, throttle, brake } = input();
  applyAction(state, state.selfId, { type: 'input', steer, throttle });
  applyAction(state, state.selfId, { type: 'brake', down: brake });
  applyAction(state, null, { type: 'tick' });
  sdk.recordActive(1 / meta.tickRate);
}

function loop(now) {
  const delta = Math.min(100, Math.max(0, now - (lastFrame ?? now)));
  lastFrame = now;
  if (active()) {
    const previousTick = state.tick;
    accumulator += delta;
    while (accumulator >= frameStep && active()) { accumulator -= frameStep; simulate(); }
    if (state.tick !== previousTick) { handleEvents(); updateHUD(); }
    const boat = player();
    let near = 0;
    for (const whirl of state.whirlpools) {
      const distance = Math.hypot(whirl.x - boat.x, whirl.z - boat.z);
      near = Math.max(near, 1 - distance / (whirl.radius + 7));
    }
    audio.setProximity(near);
    let nearBridge = 0;
    for (const archZ of config.bridges) {
      nearBridge = Math.max(nearBridge, 1 - Math.abs(archZ - boat.z) / 18);
    }
    audio.setMotion?.({ speed: boat.speed / config.boat.cruiseSpeed, nearBridge });
  }
  updateMute();
  if (scene && !blocked) {
    const boat = player();
    const alpha = active() ? accumulator / frameStep : 1;
    position.x = previous.x + (boat.x - previous.x) * alpha;
    position.z = previous.z + (boat.z - previous.z) * alpha;
    position.heading = previous.heading + (boat.heading - previous.heading) * alpha;
    if (scene.draw(state, position, state.paused || document.hidden ? 0 : delta / 1000)) {
      if (!rendered) { rendered = true; sdk.loadingFinished(); }
      if (!fpsFrom) fpsFrom = now;
      frames++;
      if (now - fpsFrom >= 1000) { fps = Math.round(frames * 1000 / (now - fpsFrom)); frames = 0; fpsFrom = now; }
    }
  }
  requestAnimationFrame(loop);
}

function fallback(lost = false) {
  blocked = true;
  pause(lost ? 'context-lost' : 'webgl-unavailable');
  if (ui.settlement.open) ui.settlement.close();
  if (lost) ui['fallback-message'].textContent = 'The graphics context was lost. Reload to return to the river.';
  ui.game.hidden = true;
  ui['webgl-fallback'].hidden = false;
  updateHUD();
}

function sendAction(action) {
  if (!action || blocked) return false;
  if (action.type === 'start') { activate(); return true; }
  if (action.type === 'restart') { rematch('diagnostic'); return true; }
  if (action.type === 'select_route') return chooseRoute(action.routeId, action.seed);
  if (action.type === 'toggle_pause') {
    if (!validateAction(state, state.selfId, action)) return false;
    if (state.paused) activate(); else pause('pause');
    return true;
  }
  if (action.type === 'win') action = { type: 'complete_run' };
  if (action.type === 'input') {
    if (![action.steer, action.throttle].every(Number.isFinite)) return false;
    testInput = { steer: clamp(action.steer, -1, 1), throttle: clamp(action.throttle, -1, 1), brake: testInput?.brake ?? false };
    return true;
  }
  if (!validateAction(state, state.selfId, action)) return false;
  if (action.type === 'brake') testInput = { steer: testInput?.steer ?? 0, throttle: testInput?.throttle ?? 0, brake: action.down };
  state = applyAction(state, state.selfId, action);
  handleEvents(); updateHUD();
  return true;
}

function runSelfTests() {
  const tests = [];
  const sample = setup({}, ['probe'], { routeId: 'daily', seed: 'WG-20261205' });
  tests.push(['daily route', validateRoute(sample.route).valid]);
  for (let index = 0; index < 150; index++) applyAction(sample, null, { type: 'tick' });
  tests.push(['cruise starter line', sample.players.probe.lanterns === 4]);
  applyAction(sample, 'probe', { type: 'toggle_pause' });
  applyAction(sample, null, { type: 'tick' });
  tests.push(['pause keeps tick', sample.tick === 150]);
  const reset = applyAction(sample, 'probe', { type: 'restart' });
  tests.push(['restart retains seed and best', reset.seed === sample.seed && reset.best === sample.score && reset.score === 0]);
  applyAction(reset, 'probe', { type: 'complete_run' });
  tests.push(['settles at harbor', reset.result === 'win' && reset.legGrades.every(grade => grade === 'C')]);
  return { passed: tests.every(([, passed]) => passed), checks: tests.map(([name, passed]) => ({ name, passed })) };
}

window.__omGame = {
  getState: () => structuredClone(viewFor(state)),
  getStats: () => ({ fps, tick: state.tick, webgl: !blocked, ...scene?.getStats() }),
  sendAction, runSelfTests, getSdkLog: () => sdk.getLog()
};

for (const button of routeButtons) button.addEventListener('click', () => chooseRoute(button.dataset.route));
ui.start.addEventListener('click', () => activate({ gesture: true, focus: true }));
ui.resume.addEventListener('click', togglePause);
ui.pause.addEventListener('click', togglePause);
ui.mute.addEventListener('click', toggleMute);
ui.again.addEventListener('click', () => rematch('rematch', undefined, true));
ui['next-route'].addEventListener('click', () => {
  const routes = routeIds.slice(1);
  rematch('next-route', routes[(routes.indexOf(state.routeId) + 1) % routes.length], true);
});
ui.daily.addEventListener('click', () => rematch('daily', 'daily', true));
ui.settlement.addEventListener('cancel', event => event.preventDefault());
ui['try-again'].addEventListener('click', () => location.reload());
async function share(text, confirmation) {
  const round = state;
  const copied = await copyText(text);
  if (state !== round) return;
  if (copied) {
    ui['copy-manual'].hidden = true;
    ui['share-status'].textContent = confirmation;
  } else if (ui.settlement.open) {
    ui['copy-manual'].hidden = false;
    ui['copy-manual'].value = text;
    ui['copy-manual'].select();
    ui['share-status'].textContent = 'Clipboard blocked. Select and copy the text below.';
  }
}
ui['copy-result'].addEventListener('click', () => share(formatShareText(summarize(state)), 'Result copied.'));
ui['challenge-link'].addEventListener('click', () => {
  if (!sdk.hasOutboundLinksAllowed() || state.routeId !== 'daily') return;
  const url = new URL(location.href);
  url.hash = '';
  url.searchParams.set('seed', state.seed);
  share(url.toString(), 'Challenge link copied.');
});
ui['save-card'].addEventListener('click', () => {
  ui['share-status'].textContent = downloadShareCard(summarize(state), sdk) ? 'Share card created.' : 'Could not save the share card.';
});

addEventListener('keydown', event => {
  if (blocked || event.altKey || event.metaKey || event.ctrlKey || event.target.closest?.('textarea, input, [contenteditable]')) return;
  const key = event.key.toLowerCase();
  if (event.target.closest?.('button') && (key === ' ' || key === 'enter')) return;
  if (key === 'p' || key === 'escape' || key === 'm' || (key === 'r' && state.result)) {
    if (key === 'escape' && state.result) return;
    event.preventDefault();
    if (event.repeat) return;
    if (key === 'm') toggleMute();
    else if (key === 'r') rematch('rematch', undefined, true);
    else togglePause();
    return;
  }
  if ((!liveKeys.has(key) && key !== 'enter') || state.result) return;
  event.preventDefault();
  if (state.phase === 'ready') {
    activate({ gesture: true, focus: true });
    if (key === ' ' || key === 'enter') return;
  }
  if (!active() || key === 'enter' || (key === ' ' && event.repeat && !keys.has(key))) return;
  if (!event.repeat) audio.unlock();
  testInput = null; keys.add(key);
});
addEventListener('keyup', event => keys.delete(event.key.toLowerCase()));

ui.game.addEventListener('pointerdown', event => {
  if (blocked || transitioning || pointer || !event.isPrimary || event.button !== 0 || state.paused || state.result) return;
  event.preventDefault();
  activate({ gesture: true });
  testInput = null;
  pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0 };
  ui.game.setPointerCapture(event.pointerId);
});
ui.game.addEventListener('pointermove', event => {
  if (pointer?.id !== event.pointerId) return;
  pointer.dx = event.clientX - pointer.x; pointer.dy = event.clientY - pointer.y;
  if (Math.abs(pointer.dx) > 110) { pointer.dx = Math.sign(pointer.dx) * 110; pointer.x = event.clientX - pointer.dx; }
  if (Math.abs(pointer.dy) > 110) { pointer.dy = Math.sign(pointer.dy) * 110; pointer.y = event.clientY - pointer.dy; }
});
ui.game.addEventListener('pointerup', event => { if (pointer?.id === event.pointerId) pointer = null; });
ui.game.addEventListener('pointercancel', () => pause('pointercancel'));
ui.game.addEventListener('lostpointercapture', event => { if (pointer?.id === event.pointerId) pause('pointer-capture'); });
ui.game.addEventListener('webglcontextlost', event => { event.preventDefault(); fallback(true); });
addEventListener('blur', () => pause('blur'));
document.addEventListener('visibilitychange', () => { if (document.hidden) pause('hidden'); });
addEventListener('resize', () => scene?.resize());
motion.addEventListener('change', event => scene?.setReducedMotion(event.matches));

if (scene) { scene.resize(); scene.reset(state.route); }
else fallback();
renderRouteBests();
updateMute(); updateHUD();
requestAnimationFrame(loop);
