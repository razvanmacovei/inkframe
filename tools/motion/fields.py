"""Validate the directing fields of script.json (gate motion.fields, stage check).

Fields (docs/CONTRACT.md, section 7), all optional on a beat:
  lead    {id, takeover: wipe|transform|replace|reframe|contact, demotes?, hold?}
  action  {kind: physical|visual, meaning, before, change, hold_exit, sound?, phases?}
          a physical action needs phases {anticipation, contact, consequence, delayed_response,
          recovery}: seconds from the beat start, strictly increasing on distinct frames
  holds   [{reason, from?, until}]: seconds from the beat start, a declared rest
  hook    true: the opening check also runs on this beat
  shot    {size: establishing|wide|medium|closeup|insert, move?: cut|pan|push|pull|hold, mascot?: bool}
          the beat's shot in film grammar (src/motion/shot.tsx): its size, how the camera arrives or
          moves, and whether the mascot is in it (false: an establishing or insert shot without it)

Rules: the lead id changes from one beat to the next; a lead stays at most `leadMaxS` seconds unless
it declares `hold` (a reason); `demotes` names the previous beat's lead.
"""
from __future__ import annotations

from pathlib import Path

try:
    from motion.common import Report, beat_spans, beats_of, ctx, load_json, settings
except ImportError:  # run as a script
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from motion.common import Report, beat_spans, beats_of, ctx, load_json, settings

TAKEOVERS = ("wipe", "transform", "replace", "reframe", "contact")
PHASES = ("anticipation", "contact", "consequence", "delayed_response", "recovery")
TEXT = ("meaning", "before", "change", "hold_exit")
# the same lists as src/motion/shot.tsx SHOT_SIZES and MOVE_KINDS
SHOT_SIZES = ("establishing", "wide", "medium", "closeup", "insert")
MOVE_KINDS = ("cut", "pan", "push", "pull", "hold")


def num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and abs(v) != float("inf")


def lead_errors(lead) -> list[str]:
    if not isinstance(lead, dict):
        return ["lead must be an object {id, takeover}"]
    e = []
    if not isinstance(lead.get("id"), str) or not lead["id"].strip():
        e.append("lead.id must be a non-empty string")
    if lead.get("takeover") not in TAKEOVERS:
        e.append(f"lead.takeover must be one of {', '.join(TAKEOVERS)}")
    for k in ("demotes", "hold"):
        if k in lead and (not isinstance(lead[k], str) or not lead[k].strip()):
            e.append(f"lead.{k} must be a non-empty string")
    return e


def action_errors(a, fps: int = 30) -> list[str]:
    """The same rules as src/motion/action.ts actionErrors."""
    if not isinstance(a, dict):
        return ["action must be an object"]
    e = []
    if a.get("kind") not in ("physical", "visual"):
        e.append('action.kind must be "physical" or "visual"')
    for k in TEXT:
        if not isinstance(a.get(k), str) or not a[k].strip():
            e.append(f"action.{k} must be a non-empty string")
    if "sound" in a and not isinstance(a["sound"], str):
        e.append("action.sound must be a string")
    if a.get("kind") == "physical":
        p = a.get("phases")
        if not isinstance(p, dict):
            e.append("a physical action needs phases: " + ", ".join(PHASES))
        else:
            prev = None
            for k in PHASES:
                v = p.get(k)
                if not num(v):
                    e.append(f"action.phases.{k} must be a number (seconds from the beat start)")
                    continue
                f = round(v * fps)
                if prev is not None and f <= prev:
                    e.append(f"action.phases.{k} (frame {f}) must come after the previous phase (frame {prev})")
                prev = f
    elif "phases" in a:
        e.append("only a physical action has phases")
    return e


def shot_errors(sh) -> list[str]:
    if not isinstance(sh, dict):
        return ["shot must be an object {size, move?, mascot?}"]
    e = []
    if sh.get("size") not in SHOT_SIZES:
        e.append(f"shot.size must be one of {', '.join(SHOT_SIZES)}")
    if "move" in sh and sh["move"] not in MOVE_KINDS:
        e.append(f"shot.move must be one of {', '.join(MOVE_KINDS)}")
    if "mascot" in sh and not isinstance(sh["mascot"], bool):
        e.append("shot.mascot must be true or false")
    return e


def holds_errors(h) -> list[str]:
    if not isinstance(h, list):
        return ["holds must be a list of {reason, from?, until}"]
    e = []
    for i, x in enumerate(h):
        if not isinstance(x, dict):
            e.append(f"holds[{i}] must be an object")
            continue
        if not isinstance(x.get("reason"), str) or not x["reason"].strip():
            e.append(f"holds[{i}].reason must be a non-empty string")
        a = x.get("from", 0)
        if not num(a) or not num(x.get("until")):
            e.append(f"holds[{i}]: from and until must be numbers (seconds from the beat start)")
        elif x["until"] <= a:
            e.append(f"holds[{i}]: until ({x['until']}) must be after from ({a})")
    return e


def check(script: dict, tl: dict | None, s: dict) -> Report:
    rep = Report("motion.fields")
    fps = int((tl or {}).get("fps") or 30)
    spans = beat_spans(tl, script, float(s.get("wordsPerSecond", 2.6)))
    lead_max = float(s.get("leadMaxS", 5.4))
    prev = None  # (scene, lead id)
    n_lead = 0
    for sid, i, b in beats_of(script):
        where = f"{sid}[{i}]"
        lead = b.get("lead")
        if lead is not None:
            n_lead += 1
            for m in lead_errors(lead):
                rep.fail(f"{where}: {m}")
            if isinstance(lead, dict) and isinstance(lead.get("id"), str):
                if prev and prev[1] == lead["id"]:
                    rep.fail(f"{where}: lead '{lead['id']}' is the same as the previous beat's: a new beat hands over to a new lead "
                             "(or the beat is a hold: merge it, or declare a new lead)")
                if lead.get("demotes") and (not prev or prev[1] != lead["demotes"]):
                    rep.warn(f"{where}: lead.demotes '{lead['demotes']}' is not the previous beat's lead")
                a, z = spans.get((sid, i), (0.0, 0.0))
                if z - a > lead_max and not lead.get("hold"):
                    rep.fail(f"{where}: lead '{lead['id']}' stays {z - a:.1f}s (over {lead_max}s) without a declared hold")
                prev = (sid, lead["id"])
        else:
            prev = None
        if "action" in b:
            for m in action_errors(b["action"], fps):
                rep.fail(f"{where}: {m}")
        if "holds" in b:
            for m in holds_errors(b["holds"]):
                rep.fail(f"{where}: {m}")
        if "shot" in b:
            for m in shot_errors(b["shot"]):
                rep.fail(f"{where}: {m}")
        if "hook" in b and not isinstance(b["hook"], bool):
            rep.fail(f"{where}: hook must be true or false")
    if not n_lead:
        rep.warn("no beat declares a lead: the relay checks have nothing to check (script.json beat field `lead`)")
    elif not rep.lines:
        rep.ok(f"{n_lead} leads, actions and holds valid")
    return rep


def main(argv: list[str]) -> int:
    c = ctx(argv[0] if argv and not argv[0].startswith("--") else None)
    if not c.video:
        raise SystemExit("usage: fields.py <video>")
    script = load_json(c.video / "script.json") or {}
    tl = load_json(c.video / "timeline.json")
    return check(script, tl, settings(c)).print()


if __name__ == "__main__":
    import sys as _s
    raise SystemExit(main(_s.argv[1:]))
