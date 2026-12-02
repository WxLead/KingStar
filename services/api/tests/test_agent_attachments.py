from __future__ import annotations

import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from start_api import db
from start_api.agent.harness_gateway import _attachments_for_prompt


class AgentAttachmentTests(unittest.TestCase):
    def setUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.previous_db = db._db_path  # noqa: SLF001
        db.init_db(Path(self.directory.name))

    def tearDown(self) -> None:
        db._db_path = self.previous_db  # noqa: SLF001
        self.directory.cleanup()

    def test_dragged_paper_and_note_are_resolved_for_the_turn(self) -> None:
        db.upsert_paper("paper-1", {"title": "Visual Reasoning", "abstract": "A useful abstract"})
        db.save_note("note-1", "<p>First <strong>observation</strong></p>")
        with patch("start_api.agent.tools.get_paper_text", return_value={
            "ok": True, "data": {"text": "Original paper body"},
        }):
            prompt = _attachments_for_prompt([
                {"kind": "paper", "id": "paper-1", "title": "Old title"},
                {"kind": "note", "id": "note-1", "title": "My note"},
            ])
        self.assertIn("Paper: Visual Reasoning", prompt)
        self.assertIn("Original paper body", prompt)
        self.assertIn("Attached note 2 (UI label: My note; this label is not part of the note body)", prompt)
        self.assertIn("First observation", prompt)
        self.assertNotIn("<strong>", prompt)
        self.assertNotIn("note_id:", prompt)
        self.assertIn("Do not use glob, shell, database", prompt)

    def test_note_title_matching_body_is_not_counted_as_a_second_line(self) -> None:
        db.save_note("note-hello", '<p style="text-align: justify;"></p><p>你好</p>')
        prompt = _attachments_for_prompt([
            {"kind": "note", "id": "note-hello", "title": "你好"},
        ])
        self.assertEqual(prompt.count("你好"), 1)
        self.assertIn("Exact note body:\n你好", prompt)


if __name__ == "__main__":
    unittest.main()
