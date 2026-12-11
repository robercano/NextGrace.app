#!/usr/bin/env python3
"""
selftest_text_scripts.py — checks text_from_msg.py, events_from_emevd.py and talk_from_esd.py against synthetic files that
soulstruct writes (an FMG inside a BND4, an EMEVD with a parameterised event, a talk ESD), so the readers can be tested
without the game. Nothing from the game is used. Needs `pip install soulstruct` (Python 3.13).

  python tools/game/selftest_text_scripts.py
"""
import json, os, struct, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)


def ezl_int(v):
    return (bytes([v + 64]) if -64 <= v < 64 else b"\x82" + struct.pack("<i", v))


def call(fid, *args):
    """Bytecode for fid(args...)."""
    return ezl_int(fid) + b"".join(ezl_int(a) for a in args) + bytes([0x84 + len(args)])


def make_files(root):
    from soulstruct.base.text.fmg import FMG
    from soulstruct.containers import Binder, BinderEntry
    os.makedirs(os.path.join(root, "msg", "engus")); os.makedirs(os.path.join(root, "event"))
    os.makedirs(os.path.join(root, "script", "talk"))

    # --- text: a BND4 with GoodsName (base) and GoodsName_dlc02 (DLC overrides id 2, adds id 3)
    base = FMG(entries={1: "Test Item", 2: "Old name", 10: ""}, version=2)
    dlc = FMG(entries={2: "New name", 3: "DLC item"}, version=2)
    talk = FMG(entries={10010000: "Hello, Tarnished.", 10010001: "Farewell."}, version=2)
    b = Binder()
    b.add_entry(BinderEntry(data=bytes(base.to_bytes()), entry_id=0, path="N:\\GR\\data\\INTERROOT_win64\\msg\\engUS\\64bit\\GoodsName.fmg"))
    b.add_entry(BinderEntry(data=bytes(dlc.to_bytes()), entry_id=1, path="N:\\GR\\data\\INTERROOT_win64\\msg\\engUS\\64bit\\GoodsName_dlc02.fmg"))
    b.add_entry(BinderEntry(data=bytes(talk.to_bytes()), entry_id=2, path="N:\\GR\\data\\INTERROOT_win64\\msg\\engUS\\64bit\\TalkMsg.fmg"))
    open(os.path.join(root, "msg", "engus", "item.msgbnd"), "wb").write(bytes(b.to_bytes()))

    # --- events: written by hand (64-bit EMEVD layout), so the reader is checked against the documented layout
    # event 100: IF Event Flag(0, 1, 0, 5000); Set Event Flag(0, 6000, 1); Initialize Event(0, 200, 7000, 400)
    # event 200 (2 parameters: flag, lot): Set Event Flag(0, <p0>, 1); Award Item Lot(<p1>)
    def instr(bank, idx, args): return (bank, idx, args)
    ev100 = [instr(3, 0, struct.pack("<bbBxI", 0, 1, 0, 5000)), instr(2003, 66, struct.pack("<BxxxIBxxx", 0, 6000, 1)),
             instr(2000, 0, struct.pack("<iIii", 0, 200, 7000, 400))]
    ev200 = [instr(2003, 66, struct.pack("<BxxxIBxxx", 0, 0, 1)), instr(2003, 4, struct.pack("<i", 0))]
    params200 = [(0, 4, 0, 4), (1, 0, 4, 4)]
    events = [(100, ev100, []), (200, ev200, params200)]
    hdr_size = 0x10 + 16 * 8
    n_in = sum(len(e[1]) for e in events)
    ev_off = hdr_size; in_off = ev_off + 0x30 * len(events); par_off = in_off + 0x20 * n_in
    args_off = par_off + 0x20 * sum(len(e[2]) for e in events)
    ev_tab, in_tab, par_tab, args = b"", b"", b"", b""
    k = 0; pk = 0
    for eid, ins, pars in events:
        ev_tab += struct.pack("<qqqqqIi", eid, len(ins), k * 0x20, len(pars), pk * 0x20 if pars else -1, 0, 0)
        for bank, idx, a in ins:
            in_tab += struct.pack("<IIqqq", bank, idx, len(a), len(args), -1); args += a; k += 1
        for p in pars:
            par_tab += struct.pack("<qqqii", *p, 0); pk += 1
    hdr = b"EVD\0" + bytes([0, 0xFF, 1, 0xFF]) + struct.pack("<II", 0xCD, 0)
    hdr += struct.pack("<16q", len(events), ev_off, n_in, in_off, 0, args_off, 0, args_off, pk, par_off, 0, args_off,
                       len(args), args_off, 0, args_off + len(args))
    open(os.path.join(root, "event", "m10_00_00_00.emevd"), "wb").write(hdr + ev_tab + in_tab + par_tab + args)

    # --- talk: a 2-state machine: if GetEventFlag(1234) → state 1: TalkToPlayer(10010000…), SetEventFlag(5678, 1)
    from soulstruct.darksouls3.ezstate.esd.core import TalkESD
    from soulstruct.base.ezstate.esd.state import State
    from soulstruct.base.ezstate.esd.condition import Condition
    from soulstruct.base.ezstate.esd.command import Command
    end = b"\xa1"
    s0 = State(state_id=0, conditions=[Condition(next_state_id=1, test_ezl=call(15, 1234) + ezl_int(1) + b"\x95" + end)])
    s1 = State(state_id=1, conditions=[], enter_commands=[
        Command(1, 1, [ezl_int(10010000) + end, ezl_int(-1) + end, ezl_int(-1) + end, ezl_int(0) + end]),
        Command(1, 11, [ezl_int(5678) + end, ezl_int(1) + end]),
        Command(1, 104, [ezl_int(0) + b"\xb8" + end])])  # AwardItemLot(ARG[0])
    caller = State(state_id=0, conditions=[], enter_commands=[Command(6, 0x80000000 - 1, [ezl_int(9100) + end])])
    esd = TalkESD(esd_name="t100100000", state_machines={1: {0: caller}, 0x80000000 - 1: {0: s0, 1: s1}})
    esd_bytes = bytes(esd.to_bytes())
    tb = Binder()
    tb.add_entry(BinderEntry(data=esd_bytes, entry_id=0, path="N:\\GR\\data\\INTERROOT_win64\\script\\talk\\m10_00_00_00\\t100100000.esd"))
    open(os.path.join(root, "script", "talk", "m10_00_00_00.talkesdbnd"), "wb").write(bytes(tb.to_bytes()))
    with open(os.path.join(root, "TalkParam.csv"), "w") as fh:
        fh.write("ID,Name,msgId,voiceId\n10010000,,10010000,-1\n")


def run(script, *args):
    r = subprocess.run([sys.executable, os.path.join(HERE, script), *args], capture_output=True, text=True)
    print(r.stdout.strip()); assert r.returncode == 0, r.stderr


def main():
    with tempfile.TemporaryDirectory() as tmp:
        game, out = os.path.join(tmp, "Game"), os.path.join(tmp, "out")
        make_files(game)
        run("text_from_msg.py", os.path.join(game, "msg"), "--out", os.path.join(out, "text"))
        g = json.load(open(os.path.join(out, "text", "en", "GoodsName.json")))
        assert g == {"1": "Test Item", "2": "New name", "3": "DLC item"}, g
        run("events_from_emevd.py", os.path.join(game, "event"), "--out", os.path.join(out, "events"))
        idx = json.load(open(os.path.join(out, "events", "index.json")))
        assert idx["flags"]["5000"] == {"check": ["m10_00_00_00/100"]}, idx["flags"]
        assert idx["flags"]["6000"] == {"set": ["m10_00_00_00/100"]}
        assert idx["flags"]["7000"] == {"set": ["m10_00_00_00/200@m10_00_00_00/100"]}, idx["flags"]
        assert idx["lots"]["400"] == ["m10_00_00_00/200@m10_00_00_00/100"], idx["lots"]
        assert idx["calls"]["m10_00_00_00/200"] == [["m10_00_00_00/100", 0, [7000, 400]]]
        run("talk_from_esd.py", os.path.join(game, "script", "talk"), "--out", os.path.join(out, "talk"),
            "--talkparam", os.path.join(game, "TalkParam.csv"), "--text", os.path.join(out, "text"))
        t = json.load(open(os.path.join(out, "talk", "index.json")))
        s = t["scripts"]["t100100000"]
        assert s["talk"] == [10010000] and s["flags_set"] == [5678] and s["flags_check"] == [1234], s
        assert s["lots"] == [9100], s
        d = json.load(open(os.path.join(out, "talk", "dialogue_en.json")))
        assert d == {"t100100000": [[10010000, "Hello, Tarnished."]]}, d
        m = json.load(open(os.path.join(out, "talk", "m10_00_00_00.json")))
        print(json.dumps(m)[:400])
    print("selftest OK")


if __name__ == "__main__":
    main()
