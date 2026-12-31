import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from garden_dashboard import Dashboard
from retain_evidence import run_retention
from storage_budget import GIB, reserve, storage_status


class StorageBudgetTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.app = Dashboard(self.root)
        self.app.check_feedback_storage()
        self.db = self.app.data_dir / 'feedback.sqlite3'
        self.retention = {'no_spray_hours': 2, 'samples_per_hour': 1}
        (self.root / 'retention_config.json').write_text(json.dumps(self.retention))

    @patch('storage_budget.shutil.disk_usage')
    def test_inflight_capacity_and_recovery(self, usage):
        usage.return_value.free = 5 * GIB
        with reserve(self.root, GIB):
            self.assertIsNone(reserve(self.root, GIB, capture=True))
        with reserve(self.root, GIB, capture=True):
            pass
        usage.return_value.free = 4 * GIB
        self.assertIsNone(reserve(self.root, 1, capture=True))
        self.assertTrue(storage_status(self.root)['paused'])
        usage.return_value.free = 7 * GIB
        with reserve(self.root, 1, capture=True):
            self.assertFalse(storage_status(self.root)['paused'])

    def test_old_video_expiry_respects_keep(self):
        directory = self.root / 'event-videos'
        directory.mkdir()
        for index in range(3):
            clip = directory / f'motion_20261201_123456_00000{index}.mp4'
            clip.write_bytes(b'test clip')
            if index < 2:
                os.utime(clip, (1, 1))
        with self.app.database() as db:
            db.execute('INSERT INTO kept_clips VALUES (?)', ('motion_20261201_123456_000001',))
        run_retention(self.root, self.retention, self.db, apply=True)
        self.assertEqual(sorted(p.stem[-1] for p in directory.iterdir()), ['1', '2'])
