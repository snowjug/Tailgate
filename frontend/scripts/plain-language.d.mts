export interface PlainLanguageRow {
  term: string;
  kind: string;
  replacement: string;
  screens: string;
  pattern: string | null;
}

export function plainLanguageRows(markdown: string): PlainLanguageRow[];

export function bannedPatterns(
  markdown: string,
): (PlainLanguageRow & { re: RegExp })[];
