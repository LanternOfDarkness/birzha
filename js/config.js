// Публічні налаштування сайту. Ключ sb_publishable_ призначений для браузера:
// він дає лише те, що дозволяють правила RLS у базі.
export const SUPABASE_URL = "https://ydvvuckvlehvmxittbvr.supabase.co";
export const PUBLISHABLE_KEY = "sb_publishable_39gW1rVjlnyRzggTyP44SQ_SH3VuvTD";
export const FN_URL = SUPABASE_URL + "/functions/v1/birzha";

// Цифри зі скану фабрик 01.12.2026 (scans/managers/2026-12-01.json).
export const SCAN = { date: "01.12.2026", strongWithoutManager: 143, uaManagers: 112 };

export async function callFn(body) {
  const r = await fetch(FN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: PUBLISHABLE_KEY },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({ error: "Сервер не відповів, спробуйте пізніше" }));
  if (!r.ok || data.error) throw new Error(data.error || "Помилка сервера, спробуйте пізніше");
  return data;
}

export async function rest(path, extraHeaders = {}) {
  return fetch(SUPABASE_URL + "/rest/v1/" + path, {
    headers: { apikey: PUBLISHABLE_KEY, ...extraHeaders },
  });
}

export const TYPE_LABEL = { eco: "еко", war: "боєць", mixed: "змішаний" };
export const ROLE_LABEL = { manager: "менеджер", owner: "власник фабрики" };

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
