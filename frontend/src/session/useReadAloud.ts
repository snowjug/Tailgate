import { useEffect, useState } from "react";

// Reads a caption aloud with the browser's own speech: no network, no service, off by default, and
// absent altogether where the browser has none. Each new caption replaces the one being read.
export function useReadAloud(text: string | null, id: string | null) {
  const supported =
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    "SpeechSynthesisUtterance" in window;
  const [on, setOn] = useState(false);

  useEffect(() => {
    if (!on || !supported || !text) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en";
    synth.speak(utterance);
    return () => synth.cancel();
  }, [on, supported, text, id]);

  return { supported, on, toggle: () => setOn((value) => !value) };
}
