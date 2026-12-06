"use client";

import { useEffect, useRef, useState } from "react";
import type { Locale } from "@/lib/domain/catalog";
import { textFor } from "@/lib/browser/strings";

export function ReadAloud({
  language,
  interfaceLanguage = language,
  content,
}: {
  language: Locale;
  interfaceLanguage?: Locale;
  content: string;
}) {
  const [speaking, setSpeaking] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const active = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    speechSynthesis.getVoices();
    return () => {
      if (!active.current) return;
      active.current = null;
      speechSynthesis.cancel();
    };
  }, []);

  function toggle() {
    if (!("speechSynthesis" in window)) {
      setUnavailable(true);
      return;
    }
    if (speaking) {
      active.current = null;
      speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const voice = speechSynthesis
      .getVoices()
      .find(
        (available) =>
          available.lang.toLowerCase().split(/[-_]/)[0] === language,
      );
    if (!voice) {
      setUnavailable(true);
      return;
    }
    setUnavailable(false);
    const utterance = new SpeechSynthesisUtterance(content);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    function finish(error?: SpeechSynthesisErrorCode) {
      if (active.current !== utterance) return;
      active.current = null;
      setSpeaking(false);
      if (error && error !== "canceled" && error !== "interrupted")
        setUnavailable(true);
    }
    utterance.onend = () => finish();
    utterance.onerror = ({ error }) => finish(error);
    speechSynthesis.cancel();
    active.current = utterance;
    speechSynthesis.speak(utterance);
    setSpeaking(true);
  }

  return (
    <div className="read-aloud">
      <button type="button" className="button secondary small" onClick={toggle}>
        {textFor(interfaceLanguage, speaking ? "stopRead" : "read")}
      </button>
      {unavailable && (
        <p role="status">{textFor(interfaceLanguage, "noVoice")}</p>
      )}
    </div>
  );
}
