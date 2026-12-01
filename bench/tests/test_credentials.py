"""Which credential a run gets: the subscription token unless the API key is
asked for by name (Ben, 2026-11-04: runs come out of his plan, not the API)."""

import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from vgbench.execute import resolve_credential  # noqa: E402


class CredentialTest(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp(prefix="vgb-cred-"))
        self.file = self.dir / "claude-oauth-token"

    def write(self, mode):
        self.file.write_text("tok-from-file\n")
        os.chmod(self.file, mode)

    def test_the_subscription_token_from_the_environment(self):
        self.assertEqual(resolve_credential("subscription", {"CLAUDE_CODE_OAUTH_TOKEN": "tok"}, self.file), ("CLAUDE_CODE_OAUTH_TOKEN", "tok"))

    def test_the_subscription_token_from_the_owner_only_file(self):
        self.write(0o600)
        self.assertEqual(resolve_credential("subscription", {}, self.file), ("CLAUDE_CODE_OAUTH_TOKEN", "tok-from-file"))

    def test_a_file_others_can_read_is_refused(self):
        self.write(0o644)
        with self.assertRaises(SystemExit):
            resolve_credential("subscription", {}, self.file)

    def test_an_api_key_in_the_shell_is_never_used_for_a_subscription_run(self):
        with self.assertRaises(SystemExit):
            resolve_credential("subscription", {"ANTHROPIC_API_KEY": "sk"}, self.file)
        self.assertEqual(resolve_credential("api-key", {"ANTHROPIC_API_KEY": "sk"}, self.file), ("ANTHROPIC_API_KEY", "sk"))


if __name__ == "__main__":
    unittest.main()
