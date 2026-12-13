"""Deterministic validation and export for authored creator projects."""
import csv
import hashlib
import io
import json
import re
import stat
from html import escape
from pathlib import Path, PureWindowsPath

VERSION = 1
FIELDS = ("title", "brief", "platform", "language", "tone", "audience", "duration_ms", "constraints")
SHOT = ("id", "start_ms", "end_ms", "visual", "camera", "audio", "transition")
TOKEN = re.compile(r"\{([a-z_][a-z0-9_]*)\}")
PART = re.compile(r"[A-Za-z0-9][A-Za-z0-9_. -]{0,119}\Z")
ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,47}\Z")
TEMPLATE = Path(__file__).resolve().parent.parent / "templates" / "visual-v1.json"
MAX_JSON = 2_000_000
BAD_CONTROL = re.compile(r"[\x00-\x1f\x7f]")

class Invalid(ValueError):
    """An authoring or file error the creator can fix."""

def duplicates(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise Invalid(f"Duplicate JSON key: {key}")
        result[key] = value
    return result

def read_json(path):
    with path.open("rb") as f:
        blob = f.read(MAX_JSON + 1)
    if len(blob) > MAX_JSON:
        raise Invalid(f"{path.name}: input exceeds {MAX_JSON} bytes")
    try:
        return json.loads(blob.decode("utf-8-sig"), object_pairs_hook=duplicates)
    except (UnicodeError, json.JSONDecodeError, RecursionError) as exc:
        raise Invalid(f"{path.name}: invalid UTF-8 JSON ({exc})") from exc

def json_text(obj):
    return json.dumps(obj, ensure_ascii=False, indent=2) + "\n"

def fields(obj, where, required, optional=()):
    if not isinstance(obj, dict):
        raise Invalid(f"{where}: expected an object")
    unknown, missing = set(obj) - set((*required, *optional)), set(required) - set(obj)
    if unknown or missing:
        raise Invalid(f"{where}: missing {', '.join(sorted(missing)) or 'none'}; unknown {', '.join(sorted(unknown)) or 'none'}")

def string(value, where):
    if not isinstance(value, str) or not value.strip() or len(value) > 1800 or BAD_CONTROL.search(value):
        raise Invalid(f"{where}: expected non-empty, single-line text (maximum 1800 characters)")
    if TOKEN.search(value):
        raise Invalid(f"{where}: fill in unresolved template variables")
    try:
        value.encode("utf-8", errors="strict")
    except UnicodeError as exc:
        raise Invalid(f"{where}: invalid Unicode") from exc
    return value.strip()

def integer(value, where, lo, hi):
    if type(value) is not int or not lo <= value <= hi:
        raise Invalid(f"{where}: expected integer milliseconds in [{lo}, {hi}]")
    return value

def supported_version(obj):
    if type(obj["schema_version"]) is not int or obj["schema_version"] != VERSION:
        raise Invalid(f"schema_version must be {VERSION}")

def constraints(values):
    if not isinstance(values, list) or len(values) > 30:
        raise Invalid("constraints: expected an array of up to 30 text values")
    return [string(x, f"constraints[{i}]") for i, x in enumerate(values)]

def brief(obj):
    fields(obj, "brief", ("schema_version", *FIELDS))
    supported_version(obj)
    result = {k: string(obj[k], k) for k in FIELDS[:-2]}
    result["duration_ms"] = integer(obj["duration_ms"], "duration_ms", 1000, 3_600_000)
    result["constraints"] = constraints(obj["constraints"])
    return {"schema_version": VERSION, **result}

def planner(F):
    info = brief(F)
    total = info["duration_ms"]
    data = [
        ("hook", 0, total//5, f"Show the central question behind: {info['brief'][:1500]}", "Start close on one readable, relevant detail.", "One distinct opening sound; keep spoken words clear.", "Cut on a gesture."),
        ("develop", total//5, total*7//10, "Show what changes and why it matters to the intended audience.", "Change scale or angle once; maintain screen direction.", "Keep ambience continuous and leave space around dialogue.", "Cut on a motivated sound."),
        ("payoff", total*7//10, total, "Answer the opening question with a visible payoff.", "Hold the final detail long enough to read.", "Resolve the sound motif and leave a short tail.", "End cleanly on the final beat."),
    ]
    return {**info, "shots": [dict(zip(SHOT, x)) for x in data], "captions": [], "assets": []}

def timeline(rows, duration, caption=False):
    kind = "captions" if caption else "shots"
    if not isinstance(rows, list) or len(rows) > 1000 or (not caption and not rows):
        raise Invalid(f"{kind}: expected an ordered array with at most 1000 entries")
    out, prev, ids = [], 0, set()
    keys = ("start_ms", "end_ms", "text") if caption else SHOT
    for i, row in enumerate(rows):
        where = f"{kind}[{i}]"
        fields(row, where, keys)
        start = integer(row["start_ms"], where+".start_ms", 0, duration)
        end = integer(row["end_ms"], where+".end_ms", 0, duration)
        if start < prev or end <= start:
            raise Invalid(f"{where}: overlapping, unsorted, or empty interval")
        if not caption and start != prev:
            raise Invalid(f"{where}: shot timeline has a gap; expected start_ms={prev}")
        item = {k: (row[k] if k.endswith("_ms") else string(row[k], where+"."+k)) for k in keys}
        if caption and "-->" in item["text"]:
            raise Invalid(f"{where}: caption text contains a time-arrow delimiter")
        if not caption:
            key = item["id"].casefold()
            if not ID.fullmatch(item["id"]) or key in ids:
                raise Invalid(f"{where}: invalid or duplicate shot ID")
            ids.add(key)
        out.append(item)
        prev = end
    if not caption and prev != duration:
        raise Invalid(f"shots: end_ms must match duration_ms ({duration})")
    return out

def relative_asset(value):
    value = string(value, "asset path")
    parts = value.split("/")
    if any(not PART.fullmatch(p) or p.endswith((".", " ")) or PureWindowsPath(p).is_reserved() for p in parts):
        raise Invalid(f"Unsafe asset path {value!r}; use portable relative paths such as assets/board.txt")
    return value

def project(obj):
    fields(obj, "project", ("schema_version", *FIELDS, "shots"), ("captions", "assets"))
    info = brief({k: obj[k] for k in ("schema_version", *FIELDS)})
    duration = info["duration_ms"]
    shots = timeline(obj["shots"], duration)
    subs = timeline(obj.get("captions", []), duration, caption=True)
    assets = obj.get("assets", [])
    if not isinstance(assets, list) or len(assets) > 100:
        raise Invalid("assets: expected an array of up to 100 entries")
    names, normalized = set(), []
    for i, item in enumerate(assets):
        fields(item, f"assets[{i}]", ("path", "role"))
        name = relative_asset(item["path"])
        folded = name.casefold()
        if folded in names:
            raise Invalid(f"Duplicate asset: {name}")
        names.add(folded)
        normalized.append({"path": name, "role": string(item["role"], "asset role")})
    return {**info, "shots": shots, "captions": subs, "assets": normalized}

def caption_input(obj):
    fields(obj, "caption file", ("schema_version", "duration_ms", "captions"))
    supported_version(obj)
    maximum = integer(obj["duration_ms"], "duration_ms", 1000, 3_600_000)
    return timeline(obj["captions"], maximum, caption=True)

def timestamp(ms, comma=False):
    hr, ms = divmod(ms, 3_600_000)
    mn, ms = divmod(ms, 60_000)
    sec, ms = divmod(ms, 1000)
    return f"{hr:02}:{mn:02}:{sec:02}{',' if comma else '.'}{ms:03}"

def subtitles(rows, fmt):
    is_srt = fmt == "srt"
    out = [] if is_srt else ["WEBVTT", ""]
    for n, row in enumerate(rows, 1):
        if is_srt:
            out.append(str(n))
        out += [timestamp(row["start_ms"], is_srt)+" --> "+timestamp(row["end_ms"], is_srt),
                escape(row["text"], quote=False), ""]
    return "\n".join(out)+"\n" if out else ""

def template_prompts(info, template_path=TEMPLATE):
    template = read_json(template_path)
    fields(template, "template", ("schema_version", "id", "variables", "image", "motion", "negative"))
    supported_version(template)
    fields(template["variables"], "template.variables", (
        "title", "language", "tone", "platform", "visual", "camera", "transition", "constraints"))
    for var, desc in template["variables"].items():
        string(desc, f"template.variables.{var}")
    name = string(template["id"], "template.id")
    out = []
    for shot in info["shots"]:
        values = {**info, **shot, "constraints": "; ".join(info["constraints"]) or "None specified"}
        prompts = {}
        for key in ("image", "motion", "negative"):
            val = template[key]
            if not isinstance(val, str) or not val.strip() or len(val) > 1800 or BAD_CONTROL.search(val):
                raise Invalid(f"template.{key}: expected non-empty, single-line template text")
            tokens = TOKEN.findall(val)
            if set(tokens) - set(template["variables"]) or re.search(r"[{}]", TOKEN.sub("", val)):
                raise Invalid(f"template.{key}: unresolved or malformed variable")
            prompts[key] = TOKEN.sub(lambda m: values[m.group(1)], val)
        out.append({"shot_id": shot["id"], **prompts})
    return {"schema_version": VERSION, "template_id": name, "shots": out}

def spreadsheet(value):
    # Prevent spreadsheet-formula interpretation of free-form creator input.
    text = str(value)
    key = text.lstrip()
    return "'"+text if key.startswith(("=", "+", "-", "@")) else text

def shots_csv(info):
    target = io.StringIO(newline="")
    writer = csv.writer(target, lineterminator="\n")
    writer.writerow(SHOT)
    for row in info["shots"]:
        writer.writerow([spreadsheet(row[k]) for k in SHOT])
    return target.getvalue()

def md(value):
    return re.sub(r"([\\`*_{}\[\]<>|#!])", r"\\\1", value)

def shots_md(info):
    out = [f"# Shot list: {md(info['title'])}", ""]
    for s in info["shots"]:
        out += [f"## {s['id']} | {timestamp(s['start_ms'])} to {timestamp(s['end_ms'])}", ""]
        out += [f"- **{k.title()}:** {md(s[k])}" for k in SHOT[3:]]
        out.append("")
    return "\n".join(out)+"\n"

def path_no_indirection(path):
    # lstat every existing component before opening; reject Windows reparse points too.
    for item in (*reversed(path.absolute().parents), path.absolute()):
        try:
            st = item.lstat()
        except FileNotFoundError:
            continue
        if stat.S_ISLNK(st.st_mode) or getattr(st, "st_file_attributes", 0) & 0x400:
            raise Invalid(f"Refusing symlink or reparse point: {item}")

def asset_manifest(info, root):
    assets = []
    path_no_indirection(root)
    for item in info["assets"]:
        name = item["path"]
        target = root.joinpath(*name.split("/"))
        path_no_indirection(target)
        if not target.is_file():
            raise Invalid(f"Missing asset: {name}")
        digest, size = hashlib.sha256(), 0
        with target.open("rb") as stream:
            for chunk in iter(lambda: stream.read(1024*1024), b""):
                digest.update(chunk)
                size += len(chunk)
        assets.append({**item, "bytes": size, "sha256": digest.hexdigest()})
    return {"schema_version": VERSION, "files_copied": False, "assets": assets}

def export_files(info, manifest, prompts):
    info_lines = [f"# {md(info['title'])}", "", md(info["brief"]), ""]
    info_lines += [f"- **{k.title()}:** {md(info[k])}" for k in ("platform", "language", "tone", "audience")]
    info_lines += [f"- **Runtime:** {timestamp(info['duration_ms'])}", "", "## Constraints", ""]
    info_lines += ["- "+md(c) for c in info["constraints"]] or ["- None specified."]
    checks = ["# Before production", "", "- [ ] Verify the hook and payoff.", "- [ ] Verify character and prop continuity.",
              "- [ ] Review the rights of any media you add.", "- [ ] Review captions in the target editor.",
              "- [ ] Check that the export stays inside the delivery runtime.",
              "- [ ] Bring referenced assets separately; the manifest lists fingerprints, not media.", ""]
    return {"project.json": json_text(info), "production-brief.md": "\n".join(info_lines)+"\n",
            "storyboard.md": shots_md(info), "shots.csv": shots_csv(info), "prompts.json": json_text(prompts),
            "captions.srt": subtitles(info["captions"], "srt"), "captions.vtt": subtitles(info["captions"], "vtt"),
            "asset-manifest.json": json_text(manifest), "checklist.md": "\n".join(checks)}

def write_new(path, data):
    path_no_indirection(path)
    with path.open("x", encoding="utf-8", newline="") as stream:
        stream.write(data)
