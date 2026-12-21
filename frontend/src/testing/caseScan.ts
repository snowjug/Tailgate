// What a person can read on a rendered screen, as the jargon audit counts it: the text, and the
// names, tooltips and placeholders. Whatever sits inside "Technical details" (data-technical) or
// inside words an AI or a fixed script wrote (data-ai-notes) has its own rules and is left out.
const SKIPPED = "[data-technical], [data-ai-notes], script, style, [hidden]";
const NAMES = ["title", "aria-label", "placeholder", "alt"];
// Elements that run on inside a sentence; any other element starts a line of its own.
const INLINE = new Set([
  "A",
  "ABBR",
  "B",
  "CODE",
  "EM",
  "I",
  "MARK",
  "Q",
  "SMALL",
  "STRONG",
  "SUB",
  "SUP",
  "U",
]);

const clean = (text: string | null): string =>
  (text ?? "").replace(/\s+/g, " ").trim();

export function visibleStrings(root: Element): string[] {
  const found: string[] = [];
  const add = (text: string | null) => {
    const line = clean(text);
    if (line) found.push(line);
  };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const parent = walker.currentNode.parentElement;
    if (parent && !parent.closest(SKIPPED)) add(walker.currentNode.textContent);
  }
  for (const name of NAMES)
    for (const element of [root, ...root.querySelectorAll(`[${name}]`)])
      if (!element.closest(SKIPPED)) add(element.getAttribute(name));
  return found;
}

// The lines a screen says: the text of each paragraph, list item, heading, label and button, with
// a break wherever a block starts (a name and what it means are two lines, as a reader sees them),
// and with the same two kinds of words taken out. A sentence can be measured whole on a line.
export function blocksOf(root: Element): string[] {
  const lines: string[] = [];
  const read = (element: Element) => {
    const out = [""];
    const walk = (node: Node) => {
      for (const child of node.childNodes) {
        if (child.nodeType === Node.TEXT_NODE)
          out[out.length - 1] += child.textContent ?? "";
        else if (child instanceof Element && !child.matches(SKIPPED)) {
          const inline = INLINE.has(child.tagName);
          if (!inline) out.push("");
          walk(child);
          if (!inline) out.push("");
        }
      }
    };
    walk(element);
    return out.map(clean).filter(Boolean);
  };
  for (const element of root.querySelectorAll(
    "p, li, dd, dt, summary, h2, h3, h4, label, button, legend, blockquote",
  ))
    if (!element.closest(SKIPPED)) lines.push(...read(element));
  return lines;
}
