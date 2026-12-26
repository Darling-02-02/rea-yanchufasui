import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app import db, ssh_manager


CONFIG = """
Host lab
  HostName 192.168.1.10
  User alice
  Port 2222
  IdentityFile ~/.ssh/lab_key

Host gpu-* *.internal
  User ignored

Host github
  HostName github.com
  User git
"""


class SshHosts(unittest.TestCase):
    def test_parse_config_ignores_wildcards(self):
        hosts = ssh_manager.parse_ssh_config(CONFIG)
        aliases = [h["alias"] for h in hosts]
        self.assertEqual(aliases, ["lab", "github"])
        lab = hosts[0]
        self.assertEqual(lab["hostname"], "192.168.1.10")
        self.assertEqual(lab["user"], "alice")
        self.assertEqual(lab["port"], 2222)
        self.assertTrue(lab["identity_file"].endswith("lab_key"))

    def test_build_command_for_config_alias(self):
        host = {"source": "config", "alias": "lab", "host": "192.168.1.10", "port": 2222, "username": "alice", "identity_file": ""}
        cmd = ssh_manager.build_command(host, "uname -a")
        self.assertEqual(cmd[-2:], ["lab", "uname -a"])
        self.assertNotIn("-p", cmd)

    def test_build_command_for_manual_host(self):
        host = {"source": "manual", "alias": "", "host": "10.0.0.5", "port": 2200, "username": "bob", "identity_file": "~/.ssh/id_test"}
        cmd = ssh_manager.build_command(host, "whoami")
        self.assertEqual(cmd[-1], "whoami")
        self.assertEqual(cmd[-2], "bob@10.0.0.5")
        self.assertIn("-p", cmd)
        self.assertIn("2200", cmd)
        self.assertIn("-i", cmd)

    def test_validation_rejects_bad_input(self):
        with self.assertRaises(ValueError):
            ssh_manager._validate_host_payload({"host": ""})
        with self.assertRaises(ValueError):
            ssh_manager._validate_host_payload({"host": "-oProxyCommand=evil"})
        with self.assertRaises(ValueError):
            ssh_manager._validate_host_payload({"host": "example.org", "port": 70000})

    def test_add_list_delete_manual_host(self):
        conn = sqlite3.connect(":memory:")
        conn.row_factory = sqlite3.Row
        conn.executescript(db.SCHEMA)
        with tempfile.TemporaryDirectory() as tmp:
            cfg = Path(tmp) / "config"
            with patch.object(ssh_manager, "SSH_CONFIG", cfg):
                row = ssh_manager.add_host(conn, {"name": "demo", "host": "127.0.0.1", "port": 22, "username": "me"})
                listed = ssh_manager.list_hosts(conn)
                self.assertEqual([h["id"] for h in listed["hosts"]], [row["id"]])
                self.assertTrue(ssh_manager.delete_host(conn, row["id"]))
                self.assertEqual(ssh_manager.list_hosts(conn)["hosts"], [])
        conn.close()


if __name__ == "__main__":
    unittest.main()
