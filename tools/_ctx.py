"""The one way an Inkframe tool reads its configuration (docs/CONTRACT.md, section 4).

    from _ctx import ctx
    c = ctx()
    c.project, c.home, c.video          # pathlib.Path (video may be None)
    c.path("data")                      # a configured project path
    c.setting("thumbnail", "maxWords")  # module setting, after profile overrides
    c.enabled("topic")                  # is a module on
    c.tokens()                          # merged theme tokens (of the video: its base theme included)
    c.base_theme                        # the video's base theme id (script.json "theme", else the profile's), or None
    c.theme_dirs()                      # the theme folders, first match wins: project, base, default
    c.theme_file("fonts/metrics.json")  # a theme file through those layers
    c.owner_label                       # "The owner" unless configured
    c.voice()                           # voice config: default, fallback, configDir, providers
    c.mascot_tags()                     # the tags a shot uses for the mascot (tokens.mascot.tags)

The CLI writes the resolved config to <project>/.inkframe/resolved.json and passes its path in
INKFRAME_CONFIG. Without that variable (a tool run by hand, a unit test) ctx() falls back to the
engine defaults, with the current directory as the project.
"""
import json
import os
import re
import sys
from pathlib import Path

HOME = Path(__file__).resolve().parent.parent


def _deep_merge(base, over):
    out = dict(base)
    for k, v in (over or {}).items():
        out[k] = _deep_merge(out[k], v) if isinstance(v, dict) and isinstance(out.get(k), dict) else v
    return out


LONG_HEIGHT = 1080


def apply_letterbox_to_layout(layout, letterbox, height=LONG_HEIGHT):
    """Move every box of a long-video layout grid so it sits in the picture (frame minus letterbox
    bars). letterbox 0 is a no-op, so the default theme (no bars) is unchanged."""
    if not layout or not letterbox:
        return layout
    y_min, y_max = letterbox, height - letterbox
    out = {}
    for k, v in layout.items():
        if not (isinstance(v, list) and len(v) == 4 and all(isinstance(n, (int, float)) and not isinstance(n, bool) for n in v)):
            out[k] = v
            continue
        x0, y0, x1, y1 = v
        out[k] = [x0, max(y0, y_min), x1, min(y1, y_max)]
    return out


def fit_layout_to_letterbox(tokens):
    """If the merged tokens draw letterbox bars, inset layout.long so safe/title sit in the picture."""
    letterbox = ((tokens.get("framing") or {}).get("letterbox") or 0)
    layout = tokens.get("layout") or {}
    long = layout.get("long") if isinstance(layout, dict) else None
    if not letterbox or not isinstance(long, dict):
        return tokens
    out = dict(tokens)
    out["layout"] = {**layout, "long": apply_letterbox_to_layout(long, letterbox)}
    return out


def _module_defaults():
    out = {}
    for mf in sorted((HOME / "kit").glob("*/module.json")):
        m = json.loads(mf.read_text())
        out[m["name"]] = dict(m.get("defaults") or {})
    return out


def _load_tokens(theme_dir):
    tokens = json.loads((HOME / "themes" / "default" / "tokens.json").read_text())
    if theme_dir:
        f = Path(theme_dir) / "tokens.json"
        if f.exists() and f.resolve() != (HOME / "themes" / "default" / "tokens.json").resolve():
            tokens = _deep_merge(tokens, json.loads(f.read_text()))
    return fit_layout_to_letterbox(tokens)


ID_RX = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]*$")


def engine_theme_ids(home=HOME):
    """The engine themes a video may pick as its base: folders of themes/ with an index.tsx or a tokens.json."""
    d = Path(home) / "themes"
    if not d.is_dir():
        return []
    return sorted(p.name for p in d.iterdir() if p.is_dir() and ID_RX.match(p.name)
                  and any((p / f).exists() for f in ("index.tsx", "index.ts", "tokens.json")))


def layer_tokens(defaults, base, project, base_id):
    """Later wins: the defaults, the base theme's tokens, the project theme's, then the project's
    `bases.<base_id>` section; `bases` never reaches the result (src/merge.ts layerTokens)."""
    section = ((project or {}).get("bases") or {}).get(base_id) if base_id and isinstance((project or {}).get("bases"), dict) else None
    out = _deep_merge(defaults, base if base_id else None)
    out = _deep_merge(out, project)
    out = _deep_merge(out, section if isinstance(section, dict) else None)
    out.pop("bases", None)
    return fit_layout_to_letterbox(out)


# The sane ranges of the motion tokens (src/spring.ts SPRING_RANGES for the spring): (low, high], exclusive low.
SPRING_RANGES = {"damping": (0, 200), "stiffness": (0, 2000), "mass": (0, 50)}
BEAT_MOTION_RANGES = {"beatSamples": (1, 60), "beatStaticStep": (0, 255), "beatLowStep": (0, 255), "beatStaticFailS": (0, 600)}


def _num_errors(o, where, ranges):
    out = []
    for k, v in o.items():
        if k.startswith("_") or k not in ranges:
            continue
        lo, hi = ranges[k]
        if isinstance(v, bool) or not isinstance(v, (int, float)) or v != v:
            out.append(f"{where}.{k} must be a number (got {json.dumps(v)})")
        elif v <= lo:
            out.append(f"{where}.{k} must be greater than {lo:g} (got {v:g})")
        elif v > hi:
            out.append(f"{where}.{k} is {v:g}, over the sane maximum {hi:g}")
    return out


def spring_errors(group, where="motion.spring"):
    """The problems of a `motion.spring` token group ([] when valid or absent), the same rules and wording
    as src/spring.ts springErrors: positive finite numbers under a sane maximum, known keys only."""
    if group is None:
        return []
    if not isinstance(group, dict):
        return [f'{where} must be an object like {{"damping": 11, "stiffness": 170, "mass": 0.7}}']
    out = _num_errors(group, where, SPRING_RANGES)
    out += [f"{where}.{k} is not a spring key (use damping, stiffness, mass or presets)"
            for k in group if not k.startswith("_") and k != "presets" and k not in SPRING_RANGES]
    presets = group.get("presets")
    if presets is None:
        return out
    if not isinstance(presets, dict):
        return out + [f"{where}.presets must be an object of named springs"]
    for name, p in presets.items():
        if name.startswith("_"):
            continue
        at = f"{where}.presets.{name}"
        if not isinstance(p, dict):
            out.append(f'{at} must be an object like {{"damping": 14}}')
            continue
        out += _num_errors(p, at, SPRING_RANGES)
        out += [f"{at}.{k} is not a spring key (use damping, stiffness, mass)" for k in p if not k.startswith("_") and k not in SPRING_RANGES]
    return out


def motion_token_errors(tokens):
    """The problems of the merged `motion` tokens a tool relies on: the spring group and the per-beat
    motion QA thresholds (beatSamples, beatStaticStep, beatLowStep, beatStaticFailS)."""
    m = (tokens or {}).get("motion")
    if m is None:
        return []
    if not isinstance(m, dict):
        return ["motion must be an object"]
    out = spring_errors(m.get("spring"))
    out += _num_errors(m, "motion", BEAT_MOTION_RANGES)
    lo, hi = m.get("beatStaticStep"), m.get("beatLowStep")
    if not out and isinstance(lo, (int, float)) and isinstance(hi, (int, float)) and hi < lo:
        out.append(f"motion.beatLowStep ({hi:g}) must be at least motion.beatStaticStep ({lo:g})")
    return out


class Ctx:
    def __init__(self, cfg, video=None):
        self.cfg = cfg
        self.home = Path(cfg.get("home") or HOME)
        self.project = Path(cfg.get("project") or os.getcwd())
        self.video = Path(video).resolve() if video else None
        self.name = cfg.get("name") or self.project.name
        self.theme_dir = Path(cfg.get("themeDir") or self.home / "themes" / "default")
        self.owner = cfg.get("owner") or {}
        self.owner_label = self.owner.get("label") or "The owner"
        # the same label inside a sentence: "tell the owner", "tell Sam"
        self.owner_in_sentence = "the" + self.owner_label[3:] if self.owner_label.startswith("The ") else self.owner_label
        self._tokens = cfg.get("tokens")
        self._video_tokens = None
        self._script = None
        self._warned = False

    # paths ---------------------------------------------------------------------------------
    def path(self, key):
        """A configured project path ("videos", "data", or any key of config.paths)."""
        defaults = {"videos": "videos", "data": "channel"}
        p = (self.cfg.get("paths") or {}).get(key) or defaults.get(key) or key
        p = Path(p)
        return p if p.is_absolute() else self.project / p

    def data(self, *parts):
        """A file or folder under the project's data path (kit data: topics, hooks, lessons...)."""
        return self.path("data").joinpath(*parts)

    # the video's script and profile ---------------------------------------------------------
    def script(self):
        if self._script is None:
            f = self.video / "script.json" if self.video else None
            self._script = json.loads(f.read_text()) if f and f.exists() else {}
        return self._script

    @property
    def profile(self):
        """The video's profile if its script.json names one, else the project default. A name the
        config does not define is warned about once (on stderr) and applies no overrides."""
        name = self.script().get("profile") or self.cfg.get("profile") or "default"
        known = self.cfg.get("profiles")
        if isinstance(known, dict) and name not in known and name != "default" and not self._warned:
            self._warned = True
            print(f'WARNING: script.json names the profile "{name}", which the config does not define '
                  f'(defined: {", ".join(known) or "none"}); no profile overrides apply', file=sys.stderr)
        return name

    # modules --------------------------------------------------------------------------------
    def module(self, name):
        """All settings of a module: manifest defaults, then config.modules.<name>, then the profile."""
        base = _module_defaults().get(name, {})
        raw = (self.cfg.get("modules") or {}).get(name)
        merged = _deep_merge(base, raw if isinstance(raw, dict) else {})
        prof = ((self.cfg.get("profiles") or {}).get(self.profile) or {}).get(name)
        return _deep_merge(merged, prof if isinstance(prof, dict) else {})

    def setting(self, module, key, default=None):
        return self.module(module).get(key, default)

    def enabled(self, name):
        if name in ("core", "draw", "motion", "sound", "qa"):
            return True
        raw = (self.cfg.get("modules") or {}).get(name)
        if isinstance(raw, dict):
            return bool(raw.get("enabled", True))
        return bool(raw)

    # theme ----------------------------------------------------------------------------------
    def tokens(self):
        """The merged theme tokens. A video with a base theme gets its own layering (default, base,
        project, the project's `bases.<id>`); otherwise the project's tokens, as the CLI resolved them."""
        if self._video_tokens is None:
            base = self.base_theme_dir()
            if base is not None:
                dflt = self.home / "themes" / "default"
                read = lambda d: json.loads((d / "tokens.json").read_text()) if (d / "tokens.json").exists() and d.resolve() != dflt.resolve() else None  # noqa: E731
                own = None if Path(self.theme_dir).resolve() == base.resolve() else read(Path(self.theme_dir))
                self._video_tokens = layer_tokens(json.loads((dflt / "tokens.json").read_text()), read(base), own, self.base_theme)
            else:
                if self._tokens is None:
                    self._tokens = _load_tokens(self.theme_dir)
                self._video_tokens = self._tokens
        return self._video_tokens

    @property
    def base_theme(self):
        """The video's base theme id: script.json "theme", else "theme" of its profile, else None."""
        t = self.script().get("theme")
        if isinstance(t, str) and t:
            return t
        prof = (self.cfg.get("profiles") or {}).get(self.profile) or {}
        t = prof.get("theme") if isinstance(prof, dict) else None
        return t if isinstance(t, str) and t else None

    def base_theme_dir(self):
        """themes/<id> of the video's base theme, or None. An id that is not an engine theme raises
        ValueError naming the valid ids (the CLI refuses it before a tool runs)."""
        bid = self.base_theme
        if bid is None:
            return None
        ids = engine_theme_ids(self.home)
        if not ID_RX.match(bid) or bid not in ids:
            raise ValueError(f'theme "{bid}" is not an engine theme (themes/<id>; valid ids: {", ".join(ids) or "none"})')
        return self.home / "themes" / bid

    def theme_dirs(self):
        """The theme folders of the video, first match wins: the project theme (unless it is the default
        or the base itself), the base theme, themes/default."""
        dflt = (self.home / "themes" / "default").resolve()
        own = Path(self.theme_dir).resolve()
        out = [] if own == dflt else [own]
        for d in (self.base_theme_dir(), dflt):
            if d is not None and Path(d).resolve() not in out:
                out.append(Path(d).resolve())
        return out

    def theme_file(self, rel):
        """A theme file (fonts/metrics.json, chapter-card.json, ...) from the first layer that has it, or None."""
        return next((d / rel for d in self.theme_dirs() if (d / rel).exists()), None)

    def mascot_tags(self):
        """The JSX tags that draw the mascot in shot source (docs/CONTRACT.md, section 6)."""
        return list((self.tokens().get("mascot") or {}).get("tags") or ["Mascot", "LiveMascot"])

    # voice ----------------------------------------------------------------------------------
    def voice(self):
        """The voice config: the providers built into the core module, then config.voice, then the
        video's profile ("voice" key of the profile). `configDir` is absolute."""
        v = _deep_merge({"default": "elevenlabs", "providers": {}}, self.module("core").get("voice") or {})
        v = _deep_merge(v, self.cfg.get("voice") or {})
        prof = ((self.cfg.get("profiles") or {}).get(self.profile) or {}).get("voice")
        v = _deep_merge(v, prof if isinstance(prof, dict) else {})
        d = Path(v.get("configDir") or "~/.config/inkframe").expanduser()
        v["configDir"] = str(d if d.is_absolute() else self.project / d)
        return v


def ctx(video=None):
    """Build the context. `video` defaults to VIDEO_DIR."""
    f = os.environ.get("INKFRAME_CONFIG")
    cfg = json.loads(Path(f).read_text()) if f and Path(f).exists() else {"home": str(HOME), "project": os.environ.get("INKFRAME_PROJECT") or os.getcwd()}
    return Ctx(cfg, video or os.environ.get("VIDEO_DIR"))
