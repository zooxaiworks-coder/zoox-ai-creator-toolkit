# Visual Creator Studio

Open the saved **studio.html** directly in a modern browser on a system that allows local HTML JavaScript and downloads. No connection is needed, including on the first open after downloading. Airplane mode works. Mobile Chrome can handle the responsive UI, but the Android file handler must offer a browser or you may need to transfer the file to a desktop. Do not open a source viewer or GitHub's HTML file preview and expect scripts to run.

1. **Storyboard:** select a shot card; edit its visual/camera/audio/transition. Split at an interior playhead, or at the midpoint. Editing a shared boundary adjusts both adjacent shots; remove a shot to extend its neighbor.
2. **Timeline:** scrub with the slider or Play. The phone-like frame is a text preview only.
3. **Captions:** edit single-line Malayalam/English cues, place them in gaps, and download SRT/VTT. Studio embeds a Malayalam font under SIL OFL 1.1. Use a Malayalam-capable font in your separate video editor.
4. **Prompts:** edit named variables, preview the selected shot, and import or download a reusable versioned template JSON.
5. **Project:** edit metadata and duration; adjust the final shot to match the runtime. Import/export project JSON. For referenced files, attach only the matching local files so they can be SHA-256 hashed in memory. The bundled sample includes its small original continuity note. The ZIP includes nine documents, never referenced media. The browser hashes at most 64 MiB of attached files per export in total. The CLI streams larger files instead. The browser also limits JSON imports to 2 MB, expanded prompts to 8 MiB and production ZIP to 16 MiB. An edit or import made during export cancels that snapshot; only one ZIP export can run at once. Serving the Studio from an insecure non-local HTTP origin may prevent hashing; use the standalone file.
6. **ZIP:** the browser only creates an archive; it does not unpack a ZIP supplied by a user. For an existing pack, extract it using your OS, then import project.json and separately attach any referenced media. Save your JSON explicitly; unsaved tab state is not restored automatically.

## Parity and build

The Python CLI and JavaScript validator implement the same project-v1 and template rules. Both reject duplicate JSON keys, non-integer timestamps, gaps/overlap in shots, overlapping captions, unresolved variables, and unsafe asset paths. Browser permissions and fixed file size caps are additional constraints. No CLI or runtime dependency was added. Production document parity is tested byte-for-byte for all three shipped samples, not asserted for every possible file or font combination.

Run from repository root:

    python web/build.py
    python web/build.py --check
    python -m unittest discover -s tests -v

Node (20+) enables differential tests. Python-only testing reports the Node-backed tests as skipped. The stdlib build embeds CSS, JS, the OFL Malayalam font and licence, original example and prompt data into one file. Do not hand-edit generated markup.

Optional actual-browser test requires a local Playwright install and Chromium (test-only):

    node tests/studio-browser.cjs

Set PLAYWRIGHT_MODULE and CHROMIUM_PATH if pointing to an existing Chromium install. Use STUDIO_BROWSER=firefox for the Playwright Firefox binary. Set STUDIO_EVIDENCE for a custom screenshot/download directory. CI uses standard public GitHub-hosted Windows and Linux runners with no artifacts, deployed site, billing or additional runners.
