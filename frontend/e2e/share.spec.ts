import { expect, test } from "@playwright/test";

// What a shared link needs: the picture a chat app shows is a real PNG of the size it wants (and is
// served as one, not as the app's own page, which is what an unknown path gets), the page names its
// title, picture and icons, and no placeholder of the build is left in it.

test.describe("what a shared link needs", () => {
  test("the picture is a real 1200 by 630 PNG", async ({ request }) => {
    const response = await request.get("/og.png");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toBe("image/png");
    const bytes = await response.body();
    expect([...bytes.subarray(0, 8)]).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    expect(bytes.readUInt32BE(16), "its width").toBe(1200);
    expect(bytes.readUInt32BE(20), "its height").toBe(630);
  });

  test("the page names its title, picture and icons, with no placeholder left", async ({
    page,
    request,
  }) => {
    await page.route("**/api/**", (route) => route.abort());
    await page.goto("/");
    const content = (selector: string) =>
      page.locator(selector).first().getAttribute("content");
    expect(await content('meta[property="og:title"]')).toContain("Tailgate");
    expect(await content('meta[property="og:description"]')).toMatch(
      /AI makes a plan/,
    );
    const picture = await content('meta[property="og:image"]');
    expect(picture, "an address a chat app can fetch").toMatch(
      /^https?:\/\/[^/]+\/(.+\/)?og\.png$/,
    );
    expect(await content('meta[name="twitter:card"]')).toBe(
      "summary_large_image",
    );
    expect(await page.content()).not.toContain("%SITE%");
    for (const selector of [
      'link[rel="icon"][type="image/svg+xml"]',
      'link[rel="apple-touch-icon"]',
      'link[rel="manifest"]',
    ]) {
      const href = await page.locator(selector).first().getAttribute("href");
      expect(href, selector).toBeTruthy();
      const answer = await request.get(href as string);
      expect(answer.status(), `${selector} -> ${href}`).toBe(200);
    }
    const manifestHref = await page
      .locator('link[rel="manifest"]')
      .getAttribute("href");
    const manifest = await (await request.get(manifestHref ?? "")).json();
    expect(manifest.name).toBe("Tailgate");
    for (const icon of manifest.icons as { src: string }[]) {
      const answer = await request.get(`/${icon.src}`);
      expect(answer.status(), icon.src).toBe(200);
    }
  });

  test("crawlers are let in, and kept out of the API", async ({ request }) => {
    const robots = await request.get("/robots.txt");
    expect(robots.status()).toBe(200);
    const text = await robots.text();
    expect(text).toMatch(/User-agent: \*/);
    expect(text).toMatch(/^Allow: \/$/m);
    expect(text).toMatch(/^Disallow: \/api\/$/m);
  });
});
