"use client";

import { useEffect, useState } from "react";
import type { Locale } from "@/lib/domain/catalog";
import { textFor } from "@/lib/browser/strings";

export function ReadAloud({
  language,
  content,
}: {
  language: Locale;
  content: string;
}) {
  const [speaking, setSpeaking] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    speechSynthesis.getVoices();
    return () => speechSynthesis.cancel();
  }, []);

  function toggle() {
    if (!("speechSynthesis" in window)) {
      setUnavailable(true);
      return;
    }
    if (speaking) {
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
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => {
      setSpeaking(false);
      setUnavailable(true);
    };
    speechSynthesis.speak(utterance);
    setSpeaking(true);
  }

  return (
    <div className="read-aloud">
      <button type="button" className="button secondary small" onClick={toggle}>
        {textFor(language, speaking ? "stopRead" : "read")}
      </button>
      {unavailable && <p role="status">{textFor(language, "noVoice")}</p>}
    </div>
  );
}
