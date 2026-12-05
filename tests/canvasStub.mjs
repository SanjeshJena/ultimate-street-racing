// Minimal DOM canvas stub so procedural textures can be built in Node (no pixels are produced).
const grad = () => ({ addColorStop() {} });
const ctx2d = () => new Proxy({}, {
  get: (t, k) => (k in t ? t[k] : k === 'createLinearGradient' || k === 'createRadialGradient' ? grad : () => {}),
  set: (t, k, v) => { t[k] = v; return true; },
});
if (!globalThis.document) {
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d(), style: {} }) };
}
