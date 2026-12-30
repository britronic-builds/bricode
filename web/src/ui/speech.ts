import type { Lang } from "./icons";

/**
 * Reads texts aloud with a voice installed on the tablet. Voices that need a server are not
 * used: the editor works without internet and sends nothing to anyone.
 */
export class Speech {
  enabled = true;

  constructor() {
    // Some browsers load the list only after it was asked for once.
    this.synthesis?.getVoices();
  }

  hasVoice(lang: Lang): boolean {
    return this.voice(lang) !== undefined;
  }

  say(text: string, lang: Lang): void {
    const voice = this.enabled ? this.voice(lang) : undefined;
    if (!voice || !text) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    // Children tap fast: only the last tile counts.
    this.synthesis?.cancel();
    this.synthesis?.speak(utterance);
  }

  private get synthesis(): SpeechSynthesis | undefined {
    return "speechSynthesis" in window ? window.speechSynthesis : undefined;
  }

  private voice(lang: Lang): SpeechSynthesisVoice | undefined {
    const voices = this.synthesis?.getVoices() ?? [];
    return voices.find((voice) => voice.localService && voice.lang.toLowerCase().startsWith(lang));
  }
}
