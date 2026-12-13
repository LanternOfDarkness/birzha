"""Щоденне оновлення посад менеджерів через API гри (без браузерного скану).

1. Усі громадяни України (user.getUsersByCountry) → їхні фабрики (company.getCompanies).
2. Для кожної фабрики manager.getByCompanyId (недокументований метод, дозволений ldy 2026-12-05;
   працює лише на api2 з ключем).
3. Учасникам біржі записує, де вони менеджери і скільки заробляють; пари з підбору, де учасник
   уже в запропонованого власника, стають «призначено».
4. Знімок по країні → таблиця daily_stats (лише для адміна).

   Вакансії менеджерів на фабриках без менеджера (managerOffer.getByCompanyId) → vacancies,
   ринкова ставка менеджера (managerOffer.getWageStats); обидва методи недокументовані, дозвіл ldy 2026-12-05.
   Публічні цифри по країні → country_stats (блок «Україна зараз» на головній).

Запуск лише локально, коли захочете оновити (ключі з D:/Projects/warera/.env, у GitHub їх немає).
Ключі ніколи не друкуються.

    python scripts/birzha_daily.py              # повний прохід (~30 хв через ліміт 100 запитів/хв)
    python scripts/birzha_daily.py --owners 10  # перші 10 громадян, без запису (тест)
"""
import json, os, sys, time, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timezone
from pathlib import Path

API = "https://api2.warera.io/trpc/"
SUPABASE = "https://ydvvuckvlehvmxittbvr.supabase.co"
UA = "6813b6d546e731854c7ac865"
PAUSE = 0.62  # ≈ 97 запитів на хвилину при ліміті 100


def key(name):
    if os.environ.get(name):
        return os.environ[name]
    for env in (Path(__file__).resolve().parents[2] / ".env", Path(".env")):
        if env.exists():
            for l in env.read_text(encoding="utf-8").splitlines():
                if l.startswith(name + "="):
                    return l.split("=", 1)[1].strip()
    sys.exit(f"Немає {name} (змінна середовища або .env)")


WARERA_KEY = key("WARERA_API_KEY")
_last = [0.0]


def game(proc, inp):
    for attempt in range(6):
        wait = PAUSE - (time.time() - _last[0])
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.time()
        url = API + proc + "?input=" + urllib.parse.quote(json.dumps(inp))
        req = urllib.request.Request(url, headers={"x-api-key": WARERA_KEY, "User-Agent": "birzha-daily/1.0"})
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                return json.loads(r.read())["result"]["data"]
        except urllib.error.HTTPError as e:
            if e.code == 429 or e.code >= 500:
                time.sleep(15 * (attempt + 1))
                continue
            raise
        except (urllib.error.URLError, TimeoutError):
            time.sleep(10 * (attempt + 1))
    raise RuntimeError(f"{proc}: не вдалося після 6 спроб")


def db(method, path, body=None, prefer=None):
    k = key("SUPABASE_SECRET_KEY")
    h = {"apikey": k, "Content-Type": "application/json"}
    if prefer:
        h["Prefer"] = prefer
    req = urllib.request.Request(SUPABASE + "/rest/v1/" + path, method=method, headers=h,
                                 data=json.dumps(body).encode() if body is not None else None)
    with urllib.request.urlopen(req, timeout=40) as r:
        t = r.read().decode()
        return json.loads(t) if t else None


def citizens():
    ids, cur = [], None
    while True:
        inp = {"countryId": UA, "limit": 100}
        if cur:
            inp["cursor"] = cur
        d = game("user.getUsersByCountry", inp)
        ids += [u["_id"] for u in d["items"]]
        cur = d.get("nextCursor")
        if not cur or not d["items"]:
            return ids


def companies(uid):
    out, cur = [], None
    while True:
        inp = {"userId": uid, "perPage": 50}
        if cur:
            inp["cursor"] = cur
        d = game("company.getCompanies", inp)
        out += d.get("items", [])
        cur = d.get("nextCursor")
        if not cur:
            return out


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    test = "--owners" in sys.argv
    limit = int(sys.argv[sys.argv.index("--owners") + 1]) if test else None
    day = datetime.now(timezone.utc).date().isoformat()
    t0 = time.time()

    people = citizens()
    ua = set(people)

    # Активність: заходили за 72 год; з них працювали за 48 год (у будь-кого, зокрема в себе).
    now = datetime.now(timezone.utc)
    hours = lambda s: (now - datetime.fromisoformat(s.replace("Z", "+00:00"))).total_seconds() / 3600 if s else 1e9
    active = worked = lvl10 = 0
    lite = {}  # uid -> (нік, заходив за 72 год)
    for uid in (people[:limit] if limit else people):
        u = game("user.getUserLite", {"userId": uid})
        dates = u.get("dates") or {}
        on = hours(dates.get("lastConnectionAt")) <= 72
        lite[uid] = (u.get("username"), on)
        lvl10 += ((u.get("leveling") or {}).get("level") or 0) >= 10  # з 10 рівня відкривається посада менеджера
        if on:
            active += 1
            worked += hours(dates.get("lastWorkAt")) <= 48
    print(f"  активних {active}, працювали за 48 год {worked}, {time.time() - t0:.0f} с", flush=True)
    owners = people[:limit] if limit else people
    posts = []  # одна посада на менеджера
    offers = []  # відкриті вакансії менеджера (managerOffer.getByCompanyId, дозвіл ldy 2026-12-05)
    n_comp = 0
    for i, uid in enumerate(owners, 1):
        for cid in companies(uid):
            n_comp += 1
            m = game("manager.getByCompanyId", {"companyId": cid})
            if m:
                posts.append({"company": cid, "owner": m.get("employer") or uid, "manager": m["user"],
                              "wage": float(m.get("hourlyWage") or 0),
                              "value": int(round((m.get("productionBonusPercent") or 0) / 2)),
                              "inactive": bool(m.get("isInactive")), "ua": m["user"] in ua})
            else:
                o = game("managerOffer.getByCompanyId", {"companyId": cid})
                if o:
                    offers.append({"company": cid, "owner": o.get("user") or uid, "offer": o})
        if i % 25 == 0:
            print(f"  {i}/{len(owners)} громадян, фабрик {n_comp}, менеджерів {len(posts)}, вакансій {len(offers)}, {time.time() - t0:.0f} с", flush=True)

    # Локальна копія всіх посад: хто де менеджер (для ручних перевірок і birzha_article.py).
    # Тестовий прохід пише в *_test.json, щоб не затерти повний знімок дня.
    scans = Path(__file__).resolve().parents[2] / "scans" / "managers"
    sfx = "_test" if test else ""
    (scans / f"posts_{day}{sfx}.json").write_text(json.dumps(posts, ensure_ascii=False, indent=1), encoding="utf-8")

    ua_m = [p for p in posts if p["manager"] in ua]
    fo_m = [p for p in posts if p["manager"] not in ua]
    data = {
        "citizens": len(people), "owners_scanned": len(owners), "companies": n_comp,
        "active_citizens": active, "worked_48h": worked, "idle_48h": active - worked, "level10": lvl10,
        "managed": len(posts), "managed_ua": len(ua_m), "managed_foreign": len(fo_m),
        "inactive_managers": sum(p["inactive"] for p in posts),
        "pay_ua_per_day": round(sum(p["wage"] for p in ua_m) * 24, 1),
        "pay_foreign_per_day": round(sum(p["wage"] for p in fo_m) * 24, 1),
        "vacancies": len(offers),
        "seconds": round(time.time() - t0),
    }
    ws = game("managerOffer.getWageStats", {}) or {}
    rng = ws.get("allowedRange") or {}
    data.update({"wage_min": rng.get("min"), "wage_avg": rng.get("average"), "wage_max": rng.get("max"),
                 "wage_top": ws.get("topOffer")})
    # Вакансії з назвами фабрик і власників (у базу йдуть нижче, локальна копія — для статті).
    vac = []
    for v in offers:
        o, c = v["offer"], game("company.getById", {"companyId": v["company"]})
        if v["owner"] not in lite:
            u = game("user.getUserLite", {"userId": v["owner"]})
            lite[v["owner"]] = (u.get("username"), hours((u.get("dates") or {}).get("lastConnectionAt")) <= 72)
        name, on = lite[v["owner"]]
        vac.append({"company_id": v["company"], "owner_id": v["owner"], "owner_name": name, "owner_active": on,
                    "factory": c.get("name"), "item_code": c.get("itemCode"),
                    "rate_mgmt": o.get("rateManagement") or 0, "max_wage": o.get("maxHourlyWage") or 0,
                    "min_mgmt": o.get("minManagement"), "ua_only": o.get("citizenship") == UA,
                    "posted_at": o.get("createdAt"), "seen": day})
    (scans / f"vacancies_{day}{sfx}.json").write_text(json.dumps(vac, ensure_ascii=False, indent=1), encoding="utf-8")
    (scans / f"country_{day}{sfx}.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(data, ensure_ascii=False))
    if test:
        print("(--owners: тест, у базу нічого не записано)")
        return

    # Учасники біржі: де менеджери зараз.
    apps = db("GET", "applicants?select=game_user_id,status,mgr_owner_id,mgr_factory,mgr_prod") or []
    by_mgr = {p["manager"]: p for p in ua_m}
    names = {}
    placed = 0
    for a in apps:
        p = by_mgr.get(a["game_user_id"])
        if p:
            placed += 1
            if p["owner"] not in names:
                names[p["owner"]] = game("user.getUserLite", {"userId": p["owner"]})["username"]
            same = a.get("mgr_owner_id") == p["owner"]
            factory = a["mgr_factory"] if same and a.get("mgr_factory") else game("company.getById", {"companyId": p["company"]})["name"]
            upd = {"mgr_owner_id": p["owner"], "mgr_owner_name": names[p["owner"]], "mgr_factory": factory,
                   "mgr_value": p["value"], "mgr_pay_per_hour": p["wage"], "mgr_seen": day,
                   "mgr_prod": a.get("mgr_prod") if same else None}
            if a["status"] == "verified":
                upd["status"] = "placed"
        else:
            upd = {k: None for k in ("mgr_owner_id", "mgr_owner_name", "mgr_factory", "mgr_value",
                                     "mgr_pay_per_hour", "mgr_seen", "mgr_prod")}
            if a["status"] == "placed":
                upd["status"] = "verified"
        db("PATCH", f"applicants?game_user_id=eq.{a['game_user_id']}", upd)

    # Пари з підбору, що вже виконані.
    done = 0
    for m in db("GET", "matches?select=week_start,game_user_id,owner_id&status=eq.proposed") or []:
        p = by_mgr.get(m["game_user_id"])
        if p and p["owner"] == m["owner_id"]:
            db("PATCH", f"matches?week_start=eq.{m['week_start']}&game_user_id=eq.{m['game_user_id']}", {"status": "done"})
            done += 1

    data["members"] = len(apps)
    data["members_managing"] = placed
    data["members_pay_per_day"] = round(sum(by_mgr[a["game_user_id"]]["wage"] for a in apps if a["game_user_id"] in by_mgr) * 24, 2)
    data["matches_done_today"] = done
    db("POST", "daily_stats?on_conflict=day", {"day": day, "data": data}, prefer="resolution=merge-duplicates")
    # Публічний знімок «Україна зараз» (лише цифри по країні).
    pub = {k: data[k] for k in ("citizens", "companies", "managed", "managed_ua", "managed_foreign",
                                "inactive_managers", "pay_ua_per_day", "pay_foreign_per_day",
                                "active_citizens", "worked_48h", "idle_48h",
                                "vacancies", "wage_min", "wage_avg", "wage_max", "wage_top")}
    db("POST", "country_stats?on_conflict=day", {"day": day, **pub}, prefer="resolution=merge-duplicates")
    # Вакансії: список у базі повністю замінюємо свіжим.
    db("DELETE", "vacancies?company_id=not.is.null")
    if vac:
        db("POST", "vacancies", vac)
    print(f"Записано: учасників {len(apps)} (менеджерів {placed}), виконаних пар {done}, вакансій {len(vac)}, daily_stats[{day}]")


if __name__ == "__main__":
    main()
