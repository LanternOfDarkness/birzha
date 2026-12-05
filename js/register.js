import { callFn, TYPE_LABEL, esc } from "./config.js";

const UA = "6813b6d546e731854c7ac865";
const STORE = "birzha_claim";
const $ = (id) => document.getElementById(id);

let player = null;

function show(id, on = true) { $(id).hidden = !on; }
function say(id, text, kind) {
  const el = $(id);
  el.textContent = text || "";
  if (kind) el.className = "msg " + kind;
  el.hidden = !text;
}
async function busy(btn, label, fn) {
  const old = btn.textContent;
  btn.disabled = true; btn.textContent = label;
  try { return await fn(); } finally { btn.disabled = false; btn.textContent = old; }
}

// Роль із посилання на головній (?role=manager|owner).
const roleParam = new URLSearchParams(location.search).get("role");
if (roleParam) {
  const r = document.querySelector(`input[name=role][value="${roleParam}"]`);
  if (r) r.checked = true;
}
function syncRate() {
  const role = document.querySelector("input[name=role]:checked")?.value;
  show("rate-field", role !== "owner");
}
document.querySelectorAll("input[name=role]").forEach((r) => r.addEventListener("change", syncRate));
syncRate();

// Крок 1
$("step-profile").addEventListener("submit", async (e) => {
  e.preventDefault();
  say("err-profile", "");
  $("player").innerHTML = "";
  show("step-details", false);
  player = null;
  const profile = $("profile").value.trim();
  if (!profile) return say("err-profile", "Вставте посилання на профіль", "err");
  try {
    const { player: p } = await busy($("btn-preview"), "Перевіряю…", () => callFn({ action: "preview", profile }));
    $("player").innerHTML = `
      <div class="player">
        ${p.avatar_url ? `<img src="${esc(p.avatar_url)}" alt="">` : ""}
        <div><b>${esc(p.username)}</b>
        <div class="meta">Рівень ${esc(p.level)} · Management ${esc(p.management)} · ${esc(TYPE_LABEL[p.player_type] ?? "")}</div></div>
      </div>`;
    if (p.country_id !== UA) return say("err-profile", "Біржа поки приймає лише громадян України.", "err");
    player = p;
    show("step-details");
    $("step-details").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (err) {
    say("err-profile", err.message, "err");
  }
});

// Крок 2
$("step-details").addEventListener("submit", async (e) => {
  e.preventDefault();
  say("err-details", "");
  const role = document.querySelector("input[name=role]:checked")?.value;
  if (!player) return say("err-details", "Спершу перевірте профіль", "err");
  if (!role) return say("err-details", "Оберіть роль", "err");
  if (role === "manager" && player.level < 10)
    return say("err-details", `Посада менеджера відкривається з 10 рівня, у вас ${player.level}.`, "err");
  if (!$("consent").checked) return say("err-details", "Потрібна згода на публічний список", "err");
  try {
    const res = await busy($("btn-register"), "Зачекайте…", () => callFn({
      action: "register",
      profile: player.game_user_id,
      role,
      min_rate: role === "manager" ? $("rate").value : "",
      telegram: $("telegram").value,
    }));
    const claim = { id: res.claim_id, amount: res.amount, expires_at: res.expires_at, nick: res.player.username };
    localStorage.setItem(STORE, JSON.stringify(claim));
    showDonate(claim);
  } catch (err) {
    say("err-details", err.message, "err");
  }
});

// Крок 3
function showDonate(c) {
  show("step-profile", false); show("step-details", false); show("step-done", false);
  $("amount").textContent = Number(c.amount).toFixed(3).replace(".", ",");
  $("donate-nick").textContent = c.nick;
  const until = new Date(c.expires_at);
  $("expires").textContent = `Сума дійсна до ${until.toLocaleString("uk-UA", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}.`;
  say("msg-check", "");
  show("step-donate");
}

$("btn-check").addEventListener("click", async () => {
  const c = JSON.parse(localStorage.getItem(STORE) || "null");
  if (!c) return location.reload();
  try {
    const res = await busy($("btn-check"), "Перевіряю…", () => callFn({ action: "check", claim_id: c.id }));
    if (!res.verified) {
      return say("msg-check", "Донат ще не знайдено. Перевірте суму й країну та спробуйте за хвилину.", "info");
    }
    localStorage.removeItem(STORE);
    show("step-donate", false);
    $("done-text").textContent = `${res.player.username}, профіль підтверджено. Ви в списку учасників біржі.`;
    show("step-done");
  } catch (err) {
    say("msg-check", err.message, "err");
  }
});

$("restart").addEventListener("click", (e) => {
  e.preventDefault();
  localStorage.removeItem(STORE);
  location.href = "register.html";
});

// Незавершена заявка після перезавантаження сторінки.
const saved = JSON.parse(localStorage.getItem(STORE) || "null");
if (saved && new Date(saved.expires_at) > new Date()) showDonate(saved);
else localStorage.removeItem(STORE);
