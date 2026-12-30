'use client';

import { formatLocale, storedLocale } from '@aera/core/translation';
import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: (event: SpeechRecognitionEvent) => void;
  onerror: (event: SpeechRecognitionErrorEvent) => void;
  onend: () => void;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

const hints = {
  de: {
    permission: 'Erlaube den Mikrofonzugriff für diese Seite oder schreibe deine Nachricht.',
    unclear: 'Ich habe dich nicht sicher verstanden. Bitte sprich noch einmal oder schreibe mir.',
    input: 'Die Spracherkennung ist gerade nicht verfügbar. Du kannst mir schreiben.',
    output: 'Ich kann gerade nicht vorlesen. Meine Antwort steht im Chat.',
  },
  en: {
    permission: 'Allow microphone access for this site or type your message.',
    unclear: 'I didn’t catch that. Please say it again or type your message.',
    input: 'Voice input is unavailable right now. You can type your message.',
    output: 'I can’t read aloud right now. My reply is in the chat.',
  },
  fr: {
    permission: 'Autorise le microphone pour ce site ou écris ton message.',
    unclear: 'Je n’ai pas bien compris. Répète ou écris ton message.',
    input: 'La saisie vocale est indisponible. Tu peux écrire ton message.',
    output: 'Je ne peux pas lire à voix haute. Ma réponse est dans le chat.',
  },
  it: {
    permission: 'Consenti al sito di usare il microfono o scrivi il messaggio.',
    unclear: 'Non ho capito bene. Ripeti o scrivimi.',
    input: 'La dettatura non è disponibile. Puoi scrivermi.',
    output: 'Non riesco a leggere ad alta voce. Trovi la risposta nella chat.',
  },
  es: {
    permission: 'Permite el acceso al micrófono en este sitio o escribe tu mensaje.',
    unclear: 'No te he entendido bien. Repite o escribe tu mensaje.',
    input: 'La entrada de voz no está disponible. Puedes escribirme.',
    output: 'No puedo leer en voz alta. Mi respuesta está en el chat.',
  },
  nl: {
    permission: 'Geef deze site toegang tot je microfoon of typ je bericht.',
    unclear: 'Ik verstond je niet goed. Zeg het nog eens of typ je bericht.',
    input: 'Spraakinvoer is nu niet beschikbaar. Je kunt me schrijven.',
    output: 'Ik kan nu niet voorlezen. Mijn antwoord staat in de chat.',
  },
  pt: {
    permission: 'Permite que o site use o microfone ou escreve a tua mensagem.',
    unclear: 'Não percebi bem. Repete ou escreve a tua mensagem.',
    input: 'A entrada de voz está indisponível. Podes escrever a mensagem.',
    output: 'Não consigo ler em voz alta. A resposta está na conversa.',
  },
};

interface VoiceState {
  supported: boolean;
  canSpeak: boolean;
  listening: boolean;
  speaking: boolean;
  interim: string;
  error: string | null;
}

const initial: VoiceState = {
  supported: false,
  canSpeak: false,
  listening: false,
  speaking: false,
  interim: '',
  error: null,
};

/** Eine Sitzung pro Klick. Browser können noch nach abort(), cancel() oder dem Tabwechsel Ereignisse liefern. */
export function createAstraVoice(lang: string, onTranscript: (text: string) => void) {
  const locale = formatLocale(lang);
  const t = hints[storedLocale(locale.split('-')[0])];
  let state = initial;
  let notify: (() => void) | null = null;
  let recognition: Recognition | null = null;
  let stopping = false;
  let utterance: SpeechSynthesisUtterance | null = null;
  let listenTimer: ReturnType<typeof setTimeout> | undefined;
  let speechTimer: ReturnType<typeof setTimeout> | undefined;

  function update(change: Partial<VoiceState>) {
    state = { ...state, ...change };
    notify?.();
  }

  function silence() {
    if (!utterance) return;
    utterance = null;
    clearTimeout(speechTimer);
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Auch beim Schliessen des Tabs die Mikrofonbereinigung weiterführen.
    }
    update({ speaking: false });
  }

  function discard(error: string | null = null) {
    const pending = recognition;
    recognition = null;
    clearTimeout(listenTimer);
    try {
      pending?.abort();
    } catch {
      // Eine bereits beendete Sitzung hat kein Mikrofon mehr.
    }
    update({ listening: false, interim: '', error });
  }

  function cancel() {
    silence();
    discard();
  }

  function stop() {
    if (!recognition || stopping) return;
    stopping = true;
    clearTimeout(listenTimer);
    listenTimer = setTimeout(() => discard(t.unclear), 4000);
    try {
      // stop() lässt die letzte Silbe auswerten. Erst onend darf die Nachricht senden.
      recognition.stop();
    } catch {
      discard(t.input);
    }
  }

  function start() {
    if (!notify || document.hidden || recognition) return;
    silence();
    const browser = window as SpeechWindow;
    const Recognizer = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!state.supported || !Recognizer) return discard(t.input);
    try {
      const session = new Recognizer();
      recognition = session;
      stopping = false;
      session.lang = locale;
      session.continuous = false;
      session.interimResults = true;
      let ready = false;
      session.onresult = ({ results }) => {
        if (recognition !== session) return;
        // Jede Meldung enthält auch die bisherigen Abschnitte. Den aktuellen Stand ersetzen.
        const parts = Array.from(results);
        const interim = parts
          .map((part) => part[0]?.transcript.trim())
          .join(' ')
          .trim();
        ready = parts.every((part) => {
          const best = part[0];
          return (
            part.isFinal && !!best?.transcript.trim() && (best.confidence == null || best.confidence >= 0.5)
          );
        });
        update({ interim });
      };
      session.onerror = ({ error }) => {
        if (recognition !== session) return;
        if (error === 'not-allowed' || error === 'service-not-allowed') discard(t.permission);
        else discard(error === 'no-speech' ? t.unclear : t.input);
      };
      session.onend = () => {
        if (recognition !== session) return;
        recognition = null;
        clearTimeout(listenTimer);
        const text = state.interim;
        if (document.hidden) return discard();
        if (!text || !ready) return update({ listening: false, error: t.unclear });
        update({ listening: false, interim: '' });
        onTranscript(text);
      };
      update({ listening: true, interim: '', error: null });
      listenTimer = setTimeout(() => discard(t.unclear), 60_000);
      session.start();
    } catch (e) {
      discard(e instanceof DOMException && e.name === 'NotAllowedError' ? t.permission : t.input);
    }
  }

  function speak(text: string) {
    if (!notify || document.hidden || recognition || !text.trim()) return;
    silence();
    if (!state.canSpeak) return update({ error: t.output });
    // Kurze Einheiten vermeiden abgebrochene lange Antworten in mobilen Browsern.
    const parts =
      text
        .trim()
        .replace(/\s+/gu, ' ')
        .match(/.{1,160}(?:\s|$)|.{1,160}/gu) ?? [];
    let index = 0;
    function fail() {
      silence();
      update({ speaking: false, error: t.output });
    }
    function next() {
      const part = parts[index++]?.trim();
      if (!part || document.hidden) {
        utterance = null;
        return update({ speaking: false });
      }
      try {
        const words = new window.SpeechSynthesisUtterance(part);
        utterance = words;
        words.lang = locale;
        words.onend = () => {
          if (utterance !== words) return;
          clearTimeout(speechTimer);
          next();
        };
        words.onerror = () => {
          if (utterance === words) fail();
        };
        speechTimer = setTimeout(fail, 35_000);
        window.speechSynthesis.speak(words);
      } catch {
        fail();
      }
    }
    update({ speaking: true, error: null });
    next();
  }

  function subscribe(listener: () => void) {
    notify = listener;
    const browser = window as SpeechWindow;
    update({
      supported:
        window.isSecureContext === true &&
        typeof (browser.SpeechRecognition ?? browser.webkitSpeechRecognition) === 'function',
      canSpeak:
        typeof window.speechSynthesis?.speak === 'function' &&
        typeof window.SpeechSynthesisUtterance === 'function',
    });
    const onVisibility = () => {
      if (document.hidden) cancel();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', cancel);
    return () => {
      notify = null;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', cancel);
      cancel();
    };
  }
  return { snapshot: () => state, subscribe, start, stop, cancel, speak, silence };
}

export function useAstraVoice({
  lang,
  onTranscript,
}: {
  lang: string;
  onTranscript: (text: string) => void;
}) {
  const latest = useRef(onTranscript);
  useLayoutEffect(() => {
    latest.current = onTranscript;
  }, [onTranscript]);
  const voice = useMemo(() => createAstraVoice(lang, (text) => latest.current(text)), [lang]);
  const state = useSyncExternalStore(voice.subscribe, voice.snapshot, () => initial);
  const { start, stop, cancel, speak, silence } = voice;
  return { ...state, start, stop, cancel, speak, silence };
}
