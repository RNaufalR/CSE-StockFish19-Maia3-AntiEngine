#!/usr/bin/env python3
"""Chess.com public-archive dataset builder for human-move calibration.

Implements scrap.md sections 1-6 + 8 using only the official public
Chess.com published-data API (no login, no private data, no bypass):

  scrape   - download monthly archives (incremental, ETag for current month,
             dedup by game URL) into SQLite + raw JSON cache
  parse    - reconstruct every ply (SAN/UCI/FEN/clock/material) with python-chess
  analyze  - per-player aggregates: repertoire, rating timeline, clock usage,
             official per-game accuracies, calibration hints for HumanLayer/Maia
  export-eval / import-eval - Stockfish evaluation jobs (see eval_worker.js)

Raw data (which contains real usernames) lives ONLY in the local data dir
(gitignored). Nothing here needs or stores any credential/session.
"""
import argparse
import io
import json
import os
import re
import sqlite3
import statistics
import sys
import time
import urllib.error
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

import chess
import chess.pgn

PLAYERS = {
    "witty_alien": {"username": "witty_alien", "display": "Witty Alien (CM Volen Dyulgerov)", "title": "CM"},
    "masruri": {"username": "masruri", "display": "Masruri Rahman (IM)", "title": "IM"},
    "gothamchess": {"username": "gothamchess", "display": "GothamChess (IM Levy Rozman)", "title": "IM"},
    "seanwinshand": {"username": "seanwinshand", "display": "Sean Winshand (GM)", "title": "GM"},
}
API_BASE = "https://api.chess.com/pub/player"
USER_AGENT = "CSE-StockFish19-Maia3-Dataset/1.0 (+https://github.com/RNaufalR/CSE-StockFish19-Maia3-AntiEngine; research)"
MATERIAL = {chess.PAWN: 100, chess.KNIGHT: 320, chess.BISHOP: 330, chess.ROOK: 500, chess.QUEEN: 900, chess.KING: 0}
CLK_RE = re.compile(r"\[%clk\s+([^\]]+)\]")


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def http_get(url, delay=1.0, etag=None):
    """GET JSON with polite delay + retry/backoff. Returns (obj, etag, not_modified)."""
    headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    if etag:
        headers["If-None-Match"] = etag
    last_err = None
    for attempt in range(5):
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=60) as resp:
                body = resp.read().decode("utf-8", errors="ignore")
                if delay:
                    time.sleep(delay)
                return json.loads(body), resp.headers.get("ETag"), False
        except urllib.error.HTTPError as e:
            last_err = e
            if e.code == 304:
                return None, etag, True
            if e.code == 429 or e.code >= 500:
                wait = e.headers.get("Retry-After") if e.headers else None
                wait_s = int(wait) if wait and str(wait).isdigit() else min(60, 2 ** attempt * 2)
                print(f"  HTTP {e.code} on {url} -> retry in {wait_s}s", flush=True)
                time.sleep(wait_s)
                continue
            raise
        except Exception as e:  # network hiccup: brief backoff then retry
            last_err = e
            time.sleep(min(30, 2 ** attempt))
    raise RuntimeError(f"GET failed after retries: {url} ({last_err})")


def db_connect(data_dir: Path):
    db_path = data_dir / "players.db"
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    # DELETE journal (not WAL) for safe use on FUSE/FAT storage.
    conn.execute("PRAGMA journal_mode=DELETE")
    conn.execute("PRAGMA synchronous=NORMAL")
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS players (
          slug TEXT PRIMARY KEY, username TEXT, display_name TEXT, title TEXT,
          joined_ts INTEGER, profile_json TEXT, fetched_at TEXT);
        CREATE TABLE IF NOT EXISTS archives (
          player_slug TEXT, year INTEGER, month INTEGER, url TEXT, etag TEXT,
          game_count INTEGER, fetched_at TEXT,
          PRIMARY KEY (player_slug, year, month));
        CREATE TABLE IF NOT EXISTS games (
          url TEXT PRIMARY KEY, uuid TEXT, player_slug TEXT, end_time INTEGER,
          date_str TEXT, utc_date TEXT, time_class TEXT, time_control TEXT, rated INTEGER,
          white_username TEXT, black_username TEXT, white_rating INTEGER, black_rating INTEGER,
          white_result TEXT, black_result TEXT, result TEXT, eco_code TEXT, eco_url TEXT,
          termination TEXT, accuracy_white REAL, accuracy_black REAL,
          initial_setup TEXT, final_fen TEXT, pgn TEXT, source_archive_url TEXT, fetched_at TEXT);
        CREATE INDEX IF NOT EXISTS idx_games_player ON games(player_slug, end_time);
        CREATE TABLE IF NOT EXISTS parsed_games (
          game_url TEXT PRIMARY KEY, ply_count INTEGER, clk_count INTEGER, error TEXT, parsed_at TEXT);
        CREATE TABLE IF NOT EXISTS moves (
          game_url TEXT, ply INTEGER, side TEXT, san TEXT, uci TEXT,
          fen_before TEXT, fen_after TEXT, clk_ms INTEGER, think_ms INTEGER,
          is_capture INTEGER, is_check INTEGER, is_castling INTEGER, is_promotion INTEGER,
          material_before_cp INTEGER, is_target_move INTEGER,
          PRIMARY KEY (game_url, ply));
        CREATE TABLE IF NOT EXISTS engine_evaluations (
          game_url TEXT, ply INTEGER, fen TEXT, best_move TEXT, best_cp INTEGER, best_mate INTEGER,
          played_uci TEXT, played_cp INTEGER, played_mate INTEGER, cpl INTEGER,
          depth INTEGER, engine TEXT, evaluated_at TEXT,
          PRIMARY KEY (game_url, ply, engine));
        """
    )
    return conn


def fetch_profile(conn, slug, cfg, delay):
    url = f"{API_BASE}/{cfg['username']}"
    data, _etag, _nm = http_get(url, delay=delay)
    conn.execute(
        "INSERT INTO players(slug,username,display_name,title,joined_ts,profile_json,fetched_at) VALUES (?,?,?,?,?,?,?) "
        "ON CONFLICT(slug) DO UPDATE SET username=excluded.username, display_name=excluded.display_name, title=excluded.title, "
        "joined_ts=excluded.joined_ts, profile_json=excluded.profile_json, fetched_at=excluded.fetched_at",
        (slug, data.get("username", cfg["username"]), cfg["display"], data.get("title") or cfg.get("title"),
         data.get("joined"), json.dumps(data), now_iso()),
    )
    conn.commit()
    print(f"[{slug}] profile: {data.get('name')} ({cfg['username']}) joined={data.get('joined')}", flush=True)


def cmd_scrape(args):
    data_dir = Path(args.data_dir)
    raw_dir = data_dir / "raw"
    data_dir.mkdir(parents=True, exist_ok=True)
    conn = db_connect(data_dir)
    slugs = args.players or list(PLAYERS.keys())
    for slug in slugs:
        cfg = PLAYERS[slug]
        username = cfg["username"]
        fetch_profile(conn, slug, cfg, args.delay)
        arch_url = f"{API_BASE}/{username}/games/archives"
        arch_data, _e, _nm = http_get(arch_url, delay=args.delay)
        archives = arch_data.get("archives", [])
        print(f"[{slug}] {len(archives)} monthly archives", flush=True)
        latest = archives[-1] if archives else None
        for idx, month_url in enumerate(archives):
            parts = month_url.rstrip("/").split("/")
            year, month = int(parts[-2]), int(parts[-1])
            raw_path = raw_dir / slug / f"{year:04d}-{month:02d}.json"
            is_latest = (month_url == latest)
            row = conn.execute(
                "SELECT etag FROM archives WHERE player_slug=? AND year=? AND month=?", (slug, year, month)
            ).fetchone()
            etag = row[0] if row else None
            if raw_path.exists() and not args.refresh and not is_latest:
                continue  # past months are immutable; cached raw copy is enough
            if raw_path.exists() and not args.refresh and is_latest and etag:
                data, _ne, not_mod = http_get(month_url, delay=args.delay, etag=etag)
                if not_mod:
                    print(f"[{slug}] {year}-{month:02d} unchanged (304)", flush=True)
                    continue
            else:
                data, new_etag, not_mod = http_get(month_url, delay=args.delay, etag=etag if is_latest else None)
                etag = new_etag or etag
            raw_path.parent.mkdir(parents=True, exist_ok=True)
            raw_path.write_text(json.dumps(data), encoding="utf-8")
            games = data.get("games", [])
            n_new = 0
            for g in games:
                pgn_text = g.get("pgn", "") or ""
                eco_code = None
                m = re.search(r'\[ECO "([^"]*)"\]', pgn_text)
                if m:
                    eco_code = m.group(1)
                term = re.search(r'\[Termination "([^"]*)"\]', pgn_text)
                cur = conn.execute(
                    "INSERT OR IGNORE INTO games(url,uuid,player_slug,end_time,date_str,utc_date,time_class,time_control,rated,"
                    "white_username,black_username,white_rating,black_rating,white_result,black_result,result,eco_code,eco_url,"
                    "termination,accuracy_white,accuracy_black,initial_setup,final_fen,pgn,source_archive_url,fetched_at) "
                    "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (
                        g.get("url"), g.get("uuid"), slug, g.get("end_time"),
                        (re.search(r'\[Date "([^"]*)"\]', pgn_text) or [None, None])[1],
                        (re.search(r'\[UTCDate "([^"]*)"\]', pgn_text) or [None, None])[1],
                        g.get("time_class"), g.get("time_control"), 1 if g.get("rated") else 0,
                        (g.get("white") or {}).get("username"), (g.get("black") or {}).get("username"),
                        (g.get("white") or {}).get("rating"), (g.get("black") or {}).get("rating"),
                        (g.get("white") or {}).get("result"), (g.get("black") or {}).get("result"),
                        (re.search(r'\[Result "([^"]*)"\]', pgn_text) or [None, None])[1],
                        eco_code, (g.get("eco") or None),
                        term.group(1) if term else None,
                        (g.get("accuracies") or {}).get("white"), (g.get("accuracies") or {}).get("black"),
                        g.get("initial_setup"), g.get("fen"), pgn_text, month_url, now_iso(),
                    ),
                )
                n_new += cur.rowcount
            conn.execute(
                "INSERT INTO archives(player_slug,year,month,url,etag,game_count,fetched_at) VALUES (?,?,?,?,?,?,?) "
                "ON CONFLICT(player_slug,year,month) DO UPDATE SET url=excluded.url, etag=excluded.etag, "
                "game_count=excluded.game_count, fetched_at=excluded.fetched_at",
                (slug, year, month, month_url, etag, len(games), now_iso()),
            )
            conn.commit()
            print(f"[{slug}] {year}-{month:02d}: {len(games)} games (+{n_new} new) [{idx+1}/{len(archives)}]", flush=True)
    total = conn.execute("SELECT COUNT(*) FROM games").fetchone()[0]
    print(f"scrape done. total games in db: {total}", flush=True)
    conn.close()


def parse_clk_ms(comment):
    if not comment:
        return None
    m = CLK_RE.search(comment)
    if not m:
        return None
    t = m.group(1).strip()
    try:
        if ":" in t:
            parts = t.split(":")
            if len(parts) == 3:
                h, mi, s = parts
                return int(round((int(h) * 3600 + int(mi) * 60 + float(s)) * 1000))
            if len(parts) == 2:
                mi, s = parts
                return int(round((int(mi) * 60 + float(s)) * 1000))
        return int(round(float(t) * 1000))
    except Exception:
        return None


def parse_increment_ms(time_control):
    if not time_control:
        return None
    tc = str(time_control).strip()
    # Daily/correspondence formats like "1/604800" (moves/seconds) have no increment.
    if "/" in tc and "+" not in tc:
        return None
    if "+" in tc:
        try:
            return int(round(float(tc.rsplit("+", 1)[1]) * 1000))
        except Exception:
            return None
    return 0


def material_cp(board):
    total = 0
    for pt, val in MATERIAL.items():
        total += val * (len(board.pieces(pt, chess.WHITE)) - len(board.pieces(pt, chess.BLACK)))
    return total


def cmd_parse(args):
    data_dir = Path(args.data_dir)
    conn = db_connect(data_dir)
    conn.execute("PRAGMA synchronous=OFF")  # bulk load; re-enabled implicitly on next connect
    if args.force:
        conn.execute("DELETE FROM parsed_games")
        conn.execute("DELETE FROM moves")
        conn.commit()
    rows = conn.execute(
        "SELECT url, player_slug, white_username, black_username, time_control, pgn FROM games "
        "WHERE url NOT IN (SELECT game_url FROM parsed_games) ORDER BY end_time"
    ).fetchall()
    print(f"parsing {len(rows)} games...", flush=True)
    done = errors = 0
    batch = []
    for r in rows:
        url = r["url"]
        try:
            game = chess.pgn.read_game(io.StringIO(r["pgn"] or ""))
            if game is None:
                raise ValueError("empty pgn")
            board = game.board()
            inc_ms = parse_increment_ms(r["time_control"])
            # Running material (white perspective, cp) updated incrementally per ply.
            mat_running = 0
            for _sq, _piece in board.piece_map().items():
                _v = MATERIAL.get(_piece.piece_type, 0)
                mat_running += _v if _piece.color == chess.WHITE else -_v
            target_slug = (r["player_slug"] or "").lower()
            prev_clk = {chess.WHITE: None, chess.BLACK: None}
            ply = 0
            clk_count = 0
            for node in game.mainline():
                move = node.move
                side = "w" if board.turn == chess.WHITE else "b"
                san = board.san(move)
                fen_before = board.fen()
                mat_before = mat_running
                captured_piece = board.piece_at(move.to_square)
                is_ep = board.is_en_passant(move)
                is_target = 1 if (target_slug and (
                    (side == "w" and (r["white_username"] or "").lower() == target_slug) or
                    (side == "b" and (r["black_username"] or "").lower() == target_slug))) else 0
                clk_ms = parse_clk_ms(node.comment)
                if clk_ms is not None:
                    clk_count += 1
                think_ms = None
                if clk_ms is not None and prev_clk[board.turn] is not None and inc_ms is not None:
                    think_ms = prev_clk[board.turn] - clk_ms + inc_ms
                    if think_ms < 0:
                        think_ms = 0
                if clk_ms is not None:
                    prev_clk[board.turn] = clk_ms
                is_cap = board.is_capture(move)
                is_cast = board.is_castling(move)
                is_promo = move.promotion is not None
                mover_color = board.turn
                board.push(move)
                is_check = board.is_check()
                # Incremental material update for the next ply.
                if is_cap:
                    if is_ep:
                        mat_running += 100 if mover_color == chess.WHITE else -100
                    elif captured_piece is not None:
                        _cv = MATERIAL.get(captured_piece.piece_type, 0)
                        mat_running += _cv if mover_color == chess.WHITE else -_cv
                if move.promotion:
                    _pv = MATERIAL.get(move.promotion, 0) - 100
                    mat_running += _pv if mover_color == chess.WHITE else -_pv
                ply += 1
                batch.append((url, ply, side, san, move.uci(), fen_before, board.fen(), clk_ms, think_ms,
                              1 if is_cap else 0, 1 if is_check else 0, 1 if is_cast else 0,
                              1 if is_promo else 0, mat_before, is_target))
            conn.executemany(
                "INSERT OR REPLACE INTO moves(game_url,ply,side,san,uci,fen_before,fen_after,clk_ms,think_ms,"
                "is_capture,is_check,is_castling,is_promotion,material_before_cp,is_target_move) "
                "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", batch)
            batch = []
            conn.execute(
                "INSERT OR REPLACE INTO parsed_games(game_url,ply_count,clk_count,error,parsed_at) VALUES (?,?,?,?,?)",
                (url, ply, clk_count, None, now_iso()))
            if done % 500 == 499:
                conn.commit()
                print(f"  parsed {done+1}...", flush=True)
            done += 1
        except Exception as e:
            errors += 1
            conn.execute(
                "INSERT OR REPLACE INTO parsed_games(game_url,ply_count,clk_count,error,parsed_at) VALUES (?,?,?,?,?)",
                (url, 0, 0, f"{type(e).__name__}: {e}"[:300], now_iso()))
    conn.commit()
    print(f"parse done: ok={done} errors={errors}", flush=True)
    conn.close()


def _mean(xs):
    xs = [x for x in xs if x is not None]
    return round(sum(xs) / len(xs), 2) if xs else None


def _pct(xs, p):
    xs = sorted(x for x in xs if x is not None)
    if not xs:
        return None
    k = min(len(xs) - 1, max(0, int(round((p / 100) * (len(xs) - 1)))))
    return xs[k]


def _result_for(row, slug):
    """Return 'win'/'draw'/'loss'/None from target perspective."""
    is_white = (row["white_username"] or "").lower() == slug.lower()
    res = (row["white_result"] if is_white else row["black_result"]) or ""
    res = res.lower()
    if res == "win":
        return "win"
    if res == "draw":
        return "draw"
    if res in ("checkmated", "resigned", "timeout", "abandoned") :
        return "loss"
    # Fall back to PGN result string.
    pr = row["result"] or ""
    if pr == "1/2-1/2":
        return "draw"
    if pr == "1-0":
        return "win" if is_white else "loss"
    if pr == "0-1":
        return "loss" if is_white else "win"
    return None


def cmd_analyze(args):
    data_dir = Path(args.data_dir)
    reports = data_dir / "reports"
    reports.mkdir(parents=True, exist_ok=True)
    conn = db_connect(data_dir)
    hints = {}
    for slug, cfg in PLAYERS.items():
        games = conn.execute("SELECT * FROM games WHERE player_slug=? ORDER BY end_time", (slug,)).fetchall()
        moves = conn.execute(
            "SELECT m.* FROM moves m JOIN games g ON g.url=m.game_url "
            "WHERE g.player_slug=? AND m.is_target_move=1", (slug,))  # streamed, not fetchall
        lines = [f"# {cfg['display']} — profil dataset ({cfg['username']})", "",
                 f"Total game ter-parse/di-DB: **{len(games)}**. Sumber: Chess.com published API. "
                 f"Dihasilkan: {now_iso()}.", ""]
        # totals by time class
        by_tc = defaultdict(list)
        for g in games:
            by_tc[g["time_class"] or "?"].append(g)
        lines.append("## Hasil per time control")
        lines.append("| TC | n | W | D | L | Win% (ex-draw ok) | Acc mean (n) |")
        lines.append("|---|---|---|---|---|---|---|")
        acc_by_tc = {}
        for tc in sorted(by_tc):
            gs = by_tc[tc]
            results = [_result_for(g, slug) for g in gs]
            w, d, l = results.count("win"), results.count("draw"), results.count("loss")
            accs = []
            for g in gs:
                a = g["accuracy_white"] if (g["white_username"] or "").lower() == slug.lower() else g["accuracy_black"]
                if a is not None:
                    accs.append(a)
            acc_by_tc[tc] = (_mean(accs), len(accs))
            wr = round(100 * w / (w + l), 1) if (w + l) else None
            lines.append(f"| {tc} | {len(gs)} | {w} | {d} | {l} | {wr if wr is not None else '-'} | "
                         f"{_mean(accs) if accs else '-'} (n={len(accs)}) |")
        lines.append("")
        # rating timeline monthly
        monthly = defaultdict(list)
        for g in games:
            rating = g["white_rating"] if (g["white_username"] or "").lower() == slug.lower() else g["black_rating"]
            if rating and g["utc_date"]:
                monthly[g["utc_date"][:7]].append(rating)
        if monthly:
            months = sorted(monthly)
            lines.append("## Timeline rating (mean per bulan, sampel)")
            lines.append(f"- Bulan pertama: {months[0]} (mean {_mean(monthly[months[0]])}, n={len(monthly[months[0]])})")
            lines.append(f"- Bulan terakhir: {months[-1]} (mean {_mean(monthly[months[-1]])}, n={len(monthly[months[-1]])})")
            lines.append(f"- Rating maksimum teramati: {max(max(v) for v in monthly.values())}")
            lines.append("")
        # clock stats for target moves
        lines.append("## Waktu pikir pemain target (dari [%clk], think = sisa_sebelum - sisa_sesudah + increment)")
        def phase(ply):
            return "opening" if ply <= 10 else ("middlegame" if ply <= 40 else "endgame")
        think_groups = defaultdict(list)
        clk_buckets = Counter()
        n_target_moves = 0
        for m in moves:
            n_target_moves += 1
            if m["clk_ms"] is not None:
                if m["clk_ms"] < 5000:
                    clk_buckets["<5s"] += 1
                elif m["clk_ms"] < 20000:
                    clk_buckets["5-20s"] += 1
                elif m["clk_ms"] < 60000:
                    clk_buckets["20-60s"] += 1
                else:
                    clk_buckets["60s+"] += 1
            if m["think_ms"] is not None:
                think_groups[phase(m["ply"])].append(m["think_ms"])
        for ph in ("opening", "middlegame", "endgame"):
            xs = think_groups.get(ph, [])
            if xs:
                lines.append(f"- {ph}: n={len(xs)} mean={_mean(xs)}ms median={_pct(xs, 50)}ms p90={_pct(xs, 90)}ms")
        if clk_buckets:
            lines.append(f"- Sisa jam saat melangkah: {dict(clk_buckets)} (n={sum(clk_buckets.values())})")
        lines.append("")
        # opening repertoire: first 8 ply SAN sequence by color of target
        seq_counter = defaultdict(Counter)
        eco_counter = Counter()
        for g in games:
            if g["eco_code"]:
                eco_counter[g["eco_code"]] += 1
        gmoves = conn.execute(
            "SELECT g.url, g.white_username, GROUP_CONCAT(m.san,' ') AS seq FROM games g "
            "JOIN moves m ON m.game_url=g.url WHERE g.player_slug=? GROUP BY g.url", (slug,)).fetchall()
        for row in gmoves:
            seqs = (row["seq"] or "").split(" ")[:8]
            color = "w" if (row["white_username"] or "").lower() == slug.lower() else "b"
            seq_counter[color][" ".join(seqs)] += 1
        lines.append("## Repertoar pembukaan (8 ply pertama, top 10 per warna)")
        for color in ("w", "b"):
            lines.append(f"### {'Putih' if color=='w' else 'Hitam'}")
            for seq, n in seq_counter[color].most_common(10):
                lines.append(f"- {n}x `{seq}`")
        if eco_counter:
            lines.append("")
            lines.append("Top ECO: " + ", ".join(f"{c} ({n}x)" for c, n in eco_counter.most_common(10)))
        lines.append("")
        lines.append("Catatan sampel: temuan dengan n<30 berkeyakinan rendah — jangan disimpulkan sebagai pola tetap.")
        (reports / f"{slug}.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
        # calibration hints JSON (aggregates only, safe to inspect/commit separately)
        acc_all = []
        acc_by_band = defaultdict(list)
        for g in games:
            rating = g["white_rating"] if (g["white_username"] or "").lower() == slug.lower() else g["black_rating"]
            acc = g["accuracy_white"] if (g["white_username"] or "").lower() == slug.lower() else g["accuracy_black"]
            if acc is None:
                continue
            acc_all.append(acc)
            if rating:
                band = "<1500" if rating < 1500 else ("1500-1800" if rating < 1800 else ("1800-2100" if rating < 2100 else ("2100-2400" if rating < 2400 else "2400+")))
                acc_by_band[band].append(acc)
        hints[slug] = {
            "games": len(games),
            "accuracy_overall_mean": _mean(acc_all),
            "accuracy_coverage": len(acc_all),
            "accuracy_by_rating_band": {k: {"mean": _mean(v), "n": len(v)} for k, v in sorted(acc_by_band.items())},
            "accuracy_by_time_class": {k: {"mean": v[0], "n": v[1]} for k, v in sorted(acc_by_tc.items())},
            "think_ms_by_phase": {ph: {"n": len(think_groups.get(ph, [])), "mean": _mean(think_groups.get(ph, [])),
                                       "median": _pct(think_groups.get(ph, []), 50)} for ph in ("opening", "middlegame", "endgame")},
            "remaining_clock_buckets": dict(clk_buckets),
            "top_eco": eco_counter.most_common(15),
        }
        print(f"[{slug}] report written ({len(games)} games, {n_target_moves} target moves)", flush=True)
    (reports / "calibration_hints.json").write_text(json.dumps(hints, indent=2), encoding="utf-8")
    print("wrote", reports / "calibration_hints.json", flush=True)
    conn.close()


def cmd_export_eval(args):
    data_dir = Path(args.data_dir)
    conn = db_connect(data_dir)
    rows = conn.execute(
        "SELECT m.game_url, m.ply, m.fen_before, m.uci FROM moves m JOIN games g ON g.url=m.game_url "
        "WHERE m.is_target_move=1 AND g.player_slug IN ({}) "
        "AND NOT EXISTS (SELECT 1 FROM engine_evaluations e WHERE e.game_url=m.game_url AND e.ply=m.ply) "
        "ORDER BY g.end_time LIMIT ?".format(",".join("?" * len(args.players))),
        (*args.players, args.limit)).fetchall() if args.players else []
    out = data_dir / "eval_jobs.jsonl"
    with out.open("w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps({"game_url": r["game_url"], "ply": r["ply"], "fen": r["fen_before"], "played_uci": r["uci"]}) + "\n")
    print(f"exported {len(rows)} eval jobs -> {out}", flush=True)
    conn.close()


def cmd_import_eval(args):
    data_dir = Path(args.data_dir)
    conn = db_connect(data_dir)
    path = data_dir / "eval_results.jsonl"
    n = 0
    with path.open(encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            r = json.loads(line)
            conn.execute(
                "INSERT OR REPLACE INTO engine_evaluations(game_url,ply,fen,best_move,best_cp,best_mate,played_uci,played_cp,played_mate,cpl,depth,engine,evaluated_at) "
                "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (r.get("game_url"), r.get("ply"), r.get("fen"), r.get("best_move"), r.get("best_cp"), r.get("best_mate"),
                 r.get("played_uci"), r.get("played_cp"), r.get("played_mate"), r.get("cpl"), r.get("depth"),
                 r.get("engine", "stockfish19-depth"), now_iso()))
            n += 1
    conn.commit()
    print(f"imported {n} evaluations", flush=True)
    conn.close()


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--data-dir", default=str(Path(__file__).resolve().parent / "data"))
    ap.add_argument("--delay", type=float, default=1.0, help="seconds between HTTP requests")
    sub = ap.add_subparsers(dest="cmd", required=True)
    p_scrape = sub.add_parser("scrape")
    p_scrape.add_argument("--players", nargs="+", choices=list(PLAYERS.keys()))
    p_scrape.add_argument("--refresh", action="store_true")
    p_parse = sub.add_parser("parse")
    p_parse.add_argument("--force", action="store_true")
    sub.add_parser("analyze")
    p_exp = sub.add_parser("export-eval")
    p_exp.add_argument("--players", nargs="+", choices=list(PLAYERS.keys()), default=list(PLAYERS.keys()))
    p_exp.add_argument("--limit", type=int, default=500)
    sub.add_parser("import-eval")
    args = ap.parse_args()
    if args.cmd == "scrape":
        cmd_scrape(args)
    elif args.cmd == "parse":
        cmd_parse(args)
    elif args.cmd == "analyze":
        cmd_analyze(args)
    elif args.cmd == "export-eval":
        cmd_export_eval(args)
    elif args.cmd == "import-eval":
        cmd_import_eval(args)


if __name__ == "__main__":
    main()
