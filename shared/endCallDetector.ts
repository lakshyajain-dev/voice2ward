/**
 * Shared Multi-Script Hang-Up / End-Call Detector
 * Used on BOTH client (instant mic intercept before network calls) and server
 * (highest-priority check in POST /api/conversation/turn & humanDialogueEngine).
 *
 * Supports English, Hinglish, and Devanagari Hindi (including English-in-Devanagari
 * transcriptions emitted by Chrome hi-IN Web Speech API like "एंड द कॉल").
 */

const END_CALL_PATTERNS: RegExp[] = [
  // English phrases
  /\b(?:end\s+(?:the\s+)?call|hang\s*up|cut\s+(?:the\s+)?call|stop\s+(?:the\s+)?call|stop\s+listening|disconnect(?:\s+(?:the\s+)?call)?|close\s+(?:the\s+)?call|cancel\s+(?:the\s+)?call|drop\s+(?:the\s+)?call|good\s*bye|bye\s+bye|bye|that\s*'?s\s+all|thats\s+all|nothing\s+else)\b/i,

  // Hinglish phrases
  /\b(?:call\s+band(?:\s+karo|\s+kar\s+do)?|call\s+end(?:\s+karo|\s+kar\s+do)?|call\s+ka+t(?:\s+do|\s+karo)?|phone\s+rakho|phone\s+rakh\s+do|phone\s+ka+t(?:\s+do)?|baat\s+khatam|bas\s+itna\s+hi|band\s+karo|band\s+kar\s+do|ruk\s+jao|ruko\s+band\s+karo|alvida)\b/i,

  // Devanagari Hindi + Chrome hi-IN English transliterations
  /(?:एंड\s*द\s*कॉल|एंड\s*कॉल|कॉल\s*एंड|कॉल\s*बंद|कॉल\s*काट|कॉल\s*खत्म|कॉल\s*ख़त्म|कॉल\s*रोक|स्टॉप\s*कॉल|स्टॉप\s*लिसनिंग|फोन\s*रखो|फ़ोन\s*रखो|फोन\s*रख\s*दो|फ़ोन\s*रख\s*दो|फोन\s*काटो|फ़ोन\s*काटो|फोन\s*काट\s*दो|फ़ोन\s*काट\s*दो|बात\s*खत्म|बात\s*ख़त्म|बस\s*इतना\s*ही|रुको\s*बंद\s*करो|धन्यवाद\s*बंद\s*करो|बंद\s*करो|बंद\s*कर\s*दो|अलविदा|हेंग\s*अप|हैंग\s*अप|डिस्कनेक्ट)/,

  // Standalone "बाय" / "बाय बाय" in Devanagari
  /(?:^|\s)बाय(?:\s+बाय)?(?:\s|$)/,
];

export function normalizeCommandText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[.,!?।;:"'()[\]{}—–-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isEndCallCommand(rawText: string): boolean {
  const normalized = normalizeCommandText(rawText);
  if (!normalized) return false;
  return END_CALL_PATTERNS.some((pattern) => pattern.test(normalized));
}
