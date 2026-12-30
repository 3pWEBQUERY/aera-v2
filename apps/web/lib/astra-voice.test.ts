import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAstraVoice } from '@/components/astra/voice';

const result = (transcript: string, isFinal = true, confidence = 0.9) => ({
  0: { transcript, confidence },
  isFinal,
});

class Recognition {
  lang = '';
  continuous = true;
  interimResults = false;
  onresult!: (event: { results: ReturnType<typeof result>[] }) => void;
  onerror!: (event: { error: string }) => void;
  onend!: () => void;
  start = () => {
    sessions.push(this);
  };
  stop = vi.fn();
  abort = vi.fn();
}
class Utterance {
  lang = '';
  onend!: () => void;
  onerror!: () => void;
  constructor(public text: string) {}
}

const sessions: Recognition[] = [];
function mount(lang = 'de') {
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const speech = { speak: vi.fn<(words: Utterance) => void>(), cancel: vi.fn() };
  const browser = Object.assign(new EventTarget(), {
    isSecureContext: true,
    webkitSpeechRecognition: Recognition,
    speechSynthesis: speech,
    SpeechSynthesisUtterance: Utterance,
  });
  vi.stubGlobal('window', browser);
  vi.stubGlobal('document', doc);
  const send = vi.fn();
  const voice = createAstraVoice(lang, send);
  const close = voice.subscribe(() => {});
  return { ...voice, close, doc, send, speech, browser };
}

beforeEach(() => {
  vi.useFakeTimers();
  sessions.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Astra – Sprache', () => {
  it('startet nur auf Wunsch und sendet genau einmal nach der letzten Erkennung', () => {
    const voice = mount();
    expect(voice.snapshot()).toMatchObject({ supported: true, listening: false, canSpeak: true });
    expect(sessions).toHaveLength(0);
    voice.start();
    voice.start();
    const first = sessions[0]!;
    expect(first).toMatchObject({ lang: 'de-CH', continuous: false, interimResults: true });
    first.onresult({ results: [result('Erstelle', false)] });
    expect(voice.snapshot().interim).toBe('Erstelle');
    voice.stop();
    voice.stop();
    expect(first.stop).toHaveBeenCalledOnce();
    first.onresult({ results: [result('Erstelle eine Seite'), result(' über Musik.')] });
    expect(voice.send).not.toHaveBeenCalled();
    first.onend();
    first.onend();
    expect(voice.send).toHaveBeenCalledExactlyOnceWith('Erstelle eine Seite über Musik.');
    expect(voice.snapshot()).toMatchObject({ listening: false, interim: '', error: null });
    expect(sessions).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('sendet weder Zwischenergebnisse noch unsichere Transkripte', () => {
    const voice = mount();
    for (const results of [[result('Zeige', false)], [result('Zeige'), result('mir alles', true, 0.1)]]) {
      voice.start();
      const current = sessions.at(-1)!;
      current.onresult({ results });
      current.onend();
      expect(voice.snapshot().error).toBeTruthy();
      expect(voice.snapshot().interim).toContain('Zeige');
    }
    expect(voice.send).not.toHaveBeenCalled();
  });

  it('verwirft abgebrochene Aufträge und beendet die Aufnahme beim Wechseln und Schliessen', () => {
    const voice = mount();
    voice.start();
    const first = sessions[0]!;
    first.onresult({ results: [result('Publizieren')] });
    voice.cancel();
    voice.start();
    first.onend();
    const next = sessions[1]!;
    next.onresult({ results: [result('Angebot ändern')] });
    voice.doc.hidden = true;
    voice.doc.dispatchEvent(new Event('visibilitychange'));
    voice.doc.hidden = false;
    voice.doc.dispatchEvent(new Event('visibilitychange'));
    next.onend();
    expect(sessions).toHaveLength(2);
    voice.start();
    voice.close();
    voice.start();
    expect(sessions).toHaveLength(3);
    for (const session of sessions) expect(session.abort).toHaveBeenCalledOnce();
    expect(voice.send).not.toHaveBeenCalled();
    expect(voice.snapshot()).toMatchObject({ interim: '', listening: false });
  });

  it('fängt verweigerte Berechtigung, fehlendes Ende und fehlende Browserunterstützung ab', () => {
    const voice = mount();
    voice.start();
    sessions[0]!.onerror({ error: 'not-allowed' });
    sessions[0]!.onend();
    expect(voice.snapshot().error).toMatch(/Mikrofon/);
    voice.start();
    voice.stop();
    vi.advanceTimersByTime(4000);
    expect(sessions[1]!.abort).toHaveBeenCalledOnce();
    voice.start();
    vi.advanceTimersByTime(60000);
    expect(sessions[2]!.abort).toHaveBeenCalledOnce();
    expect(voice.snapshot().listening).toBe(false);
    expect(voice.send).not.toHaveBeenCalled();
    voice.close();
    vi.stubGlobal('window', new EventTarget());
    const other = createAstraVoice('en', vi.fn());
    other.subscribe(() => {});
    other.start();
    expect(other.snapshot()).toMatchObject({ supported: false, canSpeak: false, listening: false });
    expect(other.snapshot().error).toContain('type');
  });

  it('liest längere Antworten vor, hört sich nie selbst zu und verwirft verspätete Wiedergabe', () => {
    const voice = mount('en');
    voice.speak('This is my answer. '.repeat(20));
    const words = voice.speech.speak.mock.calls[0]![0];
    expect(words.lang).toBe('en-GB');
    expect(voice.snapshot().speaking).toBe(true);
    words.onend();
    const next = voice.speech.speak.mock.calls[1]![0];
    voice.start();
    expect(voice.speech.cancel).toHaveBeenCalledOnce();
    next.onend();
    voice.speak('Oops');
    expect(voice.speech.speak).toHaveBeenCalledTimes(2);
    expect(voice.snapshot()).toMatchObject({ speaking: false, listening: true });
    voice.cancel();
    voice.speak('Done');
    voice.speech.speak.mock.calls[2]![0].onend();
    expect(voice.snapshot().speaking).toBe(false);
    voice.speak('Retry');
    voice.speech.speak.mock.calls[3]![0].onerror();
    expect(voice.snapshot()).toMatchObject({ speaking: false, error: expect.any(String) });
    expect(vi.getTimerCount()).toBe(0);
  });
});
