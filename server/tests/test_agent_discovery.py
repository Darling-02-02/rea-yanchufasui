import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app import agents


class AgentDiscovery(unittest.TestCase):
    def test_registry_entries_are_well_formed(self):
        for aid, spec in agents.AGENT_DEFS.items():
            self.assertTrue(spec["label"], aid)
            self.assertTrue(spec["bins"], aid)
            self.assertIn(spec.get("stdin"), (None, "dash", "pipe"), aid)

    def test_list_agents_reports_host_state(self):
        items = agents.list_agents()
        self.assertEqual({a["id"] for a in items}, set(agents.AGENT_DEFS))
        for a in items:
            self.assertIsInstance(a["available"], bool)
            if a["available"]:
                self.assertTrue(a["path"])

    def test_search_path_includes_common_install_dirs(self):
        existing = [d for d in agents._extra_bin_dirs() if d.is_dir()]
        if not existing:
            self.skipTest("no common install directory exists on this host")
        self.assertIn(str(existing[0]), agents._search_path())

    def test_unknown_agent_is_not_resolved(self):
        self.assertIsNone(agents._resolve("does-not-exist"))
        self.assertIsNone(agents._command("does-not-exist", "hi"))

    def test_dsh_patch_gets_managed_bio_mcp_block(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp) / "dsh-home"
            with patch.dict(os.environ, {"YCFS_AGENT_DSH_HOME": str(home)}):
                resolved = agents._prepare_dsh_home()
            text = (resolved / "cordis.patch.yml").read_text(encoding="utf-8")
            self.assertIn("# >>> ycfs-managed-bio-mcp >>>", text)
            self.assertIn("id: ycfs-bio-mcp", text)
            self.assertIn("@deepseek-ai/dsh-mcp-client", text)
            with patch.dict(os.environ, {"YCFS_AGENT_DSH_HOME": str(home)}):
                agents._prepare_dsh_home()
            again = (resolved / "cordis.patch.yml").read_text(encoding="utf-8")
            self.assertEqual(again.count("id: ycfs-bio-mcp"), 1)


if __name__ == "__main__":
    unittest.main()
