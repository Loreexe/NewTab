import { AppStorage } from '../../shared/storage.js';
import { AppSanitize } from '../../shared/sanitize.js';
import { AppIcons } from '../../shared/icons.js';
import { AppNet } from '../../shared/net.js';
import { AI_PROVIDERS } from '../../shared/defaults.js';
import { buildChatRequest, extractDeltaText, createSseParser } from '../../core/providers/ai.js';
import { getAppStore } from '../../core/store.js';
import { createAgentTools } from '../../core/agent/tools.js';
import { createAgentSession } from '../../core/agent/runtime.js';

AppStorage.ready(() => {
    // chat.js - Gestore della chat con integrazione avatar e visualizzazione premium

    // Widget disattivato: non serve caricare il parser Markdown né costruire la UI.
    // Le Impostazioni ricaricano la pagina quando il flag cambia.
    if (AppStorage.getItem('chat_enabled') !== 'true') return;

    // Migrazione una tantum del modello legacy (prima avveniva dentro un getter,
    // quindi a ogni invio).
    const store = getAppStore();
    const agentTools = createAgentTools({ store });

    if (AppStorage.getItem('chat_model') === 'gemini-2.5-flash') {
      AppStorage.setItem('chat_model', 'gemini-1.5-flash');
    }

    function getApiKey() {
      return (AppStorage.getItem("chat_api_key") || AppStorage.getItem("gemini_api_key") || "").trim();
    }

    function getChatEndpoint() {
      let endpoint = (AppStorage.getItem("chat_endpoint") || "").trim();
      const apiKey = getApiKey();

      const providers = AI_PROVIDERS || {};
      if (!endpoint || !/^https?:\/\//i.test(endpoint)) {
        const provider = AppStorage.getItem("chat_provider");
        if (provider && providers[provider]) {
          endpoint = providers[provider].endpoint;
        } else if (apiKey.startsWith("AIzaSy")) {
          endpoint = providers.gemini ? providers.gemini.endpoint : "https://generativelanguage.googleapis.com/v1beta/openai";
        } else {
          endpoint = providers.openai ? providers.openai.endpoint : "https://api.openai.com/v1";
        }
      }

      endpoint = endpoint.replace(/\/+$/, '');
      if (endpoint === 'https://api.openai.com') {
        endpoint = 'https://api.openai.com/v1';
      }
      if (!endpoint.endsWith('/chat/completions') && !endpoint.includes(':generateContent')) {
        endpoint += '/chat/completions';
      }
      return endpoint;
    }

    function getChatModel() {
      const custom = (AppStorage.getItem("chat_model") || "").trim();
      if (custom) {
        return custom;
      }

      const provider = AppStorage.getItem("chat_provider");
      const providers = AI_PROVIDERS || {};
      if (provider && providers[provider]) {
        return providers[provider].model;
      }

      const endpoint = getChatEndpoint();
      if (endpoint.includes("generativelanguage.googleapis.com")) {
        return "gemini-1.5-flash";
      }
      return "gpt-4o-mini";
    }

    function getMessageText(item) {
      if (!item) return '';
      if (typeof item.content === 'string') return item.content;
      if (Array.isArray(item.parts) && item.parts[0]?.text) return item.parts[0].text;
      return '';
    }

    const messagesContainer = document.getElementById("ai-chat-messages");
    const inputField = document.getElementById("ai-chat-input");
    const sendButton = document.getElementById("ai-chat-send-btn") || document.querySelector(".ai-chat-button");

    const agentContainer = document.querySelector('.ai-chat-container.agent-chat')
      || document.querySelector('.ai-chat-container');
    const agentToggle = document.getElementById('ai-chat-agent-toggle');
    const agentModeButtons = agentToggle
      ? Array.from(agentToggle.querySelectorAll('[role="radio"][data-mode]'))
      : [];
    const permissionNotice = document.getElementById('agent-permission-notice');
    const permissionActionBtn = permissionNotice
      ? permissionNotice.querySelector('.agent-permission-notice__action')
      : null;
    const permissionNoticeText = permissionNotice
      ? permissionNotice.querySelector('.agent-permission-notice__text')
      : null;
    const confirmHost = document.getElementById('agent-confirm-host');
    const contextBar = document.getElementById('agent-context-bar');
    const attachButton = document.getElementById('agent-attach-tab');
    const chipsEl = document.getElementById('agent-chips');

    let agentMode = Boolean(store.get('agent_mode_enabled'));
    let attachedTabs = [];
    let agentSession = null;
    let agentBusy = false;
    let pendingConfirmation = null;
    let agentPermissionsGranted = null;
    let undoToastState = null;

    const AGENT_PERMISSIONS = { permissions: ['tabs', 'scripting'], origins: ['https://*/*', 'http://*/*'] };
    const AGENT_PLACEHOLDER = "Chiedi all'agente di agire su Calendario o To-Do…";
    const CHAT_PLACEHOLDER = "Scrivi un messaggio...";
    const AGENT_PERM_TEXT_DEFAULT = "L'agente può rispondere, ma non può leggere le schede nel contesto finché non abiliti l'accesso.";
    const AGENT_PERM_TEXT_DENIED = "Accesso alle schede non concesso. L'agente può rispondere, ma non può leggere le schede nel contesto finché non abiliti l'accesso.";
    const AGENT_SCROLL_THRESHOLD = 48;

    const AGENT_SVG = {
      check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m4 12.5 5 5L20 6.5"/></svg>',
      x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6 6 18"/></svg>',
      shield: '<svg class="agent-confirm-card__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 3l7 2.6V11c0 4.6-3 7.8-7 9.4C8 18.8 5 15.6 5 11V5.6L12 3z"/><path d="m9 11.5 2 2 4-4"/></svg>',
      confirmWarning: '<svg class="agent-confirm-card__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
      warning: '<svg class="agent-confirm-card__risk-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>'
    };

    function createStaticSvg(markup) {
      const tpl = document.createElement('template');
      tpl.innerHTML = markup;
      return tpl.content.firstElementChild;
    }

    function isNearBottom(el) {
      if (!el) return false;
      return (el.scrollHeight - el.scrollTop - el.clientHeight) <= AGENT_SCROLL_THRESHOLD;
    }

    function scrollToBottom(el) {
      if (el) el.scrollTop = el.scrollHeight;
    }

    function scrollIfNearBottom(el, wasNear) {
      if (el && wasNear) scrollToBottom(el);
    }

    function appendToMessages(node, shouldScroll) {
      if (!messagesContainer) return;
      if (confirmHost && confirmHost.parentNode === messagesContainer) {
        messagesContainer.insertBefore(node, confirmHost);
      } else {
        messagesContainer.appendChild(node);
      }
      if (shouldScroll) scrollToBottom(messagesContainer);
    }

    const storedHistory = AppStorage.getJSON('chat_history', []);
    let chatHistory = Array.isArray(storedHistory) ? storedHistory : [];
    if (chatHistory.length > 40) chatHistory = chatHistory.slice(-40);

    function saveChatHistory() {
      try {
        if (chatHistory.length > 40) chatHistory = chatHistory.slice(-40);
        AppStorage.setItem("chat_history", JSON.stringify(chatHistory));
      } catch (e) {
        try {
          chatHistory = chatHistory.slice(-20);
          AppStorage.setItem("chat_history", JSON.stringify(chatHistory));
        } catch (e2) {}
      }
    }

    function getProfileName() {
      return (AppStorage.getItem("profile_name") || "Utente").trim() || "Utente";
    }

    function getSystemInstruction() {
      const name = getProfileName();
      return `Sei un assistente AI. L'utente si chiama ${name} e vuole risposte brevi.`;
    }

    function renderMarkdownSafe(text) {
      try {
        if (window.marked && AppSanitize) {
          return AppSanitize.sanitizeMarkdownHtml(window.marked.parse(text || ""));
        }
      } catch (e) {}
      return null;
    }

    function extractAiText(data) {
      if (!data) return null;

      // 1. Array wrapper (es. Hugging Face TGI / proxy multi-scelta)
      if (Array.isArray(data)) {
        if (data.length === 0) return null;
        if (typeof data[0] === 'string') return data.join('\n');
        if (data[0]?.generated_text) return data[0].generated_text;
        if (data[0]?.choices) return extractAiText(data[0]);
      }

      // 2. Errore API restituito dentro una risposta 200 OK
      if (data.error) {
        if (typeof data.error === 'string') return `Errore API: ${data.error}`;
        if (typeof data.error.message === 'string') return `Errore API: ${data.error.message}`;
      }

      // 3. Formato standard OpenAI choices
      if (Array.isArray(data.choices) && data.choices.length > 0) {
        const choice = data.choices[0];
        const msg = choice.message;
        if (msg) {
          if (typeof msg.content === 'string' && msg.content.trim()) {
            return msg.content;
          }
          if (Array.isArray(msg.content)) {
            const joined = msg.content
              .map(part => (typeof part === 'string' ? part : (part?.text || '')))
              .filter(Boolean)
              .join('\n');
            if (joined.trim()) return joined;
          }
          if (typeof msg.reasoning_content === 'string' && msg.reasoning_content.trim()) {
            return msg.reasoning_content;
          }
          if (typeof msg.refusal === 'string' && msg.refusal.trim()) {
            return `Rifiuto del modello: ${msg.refusal}`;
          }
        }
        if (typeof choice.delta?.content === 'string' && choice.delta.content.trim()) {
          return choice.delta.content;
        }
        if (typeof choice.text === 'string' && choice.text.trim()) {
          return choice.text;
        }
        if (choice.finish_reason && choice.finish_reason !== 'stop') {
          return `Risposta interrotta (${choice.finish_reason}).`;
        }
      }

      // 4. Formato nativo Google Gemini candidates
      if (Array.isArray(data.candidates) && data.candidates.length > 0) {
        const candidate = data.candidates[0];
        const parts = candidate.content?.parts;
        if (Array.isArray(parts)) {
          const text = parts.map(p => p.text || '').filter(Boolean).join('\n');
          if (text.trim()) return text;
        }
        if (typeof candidate.output === 'string' && candidate.output.trim()) {
          return candidate.output;
        }
        if (candidate.finishReason && candidate.finishReason !== 'STOP') {
          return `Risposta interrotta da Gemini (${candidate.finishReason}).`;
        }
      }

      // 5. Formato nativo Ollama (/api/chat)
      if (data.message && typeof data.message.content === 'string' && data.message.content.trim()) {
        return data.message.content;
      }

      // 6. Formato nativo Ollama (/api/generate)
      if (typeof data.response === 'string' && data.response.trim()) {
        return data.response;
      }

      // 7. Formato nativo Anthropic Claude (/v1/messages)
      if (Array.isArray(data.content)) {
        const text = data.content
          .map(b => (typeof b === 'string' ? b : (b?.text || '')))
          .filter(Boolean)
          .join('\n');
        if (text.trim()) return text;
      }

      // 8. Campi testo diretti
      if (typeof data.text === 'string' && data.text.trim()) return data.text;
      if (typeof data.output === 'string' && data.output.trim()) return data.output;
      if (typeof data.result === 'string' && data.result.trim()) return data.result;
      if (typeof data.answer === 'string' && data.answer.trim()) return data.answer;

      try {
        const keys = Object.keys(data);
        if (keys.length > 0) {
          console.warn("[Chat] Risposta in formato non previsto:", data);
          return `Risposta ricevuta in formato non riconosciuto: ${JSON.stringify(data).slice(0, 300)}`;
        }
      } catch (e) {}

      return null;
    }

    function addAiChatMessage(content, sender, isMarkdown = false) {
      if (!messagesContainer) return;
      const wrapper = document.createElement("div");
      wrapper.className = `ai-chat-message-wrapper ai-chat-${sender}-wrapper`;

      const avatar = document.createElement("div");
      avatar.className = `ai-chat-avatar ai-chat-${sender}-avatar`;
      if (sender === "ai") {
        avatar.innerHTML = AppIcons ? AppIcons.getSvg('aiAvatar', { width: 14, height: 14 }) : '';
      } else {
        const nm = getProfileName();
        avatar.textContent = (nm.charAt(0) || "U").toUpperCase();
      }

      const bubble = document.createElement("div");
      bubble.className = `ai-chat-message-bubble ai-chat-${sender}-bubble`;
      if (isMarkdown) {
        const safe = renderMarkdownSafe(content);
        if (safe !== null) bubble.innerHTML = safe;
        else bubble.textContent = content;
      } else {
        bubble.textContent = content;
      }

      wrapper.appendChild(avatar);
      wrapper.appendChild(bubble);
      const shouldScroll = !agentMode || sender === "user" ? true : isNearBottom(messagesContainer);
      appendToMessages(wrapper, shouldScroll);
    }

    // Il parser Markdown (40 KB) serve solo alla chat: viene caricato on-demand
    // e non a ogni apertura della nuova scheda.
    let markedLoading = null;
    function loadMarkedScript() {
      if (window.marked) return Promise.resolve();
      if (markedLoading) return markedLoading;
      markedLoading = new Promise((resolve) => {
        const script = document.createElement('script');
        script.src = 'shared/marked.min.js';
        script.onload = () => resolve();
        script.onerror = () => {
          markedLoading = null;
          console.warn('[Chat] Parser Markdown non disponibile: uso testo semplice.');
          resolve();
        };
        document.head.appendChild(script);
      });
      return markedLoading;
    }

    function renderInitialMessages() {
      if (chatHistory.length > 0) {
        chatHistory.forEach(item => {
          const sender = (item.role === "user") ? "user" : "ai";
          const text = getMessageText(item);
          if (text && text !== "(nessuna risposta)" && !text.startsWith("⚠️")) {
            addAiChatMessage(text, sender, sender === "ai");
          }
        });
      } else if (!getApiKey() && !/^https?:\/\/(localhost|127\.0\.0\.1)/i.test(getChatEndpoint())) {
        addAiChatMessage("⚠️ Configura la tua API Key nelle impostazioni (⚙️) per iniziare a chattare.", "ai");
      } else {
        addAiChatMessage(`Ciao ${getProfileName()}! Come posso aiutarti oggi? 💫`, "ai");
      }
    }

    loadMarkedScript().then(renderInitialMessages);

    // Indicatore versione (per verificare che l'estensione sia aggiornata)
    const chatHeader = document.querySelector('.ai-chat-header-title');
    if (chatHeader) {
      // Letta dal manifest: era hardcoded su v1.1.1 e restava ferma ai bump di versione.
      let extensionVersion = '?';
      try {
        if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getManifest) {
          extensionVersion = chrome.runtime.getManifest().version || '?';
        }
      } catch (e) { /* ignore */ }
      chatHeader.title = 'Custom New Tab v' + extensionVersion;
    }

    let isSending = false;

    // ── Agente chat: permessi, modalità, chip, invio e conferme ─────────────
    function isPermissionsApiAvailable() {
      return typeof chrome !== 'undefined'
        && chrome.permissions
        && typeof chrome.permissions.contains === 'function';
    }

    function queryChromePermission(method, info) {
      return new Promise((resolve) => {
        if (typeof chrome === 'undefined'
          || !chrome.permissions
          || typeof chrome.permissions[method] !== 'function') {
          resolve(false);
          return;
        }
        let settled = false;
        const done = (value) => {
          if (settled) return;
          settled = true;
          resolve(Boolean(value));
        };
        try {
          const maybePromise = chrome.permissions[method](info, (granted) => {
            try {
              const lastError = chrome.runtime && chrome.runtime.lastError;
              if (lastError) {
                done(false);
                return;
              }
            } catch (_err) {}
            done(granted);
          });
          if (maybePromise && typeof maybePromise.then === 'function') {
            maybePromise.then(done, () => done(false));
          }
        } catch (_err) {
          done(false);
        }
      });
    }

    async function hasAgentPermissions() {
      return queryChromePermission('contains', AGENT_PERMISSIONS);
    }

    function requestAgentPermissions() {
      return queryChromePermission('request', AGENT_PERMISSIONS);
    }

    function updatePermissionNotice() {
      if (!permissionNotice) return;
      const show = agentMode && agentPermissionsGranted === false;
      permissionNotice.hidden = !show;
    }

    async function refreshPermissions() {
      try {
        agentPermissionsGranted = await hasAgentPermissions();
      } catch (_err) {
        agentPermissionsGranted = false;
      }
      updatePermissionNotice();
      return agentPermissionsGranted;
    }

    function getTabLabel(tab) {
      const title = tab && typeof tab.title === 'string' ? tab.title.trim() : '';
      if (title) return title;
      const url = tab && typeof tab.url === 'string' ? tab.url.trim() : '';
      if (url) return url;
      return `Scheda ${tab && tab.tabId !== undefined ? tab.tabId : ''}`.trim();
    }

    function renderChips() {
      const hasChips = agentMode && attachedTabs.length > 0;
      if (chipsEl) {
        chipsEl.textContent = '';
        if (hasChips) {
          for (const tab of attachedTabs) {
            const label = getTabLabel(tab);
            const li = document.createElement('li');
            li.className = 'agent-chip';
            li.dataset.tabId = String(tab.tabId);
            const dot = document.createElement('span');
            dot.className = 'agent-chip__dot';
            dot.setAttribute('aria-hidden', 'true');
            const title = document.createElement('span');
            title.className = 'agent-chip__title';
            title.textContent = label;
            title.title = label;
            const removeBtn = document.createElement('button');
            removeBtn.type = 'button';
            removeBtn.className = 'agent-chip__remove';
            removeBtn.setAttribute('aria-label', `Rimuovi contesto: ${label}`);
            removeBtn.appendChild(createStaticSvg(AGENT_SVG.x));
            li.appendChild(dot);
            li.appendChild(title);
            li.appendChild(removeBtn);
            chipsEl.appendChild(li);
          }
        }
        chipsEl.hidden = !hasChips;
      }
      if (contextBar) contextBar.hidden = !agentMode;
      if (attachButton) attachButton.hidden = !agentMode;
    }

    function applyModeUI() {
      for (const btn of agentModeButtons) {
        const active = (btn.dataset.mode === 'agent') === agentMode;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-checked', active ? 'true' : 'false');
        btn.tabIndex = active ? 0 : -1;
      }
      if (inputField) {
        inputField.placeholder = agentMode ? AGENT_PLACEHOLDER : CHAT_PLACEHOLDER;
      }
      renderChips();
      updatePermissionNotice();
    }

    function setAgentMode(mode, { persist = true } = {}) {
      agentMode = mode === 'agent';
      applyModeUI();
      if (persist) {
        try {
          store.set('agent_mode_enabled', agentMode);
        } catch (_err) {}
      }
      if (agentMode) refreshPermissions();
    }

    function showAgentHint(text) {
      if (!messagesContainer) return;
      const wasNear = isNearBottom(messagesContainer);
      const el = document.createElement('div');
      el.className = 'agent-status';
      el.setAttribute('role', 'status');
      const txt = document.createElement('span');
      txt.className = 'agent-status__text';
      txt.textContent = text;
      el.appendChild(txt);
      appendToMessages(el, wasNear);
      setTimeout(() => {
        try { el.remove(); } catch (_err) {}
      }, 5000);
    }

    function createAgentStatusEl(text) {
      const el = document.createElement('div');
      el.className = 'agent-status';
      el.setAttribute('role', 'status');
      const spinner = document.createElement('span');
      spinner.className = 'ui-spinner';
      spinner.setAttribute('aria-hidden', 'true');
      const span = document.createElement('span');
      span.className = 'agent-status__text';
      span.textContent = text;
      el.appendChild(spinner);
      el.appendChild(span);
      return el;
    }

    function setRunStatus(run, text) {
      if (!run || !messagesContainer) return;
      const wasNear = isNearBottom(messagesContainer);
      if (!run.statusEl || !run.statusEl.isConnected) {
        run.statusEl = createAgentStatusEl(text);
        appendToMessages(run.statusEl, wasNear);
      } else {
        const txt = run.statusEl.querySelector('.agent-status__text');
        if (txt) txt.textContent = text;
      }
    }

    function removeRunStatus(run) {
      if (run && run.statusEl) {
        try { run.statusEl.remove(); } catch (_err) {}
        run.statusEl = null;
      }
    }

    function formatToolArgs(name, args) {
      let json = '{}';
      try {
        json = JSON.stringify(args ?? {}, null, 2);
      } catch (_err) {
        json = '{}';
      }
      return `${name}(${json})`;
    }

    function describeToolCall(name, args) {
      const a = args && typeof args === 'object' ? args : {};
      const val = (v) => (typeof v === 'string' ? v : (v === undefined || v === null ? '' : String(v)));
      switch (name) {
        case 'browser_list_tabs':
          return a.query ? `Cerca schede: "${val(a.query)}"` : 'Elenca le schede aperte';
        case 'browser_read_tab':
          return `Leggi la scheda #${val(a.tabId)}`;
        case 'widgets_list':
          return 'Elenca i widget della dashboard';
        case 'quick_links_list':
          return 'Elenca i link rapidi';
        case 'settings_get':
          return `Leggi impostazione "${val(a.key)}"`;
        case 'todo_list':
          return 'Elenca i to-do';
        case 'browser_open_url':
          return `Apri ${val(a.url)}`;
        case 'browser_navigate_tab':
          return `Naviga la scheda #${val(a.tabId)} verso ${val(a.url)}`;
        case 'browser_close_tab':
          return `Chiudi la scheda #${val(a.tabId)}`;
        case 'widget_toggle':
          return `Widget "${val(a.id)}": ${a.enabled === true ? 'attiva' : (a.enabled === false ? 'disattiva' : 'inverti')}`;
        case 'settings_set':
          return `Modifica impostazione "${val(a.key)}"`;
        case 'quick_link_add':
          return `Aggiungi link "${val(a.name)}"`;
        case 'quick_link_remove':
          return `Rimuovi link dalla categoria "${val(a.categoryId)}"`;
        case 'category_add':
          return `Aggiungi categoria "${val(a.title)}"`;
        case 'category_rename':
          return `Rinomina categoria "${val(a.categoryId)}" in "${val(a.title)}"`;
        case 'category_remove':
          return `Rimuovi categoria "${val(a.categoryId)}"`;
        case 'todo_add':
          return `Aggiungi to-do "${val(a.text)}"`;
        case 'todo_toggle':
          return `Aggiorna to-do #${val(a.id)}`;
        case 'todo_delete':
          return `Elimina to-do #${val(a.id)}`;
        case 'countdown_add':
          return `Aggiungi countdown "${val(a.title)}"`;
        case 'calendar_add_local_event':
          return `Aggiungi evento "${val(a.title)}"`;
        case 'undo':
          return 'Azione annullata';
        default:
          return `Esegui ${name || 'azione'}`;
      }
    }

    function createToolCard(run, name, args, shouldScroll, summaryOverride) {
      const article = document.createElement('article');
      article.className = 'agent-tool-card is-running';
      article.dataset.tool = String(name || '');
      const header = document.createElement('div');
      header.className = 'agent-tool-card__header';
      const icon = document.createElement('span');
      icon.className = 'agent-tool-card__icon';
      icon.setAttribute('aria-hidden', 'true');
      const spinner = document.createElement('span');
      spinner.className = 'ui-spinner';
      icon.appendChild(spinner);
      const textWrap = document.createElement('div');
      textWrap.className = 'agent-tool-card__text';
      const nameEl = document.createElement('span');
      nameEl.className = 'agent-tool-card__name';
      nameEl.textContent = String(name || '');
      const summaryEl = document.createElement('p');
      summaryEl.className = 'agent-tool-card__summary';
      summaryEl.textContent = summaryOverride || describeToolCall(name, args);
      textWrap.appendChild(nameEl);
      textWrap.appendChild(summaryEl);
      const statusEl = document.createElement('span');
      statusEl.className = 'agent-tool-card__status';
      statusEl.textContent = 'In esecuzione…';
      header.appendChild(icon);
      header.appendChild(textWrap);
      header.appendChild(statusEl);
      const details = document.createElement('details');
      details.className = 'agent-tool-card__details';
      const summaryDetails = document.createElement('summary');
      summaryDetails.textContent = 'Dettagli';
      const detailsBody = document.createElement('div');
      detailsBody.className = 'agent-tool-card__details-body';
      detailsBody.textContent = formatToolArgs(name, args);
      details.appendChild(summaryDetails);
      details.appendChild(detailsBody);
      article.appendChild(header);
      article.appendChild(details);
      appendToMessages(article, shouldScroll);
      const record = {
        name: String(name || ''),
        args,
        article,
        icon,
        statusEl,
        summaryEl,
        detailsEl: details,
        detailsBody,
        state: 'running'
      };
      if (run && Array.isArray(run.cards)) run.cards.push(record);
      return record;
    }

    function setToolIcon(record, kind) {
      record.icon.textContent = '';
      if (kind === 'running') {
        const spinner = document.createElement('span');
        spinner.className = 'ui-spinner';
        record.icon.appendChild(spinner);
      } else if (kind === 'done') {
        record.icon.appendChild(createStaticSvg(AGENT_SVG.check));
      } else if (kind === 'error') {
        record.icon.appendChild(createStaticSvg(AGENT_SVG.x));
      }
    }

    function finalizeToolCard(record, ok, summary, shouldScroll) {
      if (!record) return;
      record.article.classList.remove('is-running');
      record.article.classList.add(ok ? 'is-done' : 'is-error');
      record.state = ok ? 'done' : 'error';
      record.statusEl.textContent = ok ? 'Fatto' : 'Errore';
      setToolIcon(record, ok ? 'done' : 'error');
      if (!ok) {
        const existing = record.article.querySelector('.agent-tool-card__error');
        const errEl = existing || document.createElement('p');
        errEl.className = 'agent-tool-card__error';
        errEl.textContent = summary || 'Operazione non riuscita.';
        if (!existing && record.detailsEl) {
          record.article.insertBefore(errEl, record.detailsEl);
        }
      }
      if (summary) {
        record.detailsBody.textContent = `${record.detailsBody.textContent}\n→ ${summary}`;
      }
      if (shouldScroll) scrollToBottom(messagesContainer);
    }

    function handleAgentEvent(run, event) {
      if (!run || !event || typeof event !== 'object') return;
      if (event.type === 'status') {
        if (event.status === 'thinking') setRunStatus(run, 'Sto pensando…');
        else if (event.status === 'waiting_confirmation') setRunStatus(run, 'In attesa di conferma…');
        return;
      }
      if (event.type === 'tool_start') {
        const name = String(event.name || '');
        const existing = run.cards.find((card) => card.state === 'running' && card.name === name);
        if (existing) {
          existing.args = event.args;
          existing.detailsBody.textContent = formatToolArgs(event.name, event.args);
        } else {
          const wasNear = isNearBottom(messagesContainer);
          createToolCard(run, event.name, event.args, wasNear);
        }
        setRunStatus(run, 'Sto agendo…');
        return;
      }
      if (event.type === 'tool_result') {
        const name = String(event.name || '');
        let record = run.cards.find((card) => card.state === 'running' && card.name === name);
        const wasNear = isNearBottom(messagesContainer);
        if (!record) {
          record = createToolCard(run, name, {}, wasNear);
        }
        finalizeToolCard(record, Boolean(event.ok), event.summary, wasNear);
      }
    }

    function getAgentSession() {
      if (!agentSession) {
        agentSession = createAgentSession({
          tools: agentTools,
          store,
          getModelConfig: () => ({
            endpoint: getChatEndpoint(),
            model: getChatModel(),
            apiKey: getApiKey()
          })
        });
      }
      return agentSession;
    }

    function setAgentInputBusy(busy) {
      if (inputField) inputField.disabled = busy;
      if (sendButton) sendButton.disabled = busy;
    }

    function finishAgentRun(run, { focus = true } = {}) {
      removeRunStatus(run);
      agentBusy = false;
      setAgentInputBusy(false);
      if (focus && inputField) {
        try { inputField.focus(); } catch (_err) {}
      }
    }

    function confirmButtonLabel(preview) {
      const title = preview && typeof preview.title === 'string' ? preview.title.trim() : '';
      if (title) return title;
      return preview && preview.destructive ? 'Elimina' : 'Conferma';
    }

    function addConfirmStatus(card, text, iconSvg) {
      const previous = card.querySelector('.agent-confirm-card__status');
      if (previous) previous.remove();
      const status = document.createElement('div');
      status.className = 'agent-confirm-card__status';
      const icon = createStaticSvg(iconSvg);
      icon.classList.add('agent-confirm-card__status-icon');
      status.appendChild(icon);
      const span = document.createElement('span');
      span.textContent = text;
      status.appendChild(span);
      card.appendChild(status);
    }

    function supersedeCard(card) {
      if (!card) return;
      card.classList.add('is-superseded');
      card.querySelectorAll('button').forEach((btn) => { btn.disabled = true; });
      if (confirmHost && card.parentNode === confirmHost && messagesContainer) {
        messagesContainer.insertBefore(card, confirmHost);
      }
      addConfirmStatus(card, 'Superato — sostituito da una richiesta più recente', AGENT_SVG.x);
    }

    function showConfirmationCard(run, conf) {
      if (!confirmHost) {
        handleAgentOutcome(run, { type: 'error', message: 'Impossibile mostrare la richiesta di conferma.' });
        return;
      }
      const pendingCard = confirmHost.querySelector('.agent-confirm-card');
      if (pendingCard) supersedeCard(pendingCard);

      const preview = conf && conf.preview && typeof conf.preview === 'object' ? conf.preview : {};
      const destructive = Boolean(preview.destructive);
      const card = document.createElement('article');
      card.className = 'agent-confirm-card' + (destructive ? ' agent-confirm-card--destructive' : '');
      card.dataset.actionId = String(conf && conf.confirmationId ? conf.confirmationId : '');

      const header = document.createElement('div');
      header.className = 'agent-confirm-card__header';
      header.appendChild(createStaticSvg(destructive ? AGENT_SVG.confirmWarning : AGENT_SVG.shield));
      const titles = document.createElement('div');
      titles.className = 'agent-confirm-card__titles';
      const titleEl = document.createElement('h3');
      titleEl.className = 'agent-confirm-card__title';
      titleEl.tabIndex = -1;
      titleEl.textContent = 'Conferma azione';
      const actionName = document.createElement('p');
      actionName.className = 'agent-confirm-card__action-name';
      const previewTitle = preview.title && String(preview.title).trim()
        ? String(preview.title).trim()
        : String((conf && conf.toolName) || 'Azione');
      actionName.textContent = previewTitle;
      titles.appendChild(titleEl);
      titles.appendChild(actionName);
      header.appendChild(titles);
      card.appendChild(header);

      const hasBefore = preview.before !== undefined && preview.before !== null;
      const hasAfter = preview.after !== undefined && preview.after !== null;
      if (hasBefore && hasAfter) {
        const diff = document.createElement('div');
        diff.className = 'agent-confirm-card__diff';
        const beforeBlock = document.createElement('div');
        beforeBlock.className = 'agent-confirm-card__diff-block agent-confirm-card__diff-block--before';
        const beforeLabel = document.createElement('span');
        beforeLabel.className = 'agent-confirm-card__diff-label';
        beforeLabel.textContent = 'Prima';
        const beforeValue = document.createElement('p');
        beforeValue.className = 'agent-confirm-card__field-value';
        beforeValue.textContent = String(preview.before);
        beforeBlock.appendChild(beforeLabel);
        beforeBlock.appendChild(beforeValue);
        const afterBlock = document.createElement('div');
        afterBlock.className = 'agent-confirm-card__diff-block agent-confirm-card__diff-block--after';
        const afterLabel = document.createElement('span');
        afterLabel.className = 'agent-confirm-card__diff-label';
        afterLabel.textContent = 'Dopo';
        const afterValue = document.createElement('p');
        afterValue.className = 'agent-confirm-card__field-value';
        afterValue.textContent = String(preview.after);
        afterBlock.appendChild(afterLabel);
        afterBlock.appendChild(afterValue);
        diff.appendChild(beforeBlock);
        diff.appendChild(afterBlock);
        card.appendChild(diff);
        if (preview.summary) {
          const note = document.createElement('p');
          note.className = 'agent-confirm-card__diff-note';
          note.textContent = String(preview.summary);
          card.appendChild(note);
        }
      } else {
        const summary = document.createElement('p');
        summary.className = 'agent-confirm-card__summary';
        summary.textContent = String(preview.summary || previewTitle);
        card.appendChild(summary);
      }

      if (destructive) {
        const risk = document.createElement('div');
        risk.className = 'agent-confirm-card__risk';
        risk.setAttribute('role', 'note');
        risk.appendChild(createStaticSvg(AGENT_SVG.warning));
        const riskText = document.createElement('span');
        riskText.textContent = 'Questa azione non può essere annullata. Procedi solo se sei sicuro.';
        risk.appendChild(riskText);
        card.appendChild(risk);
      }

      const actions = document.createElement('div');
      actions.className = 'agent-confirm-card__actions';
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'ui-btn ui-btn--ghost agent-confirm-card__cancel';
      cancelBtn.dataset.action = 'cancel';
      cancelBtn.textContent = 'Annulla';
      const confirmBtn = document.createElement('button');
      confirmBtn.type = 'button';
      confirmBtn.className = `ui-btn ${destructive ? 'ui-btn--danger' : 'ui-btn--primary'} ui-btn--lg agent-confirm-card__primary`;
      confirmBtn.dataset.action = 'confirm';
      confirmBtn.textContent = confirmButtonLabel(preview);
      actions.appendChild(cancelBtn);
      actions.appendChild(confirmBtn);
      card.appendChild(actions);

      const wasNear = isNearBottom(messagesContainer);
      confirmHost.appendChild(card);
      scrollIfNearBottom(messagesContainer, wasNear);
      try { titleEl.focus({ preventScroll: true }); } catch (_err) { try { titleEl.focus(); } catch (_e2) {} }

      const pending = {
        id: String(conf && conf.confirmationId ? conf.confirmationId : ''),
        card,
        run,
        resolved: false
      };
      pendingConfirmation = pending;
      cancelBtn.addEventListener('click', () => resolvePendingConfirmation(pending, false));
      confirmBtn.addEventListener('click', () => resolvePendingConfirmation(pending, true));
    }

    function dismissUndoToast() {
      if (!undoToastState) return;
      if (undoToastState.timer) clearTimeout(undoToastState.timer);
      const el = undoToastState.el;
      undoToastState = null;
      if (el && el.parentNode) {
        try { el.remove(); } catch (_err) {}
      }
    }

    function showUndoToast(message) {
      dismissUndoToast();
      const anchor = agentContainer || document.querySelector('.ai-chat-container');
      if (!anchor) return;
      const toast = document.createElement('div');
      toast.className = 'agent-toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      const icon = createStaticSvg(AGENT_SVG.check);
      icon.classList.add('agent-toast__icon');
      const msg = document.createElement('span');
      msg.className = 'agent-toast__message';
      msg.textContent = message || 'Azione eseguita';
      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      actionBtn.className = 'agent-toast__action';
      actionBtn.textContent = 'Annulla';
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'agent-toast__close';
      closeBtn.setAttribute('aria-label', 'Chiudi notifica');
      closeBtn.appendChild(createStaticSvg(AGENT_SVG.x));
      toast.appendChild(icon);
      toast.appendChild(msg);
      toast.appendChild(actionBtn);
      toast.appendChild(closeBtn);
      anchor.appendChild(toast);

      const state = { el: toast, timer: null, remaining: 6000, startedAt: Date.now() };
      undoToastState = state;
      const arm = (ms) => {
        state.remaining = Math.max(0, ms);
        state.startedAt = Date.now();
        if (state.timer) clearTimeout(state.timer);
        state.timer = setTimeout(() => { dismissUndoToast(); }, state.remaining);
      };
      const pause = () => {
        if (!undoToastState || undoToastState !== state) return;
        if (state.timer) {
          clearTimeout(state.timer);
          state.timer = null;
        }
        const elapsed = Math.max(0, Date.now() - state.startedAt);
        state.remaining = Math.max(0, state.remaining - elapsed);
      };
      const resume = () => {
        if (!undoToastState || undoToastState !== state || state.timer) return;
        if (state.remaining <= 0) {
          dismissUndoToast();
          return;
        }
        arm(state.remaining);
      };
      arm(6000);
      toast.addEventListener('mouseenter', pause);
      toast.addEventListener('mouseleave', resume);
      toast.addEventListener('focusin', pause);
      toast.addEventListener('focusout', (event) => {
        if (!toast.contains(event.relatedTarget)) resume();
      });
      closeBtn.addEventListener('click', () => dismissUndoToast());
      actionBtn.addEventListener('click', async () => {
        actionBtn.disabled = true;
        let result;
        try {
          result = await getAgentSession().undoLast();
        } catch (err) {
          result = { ok: false, error: err && err.message ? err.message : String(err) };
        }
        dismissUndoToast();
        if (result && result.ok) {
          const run = { statusEl: null, cards: [] };
          const near = isNearBottom(messagesContainer);
          const record = createToolCard(run, 'undo', result.undone ? { label: result.undone.label } : {}, near, 'Azione annullata');
          finalizeToolCard(record, true, 'Azione annullata', isNearBottom(messagesContainer));
        } else {
          addAiChatMessage((result && result.error) || "Impossibile annullare l'azione.", 'ai');
        }
        if (inputField && !inputField.disabled) inputField.focus();
      });
    }

    async function resolvePendingConfirmation(pending, approved) {
      if (!pending || pending.resolved) return;
      pending.resolved = true;
      const card = pending.card;
      const run = pending.run;
      if (pendingConfirmation === pending) pendingConfirmation = null;
      card.querySelectorAll('button').forEach((btn) => { btn.disabled = true; });
      card.classList.add(approved ? 'is-resolved' : 'is-cancelled');
      addConfirmStatus(
        card,
        approved ? 'Confermata — azione applicata' : 'Annullata — nessuna modifica applicata',
        approved ? AGENT_SVG.check : AGENT_SVG.x
      );
      // La card risolta resta nel flusso come prova storica, prima del host.
      if (confirmHost && card.parentNode === confirmHost && messagesContainer) {
        messagesContainer.insertBefore(card, confirmHost);
      }
      setRunStatus(run, approved ? 'Sto agendo…' : 'Sto pensando…');
      const beforeLog = agentTools.getActionLog();
      const beforeId = beforeLog && beforeLog[0] ? beforeLog[0].id : null;
      let outcome;
      try {
        outcome = await getAgentSession().confirmAction(pending.id, approved);
      } catch (err) {
        outcome = { type: 'error', message: 'Errore: ' + (err && err.message ? err.message : String(err)) };
      }
      if (approved) {
        try {
          const log = agentTools.getActionLog();
          const latest = log && log[0];
          if (latest && latest.id !== beforeId && latest.undoable && latest.status === 'executed') {
            showUndoToast(latest.summary || 'Azione eseguita');
          }
        } catch (_err) {}
      }
      handleAgentOutcome(run, outcome);
    }

    function handleAgentOutcome(run, outcome) {
      const type = outcome && typeof outcome === 'object' ? outcome.type : '';
      if (type === 'confirmation_required' || type === 'confirmation') {
        const conf = type === 'confirmation' && outcome.result ? outcome.result : outcome;
        removeRunStatus(run);
        showConfirmationCard(run, conf);
        return;
      }
      if (type === 'final') {
        removeRunStatus(run);
        addAiChatMessage(outcome.text || '(nessuna risposta)', 'ai', true);
        finishAgentRun(run, { focus: true });
        return;
      }
      if (type === 'limit') {
        removeRunStatus(run);
        addAiChatMessage(outcome.text || 'Limite massimo di passaggi raggiunto.', 'ai');
        finishAgentRun(run, { focus: true });
        return;
      }
      if (type === 'cancelled') {
        removeRunStatus(run);
        addAiChatMessage(outcome.text || 'Operazione annullata.', 'ai');
        finishAgentRun(run, { focus: true });
        return;
      }
      removeRunStatus(run);
      const message = outcome && (outcome.message || outcome.text)
        ? String(outcome.message || outcome.text)
        : "Errore imprevisto dell'agente.";
      addAiChatMessage(message, 'ai');
      finishAgentRun(run, { focus: true });
    }

    async function sendAgentChatMessage() {
      if (!inputField || !messagesContainer) return;
      if (isSending || agentBusy || pendingConfirmation) return;
      const text = inputField.value.trim();
      if (!text) return;

      const endpoint = getChatEndpoint();
      const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(endpoint);
      const apiKey = getApiKey();
      if (!apiKey && !isLocalhost) {
        addAiChatMessage("⚠️ Impossibile inviare. Configura prima la tua API Key nelle impostazioni (⚙️).", "ai");
        return;
      }

      agentBusy = true;
      setAgentInputBusy(true);
      await loadMarkedScript();
      addAiChatMessage(text, 'user');
      inputField.value = '';

      const contextTabs = [];
      for (const tab of attachedTabs.slice()) {
        let res;
        try {
          res = await agentTools.execute('browser_read_tab', { tabId: tab.tabId });
        } catch (err) {
          res = { ok: false, error: err && err.message ? err.message : String(err) };
        }
        if (res && res.ok && res.result) {
          const data = res.result;
          contextTabs.push({
            tabId: tab.tabId,
            title: String(data.title || tab.title || ''),
            url: String(data.url || tab.url || ''),
            text: String(data.text || '')
          });
        } else {
          const reason = res && res.error ? res.error : 'lettura non riuscita';
          showAgentHint(`Impossibile leggere la scheda "${getTabLabel(tab)}": ${reason}. Proseguo senza questa scheda.`);
        }
      }

      const run = { statusEl: null, cards: [] };
      setRunStatus(run, 'Sto pensando…');
      const onEvent = (event) => handleAgentEvent(run, event);

      let outcome;
      try {
        outcome = await getAgentSession().sendMessage(text, { contextTabs, onEvent });
      } catch (err) {
        removeRunStatus(run);
        addAiChatMessage('Errore: ' + (err && err.message ? err.message : String(err)), 'ai');
        finishAgentRun(run, { focus: true });
        return;
      }
      handleAgentOutcome(run, outcome);
    }

    function initAgentUI() {
      if (agentToggle) {
        agentToggle.addEventListener('click', (event) => {
          const btn = event.target.closest('[role="radio"][data-mode]');
          if (!btn || !agentToggle.contains(btn)) return;
          const mode = btn.dataset.mode === 'agent' ? 'agent' : 'chat';
          if ((mode === 'agent') === agentMode) {
            applyModeUI();
            return;
          }
          setAgentMode(mode);
        });
        agentToggle.addEventListener('keydown', (event) => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          if (agentModeButtons.length === 0) return;
          event.preventDefault();
          let idx = agentModeButtons.findIndex((b) => (b.dataset.mode === 'agent') === agentMode);
          if (idx === -1) idx = 0;
          if (event.key === 'ArrowLeft') idx = (idx - 1 + agentModeButtons.length) % agentModeButtons.length;
          else if (event.key === 'ArrowRight') idx = (idx + 1) % agentModeButtons.length;
          else if (event.key === 'Home') idx = 0;
          else if (event.key === 'End') idx = agentModeButtons.length - 1;
          const nextBtn = agentModeButtons[idx];
          setAgentMode(nextBtn.dataset.mode === 'agent' ? 'agent' : 'chat');
          nextBtn.focus();
        });
      }

      if (permissionActionBtn) {
        permissionActionBtn.addEventListener('click', () => {
          if (!isPermissionsApiAvailable() || typeof chrome.permissions.request !== 'function') {
            refreshPermissions();
            return;
          }
          // La richiesta parte nello stesso tick del gesto utente.
          requestAgentPermissions().then((granted) => {
            agentPermissionsGranted = granted;
            if (permissionNoticeText) {
              permissionNoticeText.textContent = granted ? AGENT_PERM_TEXT_DEFAULT : AGENT_PERM_TEXT_DENIED;
            }
            updatePermissionNotice();
            refreshPermissions().then((ok) => {
              if (ok && permissionNoticeText) {
                permissionNoticeText.textContent = AGENT_PERM_TEXT_DEFAULT;
              }
            });
          });
        });
      }

      if (attachButton) {
        attachButton.addEventListener('click', async () => {
          const granted = await refreshPermissions();
          if (!granted) return;
          let res;
          try {
            res = await agentTools.execute('browser_list_tabs', {});
          } catch (err) {
            res = { ok: false, error: err && err.message ? err.message : String(err) };
          }
          if (!res || !res.ok) {
            showAgentHint('Impossibile leggere le schede: ' + ((res && res.error) || 'errore'));
            return;
          }
          const tabs = res.result && Array.isArray(res.result.tabs) ? res.result.tabs : [];
          const active = tabs.find((tab) => tab && tab.active === true);
          if (!active) {
            showAgentHint('Nessuna scheda http/https attiva da allegare.');
            return;
          }
          const tabId = active.id !== undefined ? active.id : active.tabId;
          if (attachedTabs.some((tab) => String(tab.tabId) === String(tabId))) {
            showAgentHint('La scheda attiva è già nel contesto.');
            return;
          }
          attachedTabs.push({
            tabId,
            title: String(active.title || ''),
            url: String(active.url || '')
          });
          renderChips();
        });
      }

      if (chipsEl) {
        chipsEl.addEventListener('click', (event) => {
          const btn = event.target.closest('.agent-chip__remove');
          if (!btn || !chipsEl.contains(btn)) return;
          const li = btn.closest('.agent-chip');
          const rawId = li && li.dataset.tabId ? li.dataset.tabId : '';
          const idx = attachedTabs.findIndex((tab) => String(tab.tabId) === rawId);
          if (idx === -1) return;
          attachedTabs.splice(idx, 1);
          renderChips();
          if (attachedTabs.length === 0) {
            if (inputField) {
              try { inputField.focus(); } catch (_err) {}
            }
          } else {
            const remaining = chipsEl.querySelectorAll('.agent-chip__remove');
            const nextBtn = remaining[Math.min(idx, remaining.length - 1)];
            if (nextBtn) {
              try { nextBtn.focus(); } catch (_err) {}
            }
          }
        });
      }

      document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || !pendingConfirmation || pendingConfirmation.resolved) return;
        event.preventDefault();
        resolvePendingConfirmation(pendingConfirmation, false);
      });

      applyModeUI();
      refreshPermissions();
    }

    initAgentUI();

    async function sendAiChatMessage() {
      if (!inputField || !messagesContainer || isSending || agentBusy) return;
      if (agentMode) {
        await sendAgentChatMessage();
        return;
      }
      const text = inputField.value.trim();
      if (!text) return;

      const endpoint = getChatEndpoint();
      const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(endpoint);
      const apiKey = getApiKey();
      if (!apiKey && !isLocalhost) {
        addAiChatMessage("⚠️ Impossibile inviare. Configura prima la tua API Key nelle impostazioni (⚙️).", "ai");
        return;
      }

      await loadMarkedScript();
      isSending = true;
      addAiChatMessage(text, "user");
      inputField.value = "";

      chatHistory.push({ role: "user", content: text });
      saveChatHistory();

      const loadingWrapper = document.createElement("div");
      loadingWrapper.className = "ai-chat-message-wrapper ai-chat-ai-wrapper";

      const avatar = document.createElement("div");
      avatar.className = "ai-chat-avatar ai-chat-ai-avatar";
      avatar.innerHTML = AppIcons ? AppIcons.getSvg('aiAvatar', { width: 14, height: 14 }) : '';

      const bubble = document.createElement("div");
      bubble.className = "ai-chat-message-bubble ai-chat-ai-bubble";
      const typingIndicator = document.createElement("div");
      typingIndicator.className = "typing-indicator";
      for (let i = 0; i < 3; i++) {
        typingIndicator.appendChild(document.createElement("span"));
      }
      bubble.appendChild(typingIndicator);

      loadingWrapper.appendChild(avatar);
      loadingWrapper.appendChild(bubble);
      appendToMessages(loadingWrapper, true);

      try {
        const model = getChatModel();

        const messages = [
          { role: "system", content: getSystemInstruction() },
          ...chatHistory
            .filter(m => {
              const txt = getMessageText(m);
              return txt && txt !== "(nessuna risposta)" && !txt.startsWith("⚠️") && !txt.startsWith("Errore");
            })
            .slice(-40)
            .map(m => ({
              role: (m.role === "model" || m.role === "ai" || m.role === "assistant") ? "assistant" : "user",
              content: getMessageText(m)
            }))
        ];

        const chatReq = buildChatRequest({
          endpoint,
          model,
          apiKey,
          messages,
          stream: true
        });

        const response = await AppNet.fetchWithTimeout(chatReq.url, chatReq.options, 60000);

        if (!response.ok) {
          let errorData = null;
          try {
            errorData = await response.json();
          } catch (e) {
            try {
              errorData = { message: await response.text() };
            } catch (e2) {}
          }
          let errMsg = `Errore HTTP ${response.status}`;
          if (errorData) {
            if (typeof errorData.error === 'string') errMsg = errorData.error;
            else if (typeof errorData.error?.message === 'string') errMsg = errorData.error.message;
            else if (typeof errorData.message === 'string') errMsg = errorData.message;
          }
          throw new Error(errMsg);
        }

        const contentType = (response.headers && typeof response.headers.get === 'function'
          ? response.headers.get('content-type')
          : '') || '';
        const emptyFallback = "⚠️ Nessun contenuto valido restituito dal modello. Verifica che l'API Key, il Modello e l'Endpoint selezionati nelle impostazioni (⚙️) siano corretti.";

        let extracted = null;
        let aiText = '';

        if (contentType.includes('text/event-stream') && response.body && typeof response.body.getReader === 'function') {
          bubble.textContent = '';
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let streamError = null;

          const renderPartial = () => {
            if (!aiText) return;
            const safePartial = renderMarkdownSafe(aiText);
            if (safePartial !== null) bubble.innerHTML = safePartial;
            else bubble.textContent = aiText;
            messagesContainer.scrollTop = messagesContainer.scrollHeight;
          };

          const parser = createSseParser((dataString) => {
            const raw = String(dataString || '').trim();
            if (!raw) return;
            let payload;
            try {
              payload = JSON.parse(raw);
            } catch (e) {
              return;
            }
            if (payload && payload.error) {
              const errObj = payload.error;
              streamError = typeof errObj === 'string'
                ? errObj
                : (errObj.message || JSON.stringify(errObj));
              return;
            }
            const delta = extractDeltaText(payload);
            if (delta) {
              aiText += delta;
              renderPartial();
            }
          });

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            parser.push(decoder.decode(value, { stream: true }));
          }
          parser.push(decoder.decode());
          parser.flush();

          if (streamError && !aiText) {
            throw new Error(streamError);
          }
          if (aiText.trim()) {
            extracted = aiText;
          } else {
            bubble.textContent = emptyFallback;
          }
        } else {
          const data = await response.json();
          extracted = extractAiText(data);
          aiText = extracted || emptyFallback;

          const safe = renderMarkdownSafe(aiText);
          if (safe !== null) bubble.innerHTML = safe;
          else bubble.textContent = aiText;
        }

        if (extracted) {
          chatHistory.push({ role: "assistant", content: aiText });
          saveChatHistory();
        }
      } catch (error) {
        if (chatHistory.length > 0 && chatHistory[chatHistory.length - 1].role === "user") {
          chatHistory.pop();
          saveChatHistory();
        }
        bubble.textContent = "Errore: " + (error.name === 'AbortError' ? 'timeout, riprova' : error.message);
      } finally {
        isSending = false;
      }
    }

    // Eventi: invio con click e con Enter
    if (sendButton) {
        sendButton.addEventListener("click", sendAiChatMessage);
    }

    if (inputField) {
        inputField.addEventListener("keydown", function (event) {
            if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
                event.preventDefault();
                sendAiChatMessage();
            }
        });
    }
});
