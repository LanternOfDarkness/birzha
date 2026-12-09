import { esc } from "./config.js";

const $ = (id) => document.getElementById(id);
const fmt = (n, d = 0) => Number(n).toLocaleString("uk-UA", { minimumFractionDigits: d, maximumFractionDigits: d });
const day = (s) => new Date(s).toLocaleDateString("uk-UA");

const ITEM = {
  grain: "зерно", livestock: "худоба", fish: "риба", limestone: "вапняк", lead: "свинець", iron: "залізо",
  wood: "деревина", petroleum: "нафта-сирець", coca: "кока", bread: "хліб", steak: "стейк",
  cookedFish: "смажена риба", concrete: "бетон", steel: "сталь", paper: "папір", oil: "нафта",
  lightAmmo: "легкі набої", ammo: "набої", heavyAmmo: "важкі набої", cocain: "кокаїн",
};
const item = (c) => ITEM[c] || c || "";
const fac = (name, code, prod) =>
  `${esc(name)}<br><small class="muted">${esc(item(code))}, Prod ${prod ?? "?"}</small>`;

async function load() {
  const r = await fetch("data/placement.json", { cache: "no-cache" });
  if (!r.ok) throw new Error();
  const d = await r.json();

  $("s-gain").textContent = "+" + fmt(d.gain, 1);
  $("s-fix").textContent = `${fmt(d.owners_to_fix)} з ${fmt(d.owners)}`;
  $("s-moves").textContent = fmt(d.moves);
  $("s-now").textContent = fmt(d.now, 1);
  const pct = d.now ? Math.round((100 * d.gain) / d.now) : 0;
  $("s-note").textContent =
    `Посади менеджерів — з API гри на ${day(d.posts_date)}, Prod працівників — за сканом ${day(d.prod_date)}. ` +
    `Перестановка додає ${pct}% до того, що менеджери дають зараз. ` +
    `Кожен хід дає щонайменше +${fmt(d.min_step, 1)} на день; ` +
    `якщо переставити всіх до копійки, вийшло б +${fmt(d.gain_theory, 1)}.` +
    (d.managers_unknown ? ` Не рахуємо менеджерів на фабриках, створених чи перейменованих після скану: ${fmt(d.managers_unknown)} із ${fmt(d.managers + d.managers_unknown)}.` : "");

  const bad = d.rows.filter((x) => x.moves.length);
  const html = [];
  for (const o of bad) {
    o.moves.forEach((m, i) => {
      html.push(`<tr${i === 0 ? ' class="first"' : ""}>` +
        (i === 0 ? `<td rowspan="${o.moves.length}"><a href="https://app.warera.io/user/${esc(o.owner_id)}" target="_blank" rel="noopener">${esc(o.owner)}</a></td>` : "") +
        `<td>${esc(m.manager)}<br><small class="muted">+${m.pct}%</small></td>` +
        `<td>${fac(m.from, m.from_item, m.from_prod)}</td>` +
        `<td>${fac(m.to, m.to_item, m.to_prod)}</td>` +
        (i === 0 ? `<td class="num" rowspan="${o.moves.length}"><b>+${fmt(o.gain, 2)}</b></td>` : "") +
        `</tr>`);
    });
  }
  $("rows").innerHTML = html.join("") || '<tr><td colspan="5">Усі менеджери стоять на найкращих фабриках.</td></tr>';
  const ok = d.owners - d.owners_to_fix;
  $("ok-note").textContent = `${fmt(ok)} власників уже тримають менеджерів на найкращих фабриках.`;
}

load().catch(() => {
  $("rows").innerHTML = '<tr><td colspan="5">Не вдалося завантажити дані.</td></tr>';
});
