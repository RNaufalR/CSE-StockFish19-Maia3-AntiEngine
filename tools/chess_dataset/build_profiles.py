#!/usr/bin/env python3
"""Build per-player human-move profiles from the local dataset (scrap.md data).

Two phases:
  extract   - aggregates + TRAIN position priors (early games) and a
              validation job list (late games) for Maia policy inference.
  finalize  - after validation policies exist, fit the empirical-blend weight
              (beta) per player by held-out log-likelihood, then rebuild priors
              from ALL games and write the extension profile file
              (src/lib/maia3/player-profiles.json) + a human-readable summary.

Profiles are empirical aggregates only (move frequencies per position,
clock/accuracy/aggression statistics). No per-game raw data is exported.
"""
import argparse
import json
import math
import sqlite3
import statistics
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

SLUGS = ["witty_alien", "masruri", "gothamchess", "seanwinshand"]
DISPLAY = {
    "witty_alien": "Witty Alien (CM)",
    "masruri": "Masruri (IM)",
    "gothamchess": "GothamChess (IM)",
    "seanwinshand": "Sean Winshand (GM)",
}
MIN_TRAIN_COUNT = {"witty_alien": 30, "gothamchess": 30, "seanwinshand": 30, "masruri": 3}
FINAL_MIN_COUNT = {"witty_alien": 30, "gothamchess": 30, "seanwinshand": 30, "masruri": 2}
MAX_PRIOR_KEYS = 15000
VALIDATION_CAP = 800
EPS = 0.01


def pos_key4(fen):
    return " ".join(str(fen or "").split(" ")[:4])


def connect(data_dir):
    conn = sqlite3.connect(str(Path(data_dir) / "players.db"))
    conn.row_factory = sqlite3.Row
    return conn


def mean(xs):
    xs = [x for x in xs if x is not None]
    return round(sum(xs) / len(xs), 4) if xs else None


def pct(xs, p):
    xs = sorted(x for x in xs if x is not None)
    if not xs:
        return None
    k = min(len(xs) - 1, max(0, int(round((p / 100) * (len(xs) - 1)))))
    return xs[k]


def player_aggregates(conn, slug):
    games = conn.execute("SELECT * FROM games WHERE player_slug=? ORDER BY end_time", (slug,)).fetchall()
    acc_by_tc = {}
    acc_by_band = defaultdict(list)
    acc_all = []
    for g in games:
        is_white = (g["white_username"] or "").lower() == slug.lower()
        acc = g["accuracy_white"] if is_white else g["accuracy_black"]
        rating = g["white_rating"] if is_white else g["black_rating"]
        if acc is not None:
            acc_all.append(acc)
            acc_by_tc.setdefault(g["time_class"] or "?", []).append(acc)
            if rating:
                band = "<1500" if rating < 1500 else ("1500-1800" if rating < 1800 else ("1800-2100" if rating < 1800 + 300 else ("2100-2400" if rating < 2400 else "2400+")))
                acc_by_band[band].append(acc)
    # target-move style stats (single streamed pass)
    n = cap = chk = cast = promo = 0
    think_phase = defaultdict(list)
    think_bucket = defaultdict(list)
    for m in conn.execute(
        "SELECT m.ply, m.clk_ms, m.think_ms, m.is_capture, m.is_check, m.is_castling, m.is_promotion "
        "FROM moves m JOIN games g ON g.url=m.game_url WHERE g.player_slug=? AND m.is_target_move=1", (slug,)):
        n += 1
        cap += m["is_capture"] or 0
        chk += m["is_check"] or 0
        cast += m["is_castling"] or 0
        promo += m["is_promotion"] or 0
        if m["think_ms"] is not None:
            ph = "opening" if m["ply"] <= 10 else ("middlegame" if m["ply"] <= 40 else "endgame")
            think_phase[ph].append(m["think_ms"])
        if m["clk_ms"] is not None and m["think_ms"] is not None:
            c = m["clk_ms"]
            bucket = "<5s" if c < 5000 else ("5-20s" if c < 20000 else ("20-60s" if c < 60000 else "60s+"))
            think_bucket[bucket].append(m["think_ms"])
    return {
        "games": len(games),
        "accuracy_overall": mean(acc_all),
        "accuracy_coverage_n": len(acc_all),
        "accuracy_by_tc": {k: {"mean": mean(v), "n": len(v)} for k, v in sorted(acc_by_tc.items())},
        "accuracy_by_rating_band": {k: {"mean": mean(v), "n": len(v)} for k, v in sorted(acc_by_band.items())},
        "target_moves": n,
        "capture_rate": round(cap / n, 4) if n else None,
        "check_rate": round(chk / n, 4) if n else None,
        "castling_rate": round(cast / n, 4) if n else None,
        "promotion_rate": round(promo / n, 5) if n else None,
        "think_ms_by_phase": {ph: {"n": len(think_phase.get(ph, [])), "mean": mean(think_phase.get(ph, [])),
                                   "median": pct(think_phase.get(ph, []), 50)} for ph in ("opening", "middlegame", "endgame")},
        "think_ms_by_clock_bucket": {b: {"n": len(think_bucket.get(b, [])), "median": pct(think_bucket.get(b, []), 50)}
                                     for b in ("<5s", "5-20s", "20-60s", "60s+")},
        "data_quality": "low (tiny Chess.com archive)" if slug == "masruri" else "ok",
    }


def derived_params(agg):
    """HumanLayer style parameters derived from a player's real statistics.

    - drop_mul: error tolerance scales with capture aggression (players who
      capture/check often tolerate larger win% drops when slipping).
    - temp_mul: more accurate players sample closer to their stable choices.
    - policy_boost: weight of the (Maia+empirical) policy in calibrated choice;
      players whose moves are more predictable from position priors get more.
    """
    cap_rate = agg.get("capture_rate") or 0.12
    acc = agg.get("accuracy_overall")
    drop_mul = round(min(1.3, max(0.8, 0.85 + (cap_rate - 0.12) * 1.6)), 3)
    if acc is None or agg.get("accuracy_coverage_n", 0) < 100:
        temp_mul = 1.0
    else:
        temp_mul = round(min(1.3, max(0.7, 1.15 - (acc - 75) * 0.01)), 3)
    return {"drop_mul": drop_mul, "temp_mul": temp_mul, "policy_boost": None}  # set from fitted beta in finalize


def build_priors(conn, slug, max_end_time=None, min_count=30):
    """Empirical move frequencies per 4-field position key from target moves."""
    counters = {}
    totals = Counter()
    q = ("SELECT m.fen_before, m.uci FROM moves m JOIN games g ON g.url=m.game_url "
         "WHERE g.player_slug=? AND m.is_target_move=1")
    params = [slug]
    if max_end_time is not None:
        q += " AND g.end_time < ?"
        params.append(max_end_time)
    for fen_before, uci in conn.execute(q, params):
        key = pos_key4(fen_before)
        c = counters.get(key)
        if c is None:
            c = Counter()
            counters[key] = c
        c[uci] += 1
        totals[key] += 1
    priors = {}
    for key, total in totals.items():
        if total < min_count:
            continue
        c = counters[key]
        top = c.most_common(4)
        priors[key] = {mv: round(cnt / total, 4) for mv, cnt in top if cnt / total >= 0.03}
    if len(priors) > MAX_PRIOR_KEYS:
        ranked = sorted(priors.items(), key=lambda kv: -totals[kv[0]])[:MAX_PRIOR_KEYS]
        priors = dict(ranked)
    return priors, totals


def cmd_extract(args):
    import chess
    data_dir = Path(args.data_dir)
    conn = connect(data_dir)
    jobs = []
    meta = {}
    for slug in SLUGS:
        agg = player_aggregates(conn, slug)
        meta[slug] = agg
        # time split: train = earliest 85% of games, validation = rest
        times = [r[0] for r in conn.execute(
            "SELECT end_time FROM games WHERE player_slug=? AND end_time IS NOT NULL ORDER BY end_time", (slug,))]
        cutoff = times[min(len(times) - 1, int(len(times) * 0.85))] if times else None
        train_priors, _tot = build_priors(conn, slug, max_end_time=cutoff, min_count=MIN_TRAIN_COUNT[slug])
        meta[slug]["train_cutoff_end_time"] = cutoff
        meta[slug]["train_prior_keys"] = len(train_priors)
        # validation jobs: target moves at/after cutoff whose key is in train priors
        taken = 0
        rows = conn.execute(
            "SELECT m.fen_before, m.uci, m.ply, m.clk_ms, g.url FROM moves m JOIN games g ON g.url=m.game_url "
            "WHERE g.player_slug=? AND m.is_target_move=1 AND g.end_time>=? ORDER BY g.end_time, m.ply",
            (slug, cutoff or 0))
        step = 1
        seen_matching = 0
        for fen_before, uci, ply, clk_ms, gurl in rows:
            key = pos_key4(fen_before)
            if key not in train_priors:
                continue
            seen_matching += 1
            if seen_matching % step != 0:
                continue
            board = chess.Board(fen_before)
            legal = [mv.uci() for mv in board.legal_moves]
            if uci not in legal:
                continue
            jobs.append({"slug": slug, "game_url": gurl, "ply": ply, "fen": fen_before,
                         "legal": legal, "played_uci": uci, "clk_ms": clk_ms})
            taken += 1
            if taken >= VALIDATION_CAP:
                break
            if taken == VALIDATION_CAP // 2:
                step = 2  # thin the tail so the sample spans the validation window
        meta[slug]["validation_jobs"] = taken
        # save train priors locally for the finalize step (not shipped)
        (data_dir / f"train_priors_{slug}.json").write_text(json.dumps(train_priors), encoding="utf-8")
        print(f"[{slug}] games={agg['games']} acc={agg['accuracy_overall']} cap_rate={agg['capture_rate']} "
              f"train_keys={len(train_priors)} val_jobs={taken}", flush=True)
    (data_dir / "validation_jobs.jsonl").write_text(
        "\n".join(json.dumps(j) for j in jobs) + "\n", encoding="utf-8")
    (data_dir / "profile_meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print(f"wrote {len(jobs)} validation jobs + meta to {data_dir}", flush=True)
    conn.close()


def fit_beta(slug, jobs, maia_by_key, train_priors):
    """Grid-search beta maximizing held-out log-likelihood of played moves.

    blended(m) ∝ maia_p(m) * (emp_p(m) + EPS)^beta ; beta=0 is Maia-only.
    Returns (best_beta, {beta: mean_loglik}).
    """
    scored = {b: [] for b in [0, 0.25, 0.5, 0.75, 1.0, 1.5, 2.0]}
    n = 0
    for job in jobs:
        if job["slug"] != slug:
            continue
        pol = maia_by_key.get((job["game_url"], job["ply"]))
        if not pol:
            continue
        emp = train_priors.get(pos_key4(job["fen"]), {})
        denom_maia = sum(max(p, 0.0) for p in pol.values()) or 1.0
        for beta, acc_list in scored.items():
            num = 0.0
            den = 0.0
            for mv, p in pol.items():
                w = (max(p, 0.0) / denom_maia) * ((emp.get(mv, 0.0) + EPS) ** beta)
                den += w
                if mv == job["played_uci"]:
                    num = w
            if den > 0 and num > 0:
                acc_list.append(math.log(num / den))
        n += 1
    means = {b: (round(sum(v) / len(v), 4) if v else None) for b, v in scored.items()}
    best_beta, best_val = 0.0, None
    for b, v in means.items():
        if v is not None and (best_val is None or v > best_val):
            best_beta, best_val = b, v
    return best_beta, means, n


def cmd_finalize(args):
    data_dir = Path(args.data_dir)
    repo_root = Path(args.repo_root)
    conn = connect(data_dir)
    meta = json.loads((data_dir / "profile_meta.json").read_text(encoding="utf-8"))
    jobs = [json.loads(l) for l in (data_dir / "validation_jobs.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
    maia_by_key = {}
    pol_path = data_dir / "maia_policies.jsonl"
    if pol_path.exists():
        for line in pol_path.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            r = json.loads(line)
            maia_by_key[(r["game_url"], r["ply"])] = r.get("policy") or {}
    profiles = {}
    summary_lines = ["# Profil Pemain Empiris — variabel human-move untuk Maia3/HumanLayer", "",
                     f"Dihasilkan dari dataset lokal ({now_iso()}). "
                     "Agregat saja; data per-game tetap lokal/gitignored.", ""]
    for slug in SLUGS:
        agg = meta[slug]
        train_priors = json.loads((data_dir / f"train_priors_{slug}.json").read_text(encoding="utf-8"))
        beta, means, n_val = fit_beta(slug, jobs, maia_by_key, train_priors)
        if n_val == 0:
            beta = 0.5  # default blend strength when no validation policies were available
            means = {"note": "no validation policies; beta default"}
        final_priors, _tot = build_priors(conn, slug, max_end_time=None, min_count=FINAL_MIN_COUNT[slug])
        params = derived_params(agg)
        # policy boost: players whose empirical priors are concentrated get more policy weight
        profiles[slug] = {
            "display": DISPLAY[slug],
            "games": agg["games"],
            "data_quality": agg.get("data_quality", "ok"),
            "accuracy_overall": agg.get("accuracy_overall"),
            "accuracy_coverage_n": agg.get("accuracy_coverage_n"),
            "accuracy_by_tc": agg.get("accuracy_by_tc"),
            "accuracy_by_rating_band": agg.get("accuracy_by_rating_band"),
            "capture_rate": agg.get("capture_rate"),
            "check_rate": agg.get("check_rate"),
            "castling_rate": agg.get("castling_rate"),
            "promotion_rate": agg.get("promotion_rate"),
            "think_ms_by_phase": agg.get("think_ms_by_phase"),
            "think_ms_by_clock_bucket": agg.get("think_ms_by_clock_bucket"),
            "beta_empirical_blend": beta,
            "beta_fit_loglik": means,
            "validation_n": n_val,
            "drop_mul": params["drop_mul"],
            "temp_mul": params["temp_mul"],
            "policy_boost": round(min(1.15, 1.0 + 0.1 * beta), 3),
            "position_priors": final_priors,
        }
        summary_lines += [
            f"## {DISPLAY[slug]} (`{slug}`)",
            f"- Game: {agg['games']} | akurasi keseluruhan: {agg['accuracy_overall']} (n={agg['accuracy_coverage_n']}) | kualitas data: {agg.get('data_quality')}",
            f"- Capture/check/castling rate: {agg.get('capture_rate')} / {agg.get('check_rate')} / {agg.get('castling_rate')}",
            f"- Prior posisi (≥{FINAL_MIN_COUNT[slug]}x muncul): {len(final_priors)} kunci",
            f"- Beta blend empiris (fit held-out): {beta} (n={n_val} posisi validasi)",
            f"- Parameter HumanLayer turunan: drop_mul={params['drop_mul']}, temp_mul={params['temp_mul']}",
            "",
        ]
        print(f"[{slug}] beta={beta} (val n={n_val}) priors={len(final_priors)} drop_mul={params['drop_mul']} temp_mul={params['temp_mul']}", flush=True)
    out_json = repo_root / "src" / "lib" / "maia3" / "player-profiles.json"
    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(profiles), encoding="utf-8")
    out_md = repo_root / "docs" / "dataset-reports" / "player-profiles.md"
    out_md.write_text("\n".join(summary_lines) + "\n", encoding="utf-8")
    print(f"wrote {out_json} ({out_json.stat().st_size} bytes) and {out_md}", flush=True)
    conn.close()


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--data-dir", required=True)
    ap.add_argument("--repo-root", default=str(Path(__file__).resolve().parents[2]))
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("extract")
    sub.add_parser("finalize")
    args = ap.parse_args()
    if args.cmd == "extract":
        cmd_extract(args)
    else:
        cmd_finalize(args)


if __name__ == "__main__":
    main()
