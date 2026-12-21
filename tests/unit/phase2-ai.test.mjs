import { describe, it, expect, vi } from 'vitest';
import {
  normalizeChatEndpoint,
  buildChatRequest,
  extractDeltaText,
  createSseParser
} from '../../src/core/providers/ai.js';

describe('provider AI', () => {
  it('normalizeChatEndpoint replica la logica di chat.js', () => {
    expect(normalizeChatEndpoint('https://api.openai.com/')).toBe('https://api.openai.com/v1/chat/completions');
    expect(normalizeChatEndpoint(' https://api.openai.com/v1/// ')).toBe('https://api.openai.com/v1/chat/completions');
    expect(normalizeChatEndpoint('https://api.openai.com/v1/chat/completions/')).toBe(
      'https://api.openai.com/v1/chat/completions'
    );
    expect(normalizeChatEndpoint('https://api.deepseek.com')).toBe('https://api.deepseek.com/chat/completions');
    expect(normalizeChatEndpoint('https://generativelanguage.googleapis.com/v1beta/models/gemini:generateContent'))
      .toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini:generateContent');
    expect(normalizeChatEndpoint('https://generativelanguage.googleapis.com/v1beta/openai'))
      .toBe('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
    expect(normalizeChatEndpoint('')).toBe('');
  });

  it('buildChatRequest crea URL, headers e body senza eseguire fetch', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      throw new Error('fetch non deve essere chiamato');
    });
    try {
      const messages = [{ role: 'user', content: 'ciao' }];
      const req = buildChatRequest({
        endpoint: 'https://api.openai.com/v1',
        model: 'gpt-4o-mini',
        apiKey: 'sk-test',
        messages
      });
      expect(req.url).toBe('https://api.openai.com/v1/chat/completions');
      expect(req.options.method).toBe('POST');
      expect(req.options.headers).toEqual({
        'Content-Type': 'application/json',
        Authorization: 'Bearer sk-test'
      });
      expect(JSON.parse(req.options.body)).toEqual({
        model: 'gpt-4o-mini',
        messages,
        stream: true
      });
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('buildChatRequest aggiunge x-goog-api-key per Gemini/googleapis e gestisce stream=false', () => {
    const req = buildChatRequest({
      endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai',
      model: 'gemini-1.5-flash',
      apiKey: 'AIzaSyTest',
      messages: [],
      stream: false
    });
    expect(req.options.headers.Authorization).toBe('Bearer AIzaSyTest');
    expect(req.options.headers['x-goog-api-key']).toBe('AIzaSyTest');
    expect(JSON.parse(req.options.body).stream).toBe(false);

    const withoutKey = buildChatRequest({
      endpoint: 'https://api.openai.com/v1',
      model: 'm',
      apiKey: '',
      messages: []
    });
    expect(withoutKey.options.headers.Authorization).toBeUndefined();
    expect(withoutKey.options.headers['x-goog-api-key']).toBeUndefined();
  });

  it('extractDeltaText gestisce i formati OpenAI, Gemini, Ollama, Anthropic e campi diretti', () => {
    expect(extractDeltaText({ choices: [{ delta: { content: 'ciao' } }] })).toBe('ciao');
    expect(extractDeltaText({ choices: [{ delta: { content: [{ text: 'a' }, { text: 'b' }] } }] })).toBe('ab');
    expect(extractDeltaText({ choices: [{ message: { content: 'risposta' } }] })).toBe('risposta');
    expect(extractDeltaText({ choices: [{ message: { content: [{ text: 'x' }, { text: 'y' }] } }] })).toBe('x\ny');
    expect(extractDeltaText({ choices: [{ text: 'completion' }] })).toBe('completion');
    expect(extractDeltaText({ candidates: [{ content: { parts: [{ text: 'p1' }, { text: 'p2' }] } }] })).toBe('p1\np2');
    expect(extractDeltaText({ message: { content: 'ollama chat' } })).toBe('ollama chat');
    expect(extractDeltaText({ response: 'ollama generate' })).toBe('ollama generate');
    expect(extractDeltaText({ content: [{ type: 'text', text: 'claude' }, { text: '!' }] })).toBe('claude\n!');
    expect(extractDeltaText({ text: 't' })).toBe('t');
    expect(extractDeltaText({ output: 'o' })).toBe('o');
    expect(extractDeltaText({ result: 'r' })).toBe('r');
    expect(extractDeltaText({ answer: 'a' })).toBe('a');
    expect(extractDeltaText({ choices: [] })).toBeNull();
    expect(extractDeltaText({})).toBeNull();
    expect(extractDeltaText(null)).toBeNull();
    expect(extractDeltaText({ choices: [{ delta: { content: '' } }] })).toBeNull();
  });

  it('createSseParser gestisce chunk spezzati, CRLF, commenti, multi-data e [DONE]', () => {
    const events = [];
    const parser = createSseParser((data) => events.push(data));
    parser.push('data: {"delta":"ci');
    parser.push('ao"}\n\n');
    parser.push(': commento ignorato\n');
    parser.push('data: riga1\ndata: riga2\r');
    parser.push('\n\r\n');
    parser.push('data: [DONE]\n\n');
    parser.flush();
    expect(events).toEqual(['{"delta":"ciao"}', 'riga1\nriga2']);
  });

  it('createSseParser ignora eventi senza data e completa un evento pendente al flush', () => {
    const events = [];
    const parser = createSseParser((data) => events.push(data));
    parser.push('event: ping\ndata: uno\n\n');
    parser.push('data: due');
    parser.flush();
    expect(events).toEqual(['uno', 'due']);
  });
});
