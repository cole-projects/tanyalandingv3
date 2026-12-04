/**
 * An ad visitor tapped "Text TanyaTalk": pass a random tap id + their Meta click id to the TanyaTalk
 * bot, which attaches the click to the Lead when that visitor's text is the only one it could be. Adds the visitor's IP and browser
 * (Meta uses them to match the click). The shared secret stays on the server.
 */
const CODE_RE = /^[2-9A-HJ-NP-Z]{5}$/;

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).end();
    return;
  }
  const botUrl = process.env.TANYA_BOT_URL;
  const secret = process.env.AD_CLICK_SECRET;
  const { code, fbc, fbp, url } = req.body || {};
  if (!botUrl || !secret) {
    res.status(204).end(); // not configured yet: do nothing
    return;
  }
  if (!CODE_RE.test(String(code || "")) || !String(fbc || "").startsWith("fb.")) {
    res.status(400).json({ error: "bad request" });
    return;
  }

  try {
    const r = await fetch(`${botUrl.replace(/\/$/, "")}/meta/ad-click`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Click-Secret": secret },
      body: JSON.stringify({
        code,
        fbc,
        fbp: fbp || null,
        url: url || req.headers["referer"] || "https://tanya-talk.com/",
        ip: (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || null,
        user_agent: req.headers["user-agent"] || null,
      }),
    });
    res.status(r.ok ? 204 : 502).end();
  } catch {
    res.status(502).end();
  }
}
