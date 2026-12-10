import copy
import csv
import hashlib
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from zoox_toolkit import core

ROOT = Path(__file__).resolve().parents[1]
EXAMPLE = ROOT / "examples" / "malayalam-story-30.json"
EXPECTED = {"project.json","production-brief.md","storyboard.md","shots.csv","prompts.json",
            "captions.srt","captions.vtt","asset-manifest.json","checklist.md"}

class ToolkitTests(unittest.TestCase):
    def setUp(self):
        self.raw = core.read_json(EXAMPLE)

    def cli(self, *args):
        return subprocess.run([sys.executable, "-m", "zoox_toolkit", *map(str,args)], cwd=ROOT,
                              capture_output=True, encoding="utf-8", check=False)

    def test_all_original_examples(self):
        for name, duration in [("product-demo-15",15000),("malayalam-story-30",30000),("window-light-60",60000)]:
            with self.subTest(name=name):
                src=ROOT/"examples"/(name+".json")
                self.assertEqual(core.project(core.read_json(src))["duration_ms"], duration)
                self.assertEqual(self.cli("qa", src).returncode, 0)

    def test_end_to_end_unicode_export(self):
        with tempfile.TemporaryDirectory() as tmp:
            out=Path(tmp)/"new"
            proc=self.cli("export", EXAMPLE, out)
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertEqual({p.name for p in out.iterdir()}, EXPECTED)
            self.assertIn("അവസാന വിളക്ക്", (out/"storyboard.md").read_text(encoding="utf-8"))
            self.assertIn("ആ വിളക്ക് ആരാണ് തെളിയിച്ചത്?", (out/"captions.srt").read_text(encoding="utf-8"))
            self.assertIn("00:00:02.000 --> 00:00:04.800", (out/"captions.vtt").read_text(encoding="utf-8"))
            m=core.read_json(out/"asset-manifest.json")
            self.assertFalse(m["files_copied"])
            a=EXAMPLE.parent/m["assets"][0]["path"]
            self.assertEqual(m["assets"][0]["sha256"],hashlib.sha256(a.read_bytes()).hexdigest())
            self.assertEqual(len(core.read_json(out/"prompts.json")["shots"]), 3)

    def test_plan_and_individual_commands(self):
        with tempfile.TemporaryDirectory() as tmp:
            t=Path(tmp)
            jobs=[("plan",ROOT/"examples/malayalam-brief.json",t/"plan.json"),
                  ("storyboard",EXAMPLE,t/"shots.csv","--format","csv"),
                  ("prompts",EXAMPLE,t/"prompts.json"),
                  ("captions",ROOT/"examples/timed-captions.json",t/"cap.srt","--format","srt")]
            for args in jobs:
                proc=self.cli(*args)
                self.assertEqual(proc.returncode,0,proc.stderr)
            self.assertEqual(self.cli("qa",t/"plan.json").returncode,0)
            self.assertEqual(len(list(csv.DictReader(io.StringIO((t/"shots.csv").read_text(encoding="utf-8"))))),3)
            self.assertIn("00:00:02,000 --> 00:00:04,800",(t/"cap.srt").read_text(encoding="utf-8"))

    def test_exports_are_deterministic(self):
        with tempfile.TemporaryDirectory() as tmp:
            t=Path(tmp)
            for name in ("a","b"):
                self.assertEqual(self.cli("export",EXAMPLE,t/name).returncode,0)
            for name in EXPECTED:
                self.assertEqual((t/"a"/name).read_bytes(),(t/"b"/name).read_bytes())

    def test_shot_timing(self):
        for value in (False,-1,1000,5500,31000,5000.0):
            with self.subTest(value=value):
                q=copy.deepcopy(self.raw); q["shots"][1]["start_ms"]=value
                with self.assertRaises(core.Invalid): core.project(q)

    def test_end_must_match_runtime(self):
        self.raw["shots"][-1]["end_ms"]-=1
        with self.assertRaisesRegex(core.Invalid,"match duration_ms"): core.project(self.raw)

    def test_duplicate_case_insensitive_ids(self):
        self.raw["shots"][1]["id"]=self.raw["shots"][0]["id"].upper()
        with self.assertRaisesRegex(core.Invalid,"duplicate shot ID"): core.project(self.raw)

    def test_caption_overlap_and_delimiter(self):
        for key,val in [("start_ms",4799),("end_ms",30001),("text","bad --> cue")]:
            q=copy.deepcopy(self.raw); q["captions"][1][key]=val
            with self.subTest(key=key),self.assertRaises(core.Invalid): core.project(q)

    def test_caption_escapes_markup(self):
        for fmt in ("vtt","srt"):
            self.assertIn("&lt;b&gt; &amp;", core.subtitles([{"text":"<b> &","start_ms":0,"end_ms":1}],fmt))

    def test_reject_empty_control_and_placeholder(self):
        for bad in ("  ","x\n\ny","{unfilled}","x\x00",chr(55296)):
            q=copy.deepcopy(self.raw); q["title"]=bad
            with self.subTest(bad=bad),self.assertRaises(core.Invalid): core.project(q)

    def test_path_validation(self):
        for name in ("../outside.txt","/outside.txt","C:/outside.txt","a\\b.txt","a/../b","a//b","CON.txt","a/","a./b","a /b"):
            with self.subTest(name=name), self.assertRaises(core.Invalid): core.relative_asset(name)

    def test_duplicate_asset_paths(self):
        self.raw["assets"].append({"path":"ASSETS/LANTERN-BOARD.TXT","role":"Duplicate"})
        with self.assertRaisesRegex(core.Invalid,"Duplicate asset"): core.project(self.raw)

    def test_missing_asset_no_partial_pack(self):
        with tempfile.TemporaryDirectory() as tmp:
            t=Path(tmp); src=t/"source.json"; src.write_text(core.json_text(self.raw),encoding="utf-8")
            r=self.cli("export",src,t/"out")
            self.assertEqual(r.returncode,1)
            self.assertIn("Missing asset",r.stderr)
            self.assertFalse((t/"out").exists())

    def test_existing_paths_are_not_overwritten(self):
        with tempfile.TemporaryDirectory() as tmp:
            t=Path(tmp); out=t/"a.txt"; out.write_text("original",encoding="utf-8")
            self.assertEqual(self.cli("plan",ROOT/"examples/malayalam-brief.json",out).returncode,1)
            self.assertEqual(out.read_text(encoding="utf-8"),"original")
            self.assertEqual(self.cli("export",EXAMPLE,t).returncode,1)

    def test_asset_and_output_symlinks_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            t=Path(tmp).resolve(); (t/"safe").mkdir()
            (t/"safe"/"example.txt").write_text("fixture",encoding="utf-8")
            try:
                (t/"link").symlink_to(t/"safe",target_is_directory=True)
            except OSError:
                self.skipTest("Filesystem does not permit creating test symlinks")
            info=core.project(self.raw); info["assets"]=[{"path":"link/example.txt","role":"Test"}]
            with self.assertRaisesRegex(core.Invalid,"symlink"): core.asset_manifest(info,t)
            self.assertEqual(self.cli("export",EXAMPLE,t/"link"/"out").returncode,1)
            self.assertFalse((t/"safe"/"out").exists())

    def test_csv_formula_like_text_is_not_exported_as_formula(self):
        self.raw["shots"][0]["visual"]="=1+1"
        out=core.shots_csv(core.project(self.raw))
        self.assertEqual(next(csv.DictReader(io.StringIO(out)))["visual"],"'=1+1")

    def test_template_rejects_undeclared_variable(self):
        with tempfile.TemporaryDirectory() as tmp:
            t=Path(tmp)
            template=core.read_json(core.TEMPLATE); template["image"]="{undefined}"
            src=t/"template.json"; src.write_text(core.json_text(template),encoding="utf-8")
            r=self.cli("export",EXAMPLE,t/"out","--template",src)
            self.assertEqual(r.returncode,1)
            self.assertIn("unresolved",r.stderr)
            self.assertFalse((t/"out").exists())

    def test_invalid_and_duplicate_json_fail_cleanly(self):
        for content in (b"not JSON",b'{"title":"a","title":"b"}',b'\xff'):
            with self.subTest(content=content), tempfile.TemporaryDirectory() as tmp:
                p=Path(tmp)/"bad.json";p.write_bytes(content)
                r=self.cli("qa",p)
                self.assertEqual(r.returncode,1)
                self.assertNotIn("Traceback",r.stderr)

    def test_unknown_fields_rejected(self):
        self.raw["extra"]="not in schema"
        with self.assertRaisesRegex(core.Invalid,"unknown extra"): core.project(self.raw)

if __name__=="__main__":
    unittest.main()
