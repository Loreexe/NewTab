# Custom New Tab - Estensione Chrome (v2.0.0)

Una dashboard personale e altamente personalizzabile per la pagina "Nuova Scheda" (New Tab) del tuo browser. Questa estensione trasforma la schermata iniziale in un centro di controllo produttivo, unendo strumenti di lavoro, monitoraggio e intelligenza artificiale.

> **Novità v2.0.0** — riscrittura architetturale e redesign:
> - **ES Modules nativi** senza bundler, store tipizzato con schema/migrazioni, backup v2 (import v1 preservato), service worker coordinatore con scheduler meteo/stocks e tick sync.
> - **Calendario e To-Do ridisegnati** (design system a token, container query, accessibilità, dialog nativi; To-Do con modifica inline, drag & drop e `Alt+↑/↓`).
> - **Chat agente**: modalità *Agente* con lettura schede browser (`tabs`/`scripting` e host permission richiesti on-demand), apertura/navigazione schede, modifica di widget/impostazioni non-segrete/link rapidi/todo/countdown/eventi locali con **card di conferma PRIMA/DOPO**, action log e undo.
> - **Provider**: RSS diretto (niente rss2json), meteo solo icone locali, chat streaming SSE, OAuth PKCE unificato con access token in `chrome.storage.session`.
> - **Tooling di sviluppo** in root (`npm test`, `npm run lint`, `npm run test:e2e`, `npm run test:visual`): non fa parte dell'estensione, `src/` resta senza build.
> - Licenza GPL-3.0 invariata. Dettagli e limiti residui in `docs/rewrite/final-report.md`.

---

## 🚀 Funzionalità Principali

*   **💬 Chat AI Integrata:** Interagisci con qualsiasi modello compatibile con OpenAI (OpenAI, Google Gemini, DeepSeek, OpenRouter, Groq, Ollama) o con un endpoint personalizzato (es. LM Studio) direttamente dalla nuova scheda (nome profilo configurabile, cronologia limitata a 40 turni, output Markdown sanificato).
*   **🎵 Riproduttore Spotify:** Controlla la musica via PKCE + `chrome.identity` (richiede Client ID + Redirect URI).
*   **📅 Google Calendar:** Viste giorno/settimana/mese, tooltip, creazione eventi, multi-calendario, sincronizzazione automatica con refresh token.
*   **☀️ Widget Meteo:** Previsioni OpenWeatherMap con cache 30 minuti, fallback offline fino a 24h e gestione errori/timeout.
*   **📈 Mercati Finanziari:** Azioni (Yahoo Finance, sparkline reali) e crypto (CoinGecko), cache 5min, mai dati inventati (N/D + badge cache).
*   **🍅 Timer Pomodoro:** Focus/pause configurabili con anello progressivo e beep sintetizzato.
*   **⏳ Conti alla Rovescia:** Countdown multipli con ticker live.
*   **✅ To-do:** Lista attività con riordino drag&drop e sidebar ridimensionabile.
*   **🖥️ Monitor di Sistema:** CPU/RAM via `chrome.system` + batteria via Battery API cachata (poll 2s).
*   **📐 Convertitore Unità:** Lunghezza, peso, temperatura, volume.
*   **🔗 Link Rapidi:** Categorie drag&drop, icone automatiche via favicon o caricate localmente (ottimizzate a 96px).
*   **🔍 Barra di Ricerca:** Google/Bing/DuckDuckGo/Brave/Ecosia/Yahoo + toggle Perplexity AI.
*   **📰 Notizie RSS:** Feed personalizzabili via rss2json con timeout 15s e cache 24h.
*   **🦖 Dino Game + Tab IFrame:** Colonna centrale a carosello con tab personalizzate (sandboxed, senza bypass CSP).
*   **💾 Backup:** Export/import JSON con opzione includi/escludi segreti.
*   **🔄 Aggiornamenti:** Tab *Versione* in Impostazioni con controllo automatico della versione su GitHub e download dello ZIP.

---

## 🛠️ Come Installare l'Estensione (Developer Mode)

Poiché l'estensione non è ancora pubblicata sul Chrome Web Store, puoi installarla come estensione locale (unpacked) in modalità sviluppatore:

1.  **Scarica il codice:** Clona questo repository sul tuo computer o scarica il file ZIP ed estrailo.
2.  **Apri la gestione estensioni di Chrome:**
    *   Nel browser Chrome, visita l'indirizzo: `chrome://extensions/`
    *   In alternativa, clicca sui tre puntini in alto a destra ➔ **Altri strumenti** ➔ **Estensioni**.
3.  **Abilita la Modalità Sviluppatore:**
    *   Attiva lo switch **Modalità sviluppatore** (Developer mode) situato in alto a destra.
4.  **Carica l'estensione:**
    *   Clicca sul pulsante **Carica estensione non pacchettizzata** (Load unpacked) in alto a sinistra.
    *   Seleziona la cartella **`src`** all'interno della directory del progetto (quella che contiene il file `manifest.json`).
5.  **Pronto!** Apri una nuova scheda nel browser per iniziare a usare la tua dashboard.

---

## ⚙️ Configurazione delle API Key

Per abilitare tutte le funzionalità avanzate, clicca sull'icona dell'ingranaggio (**Impostazioni**) in alto a destra nella dashboard ed inserisci le tue credenziali personali:

*   **Chat AI (OpenAI Compatibile):** Endpoint API personalizzabile (default: `https://api.openai.com/v1`) e API key per OpenAI o qualsiasi provider compatibile (DeepSeek, OpenRouter, Groq, Ollama locale, ecc.).
*   **OpenWeatherMap API Key:** Richiesta per le previsioni meteo. Registrati su [OpenWeatherMap](https://openweathermap.org/) per ottenere una chiave gratuita.
*   **Spotify Client ID:** Necessario per il widget Spotify. Registra un'applicazione sul [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) e inserisci il Client ID (assicurati di impostare l'URI di reindirizzamento corretto indicato nelle istruzioni di Spotify).
*   **Google Client ID & Secret:** Richiesti per Google Calendar. Vedi la sezione "Collegare Google Calendar" qui sotto.

*Nota: Le chiavi vengono usate solo per le chiamate ai rispettivi servizi e non vengono mai memorizzate online: tutti i dati rimangono salvati localmente sul tuo browser tramite `chrome.storage.local` (layer unificato `AppStorage`). L'export backup chiede se includere segreti (default consigliato: esclusi).*

---

## 📅 Collegare Google Calendar

Il calendario usa **OAuth 2.0 Authorization Code con PKCE** e conserva un **refresh token**, così la
sincronizzazione si rinnova da sola indefinitely senza ricollarti ogni volta.

1. In [Google Cloud Console](https://console.cloud.google.com/) -> **API e servizi** -> **Abilita Google Calendar API**.
2. **OAuth consent screen** -> External -> aggiungi la tua Gmail in **Test users**.
3. **Credenziali** -> **Crea ID client OAuth** -> Tipo **Applicazione web** (l'estensione usa PKCE,
   non serve il tipo "Estensione Chrome").
4. Aggiungi negli **URI di reindirizzamento autorizzati** l'URI mostrato in
   Impostazioni -> Google Calendar -> campo *Redirect URI* (click per copiarlo):
   `https://bpcgidbbmoafcgeojinfhjfeacnficll.chromiumapp.org/`
5. Incolla il **Client ID** (`xxx.apps.googleusercontent.com`) e il **Client Secret** (`GOCSPX-...`) in Impostazioni -> Google Calendar e salva.
6. Nella dashboard apri il menu **Calendari ▾** e premi **+ Connetti Google Calendar**.

Il calendario si sincronizza all'apertura della scheda, ogni 5 minuti e al ritorno sulla scheda.

### Nota sulla "Verifica dell'app" di Google
Per un'estensione personale o open-source usata con le proprie credenziali, **non è necessario far verificare l'app da Google**:
- Mantenendo lo stato della schermata di consenso su **"In fase di test"** (*Testing*) e aggiungendo il proprio indirizzo Gmail sotto **Utenti di test** (*Test users*), l'accesso funziona perfettamente e senza limiti di tempo.
- Se appare la schermata *"Google non ha verificato questa app"*, basta cliccare su **Avanzate** -> **Apri Custom New Tab (non sicuro)** -> **Continua**.
- La verifica formale di Google (che richiede un dominio web verificato, video dimostrativo su YouTube e revisione da parte del team di Google Trust & Safety) è necessaria solo per app commerciali multi-utente distribuite pubblicamente.

### Se la sincronizzazione non funziona

Un banner rosso sopra il calendario segnala il problema. I casi più frequenti:

| Messaggio | Causa | Soluzione |
|---|---|---|
| `Accesso negato (403)` | Google Calendar API non abilitata nel progetto | Abilita l'API (passo 1) |
| `Token non valido: ricollegati` | Refresh token revocato o scaduto | Ripeti il collegamento |
| `redirect_uri_mismatch` | URI non registrato | Copialo da Impostazioni e registralo (passo 4) |
| `client_secret is missing` | Secret client non inserito | Copia il Secret client da Google Cloud Console (passo 5) |

Per Spotify il procedimento è analogo: registra l'URI di reindirizzamento nel
[Spotify Dashboard](https://developer.spotify.com/dashboard) -> Edit Settings -> Redirect URIs.

---

## 🔄 Aggiornare l'Estensione

L'estensione non si aggiorna da sola (è installata in modalità *unpacked*). Per controllare e
scaricare le nuove versioni usa la tab **Versione** nelle impostazioni (icona ⚙️):

1. Apri **Impostazioni → Versione**: vedi la versione installata e il suo stato
   (*Sei aggiornato* / *Nuova versione disponibile*).
2. Se c'è un aggiornamento, premi **Scarica nuova versione**: si scarica lo ZIP del branch `main`.
3. Estrai lo ZIP e apri `chrome://extensions` → **Carica estensione non pacchettizzata** →
   seleziona la cartella `src` estratta (oppure ricarica quella già caricata: la spunta
   *Caricata come estensione non pacchettizzata* con il bottone ⟳ aggiorna la cartella esistente).

Il controllo confronta la versione del tuo `manifest.json` con quella pubblicata su GitHub e
usa una cache di 6 ore, così non genera traffico a ogni apertura. Con il bottone
**Verifica ora** salti la cache. Se GitHub non è raggiungibile viene mostrato l'ultimo
risultato valido, etichettato come "dalla cache".

Le impostazioni sono salvate nel browser e non vengono perse durante l'aggiornamento; se
cambiasse il computer puoi prima fare un **Backup** (tab *Backup*) e reimportarlo dopo.

Le novità di ogni versione si trovano nella cronologia dei commit del repository
([Loreexe/NewTab](https://github.com/Loreexe/NewTab/commits/main)).

Nella stessa tab trovi anche il pulsante **Metti una stella ★**: apre la pagina del repository,
dove il pulsante *Star* di GitHub è in alto a destra.

---

## 🛟 Fix errore 400 redirect_uri_mismatch (Spotify)

Si applica a Spotify (Google Calendar è coperto dalla sezione precedente). Se vedi
`Errore 400: redirect_uri_mismatch ... redirect_uri=https://<ID>.chromiumapp.org/`:

1. Copia l'URI esatto da Impostazioni -> Spotify -> campo Redirect URI (click per copiare).
2. Registralo in [Spotify Dashboard](https://developer.spotify.com/dashboard) -> Edit Settings -> Redirect URIs.
3. Nota unpacked: senza `key` nel manifest l'ID cambia per ogni PC/installazione. Questo progetto
   include già una `key` stabile nel manifest, quindi l'URI resta valido tra installazioni.

---

## 📄 Licenza

Questo progetto è distribuito sotto la licenza **GNU General Public License v3.0 (GPL-3.0)**. Consulta il file `LICENSE` per il testo integrale.

Copyright (c) 2026 Lorenzo Geraci

In sintesi: sei libero di usare, modificare e redistribuire questo software, ma ogni opera derivata deve essere rilasciata sotto la stessa licenza GPL v3, con il relativo codice sorgente.

---
