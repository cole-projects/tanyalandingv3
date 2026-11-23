import { SMS_LINK } from "../content/site.js";

/** Fires the Meta Pixel event in the browser and mirrors it server-side (api/track.js) with the same id. */
const IS_LIVE_SITE = /(^|\.)tanya-talk\.com$/.test(globalThis.location?.hostname ?? "");

export function track(eventName) {
  if (!IS_LIVE_SITE) return; // local previews and Vercel test links stay out of Meta
  const eventId =
    globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  window.fbq?.("trackCustom", eventName, {}, { eventID: eventId });
  fetch("/api/track", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ event_id: eventId, event_name: eventName }),
    keepalive: true,
  }).catch(() => {});
}

/* ---- Ad visitors: tie their text to the ad click ------------------------------------------------
 * Visitors who arrive from a Facebook/Instagram click carry a click id (fbclid in the URL, kept by the
 * Pixel as the _fbc cookie). For them only, the prefilled text gets a short ref code, and the code +
 * click id go to the TanyaTalk bot (via api/click.js). When that text arrives, the bot reports one
 * "Lead" to Meta. Everyone else gets the plain "hey tanya", and nothing is sent.
 */
const FBCLID_KEY = "tt_fbclid";
const CLICK_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // no 0/O/1/I: easy to read, matches the bot

function readCookie(name) {
  try {
    const hit = document.cookie.split("; ").find((c) => c.startsWith(`${name}=`));
    return hit ? decodeURIComponent(hit.slice(name.length + 1)) : "";
  } catch {
    return "";
  }
}

/** Remember an fbclid from the landing URL, so it survives in-site navigation. */
function rememberFbclid() {
  try {
    const id = new URLSearchParams(globalThis.location?.search ?? "").get("fbclid");
    if (id) localStorage.setItem(FBCLID_KEY, JSON.stringify({ id, ts: Date.now() }));
  } catch {
    /* storage blocked: the _fbc cookie still covers most visitors */
  }
}
rememberFbclid();

/** Meta's click id for this visitor ("fb.1.<ms>.<fbclid>"), or "" if they did not come from a Meta click. */
export function metaClickId() {
  const cookie = readCookie("_fbc");
  if (cookie.startsWith("fb.")) return cookie;
  try {
    const saved = JSON.parse(localStorage.getItem(FBCLID_KEY) || "null");
    if (saved?.id && Date.now() - saved.ts < CLICK_MAX_AGE_MS) return `fb.1.${saved.ts}.${saved.id}`;
  } catch {
    /* ignore */
  }
  return "";
}

export function makeRefCode() {
  const bytes = new Uint8Array(5);
  globalThis.crypto?.getRandomValues?.(bytes) ?? bytes.forEach((_, i) => (bytes[i] = Math.random() * 256));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

export function smsLinkWithRef(code) {
  return code ? SMS_LINK.replace(/body=([^&]*)/, (_, body) => `body=${body}%20(ref%20${code})`) : SMS_LINK;
}

/** Primary action everywhere on the page: record the click, then open iMessage. */
export function startIMessage() {
  track("StartIMessage");
  const fbc = IS_LIVE_SITE ? metaClickId() : "";
  const code = fbc ? makeRefCode() : "";
  if (code) {
    fetch("/api/click", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, fbc, fbp: readCookie("_fbp"), url: globalThis.location?.href ?? "" }),
      keepalive: true,
    }).catch(() => {});
  }
  window.location.href = smsLinkWithRef(code);
}
