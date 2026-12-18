import type { Page } from "@playwright/test";

// What the specs share: how to reach a place and how to play the recorded story through the Home.

export const offline = (page: Page) =>
  page.route("**/api/**", (route) => route.abort());

// A place in the dock: its long name is the button's accessible name.
export const place = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

// The Home's launch bar: choose the recording and launch it. Without a backend this is the
// default, so checking it again changes nothing.
export async function playRecorded(page: Page) {
  await page.getByRole("radio", { name: "Recording", exact: true }).check();
  await page.getByRole("radio", { name: "Scripted", exact: true }).check();
  await page.getByRole("button", { name: /^Launch/ }).click();
}

// The same through the recorded real-model run, when the build ships one.
export async function playRealRecording(page: Page) {
  await page.getByRole("radio", { name: "Recording", exact: true }).check();
  await page.getByRole("radio", { name: /Real model/ }).check();
  await page.getByRole("button", { name: /^Launch/ }).click();
}

// The status the Arena announces, read from the live region next to the scene.
export const HERO_STATUS = "[data-testid=arena-hero] [role=status]";
export const status = (page: Page) => page.locator(HERO_STATUS);
