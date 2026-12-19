'use strict';

const LETTERE = ['A', 'B', 'C', 'D'];
let orologio = null;

function el(tag, attrs = {}, ...figli) {
  const nodo = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') nodo.className = v;
    else if (k === 'style') nodo.setAttribute('style', v);
    else if (k.startsWith('on') && typeof v === 'function') nodo.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) nodo.setAttribute(k, '');
    else nodo.setAttribute(k, String(v));
  }
  const aggiungi = f => {
    if (f === null || f === undefined || f === false) return;
    if (Array.isArray(f)) f.forEach(aggiungi);
    else nodo.append(f instanceof Node ? f : document.createTextNode(String(f)));
  };
  figli.forEach(aggiungi);
  return nodo;
}

function contoAllaRovescia(elemento, stato) {
  clearInterval(orologio);
  if (!elemento) return;
  if (stato.fase === 'pausa') {
    elemento.textContent = Math.max(0, Math.ceil((stato.rimasti || 0) / 1000));
    return;
  }
  const fine = performance.now() + (stato.rimasti || 0);
  const aggiorna = () => {
    const sec = Math.max(0, Math.ceil((fine - performance.now()) / 1000));
    elemento.textContent = sec;
    if (sec <= 0) clearInterval(orologio);
  };
  aggiorna();
  orologio = setInterval(aggiorna, 150);
}
