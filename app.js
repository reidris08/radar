(function () {
  "use strict";
  const A = window.Analyze;

  const P = window.Places, OBLASTS = P.OBLASTS;
  const AIRFORCE = "kpszsu";
  const WINDOW_MIN = 60;          // що показувати на радарі
  const REFRESH_MS = 30000;
  const SKEY = "radar.settings.v1", DKEY = "radar.last.v1";
  const THREAT_UA = { drone: "БпЛА", missile: "Ракети", ballistic: "Балістика", kab: "КАБи", aviation: "Авіація" };
  const THREAT_COLOR = { drone: "#f2b94b", missile: "#ff5f57", ballistic: "#ff3b6b", kab: "#c99cff", aviation: "#7cc4ff" };
  const THREAT_LETTER = { drone: "Д", missile: "Р", ballistic: "Б", kab: "К", aviation: "А" };

  const $ = id => document.getElementById(id);
  const tFmt = new Intl.DateTimeFormat("uk-UA", { timeZone: "Europe/Kyiv", hour: "2-digit", minute: "2-digit" });
  const dFmt = new Intl.DateTimeFormat("uk-UA", { timeZone: "Europe/Kyiv", day: "numeric", month: "short" });
  const dayKey = d => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kyiv" }).format(d);

  // ---------- Налаштування ----------
  function loadSettings() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(SKEY) || "{}"); } catch (_) {}
    s = Object.assign({ oblast: "Полтавська", city: "Кременчук", extra: "", ova: null, channels: "", worker: "", places: null }, s);
    if (!Array.isArray(s.places)) s.places = [{ oblast: s.oblast, city: s.city, extra: s.extra || "", ova: s.ova }];
    return s;
  }
  function saveSettings(s) { try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch (_) {} }
  let settings = loadSettings();

  function oblastInfo(name) { return OBLASTS.find(o => o[0] === name) || OBLASTS.find(o => o[0] === "Полтавська"); }
  function derived() {
    const o = oblastInfo(settings.oblast);
    return {
      oblastMatch: o[0], oblastStem: o[1], city: settings.city,
      extra: [settings.extra, (P.findCity(settings.city) || [])[4]].filter(Boolean).join(","),
      ova: settings.ova === null ? o[2] : settings.ova,
    };
  }
  function channelList() {
    const d = derived();
    const extra = (settings.channels || "").split(",").map(s => s.trim().replace(/^@|^https?:\/\/t\.me\/(s\/)?/g, "")).filter(Boolean).slice(0, 4);
    return [AIRFORCE, d.ova, ...extra].filter((v, i, a) => v && a.indexOf(v) === i);
  }

  // ---------- Дані ----------
  let data = null, demo = false, lastError = "", tab = "mine";
  try { data = JSON.parse(localStorage.getItem(DKEY) || "null"); } catch (_) {}

  async function refresh() {
    if (demo) { data = demoData(); render(); return; }
    if (!settings.worker) { render(); return; }
    const url = settings.worker.replace(/\/+$/, "") + "/?ch=" + encodeURIComponent(channelList().join(","));
    try {
      const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 12000);
      const r = await fetch(url, { signal: ctl.signal, cache: "no-store" });
      clearTimeout(to);
      if (!r.ok) throw new Error("посередник відповів " + r.status);
      data = await r.json();
      lastError = "";
      try { localStorage.setItem(DKEY, JSON.stringify(data)); } catch (_) {}
    } catch (e) {
      lastError = e.name === "AbortError" ? "посередник не відповів вчасно" : (e.message || String(e));
    }
    render();
  }

  function posts() {
    if (!data) return [];
    const kw = A.keywordsFor(derived());
    const out = [];
    for (const ch of data.channels || []) {
      const kind = ch.name === AIRFORCE ? "airforce" : "local";
      for (const p of ch.posts || []) out.push(Object.assign(A.enrich(p, kind, kw), { source: shortTitle(ch) }));
    }
    return out.sort((a, b) => b.ts - a.ts);
  }
  function shortTitle(ch) {
    if (ch.name === AIRFORCE) return "Повітряні сили";
    const t = (ch.title || ch.name).replace(/[\u{1F1E6}-\u{1F1FF}]/gu, "").trim();
    return t.length > 40 ? t.slice(0, 38) + "…" : t;
  }

  // ---------- Відображення ----------
  function render() {
    const d = derived();
    $("placeName").textContent = "· " + (settings.city || d.oblastMatch);
    $("demoFlag").hidden = !demo;
    renderPlaces();
    $("onboard").hidden = demo || !!settings.worker;
    renderStatus(d);
    const all = posts();
    renderChips(all);
    renderFeed(all);
    radar.items = radarItems(all);
    const when = data && data.fetchedAt ? tFmt.format(new Date(data.fetchedAt)) : "—";
    $("updated").innerHTML = (settings.worker || demo) ? "оновлено<br>" + when : "";
  }

  function samePlace(a, b) { return a.city.toLowerCase() === b.city.toLowerCase() && a.oblast === b.oblast; }
  function renderPlaces() {
    const box = $("places"); box.innerHTML = "";
    settings.places.forEach((pl, i) => {
      const b = document.createElement("button");
      b.className = "place" + (samePlace(pl, settings) ? " on" : "");
      b.textContent = pl.city || pl.oblast;
      b.onclick = () => usePlace(pl);
      box.appendChild(b);
    });
    const geo = document.createElement("button"); geo.className = "place ghost"; geo.textContent = "Де я?";
    geo.onclick = locate; box.appendChild(geo);
    const add = document.createElement("button"); add.className = "place ghost"; add.textContent = "+ місто";
    add.onclick = () => openSettings(true); box.appendChild(add);
  }
  function usePlace(pl) {
    Object.assign(settings, { oblast: pl.oblast, city: pl.city, extra: pl.extra || "", ova: pl.ova === undefined ? null : pl.ova });
    saveSettings(settings);
    if (!demo) data = null;
    render(); refresh();
  }
  function rememberPlace(pl) {
    const i = settings.places.findIndex(x => samePlace(x, pl));
    if (i >= 0) settings.places[i] = pl; else settings.places.push(pl);
    if (settings.places.length > 8) settings.places.shift();
  }
  function locate() {
    if (!navigator.geolocation) { lastError = "геолокація недоступна"; render(); return; }
    $("st2").textContent = "Визначаю, де ви…";
    navigator.geolocation.getCurrentPosition(pos => {
      const n = P.nearest(pos.coords.latitude, pos.coords.longitude);
      if (!n.city) return;
      const pl = { oblast: n.city[1], city: n.city[0], extra: "", ova: null };
      rememberPlace(pl); usePlace(pl);
      toast(n.km > 40 ? `Найближче місто зі списку: ${n.city[0]} (~${n.km} км). Можна вписати своє в налаштуваннях.` : `Ви біля міста ${n.city[0]}`);
    }, () => toast("Не вдалося визначити місце: дозвольте геолокацію для цього сайту або оберіть місто вручну."), { timeout: 15000, maximumAge: 600000 });
  }
  function toast(msg) {
    const t = $("toast"); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 6000);
  }

  function renderStatus(d) {
    const box = $("status"), t1 = $("st1"), t2 = $("st2");
    box.className = "card status";
    if (!settings.worker && !demo) { t1.textContent = "Немає даних про тривогу"; t2.textContent = "Додайте адресу посередника в налаштуваннях"; return; }
    if (!data) { t1.textContent = "Завантаження…"; t2.textContent = lastError ? "Помилка: " + lastError : ""; return; }
    const al = data.alerts || {};
    if (al.source === "error") { t1.textContent = "Статус тривоги недоступний"; t2.textContent = "Джерело не відповіло. Дивіться офіційну мапу нижче."; return; }
    const s = A.alertStatus(al, d);
    const place = d.oblastMatch === "м. Київ" ? "Києві" : d.oblastMatch.replace(/а$/, "ій") + " області";
    if (s.level === "alert") {
      box.classList.add("alert");
      t1.textContent = "Повітряна тривога";
      t2.textContent = (s.scope === "city" ? "у місті " + settings.city : "у " + place) + (s.since ? " · з " + tFmt.format(new Date(s.since)) : "") + " · йдіть в укриття";
    } else if (s.level === "partial") {
      box.classList.add("partial");
      t1.textContent = "Тривога в частині області";
      t2.textContent = s.areas.slice(0, 3).join(", ") + (s.areas.length > 3 ? " та ін." : "");
    } else {
      box.classList.add("calm");
      t1.textContent = "Тривоги немає";
      t2.textContent = "у " + place;
    }
    const src = al.source ? "Джерело: " + al.source : "";
    if (lastError) t2.textContent += " · не вдалося оновити: " + lastError;
    else if (src && s.level !== "alert") t2.textContent += " · " + src;
  }

  function recent(p, min) { return p.ts && Date.now() - p.ts < min * 60000; }

  function renderChips(all) {
    const box = $("chips"); box.innerHTML = "";
    const rel = all.filter(p => p.kind === "airforce" && p.relevant && recent(p, WINDOW_MIN));
    const counts = {};
    rel.forEach(p => p.threats.forEach(t => counts[t] = (counts[t] || 0) + 1));
    const add = (html, hot) => { const s = document.createElement("span"); s.className = "chip" + (hot ? " hot" : ""); s.innerHTML = html; box.appendChild(s); };
    Object.entries(counts).forEach(([t, n]) => add(`${THREAT_UA[t]} <b>${n}</b>`, t === "ballistic" || t === "missile"));
    const noDir = rel.filter(p => bearingOf(p) === null).length;
    if (noDir) add(`без напрямку <b>${noDir}</b>`);
    const nat = all.filter(p => p.national && recent(p, 20));
    if (nat.length) add(`загроза по країні: <b>${nat[0].threats.map(t => THREAT_UA[t]).join(", ") || "так"}</b>`, true);
    if (!box.children.length) add(settings.worker || demo ? "За останню годину загроз для вашого району не повідомляли" : "Радар запрацює після підключення посередника");
  }

  function bearingOf(p) {
    if (p.dir.from !== null) return p.dir.from;
    if (p.dir.heading !== null) return (p.dir.heading + 180) % 360;
    return null;
  }
  function radarItems(all) {
    return all.filter(p => p.kind === "airforce" && p.relevant && recent(p, WINDOW_MIN) && bearingOf(p) !== null)
      .map(p => ({ bearing: bearingOf(p), heading: p.dir.heading, age: (Date.now() - p.ts) / 60000, threat: p.threats[0] || "drone" }));
  }

  function renderFeed(all) {
    const feed = $("feed"); feed.innerHTML = "";
    let list;
    if (tab === "mine") {
      list = all.filter(p => (p.kind === "local" && p.relevant && recent(p, 48 * 60)) || (p.kind === "airforce" && p.relevant && recent(p, 24 * 60)) || (p.national && recent(p, 3 * 60)));
    } else {
      list = all.filter(p => p.kind === "airforce");
    }
    list = list.slice(0, 40);
    if (!list.length) {
      feed.innerHTML = `<div class="empty">${settings.worker || demo ? (tab === "mine" ? "Поки немає повідомлень, що стосуються вашого міста чи області." : "Повідомлень немає.") : "Стрічка з'явиться після підключення посередника."}</div>`;
      return;
    }
    const today = dayKey(new Date());
    for (const p of list) {
      const el = document.createElement("article");
      el.className = "msg" + (p.national ? " nat" : p.kind === "local" && p.aftermath ? " after" : p.kind === "airforce" && p.relevant ? " rel" : "");
      const dt = new Date(p.ts);
      const time = p.ts ? (dayKey(dt) === today ? "" : dFmt.format(dt) + ", ") + tFmt.format(dt) + " · " + ago(p.ts) : "";
      const badge = p.national ? `<span class="badge n">по країні</span>` : (p.kind === "local" && p.aftermath ? `<span class="badge">наслідки</span>` : "");
      el.innerHTML = `<div class="meta"><span class="src"></span><span>${time}</span>${badge}</div><div class="txt"></div><div class="foot"></div>`;
      el.querySelector(".src").textContent = p.source;
      const txt = el.querySelector(".txt"); txt.textContent = p.text;
      const foot = el.querySelector(".foot");
      if (p.text.length > 280) {
        txt.classList.add("clamp");
        const b = document.createElement("button"); b.className = "more"; b.textContent = "показати все";
        b.onclick = () => { txt.classList.toggle("clamp"); b.textContent = txt.classList.contains("clamp") ? "показати все" : "згорнути"; };
        foot.appendChild(b);
      }
      if (p.url && !demo) { const a = document.createElement("a"); a.href = p.url; a.target = "_blank"; a.rel = "noopener"; a.textContent = "оригінал у Telegram"; foot.appendChild(a); }
      feed.appendChild(el);
    }
  }
  function ago(ts) {
    const m = Math.round((Date.now() - ts) / 60000);
    if (m < 1) return "щойно";
    if (m < 60) return m + " хв тому";
    const h = Math.floor(m / 60);
    return h < 24 ? h + " год тому" : Math.floor(h / 24) + " д тому";
  }

  // ---------- Радар ----------
  const radar = { items: [], canvas: $("radar") };
  function drawRadar(now) {
    const cv = radar.canvas, dpr = window.devicePixelRatio || 1;
    const size = cv.clientWidth;
    if (!size) return requestAnimationFrame(drawRadar);
    if (cv.width !== Math.round(size * dpr)) { cv.width = cv.height = Math.round(size * dpr); }
    const g = cv.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, size, size);
    const c = size / 2, R = c - 18;
    const st = $("status").classList;
    const tone = st.contains("alert") ? "255,95,87" : st.contains("partial") ? "242,185,75" : "70,211,154";

    // фон і кільця
    const bg = g.createRadialGradient(c, c, 0, c, c, R);
    bg.addColorStop(0, "rgba(" + tone + ",0.10)"); bg.addColorStop(1, "rgba(" + tone + ",0.02)");
    g.fillStyle = bg; g.beginPath(); g.arc(c, c, R, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "rgba(" + tone + ",0.28)"; g.lineWidth = 1;
    [1, 2 / 3, 1 / 3].forEach(k => { g.beginPath(); g.arc(c, c, R * k, 0, Math.PI * 2); g.stroke(); });
    g.beginPath(); g.moveTo(c - R, c); g.lineTo(c + R, c); g.moveTo(c, c - R); g.lineTo(c, c + R);
    g.strokeStyle = "rgba(" + tone + ",0.14)"; g.stroke();
    g.fillStyle = "rgba(230,242,238,0.55)"; g.font = "600 11px -apple-system, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("Пн", c, 8); g.fillText("Пд", c, size - 8); g.fillText("Сх", size - 9, c); g.fillText("Зх", 9, c);

    // промінь
    const ang = ((now / 4000) % 1) * Math.PI * 2;  // 0 = вгору
    const a0 = ang - Math.PI / 2;
    if (g.createConicGradient) {
      const cg = g.createConicGradient(a0 - 0.9, c, c);
      cg.addColorStop(0, "rgba(" + tone + ",0)"); cg.addColorStop(0.143, "rgba(" + tone + ",0.35)"); cg.addColorStop(0.1431, "rgba(" + tone + ",0)"); cg.addColorStop(1, "rgba(" + tone + ",0)");
      g.fillStyle = cg; g.beginPath(); g.moveTo(c, c); g.arc(c, c, R, a0 - 0.9, a0); g.closePath(); g.fill();
    } else {
      for (let i = 0; i < 18; i++) { g.fillStyle = "rgba(" + tone + "," + (0.02 * i / 18 * 10).toFixed(3) + ")"; g.beginPath(); g.moveTo(c, c); g.arc(c, c, R, a0 - 0.9 + i * 0.05, a0 - 0.9 + (i + 1) * 0.05); g.closePath(); g.fill(); }
    }
    g.strokeStyle = "rgba(" + tone + ",0.8)"; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(c, c); g.lineTo(c + R * Math.cos(a0), c + R * Math.sin(a0)); g.stroke();

    // позначки
    const byB = {};
    for (const it of radar.items) {
      const key = Math.round(it.bearing / 22.5);
      const n = byB[key] = (byB[key] || 0) + 1;
      const r = R * (0.84 - (n - 1) * 0.13);
      const th = it.bearing * Math.PI / 180;
      const x = c + r * Math.sin(th), y = c - r * Math.cos(th);
      let diff = ((ang * 180 / Math.PI) - it.bearing + 360) % 360;
      const ping = diff < 40 ? 1 - diff / 40 : 0;
      const fade = Math.max(0.35, 1 - it.age / WINDOW_MIN);
      const col = THREAT_COLOR[it.threat] || "#f2b94b";
      // стрілка руху
      const hd = (it.heading !== null ? it.heading : (it.bearing + 180) % 360) * Math.PI / 180;
      g.globalAlpha = fade;
      g.strokeStyle = col; g.lineWidth = 2;
      const ax = x + 34 * Math.sin(hd), ay = y - 34 * Math.cos(hd);
      g.beginPath(); g.moveTo(x + 12 * Math.sin(hd), y - 12 * Math.cos(hd)); g.lineTo(ax, ay); g.stroke();
      g.beginPath(); g.moveTo(ax, ay);
      g.lineTo(ax - 7 * Math.sin(hd - 0.5), ay + 7 * Math.cos(hd - 0.5));
      g.lineTo(ax - 7 * Math.sin(hd + 0.5), ay + 7 * Math.cos(hd + 0.5)); g.closePath(); g.fillStyle = col; g.fill();
      if (ping) { g.globalAlpha = fade * ping * 0.6; g.beginPath(); g.arc(x, y, 12 + 10 * (1 - ping), 0, Math.PI * 2); g.fill(); }
      g.globalAlpha = fade;
      g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); g.fillStyle = col; g.fill();
      g.fillStyle = "#0b1416"; g.font = "700 11px -apple-system, sans-serif"; g.fillText(THREAT_LETTER[it.threat] || "?", x, y + 0.5);
      g.globalAlpha = 1;
    }

    // центр
    g.beginPath(); g.arc(c, c, 5, 0, Math.PI * 2); g.fillStyle = "#e6f2ee"; g.fill();
    g.fillStyle = "rgba(230,242,238,0.8)"; g.font = "600 12px -apple-system, sans-serif";
    g.fillText(settings.city || "", c, c + 17);
    requestAnimationFrame(drawRadar);
  }

  // ---------- Демо ----------
  function demoData() {
    const m = min => new Date(Date.now() - min * 60000).toISOString();
    const P = (id, min, text) => ({ id: "demo/" + id, url: "", time: m(min), text });
    return {
      fetchedAt: new Date().toISOString(),
      alerts: { source: "демо", areas: [{ title: "Полтавська область", type: "oblast", oblast: "Полтавська область", alertType: "air_raid", since: m(34) }] },
      channels: [
        { name: AIRFORCE, title: "Повітряні сили", posts: [
          P(1, 50, "БпЛА на Харківщину з півночі."),
          P(2, 33, "Полтавщина: БпЛА зі сходу, курсом на Кременчук."),
          P(3, 21, "Групи БпЛА на півночі Полтавщини, курс південно-західний."),
          P(4, 12, "Швидкісна ціль на Кременчук з південного сходу!"),
          P(5, 6, "Полтавщина: БпЛА в напрямку Миргорода."),
          P(6, 3, "Загроза застосування балістичного озброєння з півночі!"),
        ] },
        { name: "demo_ova", title: "Полтавська ОВА (демо)", posts: [
          P(7, 600, "Вночі на Кременчуччині фіксували рух ворожих БпЛА. Інформація про наслідки уточнюється. (демо)"),
          P(8, 90, "Шановні мешканці! Під час тривоги залишайтеся в укриттях. Інформацію надаватимемо лише після завершення атаки. (демо)"),
        ] },
      ],
    };
  }

  // ---------- Події ----------
  function fillSettingsForm() {
    const sel = $("fOblast");
    if (!sel.options.length) OBLASTS.forEach(o => sel.add(new Option(o[0] === "м. Київ" ? "м. Київ" : o[0] + " область", o[0])));
    sel.value = settings.oblast;
    $("fCity").value = settings.city || "";
    $("fExtra").value = settings.extra || "";
    $("fOva").value = derived().ova || "";
    $("fChannels").value = settings.channels || "";
    $("fWorker").value = settings.worker || "";
    const dl = $("cityList");
    if (!dl.options.length) P.CITIES.forEach(c => dl.appendChild(new Option(c[0])));
  }
  $("fOblast").addEventListener("change", e => { $("fOva").value = oblastInfo(e.target.value)[2]; });
  let addingNew = false;
  function openSettings(isNew) {
    addingNew = isNew === true;
    fillSettingsForm();
    $("dlgTitle").textContent = addingNew ? "Нове місто" : "Налаштування";
    if (addingNew) { $("fCity").value = ""; $("fExtra").value = ""; }
    $("delPlace").hidden = addingNew || settings.places.length < 2;
    $("settings").showModal();
  }
  $("fCity").addEventListener("change", e => {
    const c = P.findCity(e.target.value);
    if (c) { $("fOblast").value = c[1]; $("fOva").value = oblastInfo(c[1])[2]; }
  });
  $("delPlace").onclick = () => {
    settings.places = settings.places.filter(x => !samePlace(x, settings));
    $("settings").close("cancel");
    usePlace(settings.places[0]);
  };
  $("openSettings").onclick = () => openSettings(false);
  $("onbSettings").onclick = () => openSettings(false);
  $("settings").addEventListener("close", () => {
    if ($("settings").returnValue !== "save") return;
    const ob = $("fOblast").value;
    const ova = $("fOva").value.trim().replace(/^@|^https?:\/\/t\.me\/(s\/)?/g, "");
    const pl = { oblast: ob, city: $("fCity").value.trim(), extra: $("fExtra").value.trim(), ova: ova === oblastInfo(ob)[2] ? null : ova };
    if (!addingNew) settings.places = settings.places.filter(x => !samePlace(x, settings));
    Object.assign(settings, pl, { channels: $("fChannels").value.trim(), worker: $("fWorker").value.trim() });
    rememberPlace(pl);
    saveSettings(settings);
    demo = false; data = null; render(); refresh();
  });
  $("onbDemo").onclick = () => { demo = true; refresh(); };
  $("exitDemo").onclick = () => { demo = false; data = null; try { data = JSON.parse(localStorage.getItem(DKEY) || "null"); } catch (_) {} render(); refresh(); };
  document.querySelectorAll(".tab").forEach(b => b.onclick = () => {
    tab = b.dataset.tab; document.querySelectorAll(".tab").forEach(x => x.classList.toggle("on", x === b)); renderFeed(posts());
  });
  const MAPS = {
    official: { url: "https://map.ukrainealarm.com/", note: "Мапа застосунку «Повітряна тривога» (Мінцифри). Рух цілей на ній перевіряють військові, позначки видно після входу через Дію." },
    alerts: { url: "https://alerts.in.ua/", note: "Волонтерська мапа alerts.in.ua: тривоги до громади, рівні загрози, без входу через Дію." },
  };
  function showMap(key, load) {
    const m = MAPS[key] || MAPS.official;
    document.querySelectorAll(".mapsw").forEach(b => b.classList.toggle("on", b.dataset.map === key));
    $("mapNote").textContent = m.note; $("mapLink").href = m.url;
    if (load && $("mapFrame").getAttribute("src") !== m.url) $("mapFrame").src = m.url;
    settings.map = key; saveSettings(settings);
  }
  document.querySelectorAll(".mapsw").forEach(b => b.onclick = () => showMap(b.dataset.map, true));
  showMap(settings.map || "official", false);
  $("mapDetails").addEventListener("toggle", e => { if (e.target.open) showMap(settings.map || "official", true); });
  if (!settings.worker) { $("mapDetails").open = true; showMap(settings.map || "official", true); }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  if (new URLSearchParams(location.search).has("demo")) demo = true;

  render();
  refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, REFRESH_MS);
  setInterval(() => { if (!document.hidden && data) render(); }, 60000);
  requestAnimationFrame(drawRadar);
})();
