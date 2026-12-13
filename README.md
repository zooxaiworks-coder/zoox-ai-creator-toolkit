# ZOOX AI Creator Toolkit

An offline, dependency-free production kit for creators. Take an authored brief to an editable timeline, shot list, prompts and subtitles without an account or API key. The kit **plans and validates**; it does not generate images, video, audio, translations or transcripts.

## Caption Lab (browser utility)

[Open Caption Lab online](https://zoox-ai-creator-toolkit-zoox-coder.vercel.app/) or download the standalone HTML below.

Open [`web/index.html`](web/index.html) in a browser after downloading the file or cloning the repository. Paste tab-separated start/end seconds and authored captions, validate timing, and export SRT or WebVTT. No login, API, external assets or network requests are required. Malayalam and other Unicode scripts are supported; manual timing only. The browser utility is independent of the Python CLI.

## First export

Clone the repository, open a terminal in it, and use Python 3.10 or newer. On Windows, replace `python` with `py -3` if needed.

```sh
python -m zoox_toolkit qa examples/malayalam-story-30.json
python -m zoox_toolkit export examples/malayalam-story-30.json my-first-pack
```

Open `my-first-pack/production-brief.md` and `storyboard.md`. Use `shots.csv` as the production sheet, `prompts.json` as starting points for a provider of your choice, and `captions.srt` or `captions.vtt` for your editor. Captions are explicitly timed, not speech recognition. Malayalam is preserved as UTF-8; your editor must have an appropriate Malayalam font.

## Commands

| Command | What it does |
| --- | --- |
| `plan BRIEF NEW_PROJECT` | Builds an editable hook, development and payoff outline from an authored brief. |
| `qa PROJECT` | Checks shot coverage, caption timing, template variables and referenced local assets. |
| `storyboard PROJECT NEW_FILE --format md` | Compiles Markdown; use `--format csv` for a sheet. |
| `prompts PROJECT NEW_FILE` | Fills the provider-neutral image, motion and negative prompt template; accepts `--template PATH`. |
| `captions PROJECT_OR_CAPTIONS NEW_FILE --format srt` | Exports authored timestamps to SRT; use `--format vtt` for WebVTT. |
| `export PROJECT NEW_DIRECTORY` | Writes nine files: editable project, brief, storyboard, CSV, prompts, two caption formats, asset manifest and checklist. |

Use `python -m zoox_toolkit plan examples/malayalam-brief.json my-plan.json` to start from a brief. Edit the resulting shots before production. See [15-second product demo](examples/product-demo-15.json), [30-second Malayalam story](examples/malayalam-story-30.json), [60-second tutorial](examples/window-light-60.json), and [caption-only example](examples/timed-captions.json).

Shot entries are ordered and cover the runtime exactly. Captions are ordered, non-overlapping and bounded by the runtime; gaps are allowed. Times are integer milliseconds. Each cue is one line. Use explicit relative asset names under the project directory. The asset manifest records fingerprints without copying media. The pack is portable as a document set, but production media travels separately. Output paths must be new and their parent directories must exist. Validation completes before a pack is created; an interrupted write can leave a partial folder, so use a fresh path for retry.

The CLI uses no external Python dependencies. Linux was tested for this candidate; Windows invocation is documented but not runtime-verified. No GUI or timeline rendering is included. See [input schemas](schemas/), [example walkthrough](docs/workflow.md) and [contributing](CONTRIBUTING.md).

## Tests

```sh
python -m unittest discover -s tests -v
```

MIT, see [LICENSE](LICENSE). Example scripts and the text-only continuity reference are original to this project. Do not assume that media or services used with the generated prompts share this license.
