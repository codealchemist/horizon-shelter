import io
import json
import runpy
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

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

    def pull(self, names, corrupt=False):
        def copy(command, check):
            self.copies.append(command[:-1])
            target = Path(command[-1])
            source = ART.parent / "public/models" / target.name
            target.write_bytes(b"bad" if corrupt else source.read_bytes())

        report = 'OK unrelated: ignored\nparts repair_shop: {"model":"repair_shop"}\nexports ' + json.dumps(names)
        body = json.dumps({"status": "ok", "stdout": report})
        runner = str(ART / "run_in_blender.py")
        with patch("sys.argv", [runner, str(ART / "buildings.py"), "--pull", str(self.dest)]), \
                patch("subprocess.Popen") as process, patch("subprocess.run", copy), redirect_stdout(io.StringIO()) as output:
            process.return_value.stdout.readline.side_effect = [
                '{"id":1}', json.dumps({"id": 2, "result": {"content": [{"text": body}]}})]
            runpy.run_path(runner)
        return output.getvalue()

    def test_single_export_replaces_both_files(self):
        output = self.pull(["repair_shop"])
        self.assertEqual(self.copies, [["docker", "cp", "blender-mcp:/home/blender/work/export/repair_shop.glb"]])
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

    def test_bad_copy_preserves_pair(self):
        with self.assertRaises(SystemExit):
            self.pull(["repair_shop"], corrupt=True)
        for path in (self.model, self.parts):
            self.assertEqual(path.read_text(), "old")

    def test_invalid_manifest_never_copies(self):
        for names in ([], ["../outside"]):
            with self.assertRaises(SystemExit):
                self.pull(names)
        self.assertFalse(self.copies)
