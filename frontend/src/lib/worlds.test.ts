import { describe, expect, it } from "vitest";
import { worldIcons } from "../components/hero/glyphs";
import catalog from "../data/catalog.json";
import { compareDomains, domainGlyph } from "./glyphs";
import { domainLabel, operationName } from "./labels";
import { DEFAULT_OBJECTIVES, SCENARIOS, decisionFor } from "./scenarios";
import type { Domain } from "../types";

const HOME_ORDER: Domain[] = [
  "ecommerce",
  "ticketing",
  "devops",
  "banking",
  "logistics",
];

describe("the five worlds", () => {
  it("are every domain of the catalog, five tests each but the first, in the order of the Home", () => {
    const domains = [...new Set(catalog.map((test) => test.domain))];
    expect(domains).toEqual(HOME_ORDER);
    expect(
      Object.fromEntries(
        domains.map((domain) => [
          domain,
          catalog.filter((test) => test.domain === domain).length,
        ]),
      ),
    ).toEqual({
      ecommerce: 3,
      ticketing: 5,
      devops: 5,
      banking: 5,
      logistics: 5,
    });
    expect([...HOME_ORDER].reverse().sort(compareDomains)).toEqual(HOME_ORDER);
  });

  it("each has a name, an operation, a sample decision, objectives and its own icons", () => {
    const fallback = domainGlyph("unknown").icon;
    const sample = worldIcons("ecommerce");
    for (const domain of HOME_ORDER) {
      expect(domainLabel(domain).length).toBeGreaterThan(2);
      expect(operationName(domain)).toMatch(/^The |^Operation /);
      expect(SCENARIOS[domain].length).toBeGreaterThan(40);
      expect(DEFAULT_OBJECTIVES[domain].length).toBeGreaterThan(20);
      expect(decisionFor(domain).domain).toBe(domain);
      expect(domainGlyph(domain).icon).not.toBe(fallback);
      if (domain !== "ecommerce") expect(worldIcons(domain)).not.toBe(sample);
    }
    expect(new Set(HOME_ORDER.map((domain) => SCENARIOS[domain])).size).toBe(5);
    expect(
      new Set(HOME_ORDER.map((domain) => domainGlyph(domain).icon)).size,
    ).toBe(5);
  });

  it("name the two newest worlds as the Home does", () => {
    expect(domainLabel("banking")).toBe("Banking");
    expect(operationName("banking")).toBe("The midnight settlement");
    expect(domainLabel("logistics")).toBe("Logistics");
    expect(operationName("logistics")).toBe("The last pallet");
  });
});
