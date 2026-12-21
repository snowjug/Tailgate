import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

// A budget, not a measurement: it keeps the first screen light. Screens that are not needed to
// start (the graph, the Vault, the Lab) must stay in their own lazily loaded chunks.
const KB = 1024;
const budget = {
  entryRaw: 470 * KB,
  // Phase 9 raised this from 135 to 137: the Plain view is the default, so its words (the Home's
  // sentences, the shell's, the first-visit tour's loader, the errors') are in the first screen. The
  // entry chunk went from 425.0 kB raw and 134.2 kB gzip to 433.2 kB and 135.0 kB, because the
  // Arena with its narrator, the Results, the tour and the forget-my-data dialog now load when they
  // are opened; the 2 kB of headroom is for the words of the next screen that changes.
  entryGzip: 137 * KB,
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
  // Phase 9 raised it from 1020 to 1250: a second voice for every screen (Plain, the default, beside
  // Technical, which is unchanged) took the total from 999.8 kB to 1,234.2 kB. All but 8.2 kB of the
  // 234.4 kB is in chunks that load only when a place or a sheet is opened: the Arena screen with the
  // narrator and the result card (38.2, new), the easing code that it shares with the entry (35.1, a
  // chunk of its own now), the Lab (49.8 to 80.4: the short answer, the plain names of the seven
  // measures, the problem and empty states), the Vault (55.0 to 77.7: the plain lessons, the
  // Mine | Curated switch and the states), the Memory block and the comparison of two runs (17.7 and
  // 14.1 new, 4.2 to 8.0), the Results and their round stories (11.9 and 13.5, new), your own case
  // (the report 19.0 to 30.8, the flow 11.0 to 19.6), the evidence, the tour and the forget-my-data
  // dialog. The first screen's own budgets above are the ones that matter for a first visit.
  totalRaw: 1250 * KB,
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
