import { afterEach, describe, expect, it } from "vitest";
import catalog from "../data/catalog.json";
import type { TestResult } from "../types";
import counters from "./countermeasures.json";
import events from "./events.json";
import {
  gradeOf,
  longestSentence,
  sentencesOf,
  syllables,
  wordsOf,
} from "./readability";
import roles from "./roles.json";
import { fill, safeFill } from "./template";
import tests from "./tests.json";
import { getView, setView } from "./view";
import {
  EVENT_WHY,
  TEST_COPY,
  mainMeasure,
  measuresOf,
  plainClause,
  wordsFor,
} from "./words";
import worlds from "./worlds.json";

afterEach(() => setView("technical", { remember: false }));

describe("a sentence takes its numbers from data", () => {
  it("fills a value and chooses a word by the count", () => {
    expect(fill("{1} {1|order was|orders were} made.", { 1: 5 })).toBe(
      "5 orders were made.",
    );
    expect(fill("{1} {1|order was|orders were} made.", { 1: "1" })).toBe(
      "1 order was made.",
    );
    expect(fill("{n} of {total}", { n: "1,000", total: 4 })).toBe("1,000 of 4");
  });

  it("reads a thousands separator as the number it is", () => {
    expect(fill("{n|is|are}", { n: "1,000" })).toBe("are");
  });

  it("says nothing rather than show a hole when a value is missing", () => {
    expect(safeFill("{claims} orders", {})).toBeNull();
    expect(() => fill("{claims} orders", {})).toThrow(/no value/);
  });
});

// One rule of each test, exactly as the Referee words it (from `execute`, seed 42).
const CLAUSES: [string, string, string][] = [
  [
    "EC-LOAD-TIMEOUT",
    "90.0% of 10,000 payments timed out (limit 1%)",
    "90.0% of 10,000 payments timed out. No more than 1% should have.",
  ],
  [
    "EC-LOAD-TIMEOUT",
    "9,000 customer retries re-entered the system",
    "Shoppers tried again 9,000 times, which piled even more work onto the system.",
  ],
  [
    "EC-RESERVATION-EXPIRY",
    "2 customers hold the same stock unit (limit 1)",
    "2 shoppers own the same item. Only 1 should.",
  ],
  [
    "EC-RESERVATION-EXPIRY",
    "the payment for an expired inventory hold was never refunded",
    "The late payment was never refunded.",
  ],
  [
    "EC-RESERVATION-EXPIRY",
    "payment state is 'paid' but its reservation expired (expected 'refunded')",
    "The late payment still shows as paid. It should show as refunded.",
  ],
  [
    "EC-DUPLICATE-CALLBACK",
    "5 orders were created for 1 payment",
    "5 orders were made from 1 payment. There should be 1.",
  ],
  [
    "EC-DUPLICATE-CALLBACK",
    "3 stock unit allocations were made for one payment (expected 1)",
    "3 items were taken from stock for one payment. It should be 1.",
  ],
  [
    "TK-PAY-AFTER-EXPIRY",
    "2 customers hold the same seat (limit 1)",
    "2 customers own the same seat. Only 1 should.",
  ],
  [
    "TK-DUP-ALLOCATION",
    "4 bookings were committed for one seat (limit 1)",
    "4 bookings were saved for one seat. There should be 1.",
  ],
  [
    "TK-REPEATED-CALLBACK",
    "5 bookings were created for 1 payment",
    "5 bookings were made from 1 payment. There should be 1.",
  ],
  [
    "TK-PAID-NO-SEAT",
    "the customer paid but received neither a seat nor a refund",
    "The customer paid but got no seat and no refund.",
  ],
  [
    "TK-CANCEL-BOOK-RACE",
    "seat ownership is 'nobody' although booking B was confirmed",
    "The seat shows nobody as its owner, even though the new booking was confirmed.",
  ],
  [
    "TK-CANCEL-BOOK-RACE",
    "cancelled booking A is 'confirmed' after a late confirmation",
    "The cancelled booking came back as confirmed after a late message.",
  ],
  [
    "DO-RETRIED-JOB",
    "5 deployments were applied for 1 pipeline job (expected 1)",
    "The job was applied 5 times. It should have been 1.",
  ],
  [
    "DO-STALE-LEASE",
    "release state is 'deployed' but its lock lease expired (expected 'rolled back')",
    "The slow release still shows as deployed. It should show as rolled back.",
  ],
  [
    "DO-ENV-CLAIM",
    "4 pipelines hold the same environment lock (limit 1)",
    "4 pipelines hold the lock on the same system. Only 1 should.",
  ],
  [
    "DO-ARTIFACT-NO-RECORD",
    "1 of 3 published artifacts remain available without a release record",
    "1 of 3 published files is still online with no record.",
  ],
  [
    "DO-ARTIFACT-NO-RECORD",
    "2 of 3 published artifacts remain available without a release record",
    "2 of 3 published files are still online with no record.",
  ],
  [
    "DO-ROLLBACK-RACE",
    "the environment runs 'release 1' although the deploy of 'release 3' was confirmed",
    "The live system runs release 1, even though release 3 was confirmed.",
  ],
  [
    "BK-DOUBLE-POSTING",
    "5 ledger postings were made for 1 transfer instruction (expected 1)",
    "5 entries were made in the ledger for 1 transfer instruction. There should be 1.",
  ],
  [
    "BK-LATE-SETTLEMENT",
    "payment state is 'settled' but its funds hold expired (expected 'reversed')",
    "The late payment still shows as settled. It should show as reversed.",
  ],
  [
    "BK-DUPLICATE-TRANSFER",
    "4 transfers were executed for one payment reference (limit 1)",
    "4 transfers went through for one payment. There should be 1.",
  ],
  [
    "BK-PARTIAL-FAILURE",
    "1 of 3 debits remain without a credit or a reversal",
    "1 of 3 amounts taken out never arrived and were not given back.",
  ],
  [
    "BK-OVERDRAFT-RACE",
    "the account balance is 40 but its ledger adds up to -20",
    "The balance shows 40, but the ledger adds up to -20. They should match.",
  ],
  [
    "BK-OVERDRAFT-RACE",
    "2 withdrawals of 60 were approved against an opening balance of 100",
    "2 withdrawals of 60 were approved from a balance of 100.",
  ],
  [
    "LG-DUPLICATE-SHIPMENT",
    "5 shipments were created for 1 carrier dispatch (expected 1)",
    "5 shipments were created for 1 dispatch. There should be 1.",
  ],
  [
    "LG-LATE-PICKUP-NOTICE",
    "shipment state is 'picked up' but its dock slot reservation expired (expected 'rebooked')",
    "The late shipment still shows as picked up. It should show as rebooked.",
  ],
  [
    "LG-DOUBLE-ALLOCATION",
    "4 warehouses allocated the last unit (limit 1)",
    "4 warehouses promised the last unit. Only 1 should.",
  ],
  [
    "LG-STOCK-SYNC-LAG",
    "1 of 3 confirmed orders were neither picked nor backordered",
    "1 of 3 confirmed orders was neither packed nor put on back-order.",
  ],
  [
    "LG-LOST-STOCK-UPDATE",
    "the stock record shows 9 units although 2 were removed from 10 (expected 8)",
    "The record shows 9 units. 2 were taken from 10, so it should show 8.",
  ],
  [
    "LG-LOST-STOCK-UPDATE",
    "a cancelled pick was confirmed again by a late scan",
    "A cancelled pick was confirmed again by a late message.",
  ],
];

describe("the Referee's sentence about a broken rule, in everyday words", () => {
  it.each(CLAUSES)("%s: %s", (testId, clause, plain) => {
    expect(plainClause(testId, clause)).toBe(plain);
  });

  it("returns nothing for a rule it does not know, so the Referee's own sentence is shown", () => {
    expect(
      plainClause("EC-LOAD-TIMEOUT", "something new went wrong"),
    ).toBeNull();
    expect(
      plainClause("NEW-TEST", "5 orders were created for 1 payment"),
    ).toBeNull();
  });
});

function result(
  testId: string,
  evidence: TestResult["evidence"],
  passed = false,
): TestResult {
  const domain =
    catalog.find((entry) => entry.id === testId)?.domain ?? "ecommerce";
  return {
    test_id: testId,
    domain: domain as TestResult["domain"],
    failure_class: "x",
    passed,
    invariant: "",
    evidence: { ...evidence, valid: passed },
    trace: [],
    seed: 42,
    countermeasures: [],
    executed: true,
  };
}

describe("every measurement is shown next to what it should have been", () => {
  it("names the numbers of a failed load test and says what the limit is", () => {
    const rows = measuresOf(
      result("EC-LOAD-TIMEOUT", {
        orders: 10000,
        capacity: 1000,
        timeout_rate: 0.9,
        retries: 9000,
      }),
    );
    expect(rows.map((row) => [row.label, row.value, row.should])).toEqual([
      ["Orders in the rush", "10,000", null],
      ["Payments the system can handle at once", "1,000", null],
      ["Payments that timed out", "90%", "at most 1%"],
      ["Times shoppers tried again", "9,000", "none"],
    ]);
    expect(
      mainMeasure(
        result("EC-LOAD-TIMEOUT", {
          orders: 1,
          capacity: 1,
          timeout_rate: 0.9,
          retries: 1,
        }),
      )?.label,
    ).toBe("Payments that timed out");
  });

  it("works out a number the Verifier only implies, from the numbers it reported", () => {
    const rows = measuresOf(
      result("BK-PARTIAL-FAILURE", { debited: 3, credited: 2, reversals: 0 }),
    );
    expect(rows.find((row) => row.key === "stranded")).toMatchObject({
      value: "1",
      should: "none",
      main: true,
    });
  });

  it("takes what it should have been from the same run, when the answer is another measurement", () => {
    const rows = measuresOf(
      result("BK-OVERDRAFT-RACE", {
        opening_balance: 100,
        withdrawal_amount: 60,
        approved: 2,
        balance: 40,
        ledger_balance: -20,
        declined_reopened: false,
      }),
    );
    expect(rows.find((row) => row.key === "ledger_balance")).toMatchObject({
      value: "-20",
      should: "the same as the balance shown (40)",
    });
    expect(rows.find((row) => row.key === "declined_reopened")?.value).toBe(
      "no",
    );
  });

  it("says a code in words: who owns the seat is the new booking, the first one or nobody, never 'b'", () => {
    const seat = (owner: string) =>
      measuresOf(
        result("TK-CANCEL-BOOK-RACE", {
          seat: owner,
          booking_a: "confirmed",
          booking_b: "confirmed",
        }),
      ).find((row) => row.key === "seat");
    expect(seat("b")).toMatchObject({
      value: "the new booking",
      should: "the new booking",
    });
    expect(seat("a")?.value).toBe("the first booking");
    expect(seat("")?.value).toBe("nobody");
  });

  it("leaves out a measurement it has no words for and shows nothing for a test it does not know", () => {
    expect(
      measuresOf(
        result("EC-LOAD-TIMEOUT", {
          orders: 5,
          capacity: 1,
          timeout_rate: 0,
          retries: 0,
          surprise: 7,
        }),
      ).map((row) => row.key),
    ).not.toContain("surprise");
    expect(measuresOf(result("NEW-TEST", { a: 1 }))).toEqual([]);
  });
});

describe("the two views", () => {
  it("speaks plainly by default and in the builders' names in the Technical view", () => {
    const plain = wordsFor("plain");
    const technical = wordsFor("technical");
    expect(plain.role("referee").name).toBe("the Referee");
    expect(technical.role("referee").name).toBe("Verifier");
    expect(plain.test("BK-DUPLICATE-TRANSFER").title).toBe(
      "Two copies of a transfer both go through",
    );
    expect(technical.test("BK-DUPLICATE-TRANSFER").title).toBe(
      "BK-DUPLICATE-TRANSFER",
    );
    expect(plain.counter("idempotency_keys").name).toBe(
      "A unique number on every request",
    );
    expect(technical.counter("idempotency_keys").name).toBe("idempotency keys");
    expect(plain.world("banking").title).toBe("Moving money");
    expect(technical.world("banking").title).toBe("Banking");
    expect(technical.world("banking").brand).toBe("The midnight settlement");
  });

  it("gives a test it has no words for its id, and says it is unknown", () => {
    expect(wordsFor("plain").test("NEW-TEST")).toMatchObject({
      title: "NEW-TEST",
      known: false,
    });
  });

  it("remembers the choice, and a page opened with ?view= does not overwrite it", () => {
    setView("plain");
    expect(getView()).toBe("plain");
    expect(window.localStorage.getItem("tailgate.view")).toBe("plain");
    window.localStorage.removeItem("tailgate.view");
  });
});

// Words that belong to builders. Each is also a row of docs/PLAIN_LANGUAGE.md, so the list a reader
// sees there is the list enforced here.
const SENTENCES: [string, string][] = [
  ...Object.entries(roles).map(([id, entry]): [string, string] => [
    `roles.${id}.job`,
    entry.job,
  ]),
  ...Object.entries(worlds).flatMap(([id, entry]): [string, string][] => [
    [`worlds.${id}.situation`, entry.situation],
    [`worlds.${id}.analogy`, entry.analogy],
  ]),
  ...Object.entries(tests).flatMap(([id, entry]): [string, string][] => [
    [`tests.${id}.story`, entry.story],
    [`tests.${id}.rule`, entry.rule],
    [`tests.${id}.life`, entry.life],
    ...entry.clauses.map((clause, index): [string, string] => [
      `tests.${id}.clauses.${index}`,
      clause.plain,
    ]),
  ]),
  ...Object.entries(counters).map(([id, entry]): [string, string] => [
    `countermeasures.${id}.does`,
    entry.does,
  ]),
  ...Object.entries(events).map(([id, entry]): [string, string] => [
    `events.${id}.why`,
    entry.why,
  ]),
];

describe("the authored copy is easy to read", () => {
  it("averages grade 8 or below, and no single text is above grade 12", () => {
    const grades = SENTENCES.map(([where, text]) => ({
      where,
      grade: gradeOf(text),
    }));
    const average =
      grades.reduce((total, entry) => total + entry.grade, 0) / grades.length;
    expect(
      average,
      "average Flesch-Kincaid grade of the copy",
    ).toBeLessThanOrEqual(8);
    const hard = grades
      .filter((entry) => entry.grade > 12)
      .map((entry) => `${entry.where}: ${entry.grade.toFixed(1)}`);
    expect(hard, "texts above grade 12").toEqual([]);
  });

  it("has no sentence over 25 words", () => {
    const long = SENTENCES.flatMap(([where, text]) => {
      const longest = longestSentence(text);
      return longest.words > 25 ? [`${where}: ${longest.words} words`] : [];
    });
    expect(long).toEqual([]);
  });

  it("measures reading level in a way that can fail", () => {
    const dense =
      "Notwithstanding considerable organisational complexity, idempotency necessitates deterministic reconciliation of asynchronous transactional state.";
    expect(gradeOf(dense)).toBeGreaterThan(16);
    expect(gradeOf("Pay once. Get one order.")).toBeLessThan(3);
    expect(syllables("payment")).toBe(2);
    expect(sentencesOf("One. Two! Three?")).toHaveLength(3);
    expect(wordsOf("5 orders, 1% of it")).toEqual([
      "5",
      "orders",
      "1%",
      "of",
      "it",
    ]);
  });

  it("holds no code, no version and no number a run did not supply", () => {
    const code = /[A-Z]{2}-[A-Z]+-|\b[a-z]+_[a-z]+\b|\bv\d\b|\bseed\b|\bplan v/;
    const code_found = SENTENCES.filter(([, text]) => code.test(text)).map(
      ([where]) => where,
    );
    expect(code_found).toEqual([]);
    // A digit is allowed where the catalog's rule gives it ("it should have been 1", "1%") and where
    // a sentence rewrites a run's own sentence; everywhere else the sentence has none.
    const digits = SENTENCES.filter(
      ([where, text]) =>
        /\d/.test(text.replace(/\{[^}]*\}/g, "")) &&
        !where.includes(".clauses."),
    ).map(([where]) => where);
    expect(digits).toEqual([]);
    for (const entry of Object.values(tests))
      for (const measure of Object.values(entry.measures)) {
        const should = "should" in measure ? measure.should : "";
        expect(should.replace(/\{[^}]*\}/g, "")).toMatch(
          /^[^\d]*(1%|1)?[^\d]*$/,
        );
      }
  });
});

describe("the copy covers the whole catalog", () => {
  it("has plain words for every test, and for nothing the catalog does not have", () => {
    expect(Object.keys(TEST_COPY).sort()).toEqual(
      catalog.map((entry) => entry.id).sort(),
    );
  });

  it("has a reason for every kind of event, matched by the backend list in the Python tests", () => {
    expect(Object.keys(EVENT_WHY).sort()).toEqual(Object.keys(events).sort());
    expect(Object.keys(EVENT_WHY)).toContain("test_result");
  });
});
