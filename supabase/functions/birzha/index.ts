// Серверна функція біржі: POST з JSON {action, ...}.
//   preview  {profile}                         → дані гравця з гри
//   register {profile, role, min_rate, telegram} → нова заявка і сума донату
//   check    {claim_id}                         → чи прийшов донат; якщо так, гравець підтверджений
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  checkEligible, cleanRate, cleanRole, cleanTelegram, findDonation, loadPlayer,
  parseProfileId, pickAmount, UserError,
} from "./logic.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const API_KEY = Deno.env.get("WARERA_API_KEY") ?? "";
const MAX_OPEN_CLAIMS = 5;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

async function preview(b: any) {
  const p = await loadPlayer(fetch, parseProfileId(b.profile), API_KEY || undefined);
  return { player: p };
}

async function register(b: any) {
  const id = parseProfileId(b.profile);
  const role = cleanRole(b.role);
  const telegram = cleanTelegram(b.telegram);
  const min_rate = cleanRate(b.min_rate);
  const player = await loadPlayer(fetch, id, API_KEY || undefined);
  checkEligible(player, role);

  await db.from("claims").delete().lt("expires_at", new Date().toISOString());
  const { data: open, error: e1 } = await db.from("claims").select("amount").eq("game_user_id", id);
  if (e1) throw e1;
  if ((open?.length ?? 0) >= MAX_OPEN_CLAIMS) throw new UserError("Забагато відкритих заявок, спробуйте завтра");
  const amount = pickAmount((open ?? []).map((r) => Number(r.amount)));

  const { data: claim, error: e2 } = await db.from("claims")
    .insert({ game_user_id: id, amount, role, min_rate, telegram })
    .select("id, amount, expires_at").single();
  if (e2) throw e2;
  return { claim_id: claim.id, amount: Number(claim.amount), expires_at: claim.expires_at, player };
}

async function check(b: any) {
  if (!API_KEY) throw new Error("WARERA_API_KEY is not set");
  const { data: claim, error } = await db.from("claims").select("*").eq("id", String(b.claim_id ?? "")).maybeSingle();
  if (error || !claim) throw new UserError("Заявку не знайдено. Зареєструйтеся ще раз");
  if (new Date(claim.expires_at) < new Date()) throw new UserError("Час на донат минув. Зареєструйтеся ще раз");

  const don = await findDonation(fetch, claim.game_user_id, Number(claim.amount), new Date(claim.created_at), API_KEY);
  if (!don) return { verified: false };

  const player = await loadPlayer(fetch, claim.game_user_id, API_KEY);
  const { data: old } = await db.from("applicants").select("status").eq("game_user_id", player.game_user_id).maybeSingle();
  const now = new Date().toISOString();
  const { error: e3 } = await db.from("applicants").upsert({
    ...player,
    role: claim.role, min_rate: claim.min_rate, telegram: claim.telegram,
    status: old?.status === "placed" ? "placed" : "verified",
    verified_at: now, refreshed_at: now,
  });
  if (e3) throw e3;
  await db.from("claims").delete().eq("game_user_id", claim.game_user_id);
  return { verified: true, player };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    const b = await req.json().catch(() => ({}));
    if (b.action === "preview") return json(await preview(b));
    if (b.action === "register") return json(await register(b));
    if (b.action === "check") return json(await check(b));
    return json({ error: "Невідома дія" }, 400);
  } catch (e) {
    if (e instanceof UserError) return json({ error: e.message }, 400);
    console.error(e);
    return json({ error: "Помилка сервера, спробуйте пізніше" }, 500);
  }
});
