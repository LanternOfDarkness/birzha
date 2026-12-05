import { rest, SCAN, TYPE_LABEL, esc } from "./config.js";

const $ = (id) => document.getElementById(id);
const fmt = (n, d = 0) => Number(n).toLocaleString("uk-UA", { minimumFractionDigits: d, maximumFractionDigits: d });

$("count-strong").textContent = SCAN.strongWithoutManager;
$("count-ua").textContent = SCAN.uaManagers;
$("scan-note").textContent = `Сильні фабрики й менеджери — за сканом ${SCAN.date}; учасники — наживо.`;

async function loadCountry() {
  const r = await rest("country_stats?select=*&order=day.desc&limit=1");
  if (!r.ok) throw new Error();
  const [s] = await r.json();
  if (!s) throw new Error();
  const day = new Date(s.day).toLocaleDateString("uk-UA");
  const share = s.companies ? Math.round((100 * s.managed) / s.companies) + "%" : "–";
  $("how-share").textContent = share;
  $("now-idle").textContent = s.idle_48h == null ? "–" : fmt(s.idle_48h);
  $("now-ua").textContent = fmt(s.managed_ua);
  $("now-foreign").textContent = fmt(s.managed_foreign);
  $("now-pay").textContent = fmt(s.pay_foreign_per_day, 1);
  if (s.active_citizens != null)
    $("now-lead").textContent =
      `За три доби в гру заходили ${fmt(s.active_citizens)} громадян України. ${fmt(s.idle_48h)} з них не працювали останні дві доби.`;
  $("now-note").textContent =
    `Дані з API гри на ${day}. Менеджерам-українцям власники платять ${fmt(s.pay_ua_per_day, 1)} монет на день.`;
  if (s.wage_min != null)
    $("now-note").textContent +=
      ` Ринкова максимальна зарплата менеджера в грі: ${fmt(s.wage_min, 3)}–${fmt(s.wage_max, 3)} на годину.`;
  // Менеджери-українці в героблоці — зі свіжішого джерела.
  $("count-ua").textContent = fmt(s.managed_ua);
  $("scan-note").textContent =
    `Сильні фабрики — за сканом ${SCAN.date}; менеджери — на ${day}; учасники — наживо.`;
}

async function loadCount() {
  const r = await rest("applicants?select=game_user_id", { Prefer: "count=exact", Range: "0-0" });
  const total = (r.headers.get("content-range") || "").split("/")[1];
  document.getElementById("count-members").textContent = total && total !== "*" ? total : "–";
}

async function loadMembers() {
  const body = document.getElementById("members-body");
  try {
    const r = await rest("applicants?select=game_user_id,username,avatar_url,level,management,player_type,mgr_owner_id,mgr_owner_name,mgr_factory&order=verified_at.desc&limit=50");
    if (!r.ok) throw new Error();
    const rows = await r.json();
    if (!rows.length) {
      body.innerHTML = `<tr><td colspan="5">Поки нікого. <a href="register.html">Станьте першим</a>.</td></tr>`;
      return;
    }
    body.innerHTML = rows.map((p) => `
      <tr>
        <td><a class="who" href="https://app.warera.io/user/${esc(p.game_user_id)}" target="_blank" rel="noopener">
          ${p.avatar_url ? `<img src="${esc(p.avatar_url)}" alt="" loading="lazy">` : ""}${esc(p.username)}</a></td>
        <td class="num">${esc(p.level)}</td>
        <td class="num">${esc(p.management ?? "")}</td>
        <td>${esc(TYPE_LABEL[p.player_type] ?? "")}</td>
        <td>${p.mgr_owner_id
          ? `<a href="https://app.warera.io/user/${esc(p.mgr_owner_id)}/companies" target="_blank" rel="noopener">${esc(p.mgr_owner_name)}</a> · ${esc(p.mgr_factory)}`
          : "—"}</td>
      </tr>`).join("");
  } catch {
    body.innerHTML = `<tr><td colspan="5">Не вдалося завантажити список. Оновіть сторінку.</td></tr>`;
  }
}

async function loadVacancies() {
  const body = $("vac-body");
  try {
    const r = await rest("vacancies?select=*&order=max_wage.desc,rate_mgmt.desc");
    if (!r.ok) throw new Error();
    const all = await r.json();
    const rows = all.filter((v) => v.owner_active);
    if (all.length) {
      const stale = all.length - rows.length;
      $("vac-note").textContent += ` Дані на ${new Date(all[0].seen).toLocaleDateString("uk-UA")}.` +
        (stale ? ` Ще ${stale} — від власників, які не заходили в гру понад три доби, їх не показуємо.` : "");
    }
    if (!rows.length) {
      body.innerHTML = `<tr><td colspan="6">Відкритих вакансій зараз немає.</td></tr>`;
      return;
    }
    body.innerHTML = rows.map((v) => `
      <tr>
        <td><a href="https://app.warera.io/user/${esc(v.owner_id)}/companies" target="_blank" rel="noopener">${esc(v.owner_name ?? "—")}</a></td>
        <td>${esc(v.factory ?? "")}</td>
        <td class="num">${fmt(v.rate_mgmt, 4)}</td>
        <td class="num">${fmt(v.max_wage, 3)}</td>
        <td class="num">${v.min_mgmt ?? "—"}</td>
        <td>${v.ua_only ? "лише громадяни України" : "усі"}</td>
      </tr>`).join("");
  } catch {
    body.innerHTML = `<tr><td colspan="6">Не вдалося завантажити вакансії. Оновіть сторінку.</td></tr>`;
  }
}

const MATCH_STATUS = { proposed: "запропоновано", done: "призначено", declined: "відмова" };

async function loadMatches() {
  const body = document.getElementById("matches-body");
  try {
    const r = await rest("matches?select=week_start,owner_id,owner_name,factory,status,applicants(game_user_id,username)&order=week_start.desc&limit=300");
    if (!r.ok) throw new Error();
    const all = await r.json();
    const week = all[0]?.week_start;
    const rows = all.filter((m) => m.week_start === week);
    if (!rows.length) {
      body.innerHTML = `<tr><td colspan="4">Пар поки немає: усі учасники вже на посадах. Нові пари з'являться після наступного скану.</td></tr>`;
      return;
    }
    document.getElementById("matches-note").textContent +=
      ` Скан ${new Date(week).toLocaleDateString("uk-UA")}.`;
    body.innerHTML = rows.map((m) => `
      <tr>
        <td><a href="https://app.warera.io/user/${esc(m.applicants?.game_user_id)}" target="_blank" rel="noopener">${esc(m.applicants?.username)}</a></td>
        <td><a href="https://app.warera.io/user/${esc(m.owner_id)}/companies" target="_blank" rel="noopener">${esc(m.owner_name)}</a></td>
        <td>${esc(m.factory)}</td>
        <td>${esc(MATCH_STATUS[m.status] ?? m.status)}</td>
      </tr>`).join("");
  } catch {
    body.innerHTML = `<tr><td colspan="4">Не вдалося завантажити підбір. Оновіть сторінку.</td></tr>`;
  }
}

loadCount().catch(() => {});
loadCountry().catch(() => { $("now-note").textContent = "Не вдалося завантажити дані. Оновіть сторінку."; });
loadVacancies();
loadMatches();
loadMembers();
