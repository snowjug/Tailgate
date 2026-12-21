// The one way authored sentences get their numbers: a placeholder is filled from a run's own data,
// never typed into the sentence. `{key}` is the value; `{key|one|many}` picks a word by the value
// (one when it is 1), so a sentence reads right for any count.
export type Fill = Record<string, string | number | boolean | null | undefined>;

const PLACEHOLDER = /\{([\w$]+)(?:\|([^{}|]*)\|([^{}|]*))?\}/g;

function numeric(value: Fill[string]): number {
  return typeof value === "number"
    ? value
    : Number(String(value).replace(/,/g, ""));
}

// Null when a placeholder has no value: an older record may lack a measurement, and the caller
// then says the sentence another way instead of showing a hole.
export function safeFill(template: string, values: Fill): string | null {
  let missing = false;
  const text = template.replace(
    PLACEHOLDER,
    (
      _match,
      key: string,
      one: string | undefined,
      many: string | undefined,
    ) => {
      const value = values[key];
      if (value === undefined || value === null) {
        missing = true;
        return "";
      }
      if (one !== undefined && many !== undefined)
        return numeric(value) === 1 ? one : many;
      return String(value);
    },
  );
  return missing ? null : text;
}

export function fill(template: string, values: Fill): string {
  const text = safeFill(template, values);
  if (text === null)
    throw new Error(`A placeholder in "${template}" has no value`);
  return text;
}

export const sentenceCase = (text: string): string =>
  text.charAt(0).toUpperCase() + text.slice(1);
