'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Partita, validaQuiz } = require('../game');
const quiz = { titolo: 'Test', domande: [{ testo: 'Q?', testo_en: 'Q?', risposte: ['A','B','C','D'], risposte_en: ['A','B','C','D'], corretta: 0 }] };
test('validaQuiz richiede inglese', () => {
  assert.throws(() => validaQuiz({ titolo: 'X', domande: [{ testo: 'Q', risposte: ['A','B','C','D'], corretta: 0 }] }));
});
test('partita base', () => {
  const p = new Partita(quiz);
  const token = p.entra('Riccardo');
  p.comando('avvia');
  assert.equal(p.fase, 'domanda');
  assert.equal(p.rispondi(token, p.domanda.corretta, 0), true);
  assert.equal(p.fase, 'soluzione');
});
