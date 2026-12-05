/* Weather + advice under the header: the temperature now and a tip for the next prayer
   ("Going to the mosque for Dhuhr? Wear your coat, hat and boots.").
   Free data from Open-Meteo (no key), for this device's prayer-time location (LOC). Refreshed every 30 minutes.
   Uses the shared state from index.html: LOC, PRAYERS, windowFor, parts, fmtT, store, el. */
(function () {
  const box = document.getElementById("weather"); if (!box) return;
  const EVERY = 30 * 60000;
  // WMO weather codes -> [icon, words]
  function sky(code, day) {
    if (code === 0) return [day ? "☀️" : "🌙", "clear"];
    if (code <= 2) return [day ? "🌤️" : "🌙", "partly cloudy"];
    if (code === 3) return ["☁️", "cloudy"];
    if (code === 45 || code === 48) return ["🌫️", "foggy"];
    if (code >= 51 && code <= 57) return ["🌦️", "drizzling"];
    if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return ["🌧️", "raining"];
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ["🌨️", "snowing"];
    if (code >= 95) return ["⛈️", "stormy"];
    return ["🌡️", ""];
  }
  const deg = t => (Math.round(t) < 0 ? "−" + Math.abs(Math.round(t)) : String(Math.round(t))) + "°";
  // what to wear / take, from the temperature and the weather at the prayer
  function advice(t, code, wind, night) {
    const snow = (code >= 71 && code <= 77) || code === 85 || code === 86;
    if (snow && t > 0) t = 0;                                       // snow: always coat, hat and boots
    const wear = t <= -10 ? ["🧣", "Very cold! Wear your coat, hat, gloves, scarf and boots."]
      : t <= 0 ? ["🧥", "Wear your coat, hat and boots."]
      : t <= 10 ? ["🧥", "Wear a warm jacket."]
      : t <= 18 ? ["🧶", "A light jacket or sweater is enough."]
      : t >= 27 ? ["🧢", "It's hot – wear a cap and drink water."]
      : ["👕", "Nice weather – enjoy the walk!"];
    const extra = [];
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) { extra.push("Take an umbrella ☔."); wear[0] = "☂️"; }
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) extra.push("Careful, it may be slippery.");
    if (code >= 95) { extra.push("There's a thunderstorm – stay safe."); wear[0] = "⛈️"; }
    if (wind >= 40) extra.push("It's very windy.");
    if (night) extra.push("It's dark – go with an adult.");
    return [wear[0], [wear[1], ...extra].join(" ")];
  }

  async function fetchWeather() {
    const key = LOC.lat.toFixed(2) + "," + LOC.lng.toFixed(2);
    const c = store.get("wx"); if (c && c.key === key && Date.now() - c.at < EVERY) return c.data;
    const u = "https://api.open-meteo.com/v1/forecast?latitude=" + LOC.lat + "&longitude=" + LOC.lng +
      "&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m" +
      "&hourly=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min" +
      "&timezone=America%2FToronto&timeformat=unixtime&forecast_days=2";
    const r = await fetch(u); if (!r.ok) throw new Error("weather " + r.status);
    const data = await r.json(); store.set("wx", { key, at: Date.now(), data }); return data;
  }
  function draw(d) {
    const now = Date.now(), cur = d.current, [ic, words] = sky(cur.weather_code, cur.is_day);
    // the prayer that is on now, or the next one today
    const tp = parts(now);
    const target = PRAYERS.map(p => ({ p, w: windowFor(p, tp) })).find(x => now <= x.w.end && (now >= x.w.start || x.w.start > now));
    let line2;
    if (target) {
      const t0 = Math.max(now, target.w.start) / 1000, hs = d.hourly.time;
      let i = 0; for (let k = 0; k < hs.length; k++) if (Math.abs(hs[k] - t0) < Math.abs(hs[i] - t0)) i = k;
      const tt = d.hourly.temperature_2m[i], code = d.hourly.weather_code[i], wind = d.hourly.wind_speed_10m[i];
      const night = target.p === "Fajr" || target.p === "Isha" || (target.p === "Maghrib" && target.w.start - now < 3600e3);
      const feels = d.hourly.apparent_temperature ? d.hourly.apparent_temperature[i] : tt;   // advice follows the feels-like temperature (wind)
      const [aic, tip] = advice(feels, code, wind, night);
      const name = target.p === "Dhuhr" && new Date(Date.UTC(tp[0], tp[1] - 1, tp[2])).getUTCDay() === 5 ? "Jumu'ah" : target.p;
      const when = now >= target.w.start ? "now" : fmtT(target.w.start);
      line2 = [aic, "Going to the mosque for " + name + " (" + when + ", " + deg(tt) + ")? " + tip];
    } else {
      line2 = advice(cur.apparent_temperature, cur.weather_code, cur.wind_speed_10m, true);
      line2[1] = "All prayers today are done. " + line2[1].replace(" It's dark – go with an adult.", "");
    }
    box.replaceChildren();
    const icon = el("span", "wxic", line2[0]); icon.setAttribute("aria-hidden", "true");
    const tx = el("div", "wxtx");
    const head = el("b", null, deg(cur.temperature_2m) + (words ? " and " + words : "") + " " + ic);
    const meta = el("span", "wxmeta", "Feels " + deg(cur.apparent_temperature) + " · High " + deg(d.daily.temperature_2m_max[0]) + " · Low " + deg(d.daily.temperature_2m_min[0]) + " · " + LOC.name);
    tx.append(head, el("span", "wxtip", line2[1]), meta);
    box.append(icon, tx); box.hidden = false;
  }
  async function update() {
    if (typeof LOC === "undefined") return;
    try { draw(await fetchWeather()); } catch (e) { const c = store.get("wx"); if (c && c.data) draw(c.data); else box.hidden = true; }
  }
  document.head.insertAdjacentHTML("beforeend", `<style>
  .weather{display:flex;gap:12px;align-items:center;margin-top:10px;padding:10px 12px;border-radius:14px;background:var(--surface);border:1px solid var(--line)}
  .wxic{flex:none;width:52px;height:52px;border-radius:14px;background:#e6f0fa;display:flex;align-items:center;justify-content:center;font-size:30px}
  @media (prefers-color-scheme:dark){.wxic{background:#1c3344}}
  .wxtx{display:flex;flex-direction:column;gap:1px;min-width:0}
  .wxtx b{font-size:15px}.wxtip{font-size:13px;color:var(--fg);line-height:1.35}.wxmeta{font-size:11px;color:var(--muted)}
  </style>`);
  update();
  setInterval(update, 5 * 60000);                                   // redraw (new prayer / time); fetches at most every 30 min
  document.addEventListener("visibilitychange", () => { if (!document.hidden) update(); });
  window.refreshWeather = () => { store.set("wx", null); update(); };   // after the location changes
})();
