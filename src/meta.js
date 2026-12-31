// What survives death: coins, the snakes you own, and your bloodline upgrades.
export const SNAKES = [
  { id: 'boa', price: 0, dmg: 1, hp: 1, speed: 1, size: 1, trait: 'Where every hunter starts.' },
  { id: 'sidewinder', price: 150, dmg: 1.35, hp: 1.05, speed: 1.1, size: 0.92, trait: 'Quick across loose sand.' },
  { id: 'rattler', price: 500, dmg: 1.8, hp: 1.3, speed: 1.02, size: 1.08, venom: 0.5, trait: 'Bites leave venom behind.' },
  { id: 'cobra', price: 1200, dmg: 2.4, hp: 1.5, speed: 1.06, size: 1.15, venom: 0.9, trait: 'Strong venom that slows prey.' },
  { id: 'mamba', price: 3000, dmg: 3.2, hp: 1.6, speed: 1.2, size: 1.05, venom: 1.1, trait: 'The fastest snake alive.' },
  { id: 'albino', price: 7500, dmg: 4.5, hp: 3.4, speed: 1.1, size: 1.4, gulp: 0.06, trait: 'Huge. Swallows bigger prey whole.' },
  { id: 'taipan', price: 18000, dmg: 6, hp: 3.2, speed: 1.15, size: 1.2, venom: 2, trait: 'The deadliest venom on Earth.' },
  { id: 'titanoboa', price: 45000, dmg: 9, hp: 6, speed: 1.06, size: 1.9, gulp: 0.12, trait: 'Extinct for 58 million years. Not today.' },
];
export const LINE = [
  { id: 'bite', name: 'Sharper bite', per: '+10% damage', base: 40, grow: 1.42, max: 40 },
  { id: 'health', name: 'Thicker hide', per: '+10% health', base: 35, grow: 1.42, max: 40 },
  { id: 'start', name: 'Bigger hatchling', per: '+1 starting level', base: 90, grow: 1.9, max: 15 },
  { id: 'coin', name: 'Gold sense', per: '+12% coins', base: 60, grow: 1.55, max: 25 },
];
const blank = () => ({ v: 1, coins: 0, owned: ['boa'], pick: 'boa', line: {}, runs: 0, earned: 0 });
export class Meta {
  constructor(store) { this.store = store; const s = store.get('meta'); this.d = s?.v === 1 ? { ...blank(), ...s } : blank(); if (!this.d.owned.includes('boa')) this.d.owned.unshift('boa'); if (!this.owns(this.d.pick)) this.d.pick = 'boa'; }
  save() { this.store.set('meta', this.d); }
  get coins() { return Math.floor(this.d.coins); }
  owns(id) { return this.d.owned.includes(id); }
  choose(id) { if (!this.owns(id)) return false; this.d.pick = id; this.save(); return true; }
  buySnake(id) { const s = SNAKES.find((x) => x.id === id); if (!s || this.owns(id) || this.coins < s.price) return false; this.d.coins -= s.price; this.d.owned.push(id); this.d.pick = id; this.save(); return true; }
  rank(id) { return this.d.line[id] || 0; }
  cost(id) { const u = LINE.find((x) => x.id === id), n = this.rank(id); return n >= u.max ? Infinity : Math.round((u.base * u.grow ** n) / 5) * 5; }
  buyLine(id) { const c = this.cost(id); if (this.coins < c) return false; this.d.coins -= c; this.d.line[id] = this.rank(id) + 1; this.save(); return true; }
  bank(n) { n = Math.max(0, Math.round(n)); this.d.coins += n; this.d.earned += n; this.d.runs++; this.save(); return n; }
  boost() { return { bite: 1 + 0.1 * this.rank('bite'), hp: 1 + 0.1 * this.rank('health'), coin: 1 + 0.12 * this.rank('coin'), start: this.rank('start') }; }
}
