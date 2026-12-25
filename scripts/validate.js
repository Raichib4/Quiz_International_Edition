'use strict';
const fs = require('fs');
const path = require('path');
const { validaQuiz } = require('../game');
const dirs = ['domande', 'domande-scuola'].map(d => path.join(__dirname, '..', d));
const files = dirs.flatMap(dir => fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort().map(file => ({ dir, file })) : []);
const viste = new Map();
let totale = 0;
let duplicati = 0;
for (const { dir, file } of files) {
  if (!/^[a-z0-9-]+__[a-z0-9-]+__(base|medio|difficile)__it-en\.json$/.test(file)) {
    throw new Error(`${file}: naming convention non rispettata`);
  }
  const quiz = validaQuiz(JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')));
  totale += quiz.domande.length;
  for (const d of quiz.domande) {
    const chiave = `${d.testo.trim().toLowerCase()}|${d.immagine || ''}`;
    if (viste.has(chiave)) {
      duplicati++;
      console.warn(`Duplicato: ${file} / ${viste.get(chiave)}: ${d.testo}`);
    } else viste.set(chiave, file);
  }
}
console.log(`${files.length} mazzi, ${totale} domande, ${duplicati} duplicati tra mazzi.`);
