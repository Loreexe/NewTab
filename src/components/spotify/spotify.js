import { AppStorage } from '../../shared/storage.js';
import { AppOAuth } from '../../shared/oauth.js';
import { AppNet } from '../../shared/net.js';
import { createOAuthClient } from '../../core/oauth-client.js';
import { getAppStore } from '../../core/store.js';
import { MESSAGE_TYPES } from '../../core/messages.js';
import { showToast } from '../../ui/toast.js';

export const SpotifyActions = { logout: () => {} };

AppStorage.ready(async () => {
    const store = getAppStore();
    const oauth = createOAuthClient({ provider: 'spotify', store });
    await oauth.migrateLegacyTokens().catch((err) => {
        console.warn('[Spotify] Migrazione token legacy non riuscita:', err);
    });

    // State variables
    let localProgressMs = 0;
    let durationMs = 0;
    let progressInterval = null;
    let syncInterval = null;
    let isPlaying = false;
    let lastVolumePercent = 50;
    let isMuted = false;
    let lastActionTime = 0; // Timestamp of the last user interaction
    let lastFetchTime = 0;  // Timestamp of the last API fetch to prevent spamming
    let rateLimitedUntil = 0; // Timestamp fino al quale rispettare il Retry-After di Spotify

    // UI elements
    const spotifyLoginContainer = document.getElementById("spotify-login-container");
    const spotifyPlayerContent = document.getElementById("spotify-player-content");
    const spotifyConnectBtn = document.getElementById("spotify-connect-btn");
    
    const albumArt = document.getElementById("albumArt");
    const nomeCanzone = document.getElementById("nomecanzone");
    const cantante = document.getElementById("cantante");
    
    const playBtn = document.getElementById("pulsanteplay");
    const prevBtn = document.getElementById("canzoneprecedente");
    const nextBtn = document.getElementById("prossimacanzone");
    
    const progressEl = document.getElementById("progress");
    const currentTimeEl = document.getElementById("currentTime");
    const durationEl = document.getElementById("duration");
    const progressBarClickable = document.getElementById("progress-bar-clickable");
    
    const volumeSlider = document.getElementById("volume-slider");
    const volumeIcon = document.getElementById("volume-icon");
    const musicPlayerContainer = document.querySelector(".music-player");

    // Helper per loggare avvisi di rete transitori come warning senza inquinare la dashboard errori di Chrome
    function logSpotifyError(context, error) {
        if (!navigator.onLine || error.name === 'AbortError' || (error.message && error.message.includes('fetch'))) {
            console.warn(`[Spotify] ${context} non riuscito (rete non disponibile o timeout):`, error.message || error);
        } else {
            console.error(`[Spotify] ${context}:`, error);
        }
    }

    // Toggle UI display
    function showConnectedUI() {
        if (spotifyLoginContainer) spotifyLoginContainer.style.display = "none";
        if (spotifyPlayerContent) spotifyPlayerContent.style.display = "flex";
    }

    // Display the login button
    function showDisconnectedUI() {
        if (spotifyLoginContainer) spotifyLoginContainer.style.display = "flex";
        if (spotifyPlayerContent) spotifyPlayerContent.style.display = "none";
    }

    // Ferma polling/progress e mostra lo stato disconnesso (anche in Impostazioni)
    function applyDisconnectedUI() {
        clearInterval(progressInterval);
        clearInterval(syncInterval);
        syncInterval = null;

        showDisconnectedUI();

        // Hide disconnect button in settings if modal is open
        const disconnectContainer = document.getElementById("settings-spotify-disconnect-container");
        if (disconnectContainer) disconnectContainer.style.display = "none";
    }

    // Launch Spotify Web Authorization PKCE Flow (via client OAuth condiviso)
    async function loginToSpotify() {
        const clientId = (store.get('spotify_client_id') || "").trim();
        if (!clientId) {
            showToast({ message: "Configura il tuo Spotify Client ID nelle Impostazioni (icona ⚙️ in alto a destra)." });
            return;
        }
        if (!AppOAuth.getRedirectUri()) {
            showToast({ message: "L'API chrome.identity non è disponibile: impossibile avviare il login Spotify." });
            return;
        }
        if (typeof chrome === 'undefined' || !chrome.identity) {
            showToast({ message: "L'API chrome.identity non è disponibile." });
            return;
        }

        try {
            const token = await oauth.launchAuthFlow({ interactive: true });
            if (!token) {
                console.warn("Spotify auth annullato dall'utente, nessun alert.");
                return;
            }
            await initPlayer();
        } catch (error) {
            const errorMsg = error && error.message ? error.message : String(error);
            if (AppOAuth.isUserCancel(errorMsg)) {
                console.warn("Spotify auth annullato dall'utente, nessun alert.");
                return;
            }
            console.error("Auth flow error:", errorMsg);

            // "Authorization page could not be loaded" typically means the Redirect URI
            // in the Spotify Developer Dashboard doesn't match chrome.identity.getRedirectURL().
            const redirectUri = AppOAuth.getRedirectUri() || "(non disponibile)";
            const isUriMismatch = errorMsg.toLowerCase().includes("could not be loaded") ||
                                  errorMsg.toLowerCase().includes("not be loaded");
            if (isUriMismatch) {
                showToast({ message: "Errore Spotify: la pagina di autorizzazione non può essere caricata.\n\n" +
                    "Causa più comune: il Redirect URI non è registrato nella Spotify Developer Dashboard.\n\n" +
                    "🔧 Soluzione:\n" +
                    "1. Vai su https://developer.spotify.com/dashboard\n" +
                    "2. Apri la tua app → Edit Settings\n" +
                    "3. Aggiungi esattamente questo Redirect URI:\n\n" +
                    redirectUri + "\n\n" +
                    "4. Salva e riprova." });
            } else {
                showToast({ message: "Errore nel collegamento Spotify: " + errorMsg });
            }
        }
    }

    // Logout function
    async function logoutSpotify() {
        try {
            await oauth.clearCredentials();
        } catch (error) {
            console.warn('[Spotify] Pulizia credenziali non riuscita:', error);
        }

        applyDisconnectedUI();
    }

    // Format millisecond time to mm:ss
    function formatTime(ms) {
        const totalSeconds = Math.floor(ms / 1000);
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = totalSeconds % 60;
        return `${minutes}:${seconds.toString().padStart(2, '0')}`;
    }

    // Update Progress Bar UI
    function updateProgressBarUI() {
        if (durationMs > 0) {
            const percentage = Math.min((localProgressMs / durationMs) * 100, 100);
            if (progressEl) progressEl.style.width = `${percentage}%`;
            if (currentTimeEl) currentTimeEl.textContent = formatTime(localProgressMs);
            if (durationEl) durationEl.textContent = formatTime(durationMs);
        } else {
            if (progressEl) progressEl.style.width = "0%";
            if (currentTimeEl) currentTimeEl.textContent = "0:00";
            if (durationEl) durationEl.textContent = "0:00";
        }
    }

    // Update speaker icon based on volume level
    function updateVolumeIcon(volume) {
        if (!volumeIcon) return;
        if (volume === 0) {
            volumeIcon.textContent = "🔇";
        } else if (volume < 30) {
            volumeIcon.textContent = "🔈";
        } else if (volume < 70) {
            volumeIcon.textContent = "🔉";
        } else {
            volumeIcon.textContent = "🔊";
        }
    }

    // Helper: start local progress increment
    function startLocalProgress() {
        clearInterval(progressInterval);
        progressInterval = setInterval(() => {
            localProgressMs = Math.min(localProgressMs + 1000, durationMs);
            updateProgressBarUI();
            if (localProgressMs >= durationMs) {
                clearInterval(progressInterval);
                // After song finishes, sync with server after a short delay
                setTimeout(() => updatePlayer(true), 1500);
            }
        }, 1000);
    }

    // Update player contents (with throttle control)
    async function updatePlayer(force = false, retriedAuth = false) {
        // Se siamo offline o la scheda è in background (e non è una chiamata forzata attiva), saltiamo
        if (!navigator.onLine || (document.hidden && !force)) {
            return;
        }

        // Se Spotify ci ha chiesto di rallentare (Retry-After), vale anche per le
        // chiamate forzate del polling: altrimenti continueremmo a colpire l'API.
        if (Date.now() < rateLimitedUntil) {
            return;
        }

        // Prevent spamming the API: limit fetches to once every 3 seconds unless forced
        if (!force && (Date.now() - lastFetchTime < 3000)) {
            return;
        }
        lastFetchTime = Date.now();

        const token = await oauth.getAccessToken();
        if (!token) {
            // Mostra UI disconnessa solo se la sessione OAuth non è più connessa
            // (non per un fallimento temporaneo di refresh/rete).
            const connected = await oauth.isConnected();
            if (!connected) {
                applyDisconnectedUI();
            }
            return;
        }

        try {
            const response = await AppNet.fetchWithTimeout("https://api.spotify.com/v1/me/player", {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }, 8000);

            if (response.status === 204 || response.status === 404) {
                // No active playback
                const isControlCooldown = (Date.now() - lastActionTime < 3500);
                if (!isControlCooldown) {
                    if (nomeCanzone) nomeCanzone.textContent = "Nessuna riproduzione";
                    if (cantante) cantante.textContent = "Avvia Spotify";
                    if (albumArt) albumArt.src = "images/spotify-logo.svg";
                    
                    isPlaying = false;
                    localProgressMs = 0;
                    durationMs = 0;
                    updateProgressBarUI();
                    
                    if (playBtn) playBtn.textContent = "▶";
                    clearInterval(progressInterval);
                }
                return;
            }

            if (!response.ok) {
                if (response.status === 401) {
                    if (!retriedAuth) {
                        const newToken = await oauth.getAccessToken({ forceRefresh: true });
                        if (newToken) {
                            updatePlayer(true, true);
                        } else {
                            const connected = await oauth.isConnected();
                            if (!connected) applyDisconnectedUI();
                        }
                    }
                } else if (response.status === 429) {
                    const retryAfter = parseInt(response.headers.get("Retry-After"), 10) || 10;
                    console.warn(`[Spotify] Rate limited (429). Retry after ${retryAfter}s`);
                    // Vale per tutti i percorsi, compreso il polling forzato.
                    rateLimitedUntil = Date.now() + (retryAfter * 1000);
                } else {
                    console.warn(`[Spotify] Risposta API non riuscita: HTTP ${response.status}`);
                }
                return;
            }

            const data = await response.json();
            
            showConnectedUI();

            if (data && data.item) {
                // Always update track metadata (art, name, artists)
                if (albumArt) albumArt.src = data.item.album.images[0]?.url || "images/spotify-logo.svg";
                if (nomeCanzone) nomeCanzone.textContent = data.item.name;
                if (cantante) cantante.textContent = data.item.artists.map(artist => artist.name).join(', ');
                
                durationMs = data.item.duration_ms || 0;

                // Update volume slider and icon based on device state
                if (data.device && volumeSlider) {
                    if (document.activeElement !== volumeSlider) {
                        volumeSlider.value = data.device.volume_percent;
                    }
                    lastVolumePercent = data.device.volume_percent || 50;
                    updateVolumeIcon(data.device.volume_percent);
                }

                // Optimistic UI check: only update play/pause state and progress if not in cooldown
                const isControlCooldown = (Date.now() - lastActionTime < 3500);
                if (!isControlCooldown) {
                    localProgressMs = data.progress_ms || 0;
                    updateProgressBarUI();

                    isPlaying = data.is_playing;
                    if (playBtn) playBtn.textContent = isPlaying ? "⏸" : "▶";

                    clearInterval(progressInterval);
                    if (isPlaying) {
                        startLocalProgress();
                    }
                }
            }
        } catch (error) {
            logSpotifyError("Aggiornamento player", error);
        }
    }

    // Play / Resume helper with fallback to available devices
    async function playOrResume() {
        const token = await oauth.getAccessToken();
        if (!token) return;

        try {
            lastActionTime = Date.now(); // Start cooldown
            
            // 1. Try direct play/resume
            let response = await AppNet.fetchWithTimeout("https://api.spotify.com/v1/me/player/play", {
                method: "PUT",
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json"
                }
            }, 8000);

            if (response.ok) {
                isPlaying = true;
                if (playBtn) playBtn.textContent = "⏸";
                startLocalProgress();
                return;
            }

            // 2. If it fails (usually 404 NO_ACTIVE_DEVICE), query available devices
            const devicesResponse = await AppNet.fetchWithTimeout("https://api.spotify.com/v1/me/player/devices", {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }, 8000);

            if (!devicesResponse.ok) {
                showToast({ message: "Impossibile controllare Spotify. Assicurati che l'app Spotify sia attiva." });
                return;
            }

            const devicesData = await devicesResponse.json();
            const devices = devicesData.devices || [];

            if (devices.length > 0) {
                const targetDevice = devices.find(d => d.is_active) || devices[0];
                
                // Transfer playback to targeted device and force play: true (much more reliable)
                response = await AppNet.fetchWithTimeout("https://api.spotify.com/v1/me/player", {
                    method: "PUT",
                    headers: {
                        Authorization: `Bearer ${token}`,
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        device_ids: [targetDevice.id],
                        play: true
                    })
                }, 8000);

                if (response.ok) {
                    isPlaying = true;
                    if (playBtn) playBtn.textContent = "⏸";
                    startLocalProgress();
                } else {
                    showToast({ message: "Impossibile avviare Spotify. Apri l'app sul tuo dispositivo ed avvia un brano." });
                }
            } else {
                showToast({ message: "Nessun dispositivo Spotify rilevato. Assicurati che l'app Spotify sia aperta sul tuo cellulare o computer." });
            }
        } catch (error) {
            logSpotifyError("Ripresa riproduzione", error);
            showToast({ message: "Errore durante la riproduzione di Spotify." });
        }
    }

    // Control Event Listeners
    if (playBtn) {
        playBtn.addEventListener("click", async () => {
            const token = await oauth.getAccessToken();
            if (!token) return;

            lastActionTime = Date.now(); // Start cooldown

            if (isPlaying) {
                // Optimistic Pause
                isPlaying = false;
                playBtn.textContent = "▶";
                clearInterval(progressInterval);

                try {
                    await AppNet.fetchWithTimeout("https://api.spotify.com/v1/me/player/pause", {
                        method: "PUT",
                        headers: {
                            Authorization: `Bearer ${token}`,
                            "Content-Type": "application/json"
                        }
                    }, 8000);
                } catch (error) {
                    logSpotifyError("Pausa", error);
                }
            } else {
                // Optimistic Play / Resume (smart resume)
                await playOrResume();
            }
        });
    }

    if (nextBtn) {
        nextBtn.addEventListener("click", async () => {
            const token = await oauth.getAccessToken();
            if (!token) return;

            lastActionTime = Date.now(); // Start cooldown
            
            try {
                const response = await AppNet.fetchWithTimeout("https://api.spotify.com/v1/me/player/next", {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }, 8000);
                if (response.ok) {
                    // Wait 1.5 seconds for Spotify backend to switch tracks before forcing metadata sync
                    setTimeout(() => updatePlayer(true), 1500);
                }
            } catch (error) {
                logSpotifyError("Traccia successiva", error);
            }
        });
    }

    if (prevBtn) {
        prevBtn.addEventListener("click", async () => {
            const token = await oauth.getAccessToken();
            if (!token) return;

            lastActionTime = Date.now(); // Start cooldown

            try {
                const response = await AppNet.fetchWithTimeout("https://api.spotify.com/v1/me/player/previous", {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }, 8000);
                if (response.ok) {
                    // Wait 1.5 seconds for Spotify backend to switch tracks before forcing metadata sync
                    setTimeout(() => updatePlayer(true), 1500);
                }
            } catch (error) {
                logSpotifyError("Traccia precedente", error);
            }
        });
    }

    // Seeking on progress bar click
    if (progressBarClickable) {
        progressBarClickable.addEventListener("click", async (e) => {
            const token = await oauth.getAccessToken();
            if (!token || durationMs === 0) return;

            lastActionTime = Date.now(); // Start cooldown

            const rect = progressBarClickable.getBoundingClientRect();
            const clickX = e.clientX - rect.left;
            const width = rect.width;
            const percentage = clickX / width;
            const seekPositionMs = Math.round(percentage * durationMs);

            try {
                // Optimistically seek locally
                localProgressMs = seekPositionMs;
                updateProgressBarUI();

                await AppNet.fetchWithTimeout(`https://api.spotify.com/v1/me/player/seek?position_ms=${seekPositionMs}`, {
                    method: "PUT",
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }, 8000);
            } catch (error) {
                logSpotifyError("Seek barra avanzamento", error);
            }
        });
    }

    // Volume Slider Event Listeners
    if (volumeSlider) {
        volumeSlider.addEventListener("input", (e) => {
            const volume = parseInt(e.target.value);
            updateVolumeIcon(volume);
            isMuted = (volume === 0);
        });

        volumeSlider.addEventListener("change", async (e) => {
            const token = await oauth.getAccessToken();
            if (!token) return;
            const volume = parseInt(e.target.value);
            lastVolumePercent = volume;
            try {
                await AppNet.fetchWithTimeout(`https://api.spotify.com/v1/me/player/volume?volume_percent=${volume}`, {
                    method: "PUT",
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }, 8000);
            } catch (error) {
                logSpotifyError("Impostazione volume", error);
            }
        });
    }

    // Volume Icon Click (Mute / Unmute Toggle)
    if (volumeIcon) {
        volumeIcon.addEventListener("click", async () => {
            const token = await oauth.getAccessToken();
            if (!token) return;

            isMuted = !isMuted;
            const targetVolume = isMuted ? 0 : (lastVolumePercent > 0 ? lastVolumePercent : 50);

            try {
                const response = await AppNet.fetchWithTimeout(`https://api.spotify.com/v1/me/player/volume?volume_percent=${targetVolume}`, {
                    method: "PUT",
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }, 8000);
                if (response.ok) {
                    if (volumeSlider) volumeSlider.value = targetVolume;
                    updateVolumeIcon(targetVolume);
                }
            } catch (error) {
                logSpotifyError("Mute/unmute", error);
            }
        });
    }

    // Real-time State Sync on Mouse Enter / Hover (Throttled to once every 3s)
    if (musicPlayerContainer) {
        musicPlayerContainer.addEventListener("mouseenter", () => {
            updatePlayer();
        });
    }

    if (spotifyConnectBtn) {
        spotifyConnectBtn.addEventListener("click", loginToSpotify);
    }

    async function isSpotifyConnected() {
        if (!store.get('spotify_enabled')) return false;
        try {
            return await oauth.isConnected();
        } catch (_err) {
            return false;
        }
    }

    function startSyncPolling() {
        clearInterval(syncInterval);
        syncInterval = setInterval(() => {
            if (!document.hidden && navigator.onLine) {
                updatePlayer(true);
            }
        }, 10000);
    }

    function stopSyncPolling() {
        clearInterval(syncInterval);
        syncInterval = null;
    }

    // Initialize player on load
    async function initPlayer() {
        if (store.get('spotify_enabled') === false) {
            return;
        }
        const token = await oauth.getAccessToken();
        if (token) {
            showConnectedUI();
            if (!document.hidden) {
                updatePlayer(true);
                startSyncPolling();
            }
        } else if (await oauth.isConnected()) {
            showConnectedUI();
        } else {
            showDisconnectedUI();
        }
    }

    // Gestione visibilità scheda e ricollegamento alla rete
    document.addEventListener("visibilitychange", async () => {
        if (document.hidden) {
            stopSyncPolling();
        } else if (await isSpotifyConnected()) {
            startSyncPolling();
            if (navigator.onLine) {
                updatePlayer(true);
            }
        }
    });

    window.addEventListener("online", async () => {
        if (!document.hidden && await isSpotifyConnected()) {
            startSyncPolling();
            updatePlayer(true);
        }
    });

    window.addEventListener("offline", () => {
        stopSyncPolling();
    });

    // Tick di sincronizzazione dal service worker (solo pagina visibile e online)
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage
        && typeof chrome.runtime.onMessage.addListener === 'function') {
        chrome.runtime.onMessage.addListener((message) => {
            if (!message || message.type !== MESSAGE_TYPES.SYNC_TICK) return;
            const providers = message.payload && Array.isArray(message.payload.providers)
                ? message.payload.providers
                : [];
            if (!providers.includes('spotify')) return;
            if (document.hidden || !navigator.onLine) return;
            isSpotifyConnected()
                .then((connected) => {
                    if (connected) updatePlayer(true);
                })
                .catch((err) => {
                    console.warn('[Spotify] Sync tick non riuscito:', err);
                });
        });
    }

    // Expose logout function globally so settings modal can invoke it
    SpotifyActions.logout = logoutSpotify;

    // Run initialization
    initPlayer();
});
