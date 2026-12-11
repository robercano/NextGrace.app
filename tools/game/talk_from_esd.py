#!/usr/bin/env python3
"""
talk_from_esd.py — the NPC talk scripts (ESD state machines: what each NPC says, which event flags it checks and sets,
what it gives, which shop it opens) as JSON, an index per script, and, with TalkParam and the game text, every NPC's
dialogue lines in order. With events_from_emevd.py this is the raw material of NPC quests. Runs on the PC with the game
unpacked (UXM); see tools/game/README.md §5.

Input: the `Game\\script\\talk` folder (m*.talkesdbnd.dcx, DLC maps included; each BND holds the t<talk id>.esd scripts).
Read directly: soulstruct decompresses DCX and unpacks the BND, the ESD and its EzState bytecode are read by our own reader
below (layout from soulstruct). Command and function names come from ESDLang's documentation
(ESDScriptingDocumentation_Talk.json, downloaded once from GitHub, or --names); without it they show as c<bank>_<id> /
f<id>, and the index still works (the few ids it needs are known).

Optional, to get the dialogue text: --talkparam TalkParam.csv (params_from_regulation.py "…\\regulation.bin" <dir>
TalkParam) and the text folder written by text_from_msg.py (default <assets>/gamesrc/text).

Output (game data: private assets repo only): <assets>/gamesrc/talk/
  <bnd>.json        {"<script>": {"<machine>": {"<state>": {"enter": [...], "exit": [...], "while": [...],
                     "if": [[test, next state, [commands]]...]}}}}   (commands and tests as readable calls)
  index.json        {"scripts": {"<script>": {"bnd", "talk": [TalkParam ids], "flags_set", "flags_check", "lots",
                     "items_given": [[type, id, qty]], "items_check": [[type, id]], "shops": [[first, last]],
                     "menu": [EventTextForTalk ids], "machines": n}},
                     "flags": {"<flag>": {"set": [script...], "check": [script...]}}}
  dialogue_<lang>.json  {"<script>": [[TalkParam id, "text"]...]}   (only with --talkparam and the text)
  report.json       scripts, states, errors.

  py tools\\game\\talk_from_esd.py "C:\\...\\ELDEN RING\\Game\\script\\talk" --talkparam C:\\work\\TalkParam.csv
"""
import argparse, collections, json, os, struct, sys, urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gamefiles import GAMESRC, iter_inner, read_param_csv, stem, write_json  # noqa: E402

NAMES_URL = "https://raw.githubusercontent.com/thefifthmatt/ESDLang/master/dist/ESDScriptingDocumentation_Talk.json"
# Ids the index relies on (Elden Ring talk ESD), so it works without the names file.
CMD = {(1, 1): ("TalkToPlayer", ["Talk", None, None, "EventFlag"]), (1, 11): ("SetEventFlag", ["EventFlag", None]),
       (1, 104): ("AwardItemLot", ["Lot"]), (1, 52): ("PlayerEquipmentQuantityChange", ["ItemType", "Item", None]),
       (1, 22): ("OpenRegularShop", ["Shop", "Shop"]), (1, 19): ("AddTalkListData", [None, "Action", None]),
       (1, 149): ("AddTalkListDataAlt", [None, "Action", None, None, None])}
FUN = {15: ("GetEventFlag", ["EventFlag"]), 16: ("DoesPlayerHaveItem", ["ItemType", "Item"]),
       17: ("DoesPlayerHaveItemEquipped", ["ItemType", "Item"]),
       47: ("ComparePlayerInventoryNumber", ["ItemType", "Item", None, None, None])}
BINOPS = {0x8C: "+", 0x8E: "-", 0x8F: "*", 0x90: "/", 0x91: "<=", 0x92: ">=", 0x93: "<", 0x94: ">", 0x95: "==",
          0x96: "!=", 0x97: "?", 0x98: "and", 0x99: "or"}


def load_names(path, cache_dir):
    """Merges ESDLang's talk documentation (Elden Ring entries) over the built-in ids."""
    cmd, fun = dict(CMD), dict(FUN)
    if not path:
        path = os.path.join(cache_dir, "ESDScriptingDocumentation_Talk.json")
        if not os.path.exists(path):
            try:
                os.makedirs(cache_dir, exist_ok=True)
                with urllib.request.urlopen(NAMES_URL, timeout=30) as r, open(path, "wb") as fh: fh.write(r.read())
                print("downloaded ESDLang talk names →", path)
            except Exception as ex:
                print(f"  (no command names: {ex}; using ids)"); return cmd, fun
    try: d = json.load(open(path, encoding="utf-8"))
    except Exception as ex:
        print(f"  (cannot read {path}: {ex}; using ids)"); return cmd, fun

    def er(e): return e.get("games") is None or "er" in e["games"]
    for e in d.get("commands", []):
        k = (e["bank"], e["id"])
        if er(e) and e.get("name") and (k not in cmd or "er" in (e.get("games") or [])):
            cmd[k] = (e["name"], [a.get("namespace") for a in e.get("args", [])])
    for e in d.get("functions", []):
        if er(e) and e.get("name") and (e["id"] not in fun or "er" in (e.get("games") or [])):
            fun[e["id"]] = (e["name"], [a.get("namespace") for a in e.get("args", [])])
    return cmd, fun


# ---- EzState bytecode -------------------------------------------------------------------------------------------------
def ezl(code):
    """Evaluates EzState bytecode into a tree: int/float/str, ("arg", n), ("call", fid, [args]), ("op", sym, a, b),
    ("neg", a), ("sym", name). Raises ValueError on an unknown byte."""
    st, regs, i = [], [None] * 8, 0
    while i < len(code):
        b = code[i]
        if b <= 0x7F: st.append(b - 64); i += 1
        elif b == 0x80: st.append(round(struct.unpack_from("<f", code, i + 1)[0], 4)); i += 5
        elif b == 0x81: st.append(round(struct.unpack_from("<d", code, i + 1)[0], 4)); i += 9
        elif b == 0x82: st.append(struct.unpack_from("<i", code, i + 1)[0]); i += 5
        elif 0x84 <= b <= 0x8A:
            n = b - 0x84
            args = [st.pop() for _ in range(n)][::-1]
            st.append(("call", st.pop(), args)); i += 1
        elif b == 0x8D: st.append(("neg", st.pop())); i += 1
        elif b in BINOPS:
            r, l = st.pop(), st.pop(); st.append(("op", BINOPS[b], l, r)); i += 1
        elif b == 0xA1: i += 1; break
        elif b == 0xA5:
            e = i + 1
            while code[e:e + 2] != b"\0\0": e += 2
            st.append(code[i + 1:e].decode("utf-16-le", "replace")); i = e + 2
        elif b in (0xA6, 0xB7): i += 1  # continue/return if false: no stack effect
        elif 0xA7 <= b <= 0xAE: regs[b - 0xA7] = st[-1]; i += 1
        elif 0xAF <= b <= 0xB6: st.append(regs[b - 0xAF]); i += 1
        elif b == 0xB8: st.append(("arg", st.pop())); i += 1
        elif b == 0xB9: st.append(("sym", "MACHINE_CALL_STATUS")); i += 1
        elif b == 0xBA: st.append(("sym", "ONGOING")); i += 1
        else: raise ValueError(f"unknown EzState byte {b:#x} at {i}")
    if len(st) != 1: return ("seq", st)
    return st[0]


def render(node, fun):
    if isinstance(node, tuple):
        k = node[0]
        if k == "call":
            fid = node[1]
            name = fun.get(fid, (f"f{fid}",))[0] if isinstance(fid, int) else f"f[{render(fid, fun)}]"
            return f"{name}({', '.join(render(a, fun) for a in node[2])})"
        if k == "op": return f"({render(node[2], fun)} {node[1]} {render(node[3], fun)})"
        if k == "neg": return f"-{render(node[1], fun)}"
        if k == "arg": return f"ARG[{render(node[1], fun)}]"
        if k == "sym": return node[1]
        if k == "seq": return "; ".join(render(x, fun) for x in node[1])
    if node is None: return "None"
    return repr(node) if isinstance(node, str) else str(node)


def calls_in(node, out):
    """Every ("call", fid, args) inside a tree."""
    if isinstance(node, tuple):
        if node[0] == "call": out.append(node)
        for x in node[1:]:
            if isinstance(x, list):
                for y in x: calls_in(y, out)
            else: calls_in(x, out)
    return out


# ---- ESD container ----------------------------------------------------------------------------------------------------
def read_esd(b):
    """{machine index: {state id: {"enter","exit","while": [(bank, id, [arg bytes])], "if": [(test bytes, next, [cmds])]}}}
    for the 64-bit ESD (fsSL: DS3, Sekiro, Elden Ring). Offsets are relative to the end of the 0x6C-byte outer header."""
    if b[:4] != b"fsSL": raise ValueError(f"not a 64-bit ESD ({b[:4]!r})")
    d = b[0x6C:]
    Q = lambda o: struct.unpack_from("<q", d, o)[0]
    sm_off, sm_count = Q(0x18), Q(0x20)  # inner header: 1, magic[4], pad, machines offset, machine count, name…

    def commands(off, n):
        out = []
        if off < 0: return out
        for k in range(n):
            o = off + 24 * k
            bank, cid = struct.unpack_from("<ii", d, o)
            a_off, a_n = Q(o + 8), Q(o + 16)
            args = []
            if a_off >= 0:
                for j in range(a_n):
                    ao, asz = Q(a_off + 16 * j), Q(a_off + 16 * j + 8)
                    args.append(d[ao:ao + asz])
            out.append((bank, cid, args))
        return out

    def condition(o, depth=0):
        nxt, pc_off, pc_n, sub_off, sub_n, t_off, t_size = (Q(o + 8 * k) for k in range(7))
        next_id = Q(nxt) if nxt > 0 else -1
        conds = [(d[t_off:t_off + t_size], next_id, commands(pc_off, pc_n))]
        if sub_off > 0 and depth < 8:  # sub-conditions: flattened, their test is ANDed by the game; kept in order
            for k in range(sub_n): conds += condition(Q(sub_off + 8 * k), depth + 1)
        return conds

    machines = {}
    for m in range(sm_count):
        o = sm_off + 32 * m
        idx, st_off, st_n = Q(o), Q(o + 8), Q(o + 16)
        states = {}
        for s in range(st_n):
            so = st_off + 72 * s
            sid, cp_off, cp_n, en_off, en_n, ex_off, ex_n, on_off, on_n = (Q(so + 8 * k) for k in range(9))
            if sid in states: continue
            ifs = []
            if cp_off >= 0:
                for k in range(cp_n): ifs += condition(Q(cp_off + 8 * k))
            states[sid] = {"enter": commands(en_off, en_n), "exit": commands(ex_off, ex_n),
                           "while": commands(on_off, on_n), "if": ifs}
        machines[idx] = states
    return machines


def machine_name(idx):
    return f"x{0x80000000 - idx}" if idx > 0x7FFF0000 else str(idx)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("talk", help="Game\\script\\talk folder (or Game)")
    ap.add_argument("--talkparam", help="TalkParam.csv (params_from_regulation.py) to resolve dialogue text")
    ap.add_argument("--text", default=os.path.join(GAMESRC, "text"), help="text folder written by text_from_msg.py")
    ap.add_argument("--names", help="ESDScriptingDocumentation_Talk.json (default: downloaded from ESDLang's GitHub)")
    ap.add_argument("--out", default=os.path.join(GAMESRC, "talk"))
    a = ap.parse_args()
    root = a.talk
    for sub in ("script/talk", "talk"):
        if os.path.isdir(os.path.join(root, sub)): root = os.path.join(root, sub); break
    cache = os.path.join(os.path.expanduser("~"), ".nextgrace-cache")
    cmd_names, fun_names = load_names(a.names, cache)

    def ns_of(table, key):
        return table.get(key, (None, []))[1]

    by_bnd = collections.defaultdict(dict)
    index = {"scripts": {}, "flags": collections.defaultdict(lambda: {"set": [], "check": []})}
    errors, n_states = [], 0
    raw = {}  # script → machines (decoded trees), for argument resolution
    for container, inner, data in iter_inner(root, [".esd"]):
        if inner is None: errors.append(f"{container}: {data}"); continue
        script = stem(inner)
        try: machines = read_esd(data)
        except Exception as ex: errors.append(f"{container}/{inner}: {ex}"); continue
        out, dec = {}, {}
        for midx, states in sorted(machines.items()):
            mo, md = {}, []
            for sid, st in sorted(states.items()):
                n_states += 1
                so = {}
                for part in ("enter", "exit", "while"):
                    lst = []
                    for bank, cid, args in st[part]:
                        try: trees = [ezl(x) for x in args]
                        except Exception as ex: trees = None; errors.append(f"{script} {machine_name(midx)}/{sid}: {ex}")
                        md.append(("cmd", bank, cid, trees))
                        lst.append(render_cmd(bank, cid, trees, args, cmd_names, fun_names))
                    if lst: so[part] = lst
                ifs = []
                for test, nxt, pcmds in st["if"]:
                    try: tree = ezl(test) if test else True
                    except Exception as ex: tree = None; errors.append(f"{script} {machine_name(midx)}/{sid}: {ex}")
                    md.append(("test", tree))
                    pl = []
                    for bank, cid, args in pcmds:
                        try: trees = [ezl(x) for x in args]
                        except Exception: trees = None
                        md.append(("cmd", bank, cid, trees))
                        pl.append(render_cmd(bank, cid, trees, args, cmd_names, fun_names))
                    ifs.append([render(tree, fun_names) if tree is not None else test.hex(), nxt, pl])
                if ifs: so["if"] = ifs
                mo[str(sid)] = so
            out[machine_name(midx)] = mo
            dec[midx] = md
        by_bnd[stem(container)][script] = out
        raw[script] = (stem(container), dec)

    # Machine arguments: a callee's ARG[n] takes every constant value its callers pass (a few rounds for nested calls).
    for script, (bnd, dec) in raw.items():
        argvals = collections.defaultdict(lambda: collections.defaultdict(set))  # machine → arg n → values
        for _ in range(4):
            changed = False
            for midx, md in dec.items():
                for item in md:
                    if item[0] != "cmd" or item[3] is None: continue
                    _, bank, cid, trees = item
                    if bank != 6: continue  # bank 6 = call machine <id> with these arguments
                    target = cid
                    for n, t in enumerate(trees):
                        for v in values(t, argvals[midx]):
                            if v not in argvals[target][n]: argvals[target][n].add(v); changed = True
            if not changed: break
        info = {"bnd": bnd, "talk": set(), "flags_set": set(), "flags_check": set(), "lots": set(), "items_given": set(),
                "items_check": set(), "shops": set(), "menu": set(), "machines": len(dec)}
        for midx, md in dec.items():
            av = argvals[midx]
            for item in md:
                if item[0] == "cmd":
                    _, bank, cid, trees = item
                    if trees is None: continue
                    vals = [values(t, av) for t in trees]
                    index_command(info, (bank, cid), vals, ns_of(cmd_names, (bank, cid)))
                    for t in trees:
                        for c in calls_in(t, []): index_function(info, c, av, fun_names)
                elif item[1] is not None:
                    for c in calls_in(item[1], []): index_function(info, c, av, fun_names)
        for f in info["flags_set"]: index["flags"][str(f)]["set"].append(script)
        for f in info["flags_check"]: index["flags"][str(f)]["check"].append(script)
        index["scripts"][script] = {k: (sorted(v) if isinstance(v, set) else v) for k, v in info.items()}

    for bnd, scripts in sorted(by_bnd.items()):
        write_json(os.path.join(a.out, bnd + ".json"), scripts)
    flags = {k: {r: sorted(v[r]) for r in ("set", "check") if v[r]} for k, v in sorted(index["flags"].items(), key=lambda kv: int(kv[0]))}
    write_json(os.path.join(a.out, "index.json"), {"scripts": dict(sorted(index["scripts"].items())), "flags": flags})

    dialogue_langs = []
    if a.talkparam:
        tp = read_param_csv(a.talkparam)
        for lang in sorted(os.listdir(a.text)) if os.path.isdir(a.text) else []:
            path = os.path.join(a.text, lang, "TalkMsg.json")
            if not os.path.exists(path): continue
            msgs = json.load(open(path, encoding="utf-8"))
            dlg = {}
            for script, info in index["scripts"].items():
                lines = []
                for tid in info["talk"]:
                    row = tp.get(tid)
                    mid = row and (row.get("msgId") or "").strip()
                    text = msgs.get(str(int(mid))) if mid and mid.lstrip("-").isdigit() else None
                    if text: lines.append([tid, text])
                if lines: dlg[script] = lines
            write_json(os.path.join(a.out, f"dialogue_{lang}.json"), dlg, compact=False)
            dialogue_langs.append(f"{lang} ({sum(len(v) for v in dlg.values())} lines)")
    report = {"bnds": len(by_bnd), "scripts": len(index["scripts"]), "states": n_states, "flags": len(flags),
              "dialogue": dialogue_langs, "errors": errors[:500], "error_count": len(errors)}
    write_json(os.path.join(a.out, "report.json"), report, compact=False)
    print(f"{len(by_bnd)} talk BNDs, {len(index['scripts'])} scripts, {n_states} states, {len(flags)} event flags indexed")
    if dialogue_langs: print("  dialogue:", ", ".join(dialogue_langs))
    elif a.talkparam: print("  no dialogue: run text_from_msg.py first (TalkMsg.json not found under", a.text + ")")
    if errors: print(f"  {len(errors)} errors, first: {errors[0]}")
    print("written to", a.out)


def values(tree, argvals):
    """Constant values a command argument can take: the constant itself, or what callers pass for ARG[n]."""
    if isinstance(tree, bool): return [int(tree)]
    if isinstance(tree, (int, float)): return [tree]
    if isinstance(tree, tuple) and tree[0] == "arg" and isinstance(tree[1], int): return sorted(argvals.get(tree[1], ()), key=str)
    if isinstance(tree, tuple) and tree[0] == "neg" and isinstance(tree[1], (int, float)): return [-tree[1]]
    return []


def render_cmd(bank, cid, trees, args, cmd_names, fun_names):
    if bank == 6:
        name = f"CALL_{machine_name(cid)}"
    else:
        name = cmd_names.get((bank, cid), (f"c{bank}_{cid}",))[0]
    if trees is None: return f"{name}(<{', '.join(x.hex() for x in args)}>)"
    return f"{name}({', '.join(render(t, fun_names) for t in trees)})"


def _ints(vs): return [v for v in vs if isinstance(v, int) and not isinstance(v, bool)]


def index_command(info, key, vals, ns):
    name = CMD.get(key, (None,))[0]
    if name == "TalkToPlayer":
        if vals: info["talk"].update(v for v in _ints(vals[0]) if v > 0)
    elif name == "SetEventFlag" and vals:
        info["flags_set"].update(v for v in _ints(vals[0]) if v > 0)
    elif name == "AwardItemLot" and vals:
        info["lots"].update(v for v in _ints(vals[0]) if v > 0)
    elif name == "PlayerEquipmentQuantityChange" and len(vals) >= 3:
        for t in _ints(vals[0]):
            for i in _ints(vals[1]):
                for q in _ints(vals[2]): info["items_given"].add((t, i, q))
    elif name in ("AddTalkListData", "AddTalkListDataAlt") and len(vals) > 1:
        info["menu"].update(v for v in _ints(vals[1]) if v > 0)
    # Generic, by ESDLang namespace: any other command with a Shop range or an event flag / talk / lot argument.
    if ns and "Shop" in ns and ns.count("Shop") == 2:
        a, b = ns.index("Shop"), len(ns) - 1 - ns[::-1].index("Shop")
        if a < len(vals) and b < len(vals):
            for s in _ints(vals[a]):
                for e in _ints(vals[b]): info["shops"].add((s, e))
    if name is None and ns:
        for n, kind in enumerate(ns):
            if n >= len(vals): break
            if kind == "EventFlag": info["flags_set"].update(v for v in _ints(vals[n]) if v > 0)
            elif kind == "Talk": info["talk"].update(v for v in _ints(vals[n]) if v > 0)
            elif kind == "Lot": info["lots"].update(v for v in _ints(vals[n]) if v > 0)


def index_function(info, call, argvals, fun_names):
    _, fid, args = call
    if not isinstance(fid, int): return
    name, ns = fun_names.get(fid, (None, []))
    vals = [values(t, argvals) for t in args]
    for n, kind in enumerate(ns):
        if n >= len(vals): break
        if kind == "EventFlag": info["flags_check"].update(v for v in _ints(vals[n]) if v > 0)
    if name in ("DoesPlayerHaveItem", "DoesPlayerHaveItemEquipped", "ComparePlayerInventoryNumber") and len(vals) >= 2:
        for t in _ints(vals[0]):
            for i in _ints(vals[1]): info["items_check"].add((t, i))


if __name__ == "__main__":
    main()
