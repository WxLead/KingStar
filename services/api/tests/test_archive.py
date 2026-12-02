from __future__ import annotations

import gc
import tempfile
import unittest
from pathlib import Path

from start_api import db
from start_api.agent import session_log
from start_api.agent.harness_gateway import session_workspace


class ArchiveTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.previous_db = db._db_path  # noqa: SLF001
        db.init_db(Path(self.temp_dir.name))

    def tearDown(self) -> None:
        db._db_path = self.previous_db  # noqa: SLF001
        gc.collect()
        self.temp_dir.cleanup()

    def test_archived_paper_and_note_keep_content_until_restored(self) -> None:
        db.upsert_paper("paper-1", {"title": "A Paper"})
        db.save_note("paper-1", "<p>Research note</p>")
        db.archive_item("note", "paper-1", "Paper note")
        self.assertFalse(db.library_fields_for(["paper-1"])["paper-1"]["has_notes"])
        self.assertEqual(db.get_note("paper-1")["html"], "<p>Research note</p>")

        db.archive_item("paper", "paper-1", "A Paper")
        self.assertIn("paper-1", db.archived_ids("paper"))
        self.assertEqual(len(db.list_archived_items()), 2)

        self.assertTrue(db.restore_item("paper", "paper-1"))
        self.assertTrue(db.restore_item("note", "paper-1"))
        self.assertTrue(db.library_fields_for(["paper-1"])["paper-1"]["has_notes"])
        self.assertEqual(db.get_note("paper-1")["html"], "<p>Research note</p>")

    def test_archived_session_can_be_restored_with_history(self) -> None:
        session = session_log.create_session(title="Research")
        session_id = session["session_id"]
        session_log.archive_session(session_id)
        self.assertNotIn(session_id, {item["session_id"] for item in session_log.list_sessions()})
        self.assertIn(session_id, {item["session_id"] for item in session_log.list_archived_sessions()})

        self.assertTrue(session_log.restore_session(session_id))
        self.assertIn(session_id, {item["session_id"] for item in session_log.list_sessions()})
        self.assertEqual(session_log.get_session(session_id)["title"], "Research")

    def test_project_session_uses_selected_folder_and_unlink_keeps_chat(self) -> None:
        folder = Path(self.temp_dir.name) / "research"
        folder.mkdir()
        project = session_log.create_project(str(folder))
        self.assertEqual(session_log.create_project(str(folder))["project_id"], project["project_id"])
        session = session_log.create_session(project_id=project["project_id"])
        self.assertEqual(session_workspace(session["session_id"]), folder.resolve())
        self.assertEqual(session_log.get_session(session["session_id"])["project_id"], project["project_id"])

        self.assertTrue(session_log.remove_project(project["project_id"]))
        self.assertTrue(folder.is_dir())
        self.assertIsNone(session_log.get_session(session["session_id"])["project_id"])
        self.assertIn(session["session_id"], {item["session_id"] for item in session_log.list_sessions()})

    def test_purging_archived_content_removes_records_and_data(self) -> None:
        db.upsert_paper("paper-2", {"title": "To remove"})
        db.save_note("paper-2", "<p>Bound note</p>")
        db.archive_item("paper", "paper-2", "To remove")
        db.archive_item("note", "paper-2", "Bound note")
        self.assertTrue(db.is_archived_item("paper", "paper-2"))
        db.delete_paper_data("paper-2")
        self.assertFalse(db.is_archived_item("paper", "paper-2"))
        self.assertFalse(db.is_archived_item("note", "paper-2"))
        self.assertIsNone(db.get_note("paper-2"))

        db.save_note("scratch:note-1", "<p>Independent note</p>")
        db.archive_item("note", "scratch:note-1", "Independent note")
        self.assertTrue(db.purge_archived_note("scratch:note-1"))
        self.assertIsNone(db.get_note("scratch:note-1"))
        self.assertFalse(db.is_archived_item("note", "scratch:note-1"))

        session = session_log.create_session(title="To remove")
        session_log.archive_session(session["session_id"])
        self.assertTrue(session_log.delete_session(session["session_id"]))
        self.assertIsNone(session_log.get_session(session["session_id"]))


if __name__ == "__main__":
    unittest.main()
