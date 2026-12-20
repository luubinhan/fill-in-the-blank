let currentUtterance: SpeechSynthesisUtterance | null = null;

export function stopSpeech(): void {
  currentUtterance = null;
  if (typeof window !== "undefined") window.speechSynthesis?.cancel();
}

export function speakAnswer(word: string): SpeechSynthesis | undefined {
  const hasWindow = typeof window !== "undefined";
  const hasSpeechSynthesis = hasWindow && "speechSynthesis" in window;
  const hasUtterance = typeof SpeechSynthesisUtterance !== "undefined";
  if (!hasSpeechSynthesis || !hasUtterance) {
    console.log("[speech] Speech synthesis unavailable", {
      hasWindow,
      hasSpeechSynthesis,
      hasUtterance,
    });
    return;
  }

  const speech = window.speechSynthesis;
  console.log("[speech] Speaking answer", {
    word,
    speaking: speech.speaking,
    pending: speech.pending,
    voices: speech.getVoices().map(({ name, lang }) => ({ name, lang })),
  });

  // Clear a stuck queue; Chrome drops speak() called in the same tick as cancel(), so speak after a short delay.
  speech.cancel();
  const utterance = new SpeechSynthesisUtterance(word);
  utterance.lang = "en-US";
  const english = speech
    .getVoices()
    .filter((v) => v.lang.replace("_", "-").startsWith("en"));
  // Remote "Google" voices need the network and can hang, leaving speaking/pending stuck at true.
  const voice =
    english.find(
      (v) => v.localService && v.lang.replace("_", "-") === "en-US",
    ) ??
    english.find((v) => v.localService) ??
    english[0];
  if (voice) utterance.voice = voice;
  // Keep a reference so Chrome doesn't garbage-collect the utterance before it plays.
  currentUtterance = utterance;
  utterance.onstart = () =>
    console.log("[speech] Speech started", {
      word,
      voice: utterance.voice?.name,
    });
  utterance.onend = () => console.log("[speech] Speech ended", word);
  utterance.onerror = (event) =>
    console.log("[speech] Speech error", { word, error: event.error });
  setTimeout(() => {
    if (currentUtterance !== utterance) return;
    speech.resume();
    speech.speak(utterance);
    console.log("[speech] Queued", {
      word,
      voice: voice?.name,
      local: voice?.localService,
    });
  }, 100);
  return speech;
}
