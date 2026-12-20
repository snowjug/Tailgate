import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

// A budget, not a measurement: it keeps the first screen light. Screens that are not needed to
// start (the graph, the Vault, the Lab) must stay in their own lazily loaded chunks.
const KB = 1024;
const budget = {
  entryRaw: 470 * KB,
  entryGzip: 135 * KB,
  anyOtherRaw: 250 * KB,
  // Phase 6 raised this from 950: the Memory control and the "what changed" block, the LIVE and
  // REPLAY badge, and the words that replace the Lab's placeholder (a repetition that never finished,
  // a p-value that cannot be computed) took the total from 947.1 kB to 951.8 kB. The first screen's
  // own budget above did not move.
  // Phase 8 raised it from 960: your own case (the composer, the questions, the card, and the Case
  // report with its Markdown builder) took the total from 953.2 kB to 987.1 kB. 26.3 kB of that is
  // in chunks that load only when the gate or the report is opened (CaseFlow 9.2, CaseReportSheet
  // 16.9, LevelTag 0.2); the entry grew 7.4 kB raw and 2.6 kB gzip, inside its own budget above,
  // which did not move.
  // Phase 8 raised it again from 1000 to 1020: the banking and logistics worlds (the words of their
  // countermeasures, the names of what each test counts, the ten catalog entries and the two Home
  // vignettes) took the total from 992.5 kB to 999.8 kB, all of it in the entry chunk, whose gzip
  // (134.2 kB of its 135 kB) did not move its budget.
  totalRaw: 1020 * KB,
};

const dir = new URL("../dist/assets/", import.meta.url).pathname;
const chunks = [];
for (const name of (await readdir(dir)).filter((file) =>
  file.endsWith(".js"),
)) {
  const bytes = await readFile(join(dir, name));
  chunks.push({ name, raw: bytes.length, gzip: gzipSync(bytes).length });
}
if (chunks.length === 0)
  throw new Error("No build found: run npm run build first.");

const kb = (n) => `${(n / KB).toFixed(1)} kB`;
const entry = chunks.find((chunk) => chunk.name.startsWith("index-"));
const problems = [];
if (!entry) problems.push("no entry chunk (index-*.js) in dist/assets");
else {
  if (entry.raw > budget.entryRaw)
    problems.push(`entry ${kb(entry.raw)} > ${kb(budget.entryRaw)}`);
  if (entry.gzip > budget.entryGzip)
    problems.push(`entry gzip ${kb(entry.gzip)} > ${kb(budget.entryGzip)}`);
}
for (const chunk of chunks)
  if (chunk !== entry && chunk.raw > budget.anyOtherRaw)
    problems.push(`${chunk.name} ${kb(chunk.raw)} > ${kb(budget.anyOtherRaw)}`);
const total = chunks.reduce((sum, chunk) => sum + chunk.raw, 0);
if (total > budget.totalRaw)
  problems.push(`all scripts ${kb(total)} > ${kb(budget.totalRaw)}`);

for (const chunk of chunks.sort((a, b) => b.raw - a.raw))
  console.log(
    `${kb(chunk.raw).padStart(10)}  ${kb(chunk.gzip).padStart(9)} gzip  ${chunk.name}`,
  );
console.log(`${kb(total).padStart(10)}  total`);
if (problems.length > 0) {
  console.error(`Over budget:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
