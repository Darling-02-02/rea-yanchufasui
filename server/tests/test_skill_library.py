import sqlite3
import unittest

from app import db, skill_library


class BundledSkillLibrary(unittest.TestCase):
    def test_library_is_complete_and_free(self):
        library = skill_library.load_library()
        self.assertEqual(len(library), 2436)
        self.assertEqual(len({s["id"] for s in library}), 2436)
        self.assertTrue(all(s["price"] == 0 for s in library))
        self.assertTrue(all(s["builtin"] == 1 for s in library))
        self.assertTrue(all(len(s["body"]) > 0 for s in library))
        categories = {s["category"] for s in library}
        self.assertIn("基因组与变异", categories)
        self.assertIn("单细胞与空间", categories)
        self.assertGreaterEqual(len(categories), 15)

    def test_sync_mirrors_library_idempotently(self):
        conn = sqlite3.connect(":memory:")
        conn.row_factory = sqlite3.Row
        conn.executescript(db.SCHEMA)
        first = skill_library.sync(conn)
        self.assertEqual(first["count"], 2436)
        self.assertEqual(first["inserted"], 2436)
        count = conn.execute("SELECT COUNT(*) AS n FROM skills").fetchone()["n"]
        self.assertEqual(count, 2436)
        priced = conn.execute("SELECT COUNT(*) AS n FROM skills WHERE price<>0").fetchone()["n"]
        self.assertEqual(priced, 0)
        second = skill_library.sync(conn)
        self.assertTrue(second["skipped"])
        conn.close()


if __name__ == "__main__":
    unittest.main()
