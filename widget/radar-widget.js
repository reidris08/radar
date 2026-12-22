// Радар — віджет для Scriptable (iPhone).
// Показує статус тривоги і останні офіційні повідомлення для міста. Без звуків і сповіщень.
//
// 1) Впишіть адресу свого посередника (Cloudflare Worker) у WORKER нижче.
// 2) Місто за замовчуванням — HOME_CITY. Щоб віджет показував інше місто, у налаштуваннях
//    віджета (затиснути → «Редагувати віджет») впишіть назву міста в поле Parameter,
//    напр. «Київ» або «Львів». Так можна мати кілька віджетів для різних міст.
//    Для міста не зі списку нижче впишіть «Місто, Область», напр. «Світловодськ, Кіровоградська».

const WORKER = "https://radar.st08shev.workers.dev";
const SITE = "https://reidris08.github.io/radar/";
const HOME_CITY = "Кременчук";

const OBL = {"Вінницька":["Вінниц",""],"Волинська":["Волин","volynskaODA"],"Дніпропетровська":["Дніпропетров","dnipropetrovskaODA"],"Донецька":["Донеч","donetskaODA"],"Житомирська":["Житомир","zhytomyrskaODA"],"Закарпатська":["Закарпат","zakarpatskaODA"],"Запорізька":["Запоріж","zoda_gov_ua"],"Івано-Франківська":["Франків",""],"Київська":["Київщин","kyivoda"],"м. Київ":["Київ","KyivCityOfficial"],"Кіровоградська":["Кіровоград","kirovogradskaODA"],"Луганська":["Луган","luhanskaVTSA"],"Львівська":["Львів","kozytskyy_maksym_official"],"Миколаївська":["Миколаїв",""],"Одеська":["Одес","odeskaODA"],"Полтавська":["Полтав","poltavskaOVA"],"Рівненська":["Рівнен",""],"Сумська":["Сум","Sumy_news_ODA"],"Тернопільська":["Тернопіл","ternopilskaODA"],"Харківська":["Харків","synegubov"],"Херсонська":["Херсон","khersonskaODA"],"Хмельницька":["Хмельниц","khmelnytskaODA"],"Черкаська":["Черкас","cherkaskaODA"],"Чернівецька":["Чернівец","chernivetskaODA"],"Чернігівська":["Чернігів","chernigivskaODA"]};
const CITIES = {"Київ":["м. Київ","Києв, Київ"],"Біла Церква":["Київська","Церкв"],"Бровари":["Київська",""],"Бориспіль":["Київська",""],"Ірпінь":["Київська","Ірпен"],"Полтава":["Полтавська",""],"Кременчук":["Полтавська",""],"Горішні Плавні":["Полтавська","Плавн"],"Миргород":["Полтавська",""],"Лубни":["Полтавська",""],"Харків":["Харківська",""],"Лозова":["Харківська",""],"Ізюм":["Харківська",""],"Куп'янськ":["Харківська",""],"Дніпро":["Дніпропетровська",""],"Кривий Ріг":["Дніпропетровська","Крив"],"Кам'янське":["Дніпропетровська","Кам'янськ"],"Павлоград":["Дніпропетровська",""],"Нікополь":["Дніпропетровська",""],"Запоріжжя":["Запорізька",""],"Одеса":["Одеська",""],"Ізмаїл":["Одеська",""],"Миколаїв":["Миколаївська",""],"Херсон":["Херсонська",""],"Львів":["Львівська",""],"Тернопіль":["Тернопільська",""],"Івано-Франківськ":["Івано-Франківська",""],"Ужгород":["Закарпатська",""],"Мукачево":["Закарпатська",""],"Чернівці":["Чернівецька",""],"Луцьк":["Волинська",""],"Рівне":["Рівненська",""],"Хмельницький":["Хмельницька",""],"Кам'янець-Подільський":["Хмельницька","Кам'янц, Кам'янець"],"Вінниця":["Вінницька",""],"Житомир":["Житомирська",""],"Бердичів":["Житомирська",""],"Черкаси":["Черкаська",""],"Умань":["Черкаська",""],"Кропивницький":["Кіровоградська",""],"Олександрія":["Кіровоградська",""],"Суми":["Сумська",""],"Конотоп":["Сумська",""],"Чернігів":["Чернігівська",""],"Ніжин":["Чернігівська",""],"Краматорськ":["Донецька",""],"Слов'янськ":["Донецька",""]};

const PARAM = ((typeof args !== "undefined" && args.widgetParameter) || "").trim();
const [pCity, pObl] = (PARAM || HOME_CITY).split(",").map(x => x.trim());
const CITY = pCity;
const OBLAST = pObl || (CITIES[CITY] ? CITIES[CITY][0] : "Полтавська");
const OBLAST_STEM = (OBL[OBLAST] || ["", ""])[0];
const OVA = (OBL[OBLAST] || ["", ""])[1];
const EXTRA = (CITIES[CITY] && CITIES[CITY][1] ? CITIES[CITY][1].split(",").map(x => x.trim()) : []);

const C = { bg: new Color("#0b1416"), text: new Color("#e6f2ee"), muted: new Color("#8fb0a7"), dim: new Color("#5d7d75"),
  calm: new Color("#46d39a"), partial: new Color("#f2b94b"), alert: new Color("#ff5f57") };
const TH = { drone: "БпЛА", missile: "Ракети", ballistic: "Балістика", kab: "КАБи", aviation: "Авіація" };

function threats(t) {
  const r = [];
  if (/балісти/i.test(t)) r.push("ballistic");
  else if (/ракет|бандерол|крилат|калібр|іскандер|кинджал|циркон|шв[иі]дкісн/i.test(t)) r.push("missile");
  if (/бпла|шахед|дрон|безпілот|гербер/i.test(t)) r.push("drone");
  if (/(^|[^а-яіїєґ])каб/i.test(t)) r.push("kab");
  return r;
}
const SECURITY = /тривог|укритт|вибух|влучанн|падінн|уламк|відбій|ппо|сирен|атак[а-яіїєґ]* (бпла|дрон|ракет|ворож|рф|росі|шахед)|загроз[а-яіїєґ]* (удар|ракет|балісти|бпла|застосуван)/i;

function cityStem() {
  const w = CITY;
  if (w.length <= 4) return w;
  const s = w.replace(/(ська|цька|зька|ий|а|я|е|о|и|і|ь)$/i, "");
  return s === w && w.length >= 6 ? w.slice(0, -1) : s;
}

async function load() {
  const url = WORKER.replace(/\/+$/, "") + "/?ch=" + encodeURIComponent(["kpszsu", OVA].filter(Boolean).join(","));
  const req = new Request(url); req.timeoutInterval = 15;
  return await req.loadJSON();
}

function status(data) {
  const areas = ((data.alerts || {}).areas || []).filter(a => (a.oblast || a.title || "").startsWith(OBLAST) && (!a.alertType || a.alertType === "air_raid"));
  const stem = cityStem().toLowerCase();
  const hit = areas.find(a => a.type === "oblast") || areas.find(a => (a.title || "").toLowerCase().includes(stem));
  if (hit) return { level: "alert", text: "Тривога", since: hit.since };
  if (areas.length) return { level: "partial", text: "Тривога в частині області" };
  return { level: "calm", text: "Тривоги немає" };
}

function relevantPosts(data) {
  const kw = [cityStem(), OBLAST_STEM, ...EXTRA].filter(x => x && x.length >= 3).map(s => s.toLowerCase());
  const out = [];
  for (const ch of data.channels || []) for (const p of ch.posts || []) {
    const low = (p.text || "").toLowerCase();
    const ok = ch.name === "kpszsu" ? kw.some(k => low.includes(k)) : SECURITY.test(low);
    if (ok) out.push({ ...p, ts: Date.parse(p.time) || 0, src: ch.name === "kpszsu" ? "ПС" : "ОВА" });
  }
  return out.sort((a, b) => b.ts - a.ts);
}

function hm(ts) {
  const d = new Date(ts); const f = new DateFormatter(); f.dateFormat = "HH:mm"; return f.string(d);
}

async function build() {
  const w = new ListWidget();
  w.backgroundColor = C.bg; w.url = SITE;
  w.refreshAfterDate = new Date(Date.now() + 5 * 60000);
  const fam = config.widgetFamily || "medium";
  let data;
  try { data = await load(); } catch (e) {
    const t = w.addText("Радар: немає зв'язку з посередником"); t.textColor = C.muted; t.font = Font.mediumSystemFont(13);
    return w;
  }
  const st = status(data);
  const col = C[st.level];

  if (fam === "accessoryRectangular" || fam === "accessoryInline") {
    const t = w.addText((st.level === "alert" ? "● " : "○ ") + st.text + " · " + CITY);
    t.font = Font.semiboldSystemFont(13);
    const p = relevantPosts(data).find(x => Date.now() - x.ts < 60 * 60000);
    if (p && fam === "accessoryRectangular") { const s = w.addText(hm(p.ts) + " " + p.text); s.font = Font.systemFont(11); s.lineLimit = 2; }
    return w;
  }

  const head = w.addStack(); head.centerAlignContent();
  const dot = head.addText("●"); dot.textColor = col; dot.font = Font.boldSystemFont(14);
  head.addSpacer(6);
  const t1 = head.addText(st.text); t1.textColor = C.text; t1.font = Font.boldSystemFont(fam === "small" ? 15 : 17);
  head.addSpacer();
  const city = head.addText(CITY); city.textColor = C.dim; city.font = Font.mediumSystemFont(12);
  if (st.since) { const s = w.addText("з " + hm(Date.parse(st.since))); s.textColor = C.muted; s.font = Font.systemFont(12); }

  const posts = relevantPosts(data);
  const lastHour = posts.filter(p => Date.now() - p.ts < 60 * 60000);
  const counts = {};
  lastHour.filter(p => p.src === "ПС").forEach(p => threats(p.text).forEach(k => counts[k] = (counts[k] || 0) + 1));
  const chips = Object.entries(counts).map(([k, n]) => TH[k] + " " + n).join(" · ");
  w.addSpacer(4);
  const c = w.addText(chips ? "За годину: " + chips : "За годину загроз для вас не повідомляли");
  c.textColor = chips ? C.partial : C.dim; c.font = Font.mediumSystemFont(12); c.lineLimit = 1;

  if (fam !== "small") {
    w.addSpacer(6);
    const n = fam === "large" ? 6 : 2;
    for (const p of posts.slice(0, n)) {
      const row = w.addText(hm(p.ts) + " " + p.src + "  " + p.text.replace(/\s+/g, " "));
      row.textColor = C.text; row.font = Font.systemFont(12); row.lineLimit = fam === "large" ? 3 : 2;
      w.addSpacer(3);
    }
  }
  w.addSpacer();
  const f = w.addText("оновлено " + hm(Date.now())); f.textColor = C.dim; f.font = Font.systemFont(10);
  return w;
}

const widget = await build();
if (config.runsInWidget) Script.setWidget(widget); else await widget.presentMedium();
Script.complete();
