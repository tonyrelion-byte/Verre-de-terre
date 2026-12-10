const fs = require('fs');
const vm = require('vm');

function makeCtx() {
  return new Proxy({}, {
    get(t, p) {
      if (p === 'createImageData' || p === 'getImageData') {
        return (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
      }
      if (p === 'createLinearGradient' || p === 'createRadialGradient') {
        return () => ({ addColorStop() {} });
      }
      if (p === 'measureText') return () => ({ width: 0 });
      if (typeof p === 'string') return (...a) => {};
      return undefined;
    },
    set() { return true; },
  });
}

function makeEl(id) {
  const listeners = {};
  return {
    id, style: {}, dataset: {}, children: [],
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    textContent: '', innerHTML: '',
    addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
    removeEventListener() {},
    appendChild(c) { this.children.push(c); },
    querySelectorAll() { return []; },
    setPointerCapture() {},
    fire(ev, e) { (listeners[ev] || []).forEach(f => f(e)); },
  };
}

function makeCanvas() {
  const c = makeEl('canvas');
  c.width = 300; c.height = 150;
  c.getContext = () => makeCtx();
  return c;
}

const els = {};
global.document = {
  getElementById: id => (id === 'game' ? (els[id] ||= makeCanvas()) : (els[id] ||= makeEl(id))),
  createElement: tag => (tag === 'canvas' ? makeCanvas() : makeEl(tag)),
  querySelectorAll: () => [],
  addEventListener() {},
};
global.window = { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, addEventListener() {} };
global.addEventListener = () => {};
let rafCb = null;
global.requestAnimationFrame = cb => { rafCb = cb; };

let src = fs.readFileSync(__dirname + '/game.js', 'utf8');
src = src.replace(/\}\)\(\);\s*$/, fs.readFileSync(__dirname + '/test-snippet.js', 'utf8') + '\n})();\n');

try {
  vm.runInThisContext(src, { filename: 'game.js' });
} catch (e) {
  console.error('EXCEPTION:', e);
  process.exit(1);
}
