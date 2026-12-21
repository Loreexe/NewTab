# Matrice permessi — stato v1.2.2 e piano v2

Fonte attuale: `src/manifest.json` (v1.2.2).

## Permessi attuali (v1.2.2)

| Tipo | Valore | Uso |
|---|---|---|
| `permissions` | `identity` | OAuth Chrome (`launchWebAuthFlow`, `getRedirectURL`) |
| `permissions` | `storage` | `chrome.storage.local` (AppStorage) e `chrome.storage.session` (access token OAuth) |
| `permissions` | `alarms` | Scheduler periodico del service worker (`newtab-provider-sync`) |
| `permissions` | `system.cpu` | Widget Monitor Sistema |
| `permissions` | `system.memory` | Widget Monitor Sistema |
| `host_permissions` | OAuth/API: `accounts.spotify.com`, `api.spotify.com`, `www.googleapis.com`, `oauth2.googleapis.com` | Spotify e Google Calendar (invariati; riduzione on-demand rimandata) |
| `host_permissions` | Provider dati: `api.openweathermap.org`, `query1.finance.yahoo.com`, `api.coingecko.com`, `www.ansa.it`, `www.wired.it`, `xml2.corriereobjects.it` | Meteo, Stocks, feed RSS di default (rimosso `api.rss2json.com`) |
| `host_permissions` | AI: `api.openai.com`, `generativelanguage.googleapis.com`, `api.deepseek.com`, `openrouter.ai`, `api.groq.com`, `http://localhost/*`, `http://127.0.0.1/*` | Chat AI / Ollama |
| `host_permissions` | `raw.githubusercontent.com`, `api.github.com` | Controllo aggiornamenti (Releases + fallback manifest) |
| `optional_host_permissions` | `https://*/*`, `http://*/*` | Endpoint AI personalizzati e feed RSS aggiunti dall'utente (richiesta on-demand) |

## Permessi previsti v2

| Ambito | Permesso | Modalità di richiesta | Note |
|---|---|---|---|
| Core/OAuth | `identity`, `storage` | statici (necessari all'avvio) | invariati |
| Sysmonitor | `system.cpu`, `system.memory` | statici oppure opzionali se Chrome lo consente | valutare on-demand all'attivazione widget |
| Provider dati (meteo, stocks, RSS, Spotify, Google, AI) | host specifici | **on-demand** all'attivazione/collegamento della funzione via `chrome.permissions.request` | rimuovere i 16 host statici non indispensabili; per RSS richiedere origine del feed aggiunto; per AI endpoint già previsto |
| Aggiornamenti | `raw.githubusercontent.com` o sostituito da API Releases GitHub (`api.github.com`) | statico o on-demand al click "Verifica ora" | in v2 passaggio a GitHub Releases |
| Agente — elenco schede | `tabs` | richiesto quando l'utente attiva la modalità agente, con spiegazione | serve per titolo/URL/id schede |
| Agente — lettura contenuto | `scripting` + host permission `http/https` | richiesto contestualmente all'attivazione agente | estrazione testo via `executeScript`; pagine `chrome://`, Web Store, viewer PDF escluse |
| Agente — azioni | nessun permesso aggiuntivo | — | apertura/navigazione/chiusura tab via `chrome.tabs` (già coperto da `tabs`); ogni azione con effetti richiede conferma |

## Principi
- Minimo privilegio: ogni host opzionale richiesto solo quando la funzione viene attivata.
- Revoca semplice: disattivando widget/agente l'app non deve più richiedere i relativi permessi.
- Nessun permesso per cookies, history, bookmarks, downloads, declarativeNetRequest.
- La CSP resta `script-src 'self'; object-src 'self';`.
