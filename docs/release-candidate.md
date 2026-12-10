# v0.2 release review checklist

The draft against main includes the earlier v0.1 CLI. Keep PR #1 for historical review, and review only the combined PR #2 for any later founder-authorized merge. Neither merging the draft nor creating tags/releases is part of this review.

1. Verify the PR base is `main` and the candidate process is pinned to its current head, not the earlier stacked base.
2. Read the exact-head GitHub Actions jobs for Python + Node parity on Windows/Linux and the real headless browser checks. These are hosted standard runners for this public repository, with no Actions artifact uploads or deployment.
3. Download the exact standalone HTML from that commit. Run the [offline demo](five-minute-demo.md). Inspect the program's nine-file ZIP (no assets) and visually verify the embedded Malayalam font.
4. Validate authored subtitles with your intended video editor; browser-native VTT and FFmpeg are checked, but that is not a claim about all video editors. Android file-manager behavior and native Safari require real-device testing.
5. Verify the MIT code licence alongside the unmodified font's SIL OFL 1.1 source notice in `web/fonts/`.
6. Review [security boundaries](../SECURITY.md) and [next goals](roadmap.md). No metrics, adoption, or generated footage are asserted.
7. Founder reviews the exact draft and decides whether to merge. A tag or release is a separate decision.
