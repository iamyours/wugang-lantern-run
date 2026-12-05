export function createStorage(host = globalThis) {
  const memory = new Map();
  return {
    getItem(key) {
      key = String(key);
      if (memory.has(key)) return memory.get(key);
      try {
        const value = host.localStorage?.getItem(key) ?? null;
        if (value !== null) memory.set(key, value);
        return value;
      } catch { return null; }
    },
    setItem(key, value) {
      key = String(key);
      value = String(value);
      memory.set(key, value);
      try { host.localStorage?.setItem(key, value); } catch {}
    }
  };
}

export class MockAdapter {
  constructor() { this.name = 'standalone'; }
  hasOutboundLinksAllowed() { return this.name === 'standalone'; }
  isMutedByHost() { return false; }
}

class PortalStub extends MockAdapter {
  constructor(name, service) { super(); this.name = name; this.service = service; }
  isMutedByHost() {
    try { return Boolean(this.service.game?.settings?.muteAudio ?? this.service.settings?.muteAudio ?? this.service.muted ?? this.service.game?.settings?.disableAudio); }
    catch { return false; }
  }
}

export class PlatformSDK {
  #events = [];
  #sequence = 0;
  #initialized = false;
  #loaded = false;
  #playing = false;
  #activeSeconds = 0;
  #break = false;

  constructor(host = globalThis) {
    this.host = host;
    this.storage = createStorage(host);
    this.adapter = new MockAdapter();
  }

  #record(event, details = {}) {
    this.#events.push({ id: ++this.#sequence, event, ...details });
    if (this.#events.length > 64) this.#events.shift();
  }

  init() {
    if (this.#initialized) return this.adapter.name;
    this.#initialized = true;
    try {
      const poki = this.host.PokiSDK, crazy = this.host.CrazyGames?.SDK;
      if (poki) this.adapter = new PortalStub('poki', poki);
      else if (crazy) this.adapter = new PortalStub('crazygames', crazy);
    } catch {}
    this.#record('init', { adapter: this.adapter.name });
    return this.adapter.name;
  }

  loadingFinished() {
    if (!this.#loaded) { this.#loaded = true; this.#record('loadingFinished'); }
  }
  gameplayStart() {
    if (!this.#playing && !this.#break) { this.#playing = true; this.#record('gameplayStart'); }
  }
  gameplayStop(reason) {
    if (this.#playing) { this.#playing = false; this.#record('gameplayStop', { reason }); }
  }
  happyTime(reason) { this.#record('happyTime', { reason }); }
  recordActive(seconds) { if (this.#playing && Number.isFinite(seconds) && seconds > 0) this.#activeSeconds += seconds; }
  getLog() { return this.#events.map(event => ({ ...event })); }
  hasOutboundLinksAllowed() { return this.adapter.hasOutboundLinksAllowed(); }
  isMutedByHost() { return this.#break || this.adapter.isMutedByHost(); }

  async #mockBreak(event, details, onBreak) {
    this.#break = true;
    this.#record(event, { ...details, shown: false });
    try {
      onBreak?.(true);
      await Promise.resolve();
      return false;
    } finally {
      this.#break = false;
      onBreak?.(false);
    }
  }

  async commercialBreak({ routeId, reason, onBreak } = {}) {
    if (this.#playing || this.#break || this.#activeSeconds < 180 - 1e-8 || !routeId || routeId === 'daily' || !['rematch', 'next-route'].includes(reason)) return false;
    this.#activeSeconds = 0;
    return this.#mockBreak('commercialBreak', { reason, routeId }, onBreak);
  }

  async rewardedBreak(reward, { routeId, optedIn = false, onBreak } = {}) {
    if (this.#playing || this.#break || !optedIn || !routeId || routeId === 'daily' || reward !== 'second_wind') return false;
    return this.#mockBreak('rewardedBreak', { reward, routeId }, onBreak);
  }
}

export const createSDK = host => new PlatformSDK(host);
