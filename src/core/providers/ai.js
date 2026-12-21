// Provider AI: normalizzazione endpoint, costruzione richiesta, estrazione
// delta di risposta e parser SSE incrementale (senza DOM, usabile in SW).

export function normalizeChatEndpoint(endpoint) {
  let value = String(endpoint ?? '').trim();
  value = value.replace(/\/+$/, '');
  if (value === 'https://api.openai.com') {
    value = 'https://api.openai.com/v1';
  }
  if (value && !value.endsWith('/chat/completions') && !value.includes(':generateContent')) {
    value += '/chat/completions';
  }
  return value;
}

export function buildChatRequest({ endpoint, model, apiKey, messages, stream = true } = {}) {
  const url = normalizeChatEndpoint(endpoint);
  const headers = {
    'Content-Type': 'application/json'
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
    if (String(apiKey).startsWith('AIzaSy') || url.includes('googleapis.com')) {
      headers['x-goog-api-key'] = apiKey;
    }
  }
  return {
    url,
    options: {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages: Array.isArray(messages) ? messages : [],
        stream: Boolean(stream)
      })
    }
  };
}

function contentToText(value, separator = '') {
  if (typeof value === 'string') return value;
  if (!Array.isArray(value)) return '';
  return value
    .map((part) => {
      if (typeof part === 'string') return part;
      if (part && typeof part.text === 'string') return part.text;
      return '';
    })
    .filter((part) => part !== '')
    .join(separator);
}

function hasText(value) {
  return typeof value === 'string' && value.trim() !== '';
}

export function extractDeltaText(payload) {
  if (!payload || typeof payload !== 'object') return null;

  // OpenAI / provider compatibili (choices)
  if (Array.isArray(payload.choices) && payload.choices.length > 0) {
    const choice = payload.choices[0] || {};
    if (choice.delta && typeof choice.delta === 'object') {
      const deltaText = contentToText(choice.delta.content, '');
      if (deltaText && deltaText.trim() !== '') return deltaText;
    }
    if (choice.message && typeof choice.message === 'object') {
      const messageText = contentToText(choice.message.content, '\n');
      if (messageText && messageText.trim() !== '') return messageText;
    }
    if (hasText(choice.text)) return choice.text;
  }

  // Google Gemini nativo
  if (Array.isArray(payload.candidates) && payload.candidates.length > 0) {
    const candidate = payload.candidates[0] || {};
    const parts = candidate.content && Array.isArray(candidate.content.parts)
      ? candidate.content.parts
      : null;
    if (parts) {
      const text = parts
        .map((part) => (part && typeof part.text === 'string' ? part.text : ''))
        .filter((part) => part !== '')
        .join('\n');
      if (text && text.trim() !== '') return text;
    }
  }

  // Ollama (/api/chat e /api/generate)
  if (payload.message && typeof payload.message.content === 'string' && hasText(payload.message.content)) {
    return payload.message.content;
  }
  if (typeof payload.response === 'string' && hasText(payload.response)) {
    return payload.response;
  }

  // Anthropic
  if (Array.isArray(payload.content)) {
    const text = payload.content
      .map((block) => {
        if (typeof block === 'string') return block;
        return block && typeof block.text === 'string' ? block.text : '';
      })
      .filter((part) => part !== '')
      .join('\n');
    if (text && text.trim() !== '') return text;
  }

  // Campi testo diretti
  if (hasText(payload.text)) return payload.text;
  if (hasText(payload.output)) return payload.output;
  if (hasText(payload.result)) return payload.result;
  if (hasText(payload.answer)) return payload.answer;

  return null;
}

export function createSseParser(onEvent) {
  let buffer = '';
  let dataLines = [];

  function dispatch() {
    if (dataLines.length === 0) return;
    const data = dataLines.join('\n');
    dataLines = [];
    if (data.trim() === '[DONE]') return;
    if (typeof onEvent === 'function') onEvent(data);
  }

  function processLine(line) {
    if (line === '') {
      dispatch();
      return;
    }
    if (line.startsWith(':')) return;

    const colonIndex = line.indexOf(':');
    let field;
    let value;
    if (colonIndex === -1) {
      field = line;
      value = '';
    } else {
      field = line.slice(0, colonIndex);
      value = line.slice(colonIndex + 1);
      if (value.startsWith(' ')) value = value.slice(1);
    }

    if (field === 'data') {
      dataLines.push(value);
    }
  }

  function drain(final) {
    let i = 0;
    while (i < buffer.length) {
      const ch = buffer[i];
      if (ch === '\n' || ch === '\r') {
        let termLength = 1;
        if (ch === '\r') {
          if (i + 1 < buffer.length) {
            if (buffer[i + 1] === '\n') termLength = 2;
          } else if (!final) {
            break;
          }
        }
        const line = buffer.slice(0, i);
        buffer = buffer.slice(i + termLength);
        i = 0;
        processLine(line);
        continue;
      }
      i++;
    }
  }

  return {
    push(chunk) {
      if (chunk === null || chunk === undefined || chunk === '') return;
      buffer += String(chunk);
      drain(false);
    },
    flush() {
      drain(true);
      if (buffer.length > 0) {
        processLine(buffer);
        buffer = '';
      }
      dispatch();
    }
  };
}
