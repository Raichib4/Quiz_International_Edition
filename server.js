'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const { Partita, validaQuiz } = require('./game');

const PORT = Number(process.env.PORT) || 3000;
const PIN = process.env.ADMIN_PIN || String(crypto.randomInt(100000, 1000000));
const DIR_DOMANDE = path.join(__dirname, 'domande');
const DIR_DOMANDE_SCUOLA = path.join(__dirname, 'domande-scuola');
const MODALITA = { night: DIR_DOMANDE, school: DIR_DOMANDE_SCUOLA };
let modalitaCorrente = 'night';
const FILE_QUIZ = process.argv[2] || path.join(DIR_DOMANDE, 'cultura__generale__base__it-en.json');
const PUBLIC_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');

function ipLocale() {
  for (const lista of Object.values(os.networkInterfaces()))
    for (const i of lista || []) if (i.family === 'IPv4' && !i.internal) return i.address;
  return 'localhost';
}
const base = PUBLIC_URL || `http://${ipLocale()}:${PORT}`;

function leggiQuiz(percorso) {
  return validaQuiz(JSON.parse(fs.readFileSync(percorso, 'utf8').replace(/^\uFEFF/, '')));
}

const LIVELLI = { base: 0, medio: 1, difficile: 2 };
function metadatiFile(file) {
  const [categoria = '', argomento = '', livello = ''] = file.replace(/\.json$/i, '').split('__');
  return { categoria, argomento, livello, ordineLivello: LIVELLI[livello] ?? 99 };
}
const cacheQuiz = {};
function caricaTuttiQuiz(modalita = modalitaCorrente) {
  if (cacheQuiz[modalita]) return cacheQuiz[modalita];
  const dir = MODALITA[modalita] || DIR_DOMANDE;
  if (!fs.existsSync(dir)) return [];
  cacheQuiz[modalita] = fs.readdirSync(dir)
    .filter(f => f.toLowerCase().endsWith('.json'))
    .sort((a, b) => a.localeCompare(b, 'it'))
    .map(file => {
      try {
        const q = leggiQuiz(path.join(dir, file));
        return { file, titolo: q.titolo, totale: q.domande.length, domande: q.domande, ...metadatiFile(file) };
      } catch (e) {
        console.error(`Quiz ignorato ${file}: ${e.message}`);
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) =>
      a.categoria.localeCompare(b.categoria, 'it') ||
      a.argomento.localeCompare(b.argomento, 'it') ||
      a.ordineLivello - b.ordineLivello ||
      a.titolo.localeCompare(b.titolo, 'it'));
  return cacheQuiz[modalita];
}

function creaMazzoMisto(tutti) {
  const viste = new Set();
  const domande = [];
  for (const q of tutti) {
    for (const d of q.domande) {
      const chiave = `${d.testo.trim().toLowerCase()}|${d.immagine || ''}`;
      if (viste.has(chiave)) continue;
      viste.add(chiave);
      domande.push({ ...d, argomento: d.argomento ? `${q.titolo} · ${d.argomento}` : q.titolo });
    }
  }
  return { titolo: 'Misto Totale (Tutte le categorie)', domande };
}

function elencaQuiz() {
  const singoli = caricaTuttiQuiz(modalitaCorrente).map(({ file, titolo, totale, categoria, argomento, livello }) => ({ file, titolo, totale, categoria, argomento, livello }));
  const totMisto = singoli.reduce((acc, q) => acc + q.totale, 0);
  if (singoli.length > 1) {
    return [{ file: '__misto__', titolo: 'Misto Totale (Tutte le categorie)', totale: totMisto }, ...singoli];
  }
  return singoli;
}

let fileCorrente = path.basename(FILE_QUIZ);
let quiz;
try { quiz = leggiQuiz(FILE_QUIZ); }
catch (e) { console.error(`Non riesco a leggere ${FILE_QUIZ}: ${e.message}`); process.exit(1); }

let io;
const partita = new Partita(quiz, { onChange: () => diffondi() });

const PAGINE = { '/': 'gioca.html', '/gioca': 'gioca.html', '/schermo': 'schermo.html', '/admin': 'admin.html', '/stile.css': 'stile.css', '/comune.js': 'comune.js' };
const TIPI = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  const url = req.url.split('?')[0];
  if (url === '/qr.svg') {
    const svg = await QRCode.toString(`${base}/gioca?codice=${partita.codice}`, { type: 'svg', margin: 1 });
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
    return res.end(svg);
  }
  if (!Object.hasOwn(PAGINE, url)) { res.writeHead(404); return res.end('Pagina non trovata'); }
  const file = PAGINE[url];
  res.writeHead(200, { 'Content-Type': `${TIPI[path.extname(file)]}; charset=utf-8`, 'Cache-Control': 'no-cache' });
  fs.createReadStream(path.join(__dirname, 'public', file)).pipe(res);
});

io = new Server(server, { maxHttpBufferSize: 10_000 });

function invia(s) {
  const { ruolo, token } = s.data;
  if (!ruolo) return;
  const stato = partita.stato(ruolo, token);
  if (stato) {
    const extra = ruolo === 'conduttore' ? { quizDisponibili: elencaQuiz(), quizCorrente: fileCorrente, modalita: modalitaCorrente } : {};
    s.emit('stato', { ...stato, ...extra, indirizzo: `${base}/gioca` });
  } else {
    s.data = {};
    s.emit('espulso');
  }
}
function diffondi() { if (io) for (const s of io.sockets.sockets.values()) invia(s); }

let errori = [];
function pinValido(p) {
  const ora = Date.now();
  errori = errori.filter(t => ora - t < 60_000);
  if (errori.length >= 10) throw new Error('Troppi tentativi: riprova tra un minuto');
  const a = Buffer.from(String(p)), b = Buffer.from(PIN);
  const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!ok) errori.push(ora);
  return ok;
}

io.on('connection', socket => {
  const on = (nome, fn) => socket.on(nome, (dati, ack) => {
    const rispondi = typeof ack === 'function' ? ack : () => {};
    try { rispondi({ ok: true, ...fn(dati || {}) }); }
    catch (e) { rispondi({ errore: e.message }); }
  });
  const stacca = () => {
    const g = partita.giocatori.get(socket.data.token);
    if (g) g.connessioni--;
  };
  const collega = token => {
    stacca();
    socket.data = { ruolo: 'giocatore', token };
    partita.giocatori.get(token).connessioni++;
    diffondi();
  };

  on('schermo', () => { stacca(); socket.data = { ruolo: 'schermo' }; invia(socket); });
  on('admin', ({ pin }) => {
    if (!pinValido(pin)) throw new Error('PIN errato');
    stacca(); socket.data = { ruolo: 'conduttore' }; invia(socket);
  });
  on('entra', ({ codice, nome, avatar, squadra, lingua }) => {
    if (String(codice).trim() !== partita.codice) throw new Error('Codice stanza errato');
    const token = partita.entra(nome, avatar, squadra, lingua);
    collega(token);
    return { token };
  });
  on('rientra', ({ token }) => {
    if (!partita.giocatori.has(token)) throw new Error('Sessione scaduta');
    collega(token);
  });
  on('rispondi', ({ scelta, numero }) => {
    if (!partita.rispondi(socket.data.token, scelta, numero - 1)) throw new Error('Risposta non accettata');
  });
  on('usa5050', () => {
    if (!partita.usa5050(socket.data.token)) throw new Error('Aiuto 50/50 non disponibile');
  });
  const soloAdmin = () => { if (socket.data.ruolo !== 'conduttore') throw new Error('Non autorizzato'); };
  on('comando', ({ azione }) => { soloAdmin(); partita.comando(azione); });
  on('rimuovi', ({ id }) => { soloAdmin(); partita.rimuovi(id); });
  on('cambiaQuiz', ({ file, limite }) => {
    soloAdmin();
    if (file === '__misto__') {
      const tutti = caricaTuttiQuiz();
      if (!tutti.length) throw new Error('Nessun quiz trovato');
      fileCorrente = '__misto__';
      partita.cambiaQuiz(creaMazzoMisto(tutti), limite);
      return;
    }
    const nomeSicuro = path.basename(String(file || ''));
    if (!nomeSicuro.toLowerCase().endsWith('.json')) throw new Error('File non valido');
    const nuovoQuiz = leggiQuiz(path.join(MODALITA[modalitaCorrente] || DIR_DOMANDE, nomeSicuro));
    fileCorrente = nomeSicuro;
    partita.cambiaQuiz(nuovoQuiz, limite);
  });
  on('impostaModalita', ({ modalita }) => {
    soloAdmin();
    if (!MODALITA[modalita]) throw new Error('Modalità non valida');
    modalitaCorrente = modalita;
    const disponibili = caricaTuttiQuiz(modalitaCorrente);
    if (disponibili.length) {
      fileCorrente = disponibili[0].file;
      partita.cambiaQuiz({ titolo: disponibili[0].titolo, domande: disponibili[0].domande }, 0);
    } else {
      fileCorrente = '';
      partita.cambiaQuiz({ titolo: modalita === 'school' ? 'School Quiz (nessun mazzo ancora)' : 'Quiz Night', domande: [{ argomento: 'Scuola', argomento_en: 'School', testo: 'Nessun mazzo scuola ancora: aggiungi domande in domande-scuola/', testo_en: 'No school deck yet: add questions in domande-scuola/', risposte: ['Ok', 'Ok', 'Ok', 'Ok'], risposte_en: ['Ok', 'Ok', 'Ok', 'Ok'], corretta: 0, secondi: 20 }] }, 0);
    }
    diffondi();
  });
  on('impostaLimite', ({ limite }) => {
    soloAdmin();
    partita.impostaLimite(limite);
  });
  on('impostaAuto', ({ attivo }) => {
    soloAdmin();
    partita.impostaAuto(attivo);
  });
  on('impostaSquadre', ({ attivo }) => {
    soloAdmin();
    partita.impostaSquadre(attivo);
  });

  socket.on('disconnect', () => { stacca(); diffondi(); });
});

server.listen(PORT, () => {
  console.log(`\n  ${quiz.titolo} - ${quiz.domande.length} domande`);
  console.log(`  Schermo grande: ${base}/schermo`);
  console.log(`  Conduttore:     ${base}/admin   (PIN: ${PIN})`);
  console.log(`  Giocatori:      ${base}/gioca\n`);
});
