import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, PUBLISHABLE_KEY, TYPE_LABEL, esc } from "./config.js";

const sb = createClient(SUPABASE_URL, PUBLISHABLE_KEY);
const $ = (id) => document.getElementById(id);
const STATUS = { verified: "підтверджений", placed: "менеджер", inactive: "неактивний" };
const fmt = (n) => (n === null || n === undefined ? "—" : String(n).replace(".", ","));
const date = (s) => (s ? new Date(s).toLocaleDateString("uk-UA") : "—");

function view(id) {
  for (const v of ["login", "not-admin", "dash"]) $(v).hidden = v !== id;
}
function msg(text, kind = "err") {
  const el = $("login-msg");
  el.textContent = text; el.className = "msg " + kind; el.hidden = !text;
}

async function route() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return view("login");
  const { data: me } = await sb.from("admins").select("user_id").eq("user_id", session.user.id).maybeSingle();
  if (!me) { $("uid").textContent = session.user.id; return view("not-admin"); }
  view("dash");
  loadDash();
}

async function loadDash() {
  const [{ data: weeks }, { data: people }, { count: claims }, { data: pairs }, { data: days }] = await Promise.all([
    sb.from("weekly_stats").select("week_start,data").order("week_start", { ascending: false }),
    sb.from("applicants").select("*").order("verified_at", { ascending: false }),
    sb.from("claims").select("id", { count: "exact", head: true }).gt("expires_at", new Date().toISOString()),
    sb.from("matches").select("*, applicants(username, player_type)").order("week_start", { ascending: false }).order("prod", { ascending: false }),
    sb.from("daily_stats").select("day,data").order("day", { ascending: false }).limit(14),
  ]);
  $("days").innerHTML = (days ?? []).length ? days.map(({ day, data: d }) => `
    <tr>
      <td>${date(day)}</td>
      <td class="num">${d.members_managing ?? "—"}</td>
      <td class="num">${fmt(d.members_pay_per_day)}</td>
      <td class="num">${d.managed}</td>
      <td class="num">${d.managed_ua}</td>
      <td class="num">${d.managed_foreign}</td>
      <td class="num">${fmt(d.pay_ua_per_day)}</td>
      <td class="num">${fmt(d.pay_foreign_per_day)}</td>
      <td class="num">${d.matches_done_today ?? 0}</td>
    </tr>`).join("") : `<tr><td colspan="9">Ще немає щоденних знімків</td></tr>`;
  renderPairs(pairs ?? []);

  const ppl = people ?? [];
  $("k-members").textContent = ppl.length;
  $("k-managing").textContent = ppl.filter((p) => p.mgr_owner_id).length;
  $("k-waiting").textContent = ppl.filter((p) => !p.mgr_owner_id).length;
  $("k-claims").textContent = claims ?? "–";

  const w = weeks ?? [];
  $("weeks").innerHTML = w.length ? w.map(({ week_start, data: d }) => `
    <tr>
      <td>${date(week_start)}</td>
      <td class="num">${d.members}</td>
      <td class="num">${d.members_managing}</td>
      <td class="num">${fmt(d.members_gain_per_day)}</td>
      <td class="num">${d.managed} з ${d.staffed}</td>
      <td class="num">${d.managed_ua}</td>
      <td class="num">${d.managed_foreign}</td>
      <td class="num">${d.empty_strong}</td>
      <td class="num">${fmt(d.pay_foreign_per_day)}</td>
    </tr>`).join("") : `<tr><td colspan="9">Ще немає знімків</td></tr>`;

  if (w.length) {
    $("article").value = w[0].data.article ?? "";
    $("article-week").textContent = `Скан ${date(w[0].week_start)}.`;
    const chart = w[0].data.chart;
    $("article-chart").hidden = !chart;
    if (chart) {
      $("article-chart").querySelector("img").src = chart;
      $("article-chart").querySelector("a").href = chart;
    }
  }

  $("people").innerHTML = ppl.length ? ppl.map((p) => `
    <tr>
      <td><a href="https://app.warera.io/user/${esc(p.game_user_id)}" target="_blank" rel="noopener">${esc(p.username)}</a> <span class="hint">${esc(p.level)} рів.</span></td>
      <td>${esc(TYPE_LABEL[p.player_type] ?? "")}</td>
      <td class="num">${esc(p.management ?? "")}</td>
      <td>${[
        p.telegram ? `TG <a href="https://t.me/${esc(p.telegram.slice(1))}" target="_blank" rel="noopener">${esc(p.telegram)}</a>` : "",
        p.discord ? `DC ${esc(p.discord)}` : "",
      ].filter(Boolean).join("<br>") || "у грі"}</td>
      <td>${esc(STATUS[p.status] ?? p.status)}</td>
      <td>${p.mgr_owner_id ? `<a href="https://app.warera.io/user/${esc(p.mgr_owner_id)}/companies" target="_blank" rel="noopener">${esc(p.mgr_owner_name)}</a> · ${esc(p.mgr_factory)}` : "—"}</td>
      <td class="num">${fmt(p.mgr_prod)}</td>
      <td class="num">${p.mgr_pay_per_hour != null ? fmt(Math.round(p.mgr_pay_per_hour * 24 * 100) / 100) : "—"}</td>
      <td>${date(p.verified_at)}</td>
    </tr>`).join("") : `<tr><td colspan="9">Поки нікого</td></tr>`;
}

const PAIR_STATUS = { proposed: "запропоновано", done: "призначено", declined: "відмова" };

function renderPairs(pairs) {
  $("pairs").innerHTML = pairs.length ? pairs.map((m) => `
    <tr>
      <td>${date(m.week_start)}</td>
      <td><a href="https://app.warera.io/user/${esc(m.game_user_id)}" target="_blank" rel="noopener">${esc(m.applicants?.username)}</a></td>
      <td>${esc(TYPE_LABEL[m.applicants?.player_type] ?? "")}</td>
      <td class="num">${esc(m.mgr_value)}</td>
      <td><a href="https://app.warera.io/user/${esc(m.owner_id)}/companies" target="_blank" rel="noopener">${esc(m.owner_name)}</a> · ${esc(m.factory)}</td>
      <td class="num">${esc(m.prod)}</td>
      <td class="num">${fmt(m.gain_per_day)}</td>
      <td class="num">${fmt(m.rate_per_hour)}</td>
      <td><select data-week="${esc(m.week_start)}" data-user="${esc(m.game_user_id)}" aria-label="Стан пари">
        ${Object.entries(PAIR_STATUS).map(([v, l]) => `<option value="${v}"${v === m.status ? " selected" : ""}>${l}</option>`).join("")}
      </select></td>
    </tr>`).join("") : `<tr><td colspan="9">Пар поки немає</td></tr>`;
}

$("pairs").addEventListener("change", async (e) => {
  const s = e.target.closest("select");
  if (!s) return;
  s.disabled = true;
  const { error } = await sb.from("matches").update({ status: s.value })
    .eq("week_start", s.dataset.week).eq("game_user_id", s.dataset.user);
  s.disabled = false;
  if (error) { alert("Не вдалося зберегти: " + error.message); loadDash(); }
});

$("login").addEventListener("submit", async (e) => {
  e.preventDefault(); msg("");
  const { error } = await sb.auth.signInWithPassword({ email: $("email").value.trim(), password: $("password").value });
  if (error) return msg(error.message === "Email not confirmed" ? "Пошту ще не підтверджено: відкрийте лист від Supabase." : "Неправильна пошта або пароль.");
  route();
});

$("signup").addEventListener("click", async () => {
  msg("");
  const email = $("email").value.trim(), password = $("password").value;
  if (!email || password.length < 8) return msg("Вкажіть пошту і пароль від 8 символів.");
  const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.href } });
  if (error) return msg(error.message);
  if (data.session) return route();
  msg("Акаунт створено. Підтвердьте пошту за посиланням у листі, потім увійдіть тут.", "info");
});

for (const id of ["logout", "logout2"]) $(id).addEventListener("click", async () => { await sb.auth.signOut(); view("login"); });

$("copy").addEventListener("click", async () => {
  await navigator.clipboard.writeText($("article").value);
  $("copied").textContent = "Скопійовано";
  setTimeout(() => ($("copied").textContent = ""), 2000);
});

sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_IN") route(); });
route();
