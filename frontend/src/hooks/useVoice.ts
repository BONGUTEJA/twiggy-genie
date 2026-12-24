"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: any) => void) | null;
  onerror: ((e: any) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function useVoice(languageMode: "auto" | "en" | "hinglish") {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakEnabled, setSpeakEnabled] = useState(false);
  const recRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const w = window as any;
    const hasRec = Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
    setSupported(hasRec);
  }, []);

  const startListening = useCallback(
    (onTranscript: (text: string, isFinal: boolean) => void) => {
      if (typeof window === "undefined") return;
      const w = window as any;
      const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
      if (!Ctor) return;

      if (recRef.current) {
        recRef.current.stop();
        recRef.current = null;
      }

      const rec: SpeechRecognitionInstance = new Ctor();
      rec.lang = languageMode === "hinglish" ? "hi-IN" : "en-IN";
      rec.continuous = false;
      rec.interimResults = true;

      rec.onresult = (event: any) => {
        let interim = "";
        let finalText = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const t = event.results[i][0].transcript;
          if (event.results[i].isFinal) finalText += t;
          else interim += t;
        }
        if (finalText) onTranscript(finalText.trim(), true);
        else if (interim) onTranscript(interim.trim(), false);
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);

      recRef.current = rec;
      setListening(true);
      rec.start();
    },
    [languageMode]
  );

  const stopListening = useCallback(() => {
    recRef.current?.stop();
    recRef.current = null;
    setListening(false);
  }, []);

  const speak = useCallback(
    (text: string) => {
      if (!speakEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
      try {
        window.speechSynthesis.cancel();
        // Strip markdown symbols for natural speech
        const plain = text
          .replace(/[#*_`>|]/g, " ")
          .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 320);
        if (!plain) return;
        const utter = new SpeechSynthesisUtterance(plain);
        utter.lang = languageMode === "hinglish" ? "hi-IN" : "en-IN";
        utter.rate = 1.04;
        window.speechSynthesis.speak(utter);
      } catch {
        // ignore synthesis errors
      }
    },
    [speakEnabled, languageMode]
  );

  return {
    supported,
    listening,
    speakEnabled,
    setSpeakEnabled,
    startListening,
    stopListening,
    speak,
  };
}
