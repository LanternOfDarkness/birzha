// Чиста логіка біржі: розбір посилання, читання API гри, перевірка донату.
// Без залежностей від Deno чи Supabase, щоб тестувати в Node.

export const UA_COUNTRY = "6813b6d546e731854c7ac865";
export const MIN_MANAGER_LEVEL = 10;
const API = "https://api2.warera.io/trpc/";
const ECO = new Set(["energy", "production", "companies", "management"]);

export type Player = {
  game_user_id: string;
  username: string;
  avatar_url: string | null;
  level: number;
  country_id: string;
  management: number;
  player_type: "eco" | "war" | "mixed";
};

export class UserError extends Error {}

export function parseProfileId(input: unknown): string {
  const s = String(input ?? "").trim();
  const m = s.match(/(?:^|\/user\/)([0-9a-f]{24})(?:[/?#]|$)/i);
  if (!m) throw new UserError("Вставте посилання на профіль: https://app.warera.io/user/<id>");
  return m[1].toLowerCase();
}

export function cleanTelegram(input: unknown): string | null {
  const s = String(input ?? "").trim().replace(/^https?:\/\/t\.me\//i, "").replace(/^@/, "");
  if (!s) return null;
  if (!/^[A-Za-z0-9_]{5,32}$/.test(s)) throw new UserError("Telegram: 5–32 латинських літер, цифр або _");
  return "@" + s;
}

export function cleanRate(input: unknown): number | null {
  if (input === null || input === undefined || input === "") return null;
  const n = Number(input);
  if (!Number.isFinite(n) || n < 0 || n > 1000) throw new UserError("Ставка має бути числом від 0");
  return Math.round(n * 1000) / 1000;
}

export function cleanRole(input: unknown): "manager" | "owner" {
  if (input === "manager" || input === "owner") return input;
  throw new UserError("Оберіть роль: менеджер або власник фабрики");
}

type Fetch = typeof fetch;

export async function trpc(fetchFn: Fetch, proc: string, input: unknown, apiKey?: string) {
  const url = API + proc + "?input=" + encodeURIComponent(JSON.stringify(input));
  const headers: Record<string, string> = { "User-Agent": "birzha-site/1.0" };
  if (apiKey) headers["x-api-key"] = apiKey;
  const r = await fetchFn(url, { headers });
  if (r.status === 404 || r.status === 400) throw new UserError("Такого гравця в грі не знайдено");
  if (!r.ok) throw new Error(`WarEra API ${proc}: HTTP ${r.status}`);
  const j = await r.json();
  if (!j?.result?.data) throw new UserError("Такого гравця в грі не знайдено");
  return j.result.data;
}

export function toPlayer(u: any): Player {
  const sk = u.skills ?? {};
  const tc = (n: number) => (n * (n + 1)) / 2;
  let tot = 0, eco = 0;
  for (const [k, v] of Object.entries<any>(sk)) {
    const pts = tc(v?.level ?? 0);
    tot += pts;
    if (ECO.has(k)) eco += pts;
  }
  const share = tot ? eco / tot : 0;
  return {
    game_user_id: u._id,
    username: u.username,
    avatar_url: u.avatarUrl ?? null,
    level: u.leveling?.level ?? 0,
    country_id: u.country ?? "",
    management: sk.management?.value ?? 1,
    player_type: share >= 0.5 ? "eco" : share >= 0.25 ? "mixed" : "war",
  };
}

export async function loadPlayer(fetchFn: Fetch, id: string, apiKey?: string): Promise<Player> {
  return toPlayer(await trpc(fetchFn, "user.getUserById", { userId: id }, apiKey));
}

export function checkEligible(p: Player, role: "manager" | "owner") {
  if (p.country_id !== UA_COUNTRY) throw new UserError("Біржа поки приймає лише громадян України");
  if (role === "manager" && p.level < MIN_MANAGER_LEVEL)
    throw new UserError(`Посада менеджера відкривається з ${MIN_MANAGER_LEVEL} рівня, у вас ${p.level}`);
}

// Випадкова сума 0.100–0.200, якої ще немає серед активних заявок гравця.
export function pickAmount(taken: number[], rnd = Math.random): number {
  const used = new Set(taken.map((a) => Math.round(a * 1000)));
  const free: number[] = [];
  for (let m = 100; m <= 200; m++) if (!used.has(m)) free.push(m);
  if (!free.length) throw new UserError("Забагато відкритих заявок, спробуйте завтра");
  return free[Math.floor(rnd() * free.length)] / 1000;
}

// Шукає донат державі Україна від гравця на точну суму після створення заявки.
export async function findDonation(
  fetchFn: Fetch, userId: string, amount: number, since: Date, apiKey: string,
): Promise<{ id: string; at: string } | null> {
  const d = await trpc(fetchFn, "transaction.getPaginatedTransactions",
    { userId, transactionType: "donation", limit: 50 }, apiKey);
  for (const t of d.items ?? []) {
    if (t.buyerId !== userId) continue;
    if (t.sellerCountryId !== UA_COUNTRY) continue;
    if (Math.abs(Number(t.money) - amount) > 0.0005) continue;
    if (new Date(t.createdAt) < since) continue;
    return { id: t._id, at: t.createdAt };
  }
  return null;
}
