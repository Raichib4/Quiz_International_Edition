# Quiz International Edition — Quiz Multiplayer Bilingue (ITA / ENG)

Applicazione web multiplayer in tempo reale per serate quiz in famiglia e con amici, basata su **Node.js** e **Socket.IO**. Pensata per essere proiettata su TV o monitor (`/schermo`), controllata dal conduttore (`/admin`) e giocata dagli ospiti dal proprio smartphone (`/gioca` o via QR code), anche da remoto.

Demo Render: https://quiz-international-edition.onrender.com

---

## Funzionalità principali

* **Multiplayer in tempo reale:** fino a **20 giocatori** collegati contemporaneamente (configurabile in `game.js` tramite `MAX_GIOCATORI`).
* **Bilingue (Italiano / Inglese):** ogni giocatore sceglie la propria lingua all'ingresso e vede domande e risposte tradotte sul proprio schermo.
* **Avatar:** 28 icone a scelta, natalizie e non.
* **Accesso rapido con QR Code:** la schermata principale genera automaticamente un QR code (`/qr.svg`) con il codice stanza già compilato.
* **Tre viste dedicate:**
  * `/gioca` (e `/`) — interfaccia smartphone per i giocatori, con classifica completa in fondo per chi gioca da remoto e non vede lo schermo condiviso.
  * `/schermo` — schermata condivisa per TV o proiettore (QR code, domanda, timer, grafico risposte, classifica, podio e classifica finale completa).
  * `/admin` — console conduttore protetta da PIN per scegliere il mazzo, impostare il numero di domande, gestire pausa/avanzamento e visualizzare la Hall of Fame.
* **60 mazzi, 2.080 domande:** 57 mazzi Quiz Night in `domande/` e 3 mazzi School Quiz in `domande-scuola/`, caricati automaticamente, ordinati e raggruppati per categoria nella dropdown admin. Ultimi aggiunti (01/01/2027): Animali (Medio-difficile, 50), Storia del Mondo 2 (Medio-difficile, 50, domande diverse dai mazzi esistenti), Scienze Generali (Medio-difficile, 50), Bandiere del Mondo (Difficile, 50, con immagini flagcdn). Prima (31/12/2026): Favole di tutti i tempi (Base, 25 domande), Serie TV (Medio, 30 domande), Percy Jackson (Medio, 25), Theodore Boone di John Grisham (Medio, 25); prima Odissea, Roma e i suoi Segreti, Capodanno nel Mondo, LEGO/Supereroi/Avventure, Il 2026 in un Quiz.
* **Misto Totale:** aggrega tutte le categorie, deduplicando le domande ripetute tra mazzi.
* **Estrazione senza ripetizioni:** `game.js` tiene in memoria le domande già uscite per ciascun mazzo (incluso il *Misto Totale*) e fa un reshuffle automatico solo dopo che tutte le domande sono uscite almeno una volta.
* **Modalità di gioco avanzate:**
  * Modalità **Squadre** (Rossa, Verde, Blu, Gialla) con classifica a media punti.
  * Aiuto **50/50** (uno per partita per giocatore, elimina due risposte errate dimezzando i punti della domanda).
  * **Bonus Streak** (+100 punti dalla 3ª risposta corretta consecutiva; +200 sull'ultima domanda).
  * **Ultima domanda a punti doppi** (quando la partita ha almeno 2 domande).
  * **Avanzamento automatico** opzionale tra soluzione, classifica e domanda successiva.
  * **Lunghezza manche** a scelta da admin: Sprint 5 domande, oppure 10/15/20/30 o tutte.
  * **Premi speciali** a fine partita (*Cecchino / Sharpshooter* e *Il più veloce / Fastest*) e **Hall of Fame** cumulativa della serata.

---

## Struttura del progetto

```text
.
├── server.js          # Server HTTP, Socket.IO, rotte pagine, QR code e gestione PIN admin
├── game.js            # Motore di gioco (stato partita, punteggi, timer, estrazione senza ripetizioni)
├── package.json       # Dipendenze e script di avvio
├── public/
│   ├── gioca.html     # Interfaccia giocatore (smartphone, classifica completa in fondo)
│   ├── schermo.html   # Interfaccia TV / proiettore
│   ├── admin.html     # Console conduttore
│   ├── comune.js      # Logica client condivisa
│   └── stile.css      # Stili dell'applicazione
├── domande/           # Mazzi Quiz Night in formato JSON (caricati automaticamente)
├── domande-scuola/    # Mazzi School Quiz in formato JSON (caricati automaticamente)
├── scripts/
│   └── validate.js    # Controllo naming convention, schema e duplicati dei mazzi
└── test/
    └── game.test.js   # Test base del motore di gioco
```

---

## Avvio in locale

### Requisiti
* **Node.js** 18 o superiore

### Installazione e avvio
```bash
git clone https://github.com/Raichib4/Quiz_International_Edition.git
cd Quiz_International_Edition
npm install
npm start
```

Di default il server parte sulla porta `3000` e carica `domande/cultura__generale__base__it-en.json` come mazzo iniziale (puoi comunque cambiare mazzo in qualsiasi momento da `/admin`).

Poi apri:
* Schermo condiviso: `http://localhost:3000/schermo`
* Conduttore: `http://localhost:3000/admin`
* Giocatori: `http://localhost:3000/gioca`

Per avviare direttamente con un altro mazzo:
```bash
node server.js domande/cultura__generale__difficile__it-en.json
```

All'avvio la console stampa l'indirizzo locale e il **PIN admin** generato casualmente (se non impostato via variabile d'ambiente).

### Controlli
```bash
npm test
npm run validate
```

---

## Variabili d'ambiente

| Variabile | Default | Descrizione |
| :--- | :--- | :--- |
| `PORT` | `3000` | Porta HTTP su cui ascolta il server. |
| `ADMIN_PIN` | Casuale (6 cifre) | PIN fisso per accedere alla console `/admin` (consigliato in produzione). |
| `PUBLIC_URL` | `RENDER_EXTERNAL_URL` o IP locale | URL pubblico usato per generare il link e il QR code (`/qr.svg`). |

---

## Deploy su Render.com

1. Collega il repository GitHub a un nuovo **Web Service** su Render.
2. Imposta i comandi:
   * **Build Command:** `npm install`
   * **Start Command:** `npm start`
3. Aggiungi la variabile d'ambiente **`ADMIN_PIN`** (es. un codice di 6 cifre a tua scelta). Render imposta automaticamente `PORT` e `RENDER_EXTERNAL_URL`.
4. Ogni `git push` o modifica su GitHub (inclusa l'aggiunta di nuovi file JSON in `domande/`) avvia automaticamente un nuovo deploy.

> **Nota sul piano gratuito di Render:** dopo circa 15 minuti di inattività il server entra in standby e, al riavvio successivo, la memoria della sessione (Hall of Fame e storico domande usate) viene azzerata.

---

## Aggiungere nuovi mazzi di domande

Basta aggiungere un file `.json` nella cartella `domande/` e fare commit. Non serve modificare il codice: il mazzo compare nella dropdown admin, raggruppato per categoria, e viene incluso nel Misto Totale.

### Naming convention
* **Nome file:** `<categoria>__<argomento>__<livello>__it-en.json` (tutto minuscolo, senza accenti; livelli: `base`, `medio`, `difficile`).
  * Esempi: `sport__generale__difficile__it-en.json`, `storia__mondo__medio__it-en.json`, `cibo__vini-spumanti__base__it-en.json`.
* **Titolo nel JSON:** `<Tema IT> (<Livello>) / <Theme EN> (<Level>)`.

### Schema JSON

```json
{
  "titolo": "Esempio (Difficile) / Example (Hard)",
  "domande": [
    {
      "argomento": "Storia",
      "argomento_en": "History",
      "testo": "Testo della domanda in italiano?",
      "testo_en": "Question text in English?",
      "risposte": [
        "Opzione A",
        "Opzione B",
        "Opzione C",
        "Opzione D"
      ],
      "risposte_en": [
        "Option A",
        "Option B",
        "Option C",
        "Option D"
      ],
      "corretta": 0,
      "secondi": 20
    }
  ]
}
```

### Regole di validazione (`validaQuiz`)
* `titolo`: stringa obbligatoria non vuota.
* `domande`: array non vuoto.
* `testo` e `testo_en`: stringhe obbligatorie; `risposte` e `risposte_en`: array di esattamente **4** stringhe non vuote.
* `corretta`: intero tra `0` e `3` (indice della risposta corretta prima del mescolamento automatico).
* `secondi` *(opzionale, default 20)*: numero tra `5` e `120`.
* `argomento`, `argomento_en`, `immagine` *(opzionali)*: campi aggiuntivi per categoria e domande con immagine.

---

## Sistema di punteggio

* **Risposta corretta:** `500` punti base + fino a `500` punti di velocità in proporzione al tempo residuo.
* **Aiuto 50/50:** dimezza i punti ottenuti su quella domanda.
* **Streak (serie positiva):** dalla 3ª risposta esatta di fila, `+100` punti bonus (`+200` sull'ultima domanda).
* **Ultima domanda:** punteggio base raddoppiato (`×2`).
