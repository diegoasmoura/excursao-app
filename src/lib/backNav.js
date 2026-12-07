// O voltar do celular (e do navegador) volta uma tela ou fecha o popup aberto, em vez de sair do app.
// Cada tela e cada popup vira um passo do histórico. As mudanças no histórico entram numa fila:
// history.back() só termina no popstate, e um pushState antes disso bagunçaria a ordem.
import { useEffect, useRef } from 'react';

const steps = []; // os passos que o app pôs no histórico, do primeiro ao atual
const queue = []; // 'back' ou um estado para empilhar
const layers = []; // popups abertos, na ordem em que abriram: { id, close }
let waiting = false; // o app voltou sozinho e o popstate ainda não chegou
let timer = null;
let nextLayer = 1;
let onBack = () => {};

const top = () => steps[steps.length - 1] || {};

function run() {
  while (!waiting && queue.length) {
    const op = queue.shift();
    if (op === 'back') {
      waiting = true;
      timer = setTimeout(settle, 700); // segurança, se o popstate não vier
      history.back();
    } else {
      history.pushState(op, '');
    }
  }
}

function settle() {
  clearTimeout(timer);
  waiting = false;
  run();
}

function push(state) {
  const step = { ...state, n: steps.length };
  steps.push(step);
  queue.push(step);
  run();
}

function back() {
  steps.pop();
  queue.push('back');
  run();
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', (event) => {
    if (waiting) return settle(); // foi o próprio app que voltou
    const state = event.state || { n: 0 };
    steps.length = Math.min(steps.length, state.n ?? 0);
    steps.push(state);
    // fecha os popups abertos depois deste passo
    const keep = state.layer || 0;
    for (let i = layers.length - 1; i >= 0; i -= 1) {
      if (layers[i].id > keep) layers.splice(i, 1)[0].close.current?.();
    }
    onBack(state);
  });
}

/** Começa o histórico do app na tela dada (ao abrir e ao entrar de novo). */
export function startNav(screen) {
  const step = { ...screen, n: 0 };
  steps.length = 0;
  steps.push(step);
  history.replaceState(step, '');
}

/** O que fazer quando a pessoa aperta voltar: recebe a tela daquele passo. */
export function setNavBack(handler) {
  onBack = handler;
}

/** Abre uma tela nova: vira um passo do histórico. */
export function navigate(screen) {
  dropClosingLayers();
  push(screen);
}

// trocar de tela fecha os popups da tela de antes: tira os passos deles antes de empilhar
function dropClosingLayers() {
  while (top().layer && steps.length > 1) {
    const index = layers.findIndex((layer) => layer.id === top().layer);
    if (index >= 0) layers.splice(index, 1);
    back();
  }
}

/** Volta um passo se o passo de baixo é a tela pedida; se não, empilha a tela. */
export function navigateTo(screen) {
  dropClosingLayers();
  const below = steps[steps.length - 2];
  if (below && below.screen === screen.screen && (below.tripId ?? null) === (screen.tripId ?? null)) {
    back();
  } else {
    push(screen);
  }
}

/** Popup aberto: voltar fecha. Fechar pelo botão tira o passo do histórico. */
export function useBackLayer(onClose) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!onClose) return undefined;
    const id = nextLayer;
    nextLayer += 1;
    const { screen, tripId } = top();
    push({ screen, tripId, layer: id });
    const layer = { id, close };
    layers.push(layer);
    return () => {
      const index = layers.indexOf(layer);
      if (index < 0) return; // já fechou pelo voltar
      layers.splice(index, 1);
      // só volta se nada foi aberto por cima depois; se foi, o passo fica e vale como a tela de baixo
      if (top().layer === id) back();
    };
  }, [Boolean(onClose)]);
}
