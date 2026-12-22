import io
import json
import runpy
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import Mock, patch

ART = Path(__file__).resolve().parent


class PullTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dest = Path(tmp.name)
        self.model = self.dest / "repair_shop.glb"
        self.parts = self.dest / "repair_shop.parts.json"
        for path in (self.model, self.parts):
            path.write_text("old")
        self.copies = []

        self.check_glb = Mock()

    def pull(self, names, missing=None):
        def copy(command, check):
            self.copies.append(command[:-1])
            target = Path(command[-1])
            if target.name == missing:
                raise subprocess.CalledProcessError(1, command)
            source = ART.parent / "public/models" / target.name
            target.write_bytes(source.read_bytes())

        report = 'OK unrelated: ignored\nparts repair_shop: {"model":"repair_shop"}\nexports ' + json.dumps(names)
        body = json.dumps({"status": "ok", "stdout": report})
        runner = str(ART / "run_in_blender.py")
        checker = SimpleNamespace(Rejected=ValueError, check_glb=self.check_glb)
        with patch.dict("sys.modules", pull_glb=checker), patch("sys.path", sys.path.copy()), \
                patch("sys.argv", [runner, str(ART / "buildings.py"), "--pull", str(self.dest)]), \
                patch("subprocess.Popen") as process, patch("subprocess.run", copy), redirect_stdout(io.StringIO()) as output:
            process.return_value.stdout.readline.side_effect = [
                '{"id":1}', json.dumps({"id": 2, "result": {"content": [{"text": body}]}})]
            runpy.run_path(runner)
        return output.getvalue()

    def test_single_export_replaces_both_files(self):
        output = self.pull(["repair_shop"])
        self.assertEqual(self.copies, [["docker", "cp", "blender-mcp:/home/blender/work/export/repair_shop.glb"]])
        self.check_glb.assert_called_once_with(self.model.read_bytes())
        self.assertTrue(self.model.read_bytes().startswith(b"glTF"))
        self.assertEqual(json.loads(self.parts.read_text()), {"model": "repair_shop"})
        self.assertTrue(output.startswith("OK unrelated: ignored\n"))
        self.assertNotIn("exports ", output)

    def test_batch_copies_each_distinct_export_once(self):
        self.pull(["repair_shop", "scenery", "repair_shop"])
        self.assertEqual([Path(command[-1]).name for command in self.copies], ["repair_shop.glb", "scenery.glb"])

    def test_sidecar_replaces_symlink_without_writing_through_it(self):
        other = self.parts.rename(self.dest / "other")
        self.parts.symlink_to(other)
        self.pull(["repair_shop"])
        self.assertEqual(other.read_text(), "old")
        self.assertFalse(self.parts.is_symlink())

    def test_scenery_without_sidecar(self):
        self.pull(["scenery"])
        self.assertTrue((self.dest / "scenery.glb").exists())
        self.assertEqual(self.parts.read_text(), "old")

    def test_failed_copy_continues_batch(self):
        with self.assertRaisesRegex(SystemExit, "could not copy repair_shop.glb"):
            self.pull(["repair_shop", "scenery"], missing="repair_shop.glb")
        self.assertTrue((self.dest / "scenery.glb").exists())
        self.check_glb.assert_called_once()

    def test_rejection_preserves_pair_and_continues_batch(self):
        self.check_glb.side_effect = [ValueError("bad model"), None]
        with self.assertRaisesRegex(SystemExit, "repair_shop.glb: bad model"):
            self.pull(["repair_shop", "scenery"])
        self.assertTrue((self.dest / "scenery.glb").exists())
        for path in (self.model, self.parts):
            self.assertEqual(path.read_text(), "old")

    def test_invalid_manifest_never_copies(self):
        for names in ([], ["../outside"]):
            with self.assertRaises(SystemExit):
                self.pull(names)
        self.assertFalse(self.copies)
