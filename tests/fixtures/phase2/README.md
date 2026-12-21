# Fixture fase 2

Payload statici e deterministici che rispecchiano i formati delle API reali
consumate dai provider di `src/core/providers/`. Servono come risposte mock dei
test e del harness e2e (`tools/harness/extension.mjs`), senza rete reale e senza
credenziali. Date e valori sono fissi: non usare l'orologio di sistema.

| File | Usato da | Formato | Note |
| --- | --- | --- | --- |
| `weather-forecast.json` | Harness e2e per `https://api.openweathermap.org/data/2.5/forecast`; provider `src/core/providers/weather.js`; widget `src/components/meteo/meteo.js` | JSON OpenWeatherMap 5-day forecast (`/data/2.5/forecast`) | `city.name` = "Palermo"; 8 voci orarie con `dt` crescenti da `1773568800` (15 marzo 2026, +1 ora), `main.temp` da 18 a 21.5, `weather[0].description`/`weather[0].icon`, `dt_txt` ISO. Icone presenti: `01d`, `03d`, `10n`. |
| `coingecko-prices.json` | Harness e2e per `https://api.coingecko.com/api/v3/simple/price`; provider `src/core/providers/stocks.js` (`fetchCryptoPrices`) | JSON CoinGecko `/simple/price?vs_currencies=usd&include_24hr_change=true` | `bitcoin` (65000 USD, +1.5%) ed `ethereum` (3200 USD, -0.8%). |
| `yahoo-aapl.json` | Harness e2e per `https://query1.finance.yahoo.com/v8/finance/chart/`; provider `src/core/providers/stocks.js` (`fetchStockQuote`, `fetchYahooChart`) | JSON Yahoo Finance chart API v8 | `chart.result[0].meta` con `regularMarketPrice` 210.5, `chartPreviousClose` 205, `longName` "Apple Inc.", `shortName` "Apple"; `indicators.quote[0].close` = [200, 202, 205, 208, 210.5]. |
| `feed-ansa.xml` | Harness e2e per i feed RSS (ANSA e affini); provider `src/core/providers/rss.js` (`fetchFeed`, `parseFeedXml`) | RSS 2.0 | `channel.title` = "ANSA"; 3 `item` con `title`, `link` https://www.ansa.it/..., `pubDate` RFC 822 e `description`. Il primo titolo contiene l'entità `&amp;`; il terzo item ha il `link` in `CDATA`. |
| `feed-atom.xml` | Harness e2e per i feed Atom (URL che contiene "atom"); provider `src/core/providers/rss.js` (`parseFeedXml`) | Atom 1.0 (`http://www.w3.org/2005/Atom`) | 2 `entry` con `title`, `link href` (https://example.invalid/atom/1 e /2) e `updated` ISO 8601. |
| `README.md` | Documentazione | Markdown | Questa tabella. |

## Regole per modificarle

- Mantenere i valori deterministici e i campi minimi consumati dai provider:
  se si rimuove un campo usato dal codice, il test o lo screenshot e2e cambia
  comportamento.
- XML: entità sempre escapate (`&amp;`, `&lt;`, ...) e nessun HTML fuori da
  `CDATA`; i tag devono restare bilanciati.
- JSON: niente commenti e niente virgole finali, così `JSON.parse` resta valido.
- Nessun dato reale, token o chiave API: sono tutte risposte fittizie.
