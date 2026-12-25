'use strict';
// Regole del gioco: nessuna dipendenza dalla rete.
const crypto = require('crypto');

const MAX_GIOCATORI = 15;
const SQUADRE = ['Rossa', 'Verde', 'Blu', 'Gialla'];
const AVATAR_DISPONIBILI = ['🎅', '🦌', '🎄', '⛄', '🎁', '🧝', '❄️', '⭐', '🔔', '🍪', '🦊', '🐼', '🦉', '🐙', '🦄', '🐸', '🦁', '🐯', '🚀', '🎸', '⚽', '🏀', '🎮', '🍕', '🍩', '🌈', '💚', '🔪'];

function validaQuiz(quiz) {
  if (!quiz || typeof quiz.titolo !== 'string' || !quiz.titolo.trim()) throw new Error('Manca il titolo del quiz');
  if (!Array.isArray(quiz.domande) || !quiz.domande.length) throw new Error('Il quiz non contiene domande');
  quiz.domande.forEach((d, i) => {
    const n = `Domanda ${i + 1}`;
    if (typeof d.testo !== 'string' || !d.testo.trim()) throw new Error(`${n}: manca il testo`);
    if (!Array.isArray(d.risposte) || d.risposte.length !== 4 || d.risposte.some(r => typeof r !== 'string' || !r.trim()))
      throw new Error(`${n}: servono 4 risposte`);
    if (typeof d.testo_en !== 'string' || !d.testo_en.trim()) throw new Error(`${n}: manca il testo in inglese`);
    if (!Array.isArray(d.risposte_en) || d.risposte_en.length !== 4 || d.risposte_en.some(r => typeof r !== 'string' || !r.trim()))
      throw new Error(`${n}: servono 4 risposte in inglese`);
    if (!Number.isInteger(d.corretta) || d.corretta < 0 || d.corretta > 3) throw new Error(`${n}: "corretta" deve essere 0, 1, 2 o 3`);
    if (d.secondi !== undefined && !(Number.isFinite(d.secondi) && d.secondi >= 5 && d.secondi <= 120))
      throw new Error(`${n}: "secondi" deve essere tra 5 e 120`);
    if (d.immagine !== undefined && typeof d.immagine !== 'string')
      throw new Error(`${n}: "immagine" deve essere un indirizzo URL valido`);
  });
  return quiz;
}

function mescola(lista) {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

function mescolaRisposte(d) {
  const indici = mescola([0, 1, 2, 3]);
  const res = {
    ...d,
    risposte: indici.map(i => d.risposte[i]),
    corretta: indici.indexOf(d.corretta),
  };
  if (Array.isArray(d.risposte_en) && d.risposte_en.length === 4) {
    res.risposte_en = indici.map(i => d.risposte_en[i]);
  }
  return res;
}

// 500 punti per la risposta corretta + fino a 500 per la velocità.
function punti(rimasti, durata) {
  return 500 + Math.round(500 * Math.max(0, Math.min(1, rimasti / durata)));
}

class Partita {
  constructor(quiz, { onChange = () => {}, now = Date.now } = {}) {
    this.quizOriginale = validaQuiz(quiz);
    this.limiteDomande = 0; // 0 = tutte le domande del mazzo
    this.autoAvanza = false;
    this.modalitaSquadre = false;
    this.hallOfFame = new Map();
    this.usatePerQuiz = new Map(); // storico domande già uscite per ciascun mazzo
    this.onChange = onChange;
    this.now = now;
    this.codice = String(crypto.randomInt(1000, 10000));
    this.giocatori = new Map();
    this.timer = null;
    this.azzera();
  }

  chiaveQuiz() {
    return this.quizOriginale.titolo;
  }

  chiaveDomanda(d) {
    return `${d.testo.trim().toLowerCase()}|${d.immagine || ''}`;
  }

  ottieniUsate() {
    const k = this.chiaveQuiz();
    if (!this.usatePerQuiz.has(k)) this.usatePerQuiz.set(k, new Set());
    return this.usatePerQuiz.get(k);
  }

  preparaMazzo() {
    const tutte = this.quizOriginale.domande;
    const n = Number(this.limiteDomande) || 0;
    const quante = n > 0 && n < tutte.length ? n : tutte.length;
    const usate = this.ottieniUsate();

    const nonUsate = tutte.filter(d => !usate.has(this.chiaveDomanda(d)));
    let selezionate;

    if (nonUsate.length >= quante) {
      selezionate = mescola(nonUsate).slice(0, quante);
    } else {
      const primaParte = mescola(nonUsate);
      const chiaviPrima = new Set(primaParte.map(d => this.chiaveDomanda(d)));
      const resto = tutte.filter(d => !chiaviPrima.has(this.chiaveDomanda(d)));
      const mancanti = quante - primaParte.length;
      const secondaParte = mescola(resto).slice(0, mancanti);
      selezionate = [...primaParte, ...secondaParte];
    }

    this.quiz = {
      titolo: this.quizOriginale.titolo,
      domande: selezionate.map(mescolaRisposte),
    };
  }

  cambiaQuiz(quiz, limite = this.limiteDomande) {
    if (!['lobby', 'finale'].includes(this.fase)) throw new Error('Puoi cambiare quiz solo in lobby o a partita finita');
    this.quizOriginale = validaQuiz(quiz);
    this.limiteDomande = Math.max(0, Number(limite) || 0);
    this.azzera();
    this.onChange();
  }

  impostaLimite(limite) {
    if (!['lobby', 'finale'].includes(this.fase)) throw new Error('Puoi cambiare il numero di domande solo in lobby o a fine partita');
    this.limiteDomande = Math.max(0, Number(limite) || 0);
    this.azzera();
    this.onChange();
  }

  impostaSquadre(attivo) {
    this.modalitaSquadre = Boolean(attivo);
    this.onChange();
  }

  impostaAuto(attivo) {
    this.autoAvanza = Boolean(attivo);
    if (!this.autoAvanza && ['soluzione', 'classifica'].includes(this.fase)) {
      clearTimeout(this.timer);
    } else if (this.autoAvanza && this.fase === 'soluzione') {
      this.programmaAuto('classifica', 5000);
    } else if (this.autoAvanza && this.fase === 'classifica') {
      this.programmaAuto('prossima', 5000);
    }
    this.onChange();
  }

  programmaAuto(azione, ms) {
    clearTimeout(this.timer);
    if (!this.autoAvanza) return;
    this.timer = setTimeout(() => {
      try { this.comando(azione); } catch {}
    }, ms);
    this.timer.unref?.();
  }

  azzera() {
    clearTimeout(this.timer);
    this.preparaMazzo();
    this.fase = 'lobby';
    this.indice = -1;
    this.risposte = new Map();
    this.annullata = false;
    this.scadenza = 0;
    this.residuo = 0;
    this.salvataInHoF = false;
    for (const g of this.giocatori.values()) {
      Object.assign(g, {
        punti: 0, ultimi: 0, mov: 0, streak: 0, bonus: 0, corrette: 0, tempoTot: 0,
        aiutoUsato: false, opzioniEliminate: []
      });
    }
  }

  get domanda() { return this.quiz.domande[this.indice]; }
  get durata() { return (this.domanda?.secondi || 20) * 1000; }
  get eDoppia() { return this.indice >= 0 && this.quiz.domande.length >= 2 && this.indice === this.quiz.domande.length - 1; }

  entra(nome, avatar = '🎅', squadra = 'Rossa', lingua = 'it') {
    nome = String(nome || '').replace(/\s+/g, ' ').trim().slice(0, 16);
    if (this.fase !== 'lobby') throw new Error('La partita è già iniziata');
    if (!nome) throw new Error('Scrivi il tuo nome');
    if (this.giocatori.size >= MAX_GIOCATORI) throw new Error('La stanza è al completo');
    if ([...this.giocatori.values()].some(g => g.nome.toLowerCase() === nome.toLowerCase())) throw new Error('Nome già usato: scegline un altro');
    const av = AVATAR_DISPONIBILI.includes(avatar) ? avatar : AVATAR_DISPONIBILI[crypto.randomInt(0, AVATAR_DISPONIBILI.length)];
    const sq = SQUADRE.includes(squadra) ? squadra : 'Rossa';
    const lang = lingua === 'en' ? 'en' : 'it';
    const token = crypto.randomUUID();
    const id = crypto.randomUUID();
    this.giocatori.set(token, {
      id, token, nome, avatar: av, squadra: sq, lingua: lang,
      punti: 0, ultimi: 0, mov: 0, streak: 0, bonus: 0, corrette: 0, tempoTot: 0,
      aiutoUsato: false, opzioniEliminate: [], connessioni: 0
    });
    this.onChange();
    return token;
  }

  rimuovi(id) {
    if (this.fase !== 'lobby') throw new Error('Si può rimuovere un giocatore solo in lobby');
    for (const [t, g] of this.giocatori) if (g.id === id) this.giocatori.delete(t);
    this.onChange();
  }

  usa5050(token) {
    const g = this.giocatori.get(token);
    if (!g || this.fase !== 'domanda' || g.aiutoUsato || this.risposte.has(token)) return false;
    const sbagliate = mescola([0, 1, 2, 3].filter(i => i !== this.domanda.corretta));
    g.aiutoUsato = true;
    g.opzioniEliminate = sbagliate.slice(0, 2);
    this.onChange();
    return true;
  }

  classifica() {
    const ordinati = [...this.giocatori.values()].sort((a, b) => b.punti - a.punti || a.nome.localeCompare(b.nome, 'it'));
    let pos = 0;
    return ordinati.map((g, i) => {
      if (i === 0 || g.punti !== ordinati[i - 1].punti) pos = i + 1;
      return {
        id: g.id, nome: g.nome, avatar: g.avatar, squadra: g.squadra,
        punti: g.punti, ultimi: g.ultimi, mov: g.mov, streak: g.streak, bonus: g.bonus, pos
      };
    });
  }

  classificaSquadre() {
    if (!this.modalitaSquadre) return [];
    const gruppi = SQUADRE.map(nome => {
      const membri = [...this.giocatori.values()].filter(g => g.squadra === nome);
      const tot = membri.reduce((a, g) => a + g.punti, 0);
      const media = membri.length ? Math.round(tot / membri.length) : 0;
      return { nome, giocatori: membri.length, punti: media, totale: tot };
    }).filter(s => s.giocatori > 0);
    return gruppi.sort((a, b) => b.punti - a.punti);
  }

  premiSpeciali() {
    const lista = [...this.giocatori.values()].filter(g => g.corrette > 0);
    if (!lista.length) return [];
    const premi = [];
    const cecchino = [...lista].sort((a, b) => b.corrette - a.corrette || b.punti - a.punti)[0];
    if (cecchino) premi.push({ titolo: 'Cecchino / Sharpshooter', nome: `${cecchino.avatar} ${cecchino.nome}`, dettaglio: `${cecchino.corrette}/${this.quiz.domande.length} ok` });

    const veloce = [...lista].sort((a, b) => (a.tempoTot / a.corrette) - (b.tempoTot / b.corrette))[0];
    if (veloce) {
      const media = (veloce.tempoTot / veloce.corrette / 1000).toFixed(1);
      premi.push({ titolo: 'Il più veloce / Fastest', nome: `${veloce.avatar} ${veloce.nome}`, dettaglio: `${media} s avg` });
    }
    return premi;
  }

  registraHallOfFame() {
    if (this.salvataInHoF) return;
    this.salvataInHoF = true;
    const cl = this.classifica();
    for (const r of cl) {
      const chiave = r.nome.toLowerCase();
      const rec = this.hallOfFame.get(chiave) || { nome: r.nome, avatar: r.avatar, puntiTotali: 0, vittorie: 0, manche: 0 };
      rec.avatar = r.avatar;
      rec.puntiTotali += r.punti;
      rec.manche += 1;
      if (r.pos === 1 && r.punti > 0) rec.vittorie += 1;
      this.hallOfFame.set(chiave, rec);
    }
  }

  elencoHallOfFame() {
    return [...this.hallOfFame.values()]
      .sort((a, b) => b.puntiTotali - a.puntiTotali || b.vittorie - a.vittorie)
      .slice(0, 12);
  }

  apriDomanda() {
    this.indice++;
    const d = this.domanda;
    if (d) {
      const usate = this.ottieniUsate();
      const totaleUniche = new Set(this.quizOriginale.domande.map(x => this.chiaveDomanda(x))).size;
      if (usate.size >= totaleUniche) {
        usate.clear();
      }
      usate.add(this.chiaveDomanda(d));
    }
    this.risposte = new Map();
    this.annullata = false;
    for (const g of this.giocatori.values()) Object.assign(g, { ultimi: 0, mov: 0, bonus: 0, opzioniEliminate: [] });
    this.posPrima = this.indice === 0 ? null : new Map(this.classifica().map(r => [r.id, r.pos]));
    this.fase = 'domanda';
    this.avviaTimer(this.durata);
    this.onChange();
  }

  avviaTimer(ms) {
    clearTimeout(this.timer);
    this.scadenza = this.now() + ms;
    this.timer = setTimeout(() => this.rivela(), ms);
    this.timer.unref?.();
  }

  rispondi(token, scelta, indice) {
    const g = this.giocatori.get(token);
    if (!g || this.fase !== 'domanda' || indice !== this.indice) return false;
    if (!Number.isInteger(scelta) || scelta < 0 || scelta > 3 || this.risposte.has(token)) return false;
    const rimasti = this.scadenza - this.now();
    if (rimasti <= 0) return false;
    const ok = scelta === this.domanda.corretta;
    const impiegato = Math.max(100, this.durata - rimasti);
    const usato5050Questa = g.opzioniEliminate.length > 0;
    let pts = ok ? punti(rimasti, this.durata) : 0;
    if (usato5050Questa && pts > 0) pts = Math.round(pts / 2);
    if (this.eDoppia && pts > 0) pts *= 2;
    this.risposte.set(token, { scelta, punti: pts, impiegato });
    if (this.risposte.size >= this.giocatori.size) this.rivela();
    else this.onChange();
    return true;
  }

  rivela() {
    if (this.fase !== 'domanda' && this.fase !== 'pausa') return;
    clearTimeout(this.timer);
    for (const [token, g] of this.giocatori) {
      const r = this.risposte.get(token);
      const base = r?.punti || 0;
      g.streakPrev = g.streak;
      if (base > 0) {
        g.streak++;
        g.corrette++;
        g.tempoTot += r.impiegato;
        g.bonus = g.streak >= 3 ? (this.eDoppia ? 200 : 100) : 0;
        g.ultimi = base + g.bonus;
      } else {
        g.streak = 0;
        g.bonus = 0;
        g.ultimi = 0;
      }
      g.punti += g.ultimi;
    }
    this.calcolaMovimenti();
    this.fase = 'soluzione';
    this.programmaAuto('classifica', 5000);
    this.onChange();
  }

  calcolaMovimenti() {
    const dopo = new Map(this.classifica().map(r => [r.id, r.pos]));
    for (const g of this.giocatori.values()) g.mov = this.posPrima ? this.posPrima.get(g.id) - dopo.get(g.id) : 0;
  }

  comando(azione) {
    const f = this.fase;
    if (azione === 'avvia' && f === 'lobby') {
      if (!this.giocatori.size) throw new Error('Serve almeno un giocatore');
      this.apriDomanda();
    } else if (azione === 'pausa' && f === 'domanda') {
      clearTimeout(this.timer);
      this.residuo = Math.max(0, this.scadenza - this.now());
      this.fase = 'pausa';
      this.onChange();
    } else if (azione === 'riprendi' && f === 'pausa') {
      this.fase = 'domanda';
      this.avviaTimer(this.residuo);
      this.onChange();
    } else if (azione === 'chiudi' && (f === 'domanda' || f === 'pausa')) {
      this.rivela();
    } else if (azione === 'annulla' && !this.annullata && ['domanda', 'pausa', 'soluzione', 'classifica'].includes(f)) {
      clearTimeout(this.timer);
      for (const g of this.giocatori.values()) {
        if (['soluzione', 'classifica'].includes(f)) {
          if (g.ultimi > 0) g.corrette = Math.max(0, g.corrette - 1);
          g.streak = g.streakPrev ?? 0;
        }
        g.punti -= g.ultimi;
        g.ultimi = 0;
        g.bonus = 0;
        g.mov = 0;
      }
      this.annullata = true;
      this.fase = 'classifica';
      this.programmaAuto('prossima', 4000);
      this.onChange();
    } else if (azione === 'classifica' && f === 'soluzione') {
      this.fase = 'classifica';
      this.programmaAuto('prossima', 5000);
      this.onChange();
    } else if (azione === 'prossima' && f === 'classifica') {
      clearTimeout(this.timer);
      if (this.indice + 1 >= this.quiz.domande.length) {
        this.fase = 'finale';
        this.registraHallOfFame();
        this.onChange();
      } else {
        this.apriDomanda();
      }
    } else if (azione === 'nuova') {
      this.azzera();
      this.onChange();
    } else if (azione === 'resetHoF') {
      this.hallOfFame.clear();
      this.onChange();
    } else if (azione === 'resetUsate') {
      this.usatePerQuiz.clear();
      this.azzera();
      this.onChange();
    } else {
      throw new Error('Comando non disponibile in questo momento');
    }
  }

  stato(ruolo, token) {
    const f = this.fase;
    const base = {
      fase: f, titolo: this.quiz.titolo, numero: this.indice + 1, totale: this.quiz.domande.length,
      totaleMazzo: this.quizOriginale.domande.length, limiteDomande: this.limiteDomande,
      autoAvanza: this.autoAvanza, modalitaSquadre: this.modalitaSquadre,
      doppia: this.eDoppia,
      rimasti: f === 'domanda' ? Math.max(0, this.scadenza - this.now()) : f === 'pausa' ? this.residuo : 0,
      collegati: this.giocatori.size, risposto: this.risposte.size, annullata: this.annullata,
      max: MAX_GIOCATORI,
    };
    const d = this.domanda;
    if (d && f !== 'lobby' && f !== 'finale') {
      base.domanda = {
        testo: d.testo,
        risposte: d.risposte,
        argomento: d.argomento || '',
        immagine: d.immagine || '',
        testo_en: d.testo_en || '',
        risposte_en: d.risposte_en || null,
        argomento_en: d.argomento_en || '',
      };
      if (ruolo === 'conduttore' || ['soluzione', 'classifica'].includes(f)) base.domanda.corretta = d.corretta;
    }
    if (ruolo === 'giocatore') {
      const g = this.giocatori.get(token);
      if (!g) return null;
      const riga = this.classifica().find(r => r.id === g.id);
      const r = this.risposte.get(token);
      base.io = {
        nome: g.nome, avatar: g.avatar, squadra: g.squadra, lingua: g.lingua || 'it',
        scelta: r ? r.scelta : null,
        aiutoUsato: g.aiutoUsato,
        opzioniEliminate: g.opzioniEliminate,
      };
      if (['soluzione', 'classifica', 'finale'].includes(f)) {
        Object.assign(base.io, { punti: g.punti, ultimi: g.ultimi, bonus: g.bonus, streak: g.streak, pos: riga.pos, mov: g.mov });
      }
      base.classifica = this.classifica();
      if (this.modalitaSquadre) base.squadre = this.classificaSquadre();
      return base;
    }
    base.codice = this.codice;
    base.giocatori = [...this.giocatori].map(([t, g]) => ({
      id: g.id, nome: g.nome, avatar: g.avatar, squadra: g.squadra, online: g.connessioni > 0, risposto: this.risposte.has(t)
    }));
    if (['classifica', 'finale'].includes(f) || ruolo === 'conduttore') {
      base.classifica = this.classifica();
      if (this.modalitaSquadre) base.squadre = this.classificaSquadre();
    }
    if (f === 'soluzione') base.conteggi = [0, 1, 2, 3].map(i => [...this.risposte.values()].filter(r => r.scelta === i).length);
    if (f === 'finale') base.premi = this.premiSpeciali();
    if (ruolo === 'conduttore') base.hallOfFame = this.elencoHallOfFame();
    return base;
  }
}

module.exports = { Partita, validaQuiz, punti, MAX_GIOCATORI, AVATAR_DISPONIBILI, SQUADRE };
