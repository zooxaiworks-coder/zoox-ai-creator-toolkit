"""Generate the standalone offline page using the Python standard library."""
import argparse
import base64
import hashlib
import json
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "web"

def js(value):
    # Prevent a literal script end tag in editable source data.
    return json.dumps(value, ensure_ascii=False).replace("<", "\\u003c")

def build():
    doc = (SRC / "shell.html").read_text(encoding="utf-8")
    data = {
        "STARTER": json.loads((ROOT / "examples/malayalam-story-30.json").read_text(encoding="utf-8")),
        "DEFAULT_TEMPLATE": json.loads((ROOT / "templates/visual-v1.json").read_text(encoding="utf-8")),
        "STARTER_ASSET": (ROOT / "examples/assets/lantern-board.txt").read_bytes().decode("utf-8"),
    }
    replacements = {"DATA": "\n".join("const " + k + " = " + js(v) + ";" for k, v in data.items())}
    for name, path in {"STYLES": "style.css", "ENGINE": "engine.js", "APP": "app.js"}.items():
        replacements[name] = (SRC / path).read_text(encoding="utf-8")
    font = (SRC / "fonts/noto-sans-malayalam-regular.ttf.b64").read_text(encoding="ascii").strip()
    font_css = (
        '@font-face{font-family:"Studio Malayalam";src:url("data:font/ttf;base64,'
        + font
        + '") format("truetype");font-style:normal;font-weight:400;font-display:swap;'
          'unicode-range:U+0D00-0D7F,U+200C-200D,U+25CC}\n'
    )
    replacements["STYLES"] = font_css + replacements["STYLES"]
    replacements["FONT_LICENSE"] = escape((SRC / "fonts/OFL-Noto-Sans-Malayalam.txt").read_text(encoding="utf-8"))
    replacements["CSP_SCRIPT"] = " ".join(
        "'sha256-" + base64.b64encode(hashlib.sha256(replacements[name].encode("utf-8")).digest()).decode("ascii") + "'"
        for name in ("DATA", "ENGINE", "APP")
    )
    for name, value in replacements.items():
        doc = doc.replace("/*__" + name + "__*/", value)
    return doc

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--output", type=Path, default=ROOT / "studio.html")
    args = parser.parse_args()
    data = build().encode("utf-8")
    if args.check:
        if args.output.read_bytes() != data:
            parser.error("studio.html is stale. Run python web/build.py")
    else:
        args.output.write_bytes(data)

if __name__ == "__main__":
    main()
