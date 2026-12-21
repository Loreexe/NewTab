import { AppStorage } from '../../shared/storage.js';
import { getAppStore } from '../../core/store.js';
import { getCacheEntry, isFresh, ageMs } from '../../core/cache.js';
import { MESSAGE_TYPES, sendMessage } from '../../core/messages.js';
import { STOCK_TTL_MS, fetchAllStocks } from '../../core/providers/stocks.js';
import { showToast } from '../../ui/toast.js';

AppStorage.ready(() => {
    const store = getAppStore();
    if (store.get('stocks_enabled') !== true) return;

    // DOM Elements
    const addBtn = document.getElementById('stocks-add-btn');
    const formPanel = document.getElementById('stocks-form');
    const symbolInput = document.getElementById('stocks-symbol-input');
    const cancelFormBtn = document.getElementById('stocks-cancel-form');
    const saveFormBtn = document.getElementById('stocks-save-form');
    const listContainer = document.getElementById('stocks-list');

    const DEFAULT_ASSETS = [
        { symbol: 'BTC', name: 'Bitcoin', type: 'crypto', apiId: 'bitcoin' },
        { symbol: 'ETH', name: 'Ethereum', type: 'crypto', apiId: 'ethereum' },
        { symbol: 'AAPL', name: 'Apple Inc.', type: 'stock', yahooSymbol: 'AAPL' },
        { symbol: 'TSLA', name: 'Tesla Inc.', type: 'stock', yahooSymbol: 'TSLA' }
    ];

    function loadAssets() {
        const stored = store.get('stocks_assets');
        return Array.isArray(stored) ? stored : DEFAULT_ASSETS;
    }
    let assets = loadAssets();

    function persistAssets() {
        store.set('stocks_assets', assets);
    }

    // Toggle add form
    if (addBtn && formPanel) {
        addBtn.addEventListener('click', () => {
            const isHidden = formPanel.style.display === 'none';
            formPanel.style.display = isHidden ? 'flex' : 'none';
            if (isHidden && symbolInput) {
                symbolInput.value = '';
                symbolInput.focus();
            }
        });
    }

    if (cancelFormBtn && formPanel) {
        cancelFormBtn.addEventListener('click', () => {
            formPanel.style.display = 'none';
        });
    }

    // Save asset
    if (saveFormBtn && formPanel) {
        saveFormBtn.addEventListener('click', async (e) => {
            e.preventDefault();
            const rawSymbol = symbolInput.value.trim().toUpperCase();
            if (!rawSymbol) return;

            if (assets.some(a => a.symbol === rawSymbol)) {
                showToast({ message: 'Questo simbolo è già presente!' });
                return;
            }

            const cryptoMap = {
                'BTC': 'bitcoin', 'ETH': 'ethereum', 'SOL': 'solana',
                'DOGE': 'dogecoin', 'ADA': 'cardano', 'XRP': 'ripple',
                'DOT': 'polkadot', 'LINK': 'chainlink', 'LTC': 'litecoin'
            };

            let newAsset = {};
            if (cryptoMap[rawSymbol]) {
                newAsset = {
                    symbol: rawSymbol,
                    name: rawSymbol === 'BTC' ? 'Bitcoin' : rawSymbol === 'ETH' ? 'Ethereum' : rawSymbol,
                    type: 'crypto',
                    apiId: cryptoMap[rawSymbol]
                };
                assets.push(newAsset);
                persistAssets();
                formPanel.style.display = 'none';
                requestSync({ showLoading: true });
            } else {
                const originalBtnText = saveFormBtn.textContent;
                saveFormBtn.textContent = 'Verifica...';
                saveFormBtn.disabled = true;
                if (cancelFormBtn) cancelFormBtn.disabled = true;
                if (symbolInput) symbolInput.disabled = true;

                try {
                    const candidate = {
                        symbol: rawSymbol,
                        name: rawSymbol,
                        type: 'stock',
                        yahooSymbol: rawSymbol
                    };
                    const result = await fetchAllStocks([candidate]);
                    const quote = result && result.prices ? result.prices[rawSymbol] : null;
                    if (quote && Number.isFinite(quote.price)) {
                        newAsset = {
                            symbol: rawSymbol,
                            name: quote.name || rawSymbol,
                            type: 'stock',
                            yahooSymbol: rawSymbol
                        };
                        assets.push(newAsset);
                        persistAssets();
                        formPanel.style.display = 'none';
                        requestSync({ showLoading: true });
                    } else {
                        showToast({ message: `Il simbolo "${rawSymbol}" non è stato trovato su Yahoo Finance.` });
                    }
                } catch (err) {
                    console.warn('Errore durante la validazione del simbolo:', err && err.message ? err.message : err);
                    showToast({ message: `Impossibile verificare il simbolo "${rawSymbol}" a causa di un errore di rete o CORS.` });
                } finally {
                    saveFormBtn.textContent = originalBtnText;
                    saveFormBtn.disabled = false;
                    if (cancelFormBtn) cancelFormBtn.disabled = false;
                    if (symbolInput) symbolInput.disabled = false;
                }
            }
        });
    }

    function generateSparkline(changePercent, closes) {
        const width = 50;
        const height = 20;
        if (Array.isArray(closes) && closes.length >= 2) {
            const min = Math.min(...closes);
            const max = Math.max(...closes);
            const range = (max - min) || 1;
            const stepX = width / (closes.length - 1);
            let d = '';
            closes.forEach((c, i) => {
                const y = height - 2 - ((c - min) / range) * (height - 4);
                d += (i === 0 ? `M 0,${y.toFixed(1)}` : ` L ${(i * stepX).toFixed(1)},${y.toFixed(1)}`);
            });
            return `<path d="${d}" class="sparkline-path" />`;
        }
        const y2 = changePercent >= 0 ? 4 : height - 4;
        return `<path d="M 0,${height / 2} L ${width},${y2}" class="sparkline-path" opacity="0.5" />`;
    }

    let syncInFlight = false;
    let lastNotice = null;

    function appendNotice(kind, text, { spinner = false, actionLabel = '', onAction = null } = {}) {
        if (!listContainer) return;
        const el = document.createElement('div');
        const variant = kind === 'error' ? 'danger' : kind;
        el.className = `ui-notice ui-notice-${variant} stocks-notice`;
        el.setAttribute('role', variant === 'danger' ? 'alert' : 'status');
        if (spinner) {
            const sp = document.createElement('span');
            sp.className = 'ui-spinner';
            sp.setAttribute('aria-hidden', 'true');
            el.appendChild(sp);
        }
        const msg = document.createElement('span');
        msg.textContent = text;
        el.appendChild(msg);
        if (actionLabel && typeof onAction === 'function') {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'ui-notice-action';
            btn.textContent = actionLabel;
            btn.addEventListener('click', onAction);
            el.appendChild(btn);
        }
        listContainer.appendChild(el);
    }

    function renderAssetList(prices, { cached = false, notice = null } = {}) {
        if (!listContainer) return;
        listContainer.textContent = '';

        if (notice) {
            lastNotice = notice;
            appendNotice(notice.kind, notice.text, notice);
        } else {
            lastNotice = null;
        }

        if (assets.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'ui-empty-state stocks-empty';
            const title = document.createElement('strong');
            title.textContent = 'Nessun titolo attivo';
            const hint = document.createElement('span');
            hint.textContent = 'Clicca su + per aggiungerne.';
            empty.appendChild(title);
            empty.appendChild(hint);
            listContainer.appendChild(empty);
            return;
        }

        let namesChanged = false;
        assets.forEach(asset => {
            const raw = prices ? prices[asset.symbol] : null;
            const data = raw ? Object.assign({}, raw, cached ? { _cached: true } : {}) : null;

            if (data && data.name && data.name !== asset.name) {
                asset.name = data.name;
                namesChanged = true;
            }

            const isNegative = data ? data.change < 0 : false;
            let priceFormatted = 'N/D';
            let changeFormatted = data && data._cached ? 'cache' : 'N/D';
            let sparklineHtml = '';

            if (data) {
                priceFormatted = (data._cached ? '~' : '') + (data.price >= 1000
                    ? '$' + Math.round(data.price).toLocaleString('it-IT')
                    : '$' + data.price.toFixed(2));
                if (!data._cached) {
                    changeFormatted = (data.change >= 0 ? '+' : '') + data.change.toFixed(2) + '%';
                } else {
                    changeFormatted = (data.change >= 0 ? '+' : '') + data.change.toFixed(2) + '% (cache)';
                }
                sparklineHtml = generateSparkline(data.change, data.closes);
            } else {
                sparklineHtml = `<line x1="0" y1="10" x2="50" y2="10" stroke="rgba(255,255,255,0.2)" stroke-dasharray="2,2" />`;
            }

            const itemDiv = document.createElement('div');
            itemDiv.className = `stock-item ${isNegative ? 'negative' : ''}`;

            const left = document.createElement('div');
            left.className = 'stock-left';
            const sym = document.createElement('span');
            sym.className = 'stock-sym';
            sym.textContent = asset.symbol;
            const nm = document.createElement('span');
            nm.className = 'stock-name';
            nm.title = asset.name;
            nm.textContent = asset.name;
            left.appendChild(sym);
            left.appendChild(nm);

            const chartWrap = document.createElement('div');
            chartWrap.innerHTML = `<svg class="stock-chart" viewBox="0 0 50 20">${sparklineHtml}</svg>`;

            const right = document.createElement('div');
            right.className = 'stock-right';
            const pr = document.createElement('span');
            pr.className = 'stock-price';
            pr.textContent = priceFormatted;
            const ch = document.createElement('span');
            ch.className = 'stock-change';
            ch.textContent = changeFormatted;
            right.appendChild(pr);
            right.appendChild(ch);

            const deleteBtn = document.createElement('button');
            deleteBtn.className = 'stock-delete-btn';
            deleteBtn.title = 'Rimuovi';
            deleteBtn.textContent = '✕';

            itemDiv.appendChild(left);
            itemDiv.appendChild(chartWrap.firstChild);
            itemDiv.appendChild(right);
            itemDiv.appendChild(deleteBtn);

            deleteBtn.addEventListener('click', () => {
                if (confirm(`Rimuovere ${asset.symbol} dalla lista?`)) {
                    assets = assets.filter(a => a.symbol !== asset.symbol);
                    persistAssets();
                    renderFromCache();
                }
            });

            listContainer.appendChild(itemDiv);
        });

        if (namesChanged) {
            persistAssets();
        }
    }

    function renderFromCache({ suppressRefresh = false } = {}) {
        const cache = getCacheEntry(store, 'stocks_cache');
        const fresh = isFresh(cache, STOCK_TTL_MS);
        if (cache && cache.prices) {
            if (fresh) {
                renderAssetList(cache.prices, { cached: false });
                return;
            }
            const ageMin = Math.max(1, Math.round(ageMs(cache) / 60000));
            renderAssetList(cache.prices, {
                cached: true,
                notice: {
                    kind: 'warning',
                    text: `Prezzi in cache (${ageMin} min fa).`,
                    actionLabel: 'Riprova',
                    onAction: () => requestSync({ showLoading: true })
                }
            });
            if (!suppressRefresh) requestSync();
            return;
        }

        renderAssetList({}, {
            cached: false,
            notice: { kind: 'info', text: 'Aggiornamento prezzi...', spinner: true }
        });
        if (!suppressRefresh) requestSync({ showLoading: true });
    }

    async function requestSync({ showLoading = false } = {}) {
        if (syncInFlight) return;
        syncInFlight = true;
        if (showLoading) {
            renderAssetList({}, {
                cached: false,
                notice: { kind: 'info', text: 'Aggiornamento prezzi...', spinner: true }
            });
        }
        try {
            const response = await sendMessage(MESSAGE_TYPES.SYNC_NOW);
            if (!response || !response.ok) {
                throw new Error(response && response.error ? response.error : 'Sincronizzazione non riuscita');
            }
            const summary = response.summary || {};
            if (summary.stocks === 'error') {
                const cache = getCacheEntry(store, 'stocks_cache');
                if (cache && cache.prices) {
                    const ageMin = Math.max(1, Math.round(ageMs(cache) / 60000));
                    renderAssetList(cache.prices, {
                        cached: true,
                        notice: {
                            kind: 'warning',
                            text: `Prezzi non aggiornati: mostro la cache (${ageMin} min fa).`,
                            actionLabel: 'Riprova',
                            onAction: () => requestSync({ showLoading: true })
                        }
                    });
                } else {
                    renderAssetList({}, {
                        cached: false,
                        notice: {
                            kind: 'error',
                            text: 'Prezzi non disponibili. Riprova più tardi.',
                            actionLabel: 'Riprova',
                            onAction: () => requestSync({ showLoading: true })
                        }
                    });
                }
            } else {
                renderFromCache({ suppressRefresh: true });
            }
        } catch (err) {
            const cache = getCacheEntry(store, 'stocks_cache');
            if (cache && cache.prices) {
                renderAssetList(cache.prices, {
                    cached: true,
                    notice: {
                        kind: 'warning',
                        text: 'Prezzi non aggiornati: mostro la cache.',
                        actionLabel: 'Riprova',
                        onAction: () => requestSync({ showLoading: true })
                    }
                });
            } else {
                renderAssetList({}, {
                    cached: false,
                    notice: {
                        kind: 'error',
                        text: 'Prezzi non disponibili. Riprova più tardi.',
                        actionLabel: 'Riprova',
                        onAction: () => requestSync({ showLoading: true })
                    }
                });
            }
            console.warn('[Stocks] Aggiornamento non riuscito:', err && err.message ? err.message : err);
        } finally {
            syncInFlight = false;
        }
    }

    AppStorage.onExternalChange((key) => {
        if (store.get('stocks_enabled') !== true) return;
        if (key === 'stocks_assets') {
            assets = loadAssets();
        }
        if (key === 'stocks_cache' || key === 'stocks_assets') {
            renderFromCache({ suppressRefresh: true });
        }
    });

    renderFromCache();
});
