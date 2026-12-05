import { rest, SCAN, TYPE_LABEL, ROLE_LABEL, esc } from "./config.js";

document.getElementById("count-strong").textContent = SCAN.strongWithoutManager;
document.getElementById("count-ua").textContent = SCAN.uaManagers;
document.getElementById("scan-note").textContent =
  `Фабрики й менеджери — за сканом ${SCAN.date}; учасники — наживо.`;

async function loadCount() {
  const r = await rest("applicants?select=game_user_id", { Prefer: "count=exact", Range: "0-0" });
  const total = (r.headers.get("content-range") || "").split("/")[1];
  document.getElementById("count-members").textContent = total && total !== "*" ? total : "–";
}

async function loadMembers() {
  const body = document.getElementById("members-body");
  try {
    const r = await rest("applicants?select=game_user_id,username,avatar_url,level,management,player_type,role,mgr_owner_id,mgr_owner_name,mgr_factory&order=verified_at.desc&limit=50");
    if (!r.ok) throw new Error();
    const rows = await r.json();
    if (!rows.length) {
      body.innerHTML = `<tr><td colspan="6">Поки нікого. <a href="register.html">Станьте першим</a>.</td></tr>`;
      return;
    }
    body.innerHTML = rows.map((p) => `
      <tr>
        <td><a class="who" href="https://app.warera.io/user/${esc(p.game_user_id)}" target="_blank" rel="noopener">
          ${p.avatar_url ? `<img src="${esc(p.avatar_url)}" alt="" loading="lazy">` : ""}${esc(p.username)}</a></td>
        <td class="num">${esc(p.level)}</td>
        <td class="num">${esc(p.management ?? "")}</td>
        <td>${esc(TYPE_LABEL[p.player_type] ?? "")}</td>
        <td>${esc(ROLE_LABEL[p.role] ?? "")}</td>
        <td>${p.mgr_owner_id
          ? `<a href="https://app.warera.io/user/${esc(p.mgr_owner_id)}/companies" target="_blank" rel="noopener">${esc(p.mgr_owner_name)}</a> · ${esc(p.mgr_factory)}`
          : "—"}</td>
      </tr>`).join("");
  } catch {
    body.innerHTML = `<tr><td colspan="6">Не вдалося завантажити список. Оновіть сторінку.</td></tr>`;
  }
}

loadCount().catch(() => {});
loadMembers();
