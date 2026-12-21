// A reading-level check for the authored copy: the Flesch-Kincaid grade, computed the usual way
// (0.39 words per sentence + 11.8 syllables per word - 15.59). It is a heuristic: it tells whether
// the words are short and the sentences are short, which is what makes text easy to read.

export function syllables(word: string): number {
  const letters = word.toLowerCase().replace(/[^a-z]/g, "");
  if (letters.length === 0) return 0;
  if (letters.length <= 3) return 1;
  const stem = letters
    .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "")
    .replace(/^y/, "");
  return Math.max(1, stem.match(/[aeiouy]{1,2}/g)?.length ?? 1);
}

// A placeholder stands for a number or a short word that a run supplies.
const filled = (text: string): string =>
  text
    .replace(/\{[\w$]+\|[^{}|]*\|([^{}|]*)\}/g, "$1")
    .replace(/\{[\w$]+\}/g, "five");

export function sentencesOf(text: string): string[] {
  return filled(text)
    .split(/(?<=[.!?…])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => /[a-z]/i.test(sentence));
}

export const wordsOf = (text: string): string[] =>
  text.match(/[A-Za-z][A-Za-z'’-]*|\d[\d,.%]*/g) ?? [];

export function gradeOf(text: string): number {
  const sentences = sentencesOf(text);
  const words = sentences.flatMap(wordsOf);
  if (sentences.length === 0 || words.length === 0) return 0;
  const count = words.reduce(
    (total, word) => total + Math.max(1, syllables(word)),
    0,
  );
  return (
    0.39 * (words.length / sentences.length) +
    11.8 * (count / words.length) -
    15.59
  );
}

export function longestSentence(text: string): {
  words: number;
  sentence: string;
} {
  return sentencesOf(text).reduce(
    (longest, sentence) => {
      const words = wordsOf(sentence).length;
      return words > longest.words ? { words, sentence } : longest;
    },
    { words: 0, sentence: "" },
  );
}
