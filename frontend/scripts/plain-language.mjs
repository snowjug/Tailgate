// Reads the table in docs/PLAIN_LANGUAGE.md. One row is one piece of builders' language, the plain
// words that replace it and the screens it was found on; the last column holds the pattern that
// the gates ban in the default Plain view (a dash means "listed, not banned"). The unit test over
// the copy tables and the jargon audit both take their banned terms from here, so the list a
// reader sees in the document is the list the build enforces.

// A table cell may hold an alternation as `\|`, which is how Markdown writes a pipe inside code.
function cells(line) {
  const found = [];
  let current = "";
  for (let index = 1; index < line.length; index++) {
    const char = line[index];
    if (char === "\\" && line[index + 1] === "|") {
      current += "|";
      index++;
    } else if (char === "|") {
      found.push(current.trim());
      current = "";
    } else current += char;
  }
  return found;
}

export function plainLanguageRows(markdown) {
  const rows = [];
  let columns = null;
  for (const line of markdown.split("\n")) {
    if (!line.startsWith("|")) {
      columns = null;
      continue;
    }
    const row = cells(line);
    if (row.every((cell) => /^:?-{3,}:?$/.test(cell))) continue;
    if (row[0] === "Term" && row.includes("Banned pattern")) {
      columns = row;
      continue;
    }
    if (!columns) continue;
    const entry = Object.fromEntries(
      columns.map((name, index) => [name, row[index] ?? ""]),
    );
    const pattern = /^`(.+)`$/.exec(entry["Banned pattern"]);
    rows.push({
      term: entry.Term,
      kind: entry.Kind,
      replacement: entry["Plain replacement"],
      screens: entry.Screens,
      pattern: pattern ? pattern[1] : null,
    });
  }
  return rows;
}

// The patterns the Plain view must never show outside "Technical details".
export function bannedPatterns(markdown) {
  return plainLanguageRows(markdown)
    .filter((row) => row.pattern !== null)
    .map((row) => ({ ...row, re: new RegExp(row.pattern, "i") }));
}
