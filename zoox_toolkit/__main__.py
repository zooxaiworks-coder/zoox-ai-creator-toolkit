"""Command-line interface: python -m zoox_toolkit --help."""
import argparse
import sys
from pathlib import Path
from . import __version__
from . import core

def run(argv=None):
    parser = argparse.ArgumentParser(description="Turn an authored creator brief into an offline production pack.")
    parser.add_argument("--version", action="version", version=__version__)
    commands = parser.add_subparsers(dest="command", required=True)
    help_text = {"plan": "Make an editable project from a brief", "qa": "Check timing, prompts and local asset references",
                 "storyboard": "Compile a Markdown or CSV shot list", "prompts": "Compile provider-neutral prompts",
                 "captions": "Convert explicitly timed subtitles to SRT or WebVTT", "export": "Create a new production pack"}
    for name, desc in help_text.items():
        p = commands.add_parser(name, help=desc, description=desc)
        p.add_argument("input", type=Path, help="UTF-8 JSON")
        if name != "qa":
            p.add_argument("output", type=Path, help="A new file or, for export, a new directory")
        if name in {"qa", "prompts", "export"}:
            p.add_argument("--template", type=Path, default=core.TEMPLATE, help="Versioned visual template")
        if name in {"storyboard", "captions"}:
            p.add_argument("--format", choices=("md","csv") if name=="storyboard" else ("srt","vtt"), required=True)
    args = parser.parse_args(argv)
    try:
        source = core.read_json(args.input)
        if args.command == "plan":
            core.write_new(args.output, core.json_text(core.planner(source)))
            return 0
        if args.command == "captions":
            if isinstance(source, dict) and "shots" in source:
                rows = core.project(source)["captions"]
            else:
                rows = core.caption_input(source)
            core.write_new(args.output, core.subtitles(rows, args.format))
            return 0
        info = core.project(source)
        if args.command == "storyboard":
            rendered = core.shots_md(info) if args.format == "md" else core.shots_csv(info)
            core.write_new(args.output, rendered)
            return 0
        prompts = core.template_prompts(info, args.template)
        if args.command == "prompts":
            core.write_new(args.output, core.json_text(prompts))
            return 0
        manifest = core.asset_manifest(info, args.input.absolute().parent)
        if args.command == "qa":
            print(f"PASS: {len(info['shots'])} shots, {len(info['captions'])} captions, {len(manifest['assets'])} referenced assets")
            return 0
        files = core.export_files(info, manifest, prompts)
        core.path_no_indirection(args.output)
        args.output.mkdir(exist_ok=False)
        for filename, content in files.items():
            core.write_new(args.output / filename, content)
        print(f"Created {len(files)} files in {args.output}")
        return 0
    except (core.Invalid, OSError, UnicodeError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

if __name__ == "__main__":
    raise SystemExit(run())
