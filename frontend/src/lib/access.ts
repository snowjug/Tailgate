// The owner's access code (an optional field in Customize). It lives in this browser only, and goes
// with every API request as `X-Tailgate-Access`, which is how the server lifts the per-client limits.
const KEY = "tailgate.access";

export function accessCode(): string {
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveAccessCode(code: string): void {
  try {
    if (code.trim()) window.localStorage.setItem(KEY, code.trim());
    else window.localStorage.removeItem(KEY);
  } catch {
    // Storage can be blocked; the code then lasts for this page only, which is no code at all.
  }
}

export function accessHeaders(): Record<string, string> {
  const code = accessCode();
  return code ? { "X-Tailgate-Access": code } : {};
}
