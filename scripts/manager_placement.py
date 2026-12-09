"""Чи стоять менеджери на найкращих фабриках своїх власників.

Для кожного громадянина України, у якого вже працює хоча б один менеджер:
  виграш від менеджера на фабриці = min(2% × рівень, 22%) × сума базового Prod працівників × 6 × цінність 1 pp
  (WORKER_MECHANICS.md 2026-11-16: відсоток менеджера діє на базовий виробіток працівників, двигун його не отримує).
Теоретичний оптимум: найсильніший менеджер на найсильнішу фабрику того ж власника (сортування — точний оптимум).
Практичний план: по одному ходу (на вільну фабрику або обмін двох), кожен ≥ MIN_STEP на день, найвигідніший першим.
Профіт = план − зараз. Зарплати менеджерів не змінюються. Менеджери на фабриках, яких немає у скані, лишаються на місці.

Джерела:
  * хто де менеджер — scans/managers/posts_<дата>.json (birzha_daily.py, manager.getByCompanyId, дозвіл ldy 2026-12-05);
  * Prod працівників — останній браузерний скан warera_managers.user.js (scans/managers/raw/ua_managers_*-merged.tsv),
    у API працівників немає;
  * назви й товари фабрик — company.getById; ціни — itemTrading.getPrices; рецепти — gameConfig.getGameConfig.

    python scripts/manager_placement.py            # останні posts і tsv → data/placement.json
Ключ API з D:/Projects/warera/.env, ніколи не друкується.
"""
import glob, json, re, sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from birzha_daily import game, companies  # той самий клієнт API з лімітом швидкості

ROOT = Path(__file__).resolve().parents[2]
SITE = Path(__file__).resolve().parents[1]
CAP = 22  # максимальний бонус менеджера, %
MIN_STEP = 0.1  # хід (перестановка чи обмін) має давати щонайменше стільки монет на день


def latest(pattern):
    files = sorted(glob.glob(str(ROOT / pattern)))
    if not files:
        sys.exit(f"Немає файлів {pattern}")
    return Path(files[-1])


def vpp_table():
    """Цінність 1 pp кожного товару: (ціна − куплені на ринку інгредієнти) / pp."""
    prices = game("itemTrading.getPrices", {})
    items = game("gameConfig.getGameConfig", {})["items"]
    out = {}
    for code, it in items.items():
        pp = it.get("productionPoints")
        if not pp or code not in prices:
            continue
        need = sum(q * prices.get(n, 0) for n, q in (it.get("productionNeeds") or {}).items())
        out[code] = max(prices[code] - need, 0) / pp
    return out


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    posts_path = latest("scans/managers/posts_*.json")
    tsv_path = latest("scans/managers/raw/ua_managers_*-merged.tsv")
    posts = json.loads(posts_path.read_text(encoding="utf-8"))
    lines = tsv_path.read_text(encoding="utf-8").splitlines()
    hdr = lines[1].split("\t")
    prod = {}  # (власник, назва фабрики) -> Prod; None, якщо назва повторюється
    for l in lines[2:]:
        r = dict(zip(hdr, l.split("\t")))
        if not r.get("factory"):
            continue
        k = (r["ownerId"], r["factory"])
        prod[k] = None if k in prod else int(r["prodSum"] or 0)

    vpp = vpp_table()
    by_owner = {}
    for p in posts:
        by_owner.setdefault(p["owner"], []).append(p)
    print(f"Власників із менеджером: {len(by_owner)}; посади {posts_path.name}, Prod {tsv_path.name}", flush=True)

    names = {}
    def name(uid):
        if uid not in names:
            names[uid] = game("user.getUserLite", {"userId": uid}).get("username") or uid
        return names[uid]

    cache_path = ROOT / "scans" / "managers" / f"companies_{datetime.now(timezone.utc).date().isoformat()}.json"
    cache = json.loads(cache_path.read_text(encoding="utf-8")) if cache_path.exists() else {}
    names.update(cache.pop("_names", {}))

    rows, skipped, unknown = [], 0, 0
    for i, (owner, ps) in enumerate(sorted(by_owner.items()), 1):
        facs = []
        if owner not in cache:
            cache[owner] = [{k: c.get(k) for k in ("_id", "name", "itemCode")}
                            for c in (game("company.getById", {"companyId": cid}) for cid in companies(owner))]
        for c in cache[owner]:
            cid = c["_id"]
            pr = prod.get((owner, c.get("name")))
            v = vpp.get(c.get("itemCode"), 0)
            facs.append({"id": cid, "name": c.get("name"), "item": c.get("itemCode"), "prod": pr,
                         "base": None if pr is None else round(pr * 6 * v, 3)})
        byid = {f["id"]: f for f in facs}
        mgrs = [{"id": p["manager"], "pct": min(2 * p["value"], CAP), "at": p["company"],
                 "wage": round(p["wage"] * 24, 2), "inactive": p["inactive"]} for p in ps]
        # Менеджер на фабриці, якої немає у скані (нова чи перейменована): лишаємо його на місці і цю фабрику не чіпаємо.
        unknown += sum(1 for m in mgrs if byid.get(m["at"], {}).get("base") is None)
        mgrs = [m for m in mgrs if byid.get(m["at"], {}).get("base") is not None]
        known = [f for f in facs if f["base"] is not None]
        if not mgrs:
            skipped += 1
            continue
        now = sum(m["pct"] / 100 * byid[m["at"]]["base"] for m in mgrs)

        # Теоретичний оптимум: менеджери за % ↓ на фабрики за цінністю ↓.
        pcts = sorted((m["pct"] for m in mgrs), reverse=True)
        bases = sorted((f["base"] for f in known), reverse=True)
        best = sum(p / 100 * b for p, b in zip(pcts, bases))

        # Практичний план: по одному ходу (перевести на вільну фабрику або обміняти двох),
        # кожен хід ≥ MIN_STEP на день; поки є такий хід, беремо найвигідніший.
        at = {m["id"]: m["at"] for m in mgrs}
        pct = {m["id"]: m["pct"] for m in mgrs}
        val = lambda mid, fid: pct[mid] / 100 * byid[fid]["base"]
        steps = []
        while True:
            taken = {f: mid for mid, f in at.items()}
            cand = []
            for a in at:
                for f in known:
                    fid = f["id"]
                    if fid == at[a]:
                        continue
                    b = taken.get(fid)
                    if b is None:
                        g = val(a, fid) - val(a, at[a])
                    else:
                        g = val(a, fid) + val(b, at[a]) - val(a, at[a]) - val(b, fid)
                    cand.append((g, a, b, fid))
            if not cand:
                break
            g, a, b, fid = max(cand, key=lambda x: x[0])
            if g < MIN_STEP:
                break
            steps.append((a, b, at[a], fid, g))
            if b is not None:
                at[b] = at[a]
            at[a] = fid
        plan = sum(val(mid, f) for mid, f in at.items())
        gain = plan - now
        start_at = {m["id"]: m["at"] for m in mgrs}
        moves = []
        for m in mgrs:
            if at[m["id"]] != start_at[m["id"]]:
                a, b = byid[start_at[m["id"]]], byid[at[m["id"]]]
                moves.append({"manager": name(m["id"]), "pct": m["pct"],
                              "from": a["name"], "from_item": a["item"], "from_prod": a["prod"],
                              "to": b["name"], "to_item": b["item"], "to_prod": b["prod"],
                              "gain": round(m["pct"] / 100 * (b["base"] - a["base"]), 2)})
        rows.append({"owner": name(owner), "owner_id": owner, "factories": len(facs), "managers": len(mgrs),
                     "now": round(now, 2), "best": round(best, 2), "gain": round(gain, 2), "moves": moves})
        if i % 10 == 0:
            print(f"  {i}/{len(by_owner)}", flush=True)

    cache["_names"] = names
    cache_path.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
    rows.sort(key=lambda r: -r["gain"])
    bad = [r for r in rows if r["moves"]]
    data = {
        "updated": datetime.now(timezone.utc).date().isoformat(),
        "posts_date": re.search(r"\d{4}-\d{2}-\d{2}", posts_path.name).group(0),
        "prod_date": re.search(r"\d{4}-\d{2}-\d{2}", tsv_path.name).group(0),
        "owners": len(rows), "owners_skipped": skipped, "managers_unknown": unknown,
        "managers": sum(r["managers"] for r in rows), "min_step": MIN_STEP,
        "owners_to_fix": len(bad), "moves": sum(len(r["moves"]) for r in bad),
        "now": round(sum(r["now"] for r in rows), 1), "best": round(sum(r["best"] for r in rows), 1),
        "gain": round(sum(r["gain"] for r in rows), 2),
        "gain_theory": round(sum(r["best"] - r["now"] for r in rows), 2),
        "vpp": {k: round(v, 4) for k, v in sorted(vpp.items())},
        "rows": rows,
    }
    (SITE / "data").mkdir(exist_ok=True)
    (SITE / "data" / "placement.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps({k: v for k, v in data.items() if k not in ("rows", "vpp")}, ensure_ascii=False))


if __name__ == "__main__":
    main()
