import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app import db, skill_import


SAMPLE = """---
name: demo-skill
description: >
  A multi-line demo skill
  for the importer.
license: MIT
metadata:
  author: demo-author
---

# Demo

Body text.
"""


class SkillImport(unittest.TestCase):
    def test_frontmatter_parsing(self):
        meta, body = skill_import._parse_frontmatter(SAMPLE)
        self.assertEqual(meta["name"], "demo-skill")
        self.assertEqual(meta["description"], "A multi-line demo skill for the importer.")
        self.assertEqual(meta["license"], "MIT")
        self.assertEqual(skill_import._meta_author(meta["metadata"]), "demo-author")
        self.assertIn("# Demo", body)

    def test_tags_keep_license_and_mark_import(self):
        meta, _ = skill_import._parse_frontmatter(SAMPLE)
        tags = skill_import._tags(meta)
        self.assertIn("MIT", tags)
        self.assertIn("本机导入", tags)

    def test_sync_inserts_unpriced_included_skill(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "skills"
            skill_dir = root / "demo-skill"
            skill_dir.mkdir(parents=True)
            (skill_dir / "SKILL.md").write_text(SAMPLE, encoding="utf-8")
            conn = sqlite3.connect(":memory:")
            conn.row_factory = sqlite3.Row
            conn.executescript(db.SCHEMA)
            with patch.object(skill_import, "skill_roots", return_value=[("DSH 技能", root)]):
                stats = skill_import.sync(conn)
                self.assertEqual(stats["imported"], 1)
                row = conn.execute("SELECT * FROM skills").fetchone()
                self.assertEqual(row["name"], "demo-skill")
                self.assertEqual(row["price"], 0)
                self.assertEqual(row["builtin"], 1)
                again = skill_import.sync(conn)
                self.assertEqual(again["imported"], 0)
                self.assertEqual(again["skipped"], 1)
            conn.close()


if __name__ == "__main__":
    unittest.main()
