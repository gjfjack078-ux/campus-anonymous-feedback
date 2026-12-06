// Run the real animation with a controlled clock and canvas/DOM boundaries.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../public/login-particles.js'), 'utf8');

function animation({ reduced = false, fine = false } = {}) {
  let now = 0, nextId = 0, writes = 0, shadows = 0, sprites = 0;
  const frames = new Map(), events = {}, images = [];
  const context = {
    clearRect() { images.length = 0; }, setTransform() {}, beginPath() {}, arc() {}, fill() {},
    save() {}, restore() {}, translate() {}, rotate() {}, moveTo() {}, lineTo() {}, closePath() {}, stroke() {},
    createLinearGradient() { return { addColorStop() {} }; },
    drawImage(...args) { images.push(args); }
  };
  Object.defineProperty(context, 'shadowBlur', { set(v) { if (v > 0) shadows++; } });
  function element() {
    return {
      style: new Proxy({ setProperty() { writes++; } }, { set(o, k, v) { writes++; o[k] = v; return true; } }),
      classList: { contains() { return true; }, add() {} }, setAttribute() {},
      getBoundingClientRect() { return { left: 300, top: 200, width: 500, height: 400 }; }
    };
  }
  const canvas = { ...element(), getContext: () => context };
  const card = element(), aurora = element();
  const document = {
    hidden: false, getElementById: () => canvas,
    querySelector: s => s === '.auth-card' ? card : s === '.aurora' ? aurora : null,
    createElement(tag) {
      if (tag !== 'canvas') return element();
      sprites++;
      return { getContext: () => ({ ...context, shadowBlur: 0 }) };
    },
    body: { appendChild() {} }, addEventListener: (n, f) => { events[n] = f; }
  };
  const window = {
    innerWidth: 1280, innerHeight: 800, devicePixelRatio: 2,
    matchMedia: q => ({ matches: q.includes('reduced-motion') ? reduced : fine }),
    addEventListener: (n, f) => { events[n] = f; }
  };
  const math = Object.create(Math); math.random = () => 0.5;
  vm.runInNewContext(source, { document, window, Math: math, performance: { now: () => now },
    requestAnimationFrame: f => { frames.set(++nextId, f); return nextId; },
    cancelAnimationFrame: id => frames.delete(id) });
  return {
    tick(ms) { now += ms; const pending = [...frames.values()]; frames.clear(); pending.forEach(f => f(now)); },
    hide(hidden) { document.hidden = hidden; events.visibilitychange(); },
    pointer(x, y) { events.mousemove({ clientX: x, clientY: y }); },
    get cardTransform() { return card.style.transform; },
    get pending() { return frames.size; }, get writes() { return writes; },
    get shadows() { return shadows; }, get sprites() { return sprites; },
    get images() { return images; }
  };
}

test('particle glow is cached instead of blurred again on each frame', () => {
  const a = animation(); a.tick(16); const cached = a.sprites;
  a.tick(16);
  assert.ok(a.images.length > 0, 'particles should still be drawn');
  assert.ok(a.shadows <= 2, 'only the single plane shadow may be computed per frame, not every particle');
  assert.equal(a.sprites, cached, 'reuse cached glow images');
});

test('quick hide/show keeps exactly one animation loop', () => {
  const a = animation();
  a.hide(true); assert.equal(a.pending, 0, 'cancel the pending hidden frame');
  a.hide(false); a.tick(16);
  assert.equal(a.pending, 1);
});

test('stationary pointer stops repeated card and background style writes', () => {
  const a = animation({ fine: true }); a.tick(16); const writes = a.writes;
  for (let i = 0; i < 20; i++) a.tick(16);
  assert.equal(a.writes, writes);
});

test('reduced motion draws particles without starting an animation loop', () => {
  const a = animation({ reduced: true });
  assert.equal(a.pending, 0);
  assert.ok(a.images.length > 0);
});

test('pointer response over the same time is consistent at 60 and 120 Hz', () => {
  function run(hz) {
    const a = animation({ fine: true });
    a.pointer(1000, 500);
    for (let i = 0; i < hz; i++) a.tick(1000 / hz);
    return a.cardTransform;
  }
  assert.equal(run(60), run(120));
});
