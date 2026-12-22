// «Радар» — посередник для сайту (Cloudflare Worker).
// Читає ПУБЛІЧНІ сторінки офіційних Telegram-каналів (t.me/s/...) і статус тривог,
// і віддає їх сайту одним JSON. Нічого не зберігає і нічого не розсилає.
//
// Необов'язково: у Settings → Variables додайте секрет ALERTS_TOKEN
// (безкоштовний токен з https://devs.alerts.in.ua/). Тоді статус буде
// точнішим: до громади/міста, з часом початку. Без токена — по областях.

const CACHE_SECONDS = 20;
const MAX_CHANNELS = 6;
const CHANNEL_RE = /^[A-Za-z0-9_]{4,40}$/;

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") return new Response(null, { headers: cors() });
    const url = new URL(request.url);
    const channels = (url.searchParams.get("ch") || "kpszsu")
      .split(",").map(s => s.trim()).filter(s => CHANNEL_RE.test(s)).slice(0, MAX_CHANNELS);

    const cacheKey = new Request(url.origin + "/?ch=" + channels.join(","), { method: "GET" });
    const cache = caches.default;
    let hit = await cache.match(cacheKey);
    if (hit) return withCors(hit);

    const [alerts, ...chData] = await Promise.all([
      getAlerts(env).catch(e => ({ source: "error", error: String(e), areas: [] })),
      ...channels.map(c => getChannel(c).catch(e => ({ name: c, error: String(e), posts: [] }))),
    ]);

    const body = JSON.stringify({ fetchedAt: new Date().toISOString(), alerts, channels: chData });
    const res = new Response(body, {
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": `public, max-age=${CACHE_SECONDS}` },
    });
    ctx.waitUntil(cache.put(cacheKey, res.clone()));
    return withCors(res);
  },
};

function cors() {
  return { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, OPTIONS" };
}
function withCors(res) {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(cors())) r.headers.set(k, v);
  return r;
}

// ---------- Тривоги ----------
async function getAlerts(env) {
  if (env && env.ALERTS_TOKEN) {
    const r = await fetch("https://api.alerts.in.ua/v1/alerts/active.json", {
      headers: { Authorization: "Bearer " + env.ALERTS_TOKEN },
    });
    if (!r.ok) throw new Error("alerts.in.ua " + r.status);
    const j = await r.json();
    return {
      source: "alerts.in.ua",
      areas: (j.alerts || []).map(a => ({
        title: a.location_title,
        type: a.location_type,          // oblast | raion | hromada | city
        oblast: a.location_oblast,
        alertType: a.alert_type,        // air_raid | artillery_shelling | ...
        since: a.started_at,
      })),
    };
  }
  const r = await fetch("https://ubilling.net.ua/aerialalerts/", { headers: { "user-agent": "radar-worker" } });
  if (!r.ok) throw new Error("ubilling " + r.status);
  const j = await r.json();
  const areas = [];
  for (const [name, s] of Object.entries(j.states || {})) {
    if (s && s.alertnow) areas.push({ title: name, type: "oblast", oblast: name, alertType: "air_raid", since: null });
  }
  return { source: "ubilling (по областях)", areas };
}

// ---------- Telegram (публічна сторінка каналу) ----------
async function getChannel(name) {
  const r = await fetch("https://t.me/s/" + name, {
    headers: { "user-agent": "Mozilla/5.0 (compatible; radar-worker)", "accept-language": "uk" },
  });
  if (!r.ok) throw new Error("t.me " + r.status);
  return parseChannel(name, await r.text());
}

function parseChannel(name, html) {
  const titleM = html.match(/class="tgme_channel_info_header_title"[^>]*>([\s\S]*?)<\/div>/);
  const title = titleM ? clean(titleM[1]) : name;
  const posts = [];
  const parts = html.split('<div class="tgme_widget_message_wrap').slice(1);
  for (const p of parts) {
    const idM = p.match(/data-post="([^"]+)"/);
    if (!idM) continue;
    const textM = p.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/);
    const times = [...p.matchAll(/<time[^>]*datetime="([^"]+)"/g)];
    const text = textM ? clean(textM[1]) : "";
    if (!text) continue;
    posts.push({
      id: idM[1],
      url: "https://t.me/" + idM[1],
      time: times.length ? times[times.length - 1][1] : null,
      text,
    });
  }
  return { name, title, posts: posts.slice(-20) };
}

function clean(s) {
  return s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<i class="emoji"[^>]*><b>([\s\S]*?)<\/b><\/i>/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n").trim();
}
