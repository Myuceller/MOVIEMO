'use strict';

self.importScripts('./glass-figure-renderer.js');

let canvas = null;
let renderer = null;
let isStopped = false;

function destroyRenderer() {
  if (isStopped) return;
  isStopped = true;
  if (canvas) canvas.removeEventListener('webglcontextlost', handleContextLost);
  try {
    if (renderer) renderer.destroy();
  } finally {
    renderer = null;
    canvas = null;
  }
}

function reportFailure() {
  if (isStopped) return;
  try {
    destroyRenderer();
  } finally {
    self.postMessage({ type: 'error' });
  }
}

function handleContextLost() {
  reportFailure();
}

self.addEventListener('message', (event) => {
  if (isStopped) return;
  const message = event.data;
  try {
    switch (message.type) {
      case 'init':
        if (renderer) throw new Error('Glass figure renderer already initialized');
        canvas = message.canvas;
        canvas.addEventListener('webglcontextlost', handleContextLost);
        renderer = self.createGlassFigureRenderer(canvas, message.accent, true);
        if (!renderer) {
          reportFailure();
          return;
        }
        self.postMessage({ type: 'ready' });
        break;
      case 'draw': {
        if (!renderer) throw new Error('Glass figure renderer not initialized');
        const startedAt = performance.now();
        renderer.draw(message.frame);
        renderer.finish();
        self.postMessage({ type: 'drawn', durationMs: performance.now() - startedAt });
        break;
      }
      case 'destroy':
        destroyRenderer();
        break;
    }
  } catch {
    reportFailure();
  }
});
