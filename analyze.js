// Розбір текстів офіційних повідомлень: тип загрози, напрямок, чи стосується міста.
// Нічого не вигадує: якщо в тексті немає напрямку, напрямок = null.
(function (root) {
  const DIR_FROM = [
    [/(?:з|зі|із)\s+північного[\s-]*сходу/i, 45],
    [/(?:з|зі|із)\s+північного[\s-]*заходу/i, 315],
    [/(?:з|зі|із)\s+південного[\s-]*сходу/i, 135],
    [/(?:з|зі|із)\s+південного[\s-]*заходу/i, 225],
    [/(?:з|зі|із)\s+півночі/i, 0],
    [/(?:з|зі|із)\s+півдня/i, 180],
    [/(?:з|зі|із)\s+сходу/i, 90],
    [/(?:з|зі|із)\s+заходу/i, 270],
  ];
  const HEADING = [
    [/курс[а-яіїєґ]*\s+північно[\s-]*східн/i, 45],
    [/курс[а-яіїєґ]*\s+північно[\s-]*західн/i, 315],
    [/курс[а-яіїєґ]*\s+південно[\s-]*східн/i, 135],
    [/курс[а-яіїєґ]*\s+південно[\s-]*західн/i, 225],
    [/курс[а-яіїєґ]*\s+північн/i, 0],
    [/курс[а-яіїєґ]*\s+південн/i, 180],
    [/курс[а-яіїєґ]*\s+східн/i, 90],
    [/курс[а-яіїєґ]*\s+західн/i, 270],
  ];

  function direction(text) {
    let from = null, heading = null;
    for (const [re, deg] of DIR_FROM) if (re.test(text)) { from = deg; break; }
    for (const [re, deg] of HEADING) if (re.test(text)) { heading = deg; break; }
    return { from, heading };
  }

  function threats(text) {
    const t = [];
    if (/балісти/i.test(text)) t.push("ballistic");
    if (/ракет|бандерол|крилат|калібр|іскандер|кинджал|циркон|х-\d\d/i.test(text) && !t.includes("ballistic")) t.push("missile");
    if (/шв[иі]дкісн/i.test(text) && !t.length) t.push("missile");
    if (/бпла|шахед|дрон|безпілот|гербер/i.test(text)) t.push("drone");
    if (/(^|[^а-яіїєґ])каб/i.test(text)) t.push("kab");
    if (/авіац|міг-31|ту-\d|тактичн/i.test(text)) t.push("aviation");
    return t;
  }

  const NATIONAL = /по всій території|всій україні|загроза застосування|швидкісн[а-яіїєґ]* ціл|міг-31|пуск[а-яіїєґ]* (крилат|ракет)|кинджал/i;
  const AFTERMATH = /вибух|влучанн|падінн|уламк|руйнуван|наслідк[а-яіїєґ]* (атак|удар|обстріл)|внаслідок (атак|удар|обстріл)/i;
  const SECURITY = /тривог|укритт|вибух|влучанн|падінн|уламк|відбій|ппо|сирен|атак[а-яіїєґ]* (бпла|дрон|ракет|ворож|рф|росі|шахед)|загроз[а-яіїєґ]* (удар|ракет|балісти|бпла|застосуван)/i;
  const CLEAR = /відбій|загроза минула|ціл[а-яіїєґ]* збит|зник[а-яіїєґ]* з радар/i;

  function stem(word) {
    const w = (word || "").trim();
    if (w.length <= 4) return w;
    const s = w.replace(/(ська|цька|зька|ий|а|я|е|о|и|і|ь)$/i, "");
    return s === w && w.length >= 6 ? w.slice(0, -1) : s;
  }

  function keywordsFor(settings) {
    const k = new Set();
    if (settings.city) k.add(stem(settings.city));
    if (settings.oblastStem) k.add(settings.oblastStem);
    (settings.extra || "").split(",").map(s => s.trim()).filter(Boolean).forEach(s => k.add(s));
    return [...k].filter(s => s.length >= 3);
  }

  function mentions(text, keywords) {
    const low = text.toLowerCase();
    return keywords.some(k => low.includes(k.toLowerCase()));
  }

  function enrich(post, kind, keywords) {
    const text = post.text || "";
    const rel = mentions(text, keywords);
    return {
      ...post,
      kind,                                   // airforce | local
      threats: threats(text),
      dir: direction(text),
      relevant: kind === "local" ? SECURITY.test(text) : rel,
      national: kind === "airforce" && !rel && NATIONAL.test(text),
      aftermath: AFTERMATH.test(text),
      clear: CLEAR.test(text),
      ts: post.time ? Date.parse(post.time) : 0,
    };
  }

  // Статус тривоги для обраного місця
  function alertStatus(alerts, settings) {
    const areas = (alerts && alerts.areas) || [];
    const mine = areas.filter(a => (a.oblast || a.title || "").startsWith(settings.oblastMatch));
    const air = mine.filter(a => !a.alertType || a.alertType === "air_raid");
    const cityStem = stem(settings.city || "");
    const wholeOblast = air.find(a => a.type === "oblast");
    const cityHit = air.find(a => a.type !== "oblast" && cityStem && (a.title || "").toLowerCase().includes(cityStem.toLowerCase()));
    const other = mine.filter(a => a.alertType && a.alertType !== "air_raid");
    if (wholeOblast || cityHit) {
      const a = cityHit || wholeOblast;
      return { level: "alert", scope: cityHit ? "city" : "oblast", since: a.since, other };
    }
    if (air.length) return { level: "partial", scope: "parts", areas: air.map(a => a.title), other };
    return { level: "calm", other };
  }

  const api = { direction, threats, stem, keywordsFor, mentions, enrich, alertStatus };
  if (typeof module !== "undefined") module.exports = api;
  root.Analyze = api;
})(typeof window !== "undefined" ? window : globalThis);
