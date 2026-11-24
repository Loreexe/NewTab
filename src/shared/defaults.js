// Valori di default condivisi tra i componenti.
// Tenere qui le liste usate sia dal rendering sia dalle Impostazioni evita divergenze.
(function () {
    window.DEFAULT_RSS_FEEDS = [
        { name: "ANSA", url: "https://www.ansa.it/sito/ansait_rss.xml" },
        { name: "Wired Italia", url: "https://www.wired.it/feed/" },
        { name: "Corriere della Sera", url: "https://xml2.corriereobjects.it/rss/homepage.xml" }
    ];

    // Provider AI supportati: endpoint e modello di default, usati sia dalla chat
    // sia dal pannello Impostazioni (prima erano due copie separate).
    window.AI_PROVIDERS = {
        openai: { endpoint: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
        gemini: { endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-1.5-flash' },
        deepseek: { endpoint: 'https://api.deepseek.com', model: 'deepseek-chat' },
        openrouter: { endpoint: 'https://openrouter.ai/api/v1', model: 'deepseek/deepseek-r1:free' },
        groq: { endpoint: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
        ollama: { endpoint: 'http://localhost:11434/v1', model: 'llama3' }
    };

    // "C'è almeno un widget della colonna sinistra attivo?": definizione unica
    // condivisa da layout (script.js) e salvataggio Impostazioni.
    window.anyLeftWidgetEnabled = function () {
        return ['weather', 'chat', 'pomodoro', 'countdown', 'sysmonitor', 'stocks', 'converter']
            .some(function (name) {
                return window.AppStorage.getItem(name + '_enabled') === 'true';
            });
    };
})();
