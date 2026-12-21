import { describe, it, expect, vi } from 'vitest';
import { createAppStore } from '../../src/core/store.js';
import { createAgentTools } from '../../src/core/agent/tools.js';

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial).map(([k, v]) => [String(k), String(v)]));
  return {
    getItem: (k) => (map.has(String(k)) ? map.get(String(k)) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: (k) => { map.delete(String(k)); },
    keys: () => Array.from(map.keys())
  };
}

function createTabsMock(initialTabs = []) {
  let tabs = initialTabs.map((tab) => ({ ...tab }));
  let nextId = 900;
  const api = {
    query: vi.fn(async () => tabs.map((tab) => ({ ...tab }))),
    get: vi.fn(async (tabId) => {
      const tab = tabs.find((item) => item.id === tabId);
      if (!tab) throw new Error(`No tab with id ${tabId}`);
      return { ...tab };
    }),
    create: vi.fn(async ({ url, active }) => {
      const tab = {
        id: nextId++,
        title: 'Nuova scheda',
        url,
        active: Boolean(active),
        pinned: false,
        windowId: 1
      };
      tabs.push(tab);
      return { ...tab };
    }),
    update: vi.fn(async (tabId, { url }) => {
      const tab = tabs.find((item) => item.id === tabId);
      if (!tab) throw new Error('No tab');
      tab.url = url;
      return { ...tab };
    }),
    remove: vi.fn(async (tabId) => {
      tabs = tabs.filter((item) => item.id !== tabId);
    })
  };
  return api;
}

function createScriptingMock(result = {}) {
  return {
    executeScript: vi.fn(async () => [{ result }])
  };
}

function makeTools({
  initial = {},
  tabs = [],
  scriptResult = {},
  scripting,
  failKeySet = null
} = {}) {
  const store = createAppStore(createMemoryStorage(initial));
  if (failKeySet) {
    const originalSet = store.set;
    store.set = (key, value) => {
      if (key === failKeySet) throw new Error('Storage pieno');
      return originalSet(key, value);
    };
  }
  const tabsApi = createTabsMock(tabs);
  const scriptingApi = scripting || createScriptingMock(scriptResult);
  let idCounter = 0;
  const tools = createAgentTools({
    store,
    tabsApi,
    scriptingApi,
    now: () => 1700000000000,
    idGen: () => `id${++idCounter}`
  });
  return { store, tabsApi, scriptingApi, tools };
}

const SAMPLE_TABS = [
  { id: 1, title: 'Docs', url: 'https://example.com/docs', active: false, pinned: false, windowId: 2 },
  { id: 2, title: 'Chrome', url: 'chrome://extensions', active: true, pinned: false, windowId: 1 },
  { id: 3, title: 'App', url: 'http://localhost:3000', active: true, pinned: false, windowId: 1 },
  { id: 4, title: 'Pinned', url: 'https://news.example.com', active: false, pinned: true, windowId: 1 },
  { id: 5, title: 'Ext', url: 'chrome-extension://abc/page.html', active: false, pinned: false, windowId: 1 },
  { id: 6, title: 'File', url: 'file:///tmp/x.html', active: false, pinned: false, windowId: 1 }
];

describe('agent tools - definitions e read', () => {
  it('espone tutti i 21 tool in formato OpenAI con metadati', () => {
    const { tools } = makeTools();
    expect(tools.definitions).toHaveLength(21);
    for (const def of tools.definitions) {
      expect(def.type).toBe('function');
      expect(typeof def.function.name).toBe('string');
      expect(def.function.parameters.type).toBe('object');
      expect(tools.getDefinition(def.function.name)).toBeTruthy();
    }
    const open = tools.getDefinition('browser_open_url');
    expect(open.requiresConfirmation).toBe(true);
    expect(open.reversible).toBe(false);
    expect(open.description.toLowerCase()).toContain('conferma');
    expect(tools.getDefinition('browser_list_tabs').requiresConfirmation).toBe(false);
    expect(tools.getDefinition('sconosciuto')).toBeNull();
  });

  it('browser_list_tabs filtra schede http/https, ordina e applica query', async () => {
    const { tools } = makeTools({ tabs: SAMPLE_TABS });
    const res = await tools.execute('browser_list_tabs', {});
    expect(res.ok).toBe(true);
    const tabs = res.result.tabs;
    expect(tabs.map((t) => t.id)).toEqual([3, 4, 1]);
    expect(tabs.every((t) => t.readable === true)).toBe(true);
    expect(tabs[0]).toMatchObject({ id: 3, active: true, pinned: false, windowId: 1 });
    const filtered = await tools.execute('browser_list_tabs', { query: 'DOCS' });
    expect(filtered.result.tabs.map((t) => t.id)).toEqual([1]);
    const byUrl = await tools.execute('browser_list_tabs', { query: 'news.example' });
    expect(byUrl.result.tabs.map((t) => t.id)).toEqual([4]);
  });

  it('browser_list_tabs limita a 50 schede', async () => {
    const many = Array.from({ length: 70 }, (_, i) => ({
      id: i + 1,
      title: `Tab ${i}`,
      url: `https://example.com/${i}`,
      active: i === 69,
      pinned: false,
      windowId: 1
    }));
    const { tools } = makeTools({ tabs: many });
    const res = await tools.execute('browser_list_tabs', {});
    expect(res.ok).toBe(true);
    expect(res.result.tabs).toHaveLength(50);
    expect(res.result.tabs[0].id).toBe(70);
  });

  it('browser_read_tab normalizza il testo, limita maxChars e segnala truncated', async () => {
    const longText = `  ${'parola   '.repeat(20)}\n\n  `;
    const { tools, scriptingApi, tabsApi } = makeTools({
      tabs: [{ id: 7, title: 'Articolo', url: 'https://example.com/a', windowId: 1 }],
      scriptResult: {
        title: 'Articolo',
        url: 'https://example.com/a',
        selection: '  sel  ',
        text: longText
      }
    });
    const res = await tools.execute('browser_read_tab', { tabId: 7, maxChars: 25 });
    expect(res.ok).toBe(true);
    expect(tabsApi.get).toHaveBeenCalledWith(7);
    expect(scriptingApi.executeScript).toHaveBeenCalledTimes(1);
    expect(res.result).toMatchObject({
      tabId: 7,
      title: 'Articolo',
      url: 'https://example.com/a',
      truncated: true,
      chars: res.result.text.length
    });
    expect(res.result.text.length).toBeLessThanOrEqual(25);
    expect(res.result.text).not.toContain('  ');
    expect(res.result.selection).toBe('sel');
  });

  it('browser_read_tab default 8000 e cap massimo 20000', async () => {
    const big = 'x'.repeat(25000);
    const { tools, scriptingApi } = makeTools({
      tabs: [{ id: 8, title: 'Big', url: 'https://example.com/big', windowId: 1 }],
      scriptResult: { title: 'Big', url: 'https://example.com/big', selection: '', text: big }
    });
    const res = await tools.execute('browser_read_tab', { tabId: 8, maxChars: 999999 });
    expect(res.ok).toBe(true);
    expect(res.result.chars).toBe(20000);
    expect(res.result.truncated).toBe(true);
    const resDefault = await tools.execute('browser_read_tab', { tabId: 8 });
    expect(resDefault.result.chars).toBe(8000);
    expect(scriptingApi.executeScript).toHaveBeenCalledTimes(2);
  });

  it('browser_read_tab rifiuta pagine non http/https e schede inesistenti', async () => {
    const { tools, scriptingApi } = makeTools({
      tabs: [{ id: 2, title: 'Chrome', url: 'chrome://extensions', windowId: 1 }]
    });
    const blocked = await tools.execute('browser_read_tab', { tabId: 2 });
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toContain('Pagina non accessibile');
    expect(scriptingApi.executeScript).not.toHaveBeenCalled();

    const missing = await tools.execute('browser_read_tab', { tabId: 999 });
    expect(missing.ok).toBe(false);
    expect(missing.error).toContain('Scheda non trovata');
  });

  it('browser_read_tab gestisce errori di scripting senza stack', async () => {
    const scripting = {
      executeScript: vi.fn(async () => { throw new Error('Cannot access contents of the page'); })
    };
    const { tools } = makeTools({
      tabs: [{ id: 5, title: 'T', url: 'https://example.com', windowId: 1 }],
      scripting
    });
    const res = await tools.execute('browser_read_tab', { tabId: 5 });
    expect(res.ok).toBe(false);
    expect(res.error).toContain('Impossibile leggere la scheda');
    expect(res.error).not.toContain(' at ');
  });

  it('plan per tool read ritorna preview null e valida argomenti senza lanciare', async () => {
    const { tools } = makeTools();
    const ok = await tools.plan('browser_list_tabs', {});
    expect(ok).toEqual({ ok: true, name: 'browser_list_tabs', requiresConfirmation: false, preview: null });
    const invalid = await tools.plan('browser_read_tab', { tabId: 'xo' });
    expect(invalid.ok).toBe(false);
    expect(typeof invalid.error).toBe('string');
    const unknown = await tools.plan('nessun_tool', {});
    expect(unknown.ok).toBe(false);
  });

  it('widgets_list, quick_links_list, settings_get e todo_list leggono lo store', async () => {
    const { tools } = makeTools({
      initial: {
        weather_enabled: 'true',
        central_tabs_enabled: JSON.stringify(['calendar']),
        profile_name: 'Mario',
        todos: JSON.stringify([{ id: 1, text: 'Fare la spesa', completed: false }]),
        custom_links: JSON.stringify([{ id: 'apps', title: 'App', links: [] }])
      }
    });
    const widgets = await tools.execute('widgets_list', {});
    expect(widgets.ok).toBe(true);
    expect(widgets.result.widgets).toHaveLength(10);
    const weather = widgets.result.widgets.find((w) => w.id === 'weather');
    const calendar = widgets.result.widgets.find((w) => w.id === 'calendar');
    const rss = widgets.result.widgets.find((w) => w.id === 'rss');
    expect(weather.enabled).toBe(true);
    expect(calendar.enabled).toBe(true);
    expect(rss.enabled).toBe(false);

    const links = await tools.execute('quick_links_list', {});
    expect(links.result.categories[0].title).toBe('App');

    const setting = await tools.execute('settings_get', { key: 'profile_name' });
    expect(setting.result).toEqual({ key: 'profile_name', value: 'Mario' });
    const secret = await tools.execute('settings_get', { key: 'chat_api_key' });
    expect(secret.ok).toBe(false);

    const todos = await tools.execute('todo_list', {});
    expect(todos.result.todos).toEqual([{ id: 1, text: 'Fare la spesa', completed: false }]);
  });
});

describe('agent tools - azioni browser con conferma', () => {
  it('browser_open_url richiede conferma, poi apre la scheda e logga senza undo', async () => {
    const { tools, tabsApi, store } = makeTools();
    const denied = await tools.execute('browser_open_url', { url: 'https://example.org' });
    expect(denied).toEqual({ ok: false, error: 'Conferma richiesta' });
    expect(tabsApi.create).not.toHaveBeenCalled();

    const planned = await tools.plan('browser_open_url', { url: 'https://example.org' });
    expect(planned.ok).toBe(true);
    expect(planned.requiresConfirmation).toBe(true);
    expect(planned.preview.after).toBe('https://example.org');
    expect(planned.preview.summary).toContain('https://example.org');

    const res = await tools.execute('browser_open_url', { url: 'https://example.org' }, { confirmed: true });
    expect(res.ok).toBe(true);
    expect(res.undoable).toBe(false);
    expect(tabsApi.create).toHaveBeenCalledWith({ url: 'https://example.org', active: true });
    expect(res.result.url).toBe('https://example.org');
    const log = store.get('agent_action_log');
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ tool: 'browser_open_url', status: 'executed', undoable: false });
    expect(store.get('agent_undo_stack')).toEqual([]);
  });

  it('browser_open_url rifiuta URL non http/https', async () => {
    const { tools } = makeTools();
    expect((await tools.plan('browser_open_url', { url: 'javascript:alert(1)' })).ok).toBe(false);
    expect((await tools.execute('browser_open_url', { url: 'file:///etc/passwd' }, { confirmed: true })).ok).toBe(false);
  });

  it('browser_navigate_tab mostra before/after, naviga e non è annullabile', async () => {
    const { tools, tabsApi, store } = makeTools({
      tabs: [{ id: 3, title: 'Vecchia', url: 'https://old.example', windowId: 1 }]
    });
    const planned = await tools.plan('browser_navigate_tab', { tabId: 3, url: 'https://new.example' });
    expect(planned.ok).toBe(true);
    expect(planned.preview.before).toBe('https://old.example');
    expect(planned.preview.after).toBe('https://new.example');
    expect(planned.preview.summary).toContain('Vecchia');

    const res = await tools.execute('browser_navigate_tab', { tabId: 3, url: 'https://new.example' }, { confirmed: true });
    expect(res.ok).toBe(true);
    expect(res.undoable).toBe(false);
    expect(tabsApi.update).toHaveBeenCalledWith(3, { url: 'https://new.example' });
    expect(store.get('agent_undo_stack')).toEqual([]);
  });

  it('browser_navigate_tab segnala scheda inesistente nel plan', async () => {
    const { tools } = makeTools();
    const planned = await tools.plan('browser_navigate_tab', { tabId: 404, url: 'https://x.example' });
    expect(planned.ok).toBe(false);
    expect(planned.error).toContain('Scheda non trovata');
  });

  it('browser_close_tab richiede conferma con preview destructive e chiude', async () => {
    const { tools, tabsApi } = makeTools({
      tabs: [{ id: 4, title: 'Da chiudere', url: 'https://close.example', windowId: 1 }]
    });
    const planned = await tools.plan('browser_close_tab', { tabId: 4 });
    expect(planned.ok).toBe(true);
    expect(planned.preview.destructive).toBe(true);
    expect(planned.preview.before).toBe('https://close.example');
    const notConfirmed = await tools.execute('browser_close_tab', { tabId: 4 });
    expect(notConfirmed.ok).toBe(false);
    expect(tabsApi.remove).not.toHaveBeenCalled();
    const res = await tools.execute('browser_close_tab', { tabId: 4 }, { confirmed: true });
    expect(res.ok).toBe(true);
    expect(tabsApi.remove).toHaveBeenCalledWith(4);
    expect(res.undoable).toBe(false);
  });
});

describe('agent tools - widget e impostazioni', () => {
  it('widget_toggle left inverte lo stato, mostra preview e supporta undo', async () => {
    const { tools, store } = makeTools({ initial: { weather_enabled: 'false' } });
    const planned = await tools.plan('widget_toggle', { id: 'weather' });
    expect(planned.ok).toBe(true);
    expect(planned.preview.before).toBe('spento');
    expect(planned.preview.after).toBe('acceso');
    expect(planned.preview.summary).toContain('Widget Meteo');
    const res = await tools.execute('widget_toggle', { id: 'weather' }, { confirmed: true });
    expect(res.ok).toBe(true);
    expect(res.undoable).toBe(true);
    expect(store.get('weather_enabled')).toBe(true);
    const undo = await tools.undoLast();
    expect(undo.ok).toBe(true);
    expect(undo.undone.tool).toBe('widget_toggle');
    expect(store.get('weather_enabled')).toBe(false);
  });

  it('widget_toggle center aggiorna central_tabs_enabled con stato esplicito', async () => {
    const { tools, store } = makeTools({
      initial: { central_tabs_enabled: JSON.stringify(['calendar', 'rss']) }
    });
    const res = await tools.execute('widget_toggle', { id: 'rss', enabled: false }, { confirmed: true });
    expect(res.ok).toBe(true);
    expect(store.get('central_tabs_enabled')).toEqual(['calendar']);
    const res2 = await tools.execute('widget_toggle', { id: 'game' }, { confirmed: true });
    expect(res2.ok).toBe(true);
    expect(store.get('central_tabs_enabled')).toEqual(['calendar', 'game']);
    const planned = await tools.plan('widget_toggle', { id: 'game', enabled: false });
    expect(planned.preview.before).toBe('acceso');
    expect(planned.preview.after).toBe('spento');
  });

  it('widget_toggle rifiuta widget sconosciuti e enabled non booleano', async () => {
    const { tools } = makeTools();
    expect((await tools.plan('widget_toggle', { id: 'spotify' })).ok).toBe(false);
    expect((await tools.plan('widget_toggle', { id: 'weather', enabled: 'si' })).ok).toBe(false);
  });

  it('settings_set rispetta la whitelist, rifiuta segreti e valida lo schema', async () => {
    const { tools, store } = makeTools();
    for (const key of ['chat_api_key', 'weather_api_key', 'google_client_secret', 'spotify_refresh_token', 'chat_endpoint']) {
      const res = await tools.plan('settings_set', { key, value: 'x' });
      expect(res.ok).toBe(false);
      expect(res.error).toContain('non consentita');
    }
    const badEnum = await tools.plan('settings_set', { key: 'defaultSearchEngine', value: 'altavista' });
    expect(badEnum.ok).toBe(false);
    const badType = await tools.plan('settings_set', { key: 'pomodoro_work_time', value: 'trenta' });
    expect(badType.ok).toBe(false);
    expect(store.get('chat_api_key')).toBe('');
  });

  it('settings_set valida, salva, mostra preview before/after e undo ripristina', async () => {
    const { tools, store } = makeTools({ initial: { profile_name: 'Utente' } });
    const planned = await tools.plan('settings_set', { key: 'profile_name', value: 'Mario' });
    expect(planned.ok).toBe(true);
    expect(planned.preview.before).toBe('"Utente"');
    expect(planned.preview.after).toBe('"Mario"');
    const res = await tools.execute('settings_set', { key: 'profile_name', value: 'Mario' }, { confirmed: true });
    expect(res.ok).toBe(true);
    expect(store.get('profile_name')).toBe('Mario');
    expect(res.undoable).toBe(true);
    const undo = await tools.undoLast();
    expect(undo.ok).toBe(true);
    expect(store.get('profile_name')).toBe('Utente');
  });
});

describe('agent tools - link rapidi e categorie', () => {
  const initialLinks = {
    custom_links: JSON.stringify([
      { id: 'apps', title: 'Applicazioni', links: [{ name: 'YouTube', url: 'https://youtube.com', icon: '' }] }
    ])
  };

  it('quick_link_add aggiunge a categoria per id con preview e snapshot', async () => {
    const { tools, store } = makeTools({ initial: initialLinks });
    const planned = await tools.plan('quick_link_add', { name: 'GitHub', url: 'https://github.com', categoryId: 'apps' });
    expect(planned.ok).toBe(true);
    expect(planned.preview.summary).toContain('GitHub');
    const res = await tools.execute('quick_link_add', { name: 'GitHub', url: 'https://github.com', categoryId: 'apps' }, { confirmed: true });
    expect(res.ok).toBe(true);
    const categories = store.get('custom_links');
    expect(categories[0].links).toHaveLength(2);
    expect(categories[0].links[1]).toEqual({ name: 'GitHub', url: 'https://github.com', icon: '' });
    await tools.undoLast();
    expect(store.get('custom_links')[0].links).toHaveLength(1);
  });

  it('quick_link_add crea categoria da categoryTitle con id slug unico', async () => {
    const { tools, store } = makeTools({ initial: initialLinks });
    const res1 = await tools.execute('quick_link_add', {
      name: 'MDN',
      url: 'https://developer.mozilla.org',
      categoryTitle: 'Sviluppo Web'
    }, { confirmed: true });
    expect(res1.ok).toBe(true);
    expect(res1.result.categoryId).toBe('cat-sviluppo-web');
    const res2 = await tools.execute('quick_link_add', {
      name: 'Stack Overflow',
      url: 'https://stackoverflow.com',
      categoryTitle: 'Sviluppo Web'
    }, { confirmed: true });
    expect(res2.ok).toBe(true);
    expect(store.get('custom_links')).toHaveLength(2);
    expect(store.get('custom_links')[1].links).toHaveLength(2);
  });

  it('quick_link_add valida nome, URL e categoria', async () => {
    const { tools } = makeTools({ initial: initialLinks });
    expect((await tools.plan('quick_link_add', { name: '', url: 'https://a.it', categoryId: 'apps' })).ok).toBe(false);
    expect((await tools.plan('quick_link_add', { name: 'X', url: 'ftp://a.it', categoryId: 'apps' })).ok).toBe(false);
    expect((await tools.plan('quick_link_add', { name: 'X', url: 'https://a.it' })).ok).toBe(false);
    const missing = await tools.plan('quick_link_add', { name: 'X', url: 'https://a.it', categoryId: 'nope' });
    expect(missing.ok).toBe(false);
    expect(missing.error).toContain('Categoria non trovata');
  });

  it('quick_link_remove rimuove per nome o url e ripristina via undo', async () => {
    const { tools, store } = makeTools({ initial: initialLinks });
    const planned = await tools.plan('quick_link_remove', { categoryId: 'apps', name: 'youtube' });
    expect(planned.ok).toBe(true);
    expect(planned.preview.before).toContain('YouTube');
    const res = await tools.execute('quick_link_remove', { categoryId: 'apps', url: 'https://youtube.com' }, { confirmed: true });
    expect(res.ok).toBe(true);
    expect(store.get('custom_links')[0].links).toEqual([]);
    const notFound = await tools.plan('quick_link_remove', { categoryId: 'apps', name: 'YouTube' });
    expect(notFound.ok).toBe(false);
    await tools.undoLast();
    expect(store.get('custom_links')[0].links).toHaveLength(1);
  });

  it('category_add, category_rename e category_remove con preview destructive', async () => {
    const { tools, store } = makeTools({ initial: initialLinks });
    const added = await tools.execute('category_add', { title: 'Lavoro & Studio' }, { confirmed: true });
    expect(added.ok).toBe(true);
    expect(added.result.id).toBe('cat-lavoro-studio');
    const renamed = await tools.execute('category_rename', { categoryId: 'cat-lavoro-studio', title: 'Lavoro' }, { confirmed: true });
    expect(renamed.ok).toBe(true);
    expect(store.get('custom_links').find((c) => c.id === 'cat-lavoro-studio').title).toBe('Lavoro');

    const planWithLinks = await tools.plan('category_remove', { categoryId: 'apps' });
    expect(planWithLinks.ok).toBe(true);
    expect(planWithLinks.preview.destructive).toBe(true);
    const planEmpty = await tools.plan('category_remove', { categoryId: 'cat-lavoro-studio' });
    expect(planEmpty.preview.destructive).toBe(false);
    const removed = await tools.execute('category_remove', { categoryId: 'cat-lavoro-studio' }, { confirmed: true });
    expect(removed.ok).toBe(true);
    expect(store.get('custom_links').some((c) => c.id === 'cat-lavoro-studio')).toBe(false);
  });
});

describe('agent tools - todo, countdown e calendario', () => {
  it('todo_add, todo_toggle e todo_delete funzionano con undo', async () => {
    const { tools, store } = makeTools({ initial: { todos: JSON.stringify([{ id: 1, text: 'Esistente', completed: false }]) } });
    const added = await tools.execute('todo_add', { text: 'Nuovo task' }, { confirmed: true });
    expect(added.ok).toBe(true);
    expect(store.get('todos')).toHaveLength(2);
    const newId = added.result.todo.id;
    const toggled = await tools.execute('todo_toggle', { id: newId }, { confirmed: true });
    expect(toggled.ok).toBe(true);
    expect(store.get('todos').find((t) => t.id === newId).completed).toBe(true);
    const untoggled = await tools.execute('todo_toggle', { id: newId, completed: false }, { confirmed: true });
    expect(untoggled.ok).toBe(true);
    expect(store.get('todos').find((t) => t.id === newId).completed).toBe(false);

    const delPlan = await tools.plan('todo_delete', { id: newId });
    expect(delPlan.preview.destructive).toBe(true);
    const deleted = await tools.execute('todo_delete', { id: newId }, { confirmed: true });
    expect(deleted.ok).toBe(true);
    expect(store.get('todos')).toHaveLength(1);
    await tools.undoLast();
    expect(store.get('todos')).toHaveLength(2);
    const missing = await tools.plan('todo_toggle', { id: 999 });
    expect(missing.ok).toBe(false);
  });

  it('countdown_add valida data e salva nel formato del componente countdown', async () => {
    const { tools, store } = makeTools({ initial: { countdowns: JSON.stringify([]) } });
    const planned = await tools.plan('countdown_add', { title: 'Capodanno', datetime: '2027-01-01T00:00' });
    expect(planned.ok).toBe(true);
    expect(planned.preview.summary).toContain('Capodanno');
    const res = await tools.execute('countdown_add', { title: 'Capodanno', datetime: '2027-01-01T00:00' }, { confirmed: true });
    expect(res.ok).toBe(true);
    const list = store.get('countdowns');
    expect(list).toHaveLength(1);
    expect(list[0].title).toBe('Capodanno');
    expect(typeof list[0].deadline).toBe('number');
    expect(list[0].dateStr).toBe('2027-01-01T00:00');
    expect(list[0].id).toMatch(/^cd_/);

    expect((await tools.plan('countdown_add', { title: 'X', datetime: 'non-data' })).ok).toBe(false);
    expect((await tools.plan('countdown_add', { title: '', datetime: '2027-01-01T00:00' })).ok).toBe(false);
  });

  it('calendar_add_local_event valida date e salva nel formato locale', async () => {
    const { tools, store } = makeTools({ initial: { calendar_local_events: JSON.stringify([]) } });
    const planned = await tools.plan('calendar_add_local_event', {
      title: 'Riunione',
      start: '2027-03-01T10:00',
      end: '2027-03-01T11:00',
      location: 'Sala 1'
    });
    expect(planned.ok).toBe(true);
    expect(planned.preview.summary).toContain('Riunione');
    const res = await tools.execute('calendar_add_local_event', {
      title: 'Riunione',
      start: '2027-03-01T10:00',
      end: '2027-03-01T11:00',
      description: 'Breve',
      location: 'Sala 1'
    }, { confirmed: true });
    expect(res.ok).toBe(true);
    const events = store.get('calendar_local_events');
    expect(events).toHaveLength(1);
    expect(events[0].summary).toBe('Riunione');
    expect(events[0].description).toBe('Breve');
    expect(events[0].location).toBe('Sala 1');
    expect(events[0].id).toMatch(/^local-/);
    expect(new Date(events[0].end.dateTime) > new Date(events[0].start.dateTime)).toBe(true);
  });

  it('calendar_add_local_event rifiuta end<=start e date non valide', async () => {
    const { tools } = makeTools();
    const inverted = await tools.plan('calendar_add_local_event', {
      title: 'X',
      start: '2027-03-01T11:00',
      end: '2027-03-01T10:00'
    });
    expect(inverted.ok).toBe(false);
    expect(inverted.error).toContain('successiva');
    const bad = await tools.plan('calendar_add_local_event', { title: 'X', start: 'zzz', end: 'domani' });
    expect(bad.ok).toBe(false);
  });
});

describe('agent tools - log, undo, cap e fallimenti store', () => {
  it('undoLast con stack vuoto ritorna errore', async () => {
    const { tools } = makeTools();
    const res = await tools.undoLast();
    expect(res.ok).toBe(false);
    expect(res.error).toBeTruthy();
  });

  it('undoLast rimuove dallo stack e aggiunge voce undo al log', async () => {
    const { tools, store } = makeTools({ initial: { todos: JSON.stringify([]) } });
    const exec = await tools.execute('todo_add', { text: 'Uno' }, { confirmed: true });
    expect(exec.ok).toBe(true);
    expect(store.get('agent_undo_stack')).toHaveLength(1);
    const undo = await tools.undoLast();
    expect(undo.ok).toBe(true);
    expect(undo.undone.tool).toBe('todo_add');
    expect(store.get('agent_undo_stack')).toHaveLength(0);
    expect(store.get('todos')).toEqual([]);
    const log = tools.getActionLog();
    expect(log).toHaveLength(2);
    expect(log[0].status).toBe('undo');
    expect(log[0].tool).toBe('undo');
    expect(log[1].status).toBe('executed');
  });

  it('action log è limitato a 50 voci e undo stack a 20', async () => {
    const { tools, store } = makeTools({ initial: { todos: JSON.stringify([]) } });
    for (let i = 0; i < 55; i += 1) {
      const res = await tools.execute('todo_add', { text: `Task ${i}` }, { confirmed: true });
      expect(res.ok).toBe(true);
    }
    expect(tools.getActionLog()).toHaveLength(50);
    expect(store.get('agent_action_log')).toHaveLength(50);
    expect(store.get('agent_undo_stack')).toHaveLength(20);
  });

  it('se store.set fallisce non sporca log né stack', async () => {
    const { tools, store } = makeTools({
      initial: { todos: JSON.stringify([]) },
      failKeySet: 'todos'
    });
    const res = await tools.execute('todo_add', { text: 'Fallirà' }, { confirmed: true });
    expect(res.ok).toBe(false);
    expect(res.error).toContain('Storage pieno');
    expect(store.get('agent_action_log')).toEqual([]);
    expect(store.get('agent_undo_stack')).toEqual([]);
  });

  it('getActionLog gestisce store senza log o valore non array', async () => {
    const { tools } = makeTools();
    expect(tools.getActionLog()).toEqual([]);
  });
});
