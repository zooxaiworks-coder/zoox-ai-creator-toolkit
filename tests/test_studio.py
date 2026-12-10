"""Cross-runtime differential tests; no browser install or network required."""
import copy
import hashlib
import io
import json
import shutil
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path

from zoox_toolkit import core
from web.build import build

ROOT = Path(__file__).resolve().parents[1]
SAMPLE = ROOT / "examples/malayalam-story-30.json"
DRIVER = ROOT / "tests/studio-driver.cjs"
NODE = shutil.which("node")

def command(*args):
    return subprocess.run([NODE, str(DRIVER), *map(str,args)], cwd=ROOT, capture_output=True, check=False)

class GeneratedPage(unittest.TestCase):
    def test_standalone_reproducible(self):
        self.assertEqual((ROOT / "studio.html").read_bytes(), build().encode("utf-8"))
        self.assertIn("connect-src 'none'", build())
        self.assertNotIn("script-src 'unsafe-inline'", build())
        self.assertEqual(build().count("'sha256-"), 3)
        self.assertNotIn("<script src=", build())
        self.assertNotIn("/*__", build())

@unittest.skipUnless(NODE, "Node required for browser-engine parity")
class EngineParity(unittest.TestCase):
    def test_production_zip_and_byte_parity_for_all_examples(self):
        for source in [SAMPLE,ROOT/"examples/product-demo-15.json",ROOT/"examples/window-light-60.json"]:
            with self.subTest(example=source.name), tempfile.TemporaryDirectory() as t:
                p=core.project(core.read_json(source)); m=core.asset_manifest(p, source.parent)
                expected=core.export_files(p,m,core.template_prompts(p))
                mf=Path(t)/"manifest.json"; mf.write_bytes(core.json_text(m).encode("utf-8"))
                out=command("zip",source,core.TEMPLATE,mf)
                self.assertEqual(out.returncode,0,out.stderr.decode("utf-8"))
                with zipfile.ZipFile(io.BytesIO(out.stdout)) as z:
                    self.assertIsNone(z.testzip())
                    self.assertEqual(z.namelist(),list(expected))
                    for name, body in expected.items():
                        self.assertEqual(z.read(name),body.encode("utf-8"),name)

    def test_invalid_project_fixtures_match_python(self):
        original=core.read_json(SAMPLE)
        cases=[
            lambda p:p.update(schema_version=True),
            lambda p:p.update(duration_ms=True),
            lambda p:p.update(captions=None),
            lambda p:p.update(unexpected=True),
            lambda p:p.update(title="\u0085"),
            lambda p:p.update(title="invalid \ud800"),
            lambda p:p.update(title="unresolved {foo}"),
            lambda p:p["shots"][1].update(id=p["shots"][0]["id"].upper()),
            lambda p:p["shots"][1].update(start_ms=5001),
            lambda p:p["shots"][1].update(start_ms=4999),
            lambda p:p["shots"][-1].update(end_ms=29999),
            lambda p:p["captions"][1].update(start_ms=201),
            lambda p:p["captions"][0].update(text="bad --> cue"),
            lambda p:p["assets"][0].update(path="../external.txt"),
            lambda p:p["assets"][0].update(path="AUX.txt"),
            lambda p:p["assets"][0].update(path="COM1 .txt"),
            lambda p:p["assets"].append({"path":"ASSETS/LANTERN-BOARD.TXT","role":"duplicate"}),
            lambda p:p["assets"][0].update(path="C:\\external.txt"),
        ]
        for i, mutation in enumerate(cases):
            with self.subTest(case=i), tempfile.TemporaryDirectory() as t:
                p=copy.deepcopy(original);mutation(p)
                f=Path(t)/"p.json";f.write_text(json.dumps(p,ensure_ascii=True),encoding="utf-8")
                with self.assertRaises(core.Invalid) as py:core.project(core.read_json(f))
                js=command("validate",f,core.TEMPLATE)
                self.assertEqual(js.returncode,1)
                kind = str(py.exception)
                if kind.startswith("Unsafe asset path"):
                    self.assertTrue(js.stderr.decode("utf-8").startswith("Unsafe asset path"))
                else:
                    self.assertEqual(js.stderr.decode("utf-8").strip().split(":")[0],kind.split(":")[0])

    def test_raw_json_integer_and_duplicates(self):
        txt=SAMPLE.read_text(encoding="utf-8")
        for bad in [txt.replace('"schema_version": 1','"schema_version": 1.0'),
                    txt.replace('"duration_ms": 30000','"duration_ms": 3e4'),
                    txt.replace('"duration_ms": 30000','"duration_ms": 30000, "duration_ms": 30000')]:
            with self.subTest(), tempfile.TemporaryDirectory() as t:
                p=Path(t)/"p.json";p.write_text(bad,encoding="utf-8")
                with self.assertRaises(core.Invalid):core.project(core.read_json(p))
                self.assertEqual(command("validate",p,core.TEMPLATE).returncode,1)

    def test_template_contract(self):
        tpl=core.read_json(core.TEMPLATE)
        for q in ["{nonexistent}","Use {broken delimiter","\nunsafe"]:
            with self.subTest(q=q), tempfile.TemporaryDirectory() as t:
                x={**tpl,"image":q};p=Path(t)/"t.json";p.write_text(core.json_text(x),encoding="utf-8")
                with self.assertRaises(core.Invalid):core.template_prompts(core.project(core.read_json(SAMPLE)),p)
                self.assertEqual(command("validate",SAMPLE,p).returncode,1)

    def test_caption_metadata_sample_reference_is_unchanged(self):
        data=(ROOT/"examples/assets/lantern-board.txt").read_bytes()
        p=core.project(core.read_json(SAMPLE))
        self.assertEqual(core.asset_manifest(p,SAMPLE.parent)["assets"][0]["sha256"],hashlib.sha256(data).hexdigest())
