#!/usr/bin/env python3
"""
events_from_emevd.py — the game's event scripts (EMEVD: what happens in each map, which event flag is set when, which item
lot is awarded) as JSON, and an index flag → events / item lot → events. Together with the talk scripts (talk_from_esd.py)
this is what NPC quests are made of: the chain of flags each step sets and checks. Runs on the PC with the game unpacked
(UXM); see tools/game/README.md §5.

Input: the `Game\\event` folder (m*.emevd.dcx, common.emevd.dcx, common_func.emevd.dcx; DLC maps included). DCX is
decompressed with soulstruct; the EMEVD itself is read by our own reader below (layout from soulstruct / SoulsFormats) and
the arguments are decoded with the instruction table soulstruct ships (er-common.emedf.json: names and types of every
instruction). Unknown instructions are kept with their raw bytes in hex.

Output (game data: private assets repo only): <assets>/gamesrc/events/
  <file>.json   {"events": {"<id>": {"rest": n, "params": [[instr, to_byte, from_byte, size]...],
                 "instrs": [[bank, index, args]...]}}}  (args decoded; [bank, index, "hex"] when unknown)
  names.json    {"<bank>[<index>]": [instruction name, [arg names]]}
  index.json    {"flags": {"<flag>": {"set": [ref...], "check": [ref...]}}, "lots": {"<lot>": [ref...]},
                 "calls": {"<file>/<event>": [[caller ref, slot, [args]]...]}}
                ref = "<file>/<event>"; for an event that takes parameters (common_func and the like) each call is also
                resolved with its arguments and indexed as "<file>/<event>@<caller file>/<caller event>".
  report.json   files, events, instructions, unknown instructions, errors.

  py -m pip install soulstruct           (Python 3.13; outside Windows also pyooz)
  py tools\\game\\events_from_emevd.py "C:\\...\\ELDEN RING\\Game\\event"
"""
import argparse, collections, json, os, struct, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gamefiles import GAMESRC, iter_inner, stem, write_json  # noqa: E402

TYPES = {0: ("B", 1), 1: ("H", 2), 2: ("I", 4), 3: ("b", 1), 4: ("h", 2), 5: ("i", 4), 6: ("f", 4), 8: ("I", 4)}


def load_emedf(path=None):
    """{(bank, index): (name, [(arg name, type)])} from er-common.emedf.json (soulstruct's copy unless a path is given)."""
    if not path:
        try:
            import soulstruct.eldenring.events.emevd as m
            path = os.path.join(os.path.dirname(m.__file__), "er-common.emedf.json")
        except ImportError:
            raise SystemExit("soulstruct is not installed (py -m pip install soulstruct) and no --emedf was given")
    d = json.load(open(path, encoding="utf-8"))
    out = {}
    for cl in d["main_classes"]:
        for ins in cl["instrs"]:
            out[(cl["index"], ins["index"])] = (ins["name"], [(a["name"], a["type"]) for a in ins["args"]])
    return out


def decode_args(raw, spec):
    """Decodes packed instruction args with the EMEDF types (each aligned to its own size). A trailing 'Parameters' arg
    (InitializeEvent) takes the rest as int32s. Returns a list, or None when the bytes do not fit the spec."""
    vals, p = [], 0
    for i, (name, t) in enumerate(spec):
        if t not in TYPES: return None
        fmt, size = TYPES[t]
        p = (p + size - 1) // size * size
        if name == "Parameters" and i == len(spec) - 1:
            p = (p + 3) // 4 * 4
            rest = raw[p:]
            vals.append(list(struct.unpack_from(f"<{len(rest) // 4}i", rest)) if rest else []); p = len(raw); break
        if p + size > len(raw):
            if i == len(spec) - 1 or all(n == "Unknown" for n, _ in spec[i:]): break  # optional trailing args
            return None
        v = struct.unpack_from("<" + fmt, raw, p)[0]
        vals.append(round(v, 4) if fmt == "f" else v); p += size
    return vals


def read_emevd(b):
    """{event id: {"rest": n, "params": [...], "instrs": [(bank, index, raw args bytes)]}}. 64-bit (Elden Ring) and 32-bit."""
    if b[:4] != b"EVD\0": raise ValueError("not an EMEVD")
    if b[4]: raise ValueError("big-endian EMEVD (console)")
    wide = b[5] == 0xFF
    v = "q" if wide else "i"; vs = 8 if wide else 4
    hdr = struct.unpack_from("<" + v * 16, b, 0x10)
    ev_count, ev_off, in_count, in_off, _, _, _, layer_off, _, par_off, _, _, _, args_off, _, _ = hdr
    events = {}
    ev_size = vs * 5 + 8
    in_size = 8 + vs * 3 + (0 if wide else 4)
    par_size = vs * 3 + 8
    for i in range(ev_count):
        eid, n_in, in_local, n_par, par_local = struct.unpack_from("<" + v * 5, b, ev_off + i * ev_size)
        rest = struct.unpack_from("<I", b, ev_off + i * ev_size + vs * 5)[0]
        instrs = []
        for k in range(n_in):
            q = in_off + in_local + k * in_size
            bank, idx = struct.unpack_from("<II", b, q)
            a_size, a_local = struct.unpack_from("<" + v * 2, b, q + 8)
            raw = b[args_off + a_local: args_off + a_local + a_size] if a_size > 0 and a_local >= 0 else b""
            instrs.append((bank, idx, raw))
        params = []
        if n_par > 0 and par_local >= 0:
            for k in range(n_par):
                il, to, fr = struct.unpack_from("<" + v * 3, b, par_off + par_local + k * par_size)
                size = struct.unpack_from("<i", b, par_off + par_local + k * par_size + vs * 3)[0]
                params.append([il, to, fr, size])
        events[eid] = {"rest": rest, "params": params, "instrs": instrs}
    return events


def flag_roles(bank, idx, spec, vals):
    """[(role, flag)] for the event-flag arguments of one decoded instruction: commands (bank ≥ 2000) set, the rest check."""
    if vals is None: return []
    out = []
    role = "set" if bank >= 2000 else "check"
    named = {n: x for (n, _), x in zip(spec, vals)}
    if bank == 2003 and idx == 22:  # Batch Set Event Flags
        s, e = named.get("Event Flag ID Start"), named.get("Event Flag ID End")
        if isinstance(s, int) and isinstance(e, int) and 0 <= e - s <= 200: return [("set", f) for f in range(s, e + 1)]
    for (n, _), x in zip(spec, vals):
        nl = n.lower()
        if isinstance(x, int) and x > 0 and "flag" in nl and ("id" in nl or nl.endswith("flag")) and "type" not in nl \
                and "state" not in nl and "count" not in nl and "bits" not in nl:
            out.append((role, x))
    return out


def lot_of(bank, idx, spec, vals):
    if vals is None: return None
    for (n, _), x in zip(spec, vals):
        if "item lot" in n.lower() and isinstance(x, int) and x > 0: return x
    return None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("event", help="Game\\event folder (or Game)")
    ap.add_argument("--emedf", help="er-common.emedf.json (default: the copy inside soulstruct)")
    ap.add_argument("--out", default=os.path.join(GAMESRC, "events"))
    a = ap.parse_args()
    root = os.path.join(a.event, "event") if os.path.isdir(os.path.join(a.event, "event")) else a.event
    emedf = load_emedf(a.emedf)

    files, errors = {}, []
    for container, inner, data in iter_inner(root, [".emevd"]):
        if inner is None: errors.append(f"{container}: {data}"); continue
        try: files[stem(inner)] = read_emevd(data)
        except Exception as ex: errors.append(f"{container}: {ex}")
    if not files: raise SystemExit(f"no EMEVD read from {root}" + ("".join("\n  " + e for e in errors[:10])))

    used, unknown = set(), collections.Counter()
    index = {"flags": collections.defaultdict(lambda: {"set": [], "check": []}), "lots": collections.defaultdict(list),
             "calls": collections.defaultdict(list)}
    decoded = {}  # (file, event) → [(bank, idx, vals or None, raw)]
    n_ev = n_in = 0
    for fname, events in files.items():
        out = {}
        for eid, ev in events.items():
            rows, dec = [], []
            for bank, idx, raw in ev["instrs"]:
                spec = emedf.get((bank, idx))
                vals = decode_args(raw, spec[1]) if spec else None
                if spec: used.add((bank, idx))
                else: unknown[f"{bank}[{idx}]"] += 1
                rows.append([bank, idx, vals if vals is not None else raw.hex()])
                dec.append((bank, idx, vals, raw))
            out[str(eid)] = {"rest": ev["rest"], "params": ev["params"], "instrs": rows}
            decoded[(fname, eid)] = (ev, dec)
            n_ev += 1; n_in += len(rows)
        write_json(os.path.join(a.out, fname + ".json"), {"file": fname, "events": out})

    def index_event(ref, dec):
        for bank, idx, vals, _ in dec:
            spec = emedf.get((bank, idx))
            if not spec: continue
            for role, f in flag_roles(bank, idx, spec[1], vals):
                lst = index["flags"][str(f)][role]
                if ref not in lst: lst.append(ref)
            lot = lot_of(bank, idx, spec[1], vals)
            if lot and ref not in index["lots"][str(lot)]: index["lots"][str(lot)].append(ref)

    by_event = {}  # event id → [(file, event)] (calls to common events cross files)
    for (fname, eid) in decoded: by_event.setdefault(eid, []).append((fname, eid))
    for (fname, eid), (ev, dec) in decoded.items():
        index_event(f"{fname}/{eid}", dec)
    # Calls (2000[0] Initialize Event, 2000[6] Initialize Common Event): resolve each call's arguments into the callee.
    for (fname, eid), (ev, dec) in decoded.items():
        for bank, idx, vals, craw in dec:
            if bank != 2000 or idx not in (0, 6) or not vals or len(vals) < 2: continue
            slot, target = vals[0], vals[1]
            args = vals[2] if len(vals) > 2 and isinstance(vals[2], list) else []
            cands = [k for k in by_event.get(target, []) if k[0] == fname] or by_event.get(target, [])
            if not cands: continue
            tf, te = cands[0]
            caller = f"{fname}/{eid}"
            index["calls"][f"{tf}/{te}"].append([caller, slot, args])
            tev, tdec = decoded[(tf, te)]
            if not tev["params"] or not args: continue
            pbytes = craw[8:]  # the call's parameter bytes, after slot and event id
            patched = [bytearray(raw) for _, _, _, raw in tdec]
            for il, to, fr, size in tev["params"]:
                if 0 <= il < len(patched) and fr + size <= len(pbytes) and to + size <= len(patched[il]):
                    patched[il][to:to + size] = pbytes[fr:fr + size]
            rdec = []
            for (b2, i2, _, _), raw in zip(tdec, patched):
                spec = emedf.get((b2, i2))
                rdec.append((b2, i2, decode_args(bytes(raw), spec[1]) if spec else None, bytes(raw)))
            index_event(f"{tf}/{te}@{caller}", rdec)

    names = {f"{b}[{i}]": [emedf[(b, i)][0], [n for n, _ in emedf[(b, i)][1]]] for b, i in sorted(used)}
    write_json(os.path.join(a.out, "names.json"), names, compact=False)
    idx_out = {"flags": {k: {r: v[r] for r in ("set", "check") if v[r]} for k, v in sorted(index["flags"].items(), key=lambda kv: int(kv[0]))},
               "lots": dict(sorted(index["lots"].items(), key=lambda kv: int(kv[0]))),
               "calls": dict(index["calls"])}
    size = write_json(os.path.join(a.out, "index.json"), idx_out)
    report = {"files": len(files), "events": n_ev, "instructions": n_in, "flags": len(idx_out["flags"]),
              "lots": len(idx_out["lots"]), "unknown_instructions": dict(unknown.most_common()), "errors": errors}
    write_json(os.path.join(a.out, "report.json"), report, compact=False)
    total = sum(os.path.getsize(os.path.join(a.out, f)) for f in os.listdir(a.out))
    print(f"{len(files)} files, {n_ev} events, {n_in} instructions; {len(idx_out['flags'])} flags and "
          f"{len(idx_out['lots'])} item lots indexed (index {size // 1024} KB, folder {total // 1048576} MB)")
    if unknown: print(f"  {sum(unknown.values())} instructions not in the EMEDF (kept as hex): {dict(unknown.most_common(8))}")
    for e in errors[:20]: print("  error:", e)
    print("written to", a.out)


if __name__ == "__main__":
    main()
