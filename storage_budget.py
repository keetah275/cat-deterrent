"""Shared storage admission for live capture and review on the Pi."""
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import tempfile
import time

GIB = 1024 ** 3
EVIDENCE = ('captures', 'captures-tc41', 'cat-results', 'event-videos')
CONFIG = Path(__file__).with_name('storage_policy.json')


def policy():
    settings = json.loads(CONFIG.read_text())
    if not 0 < settings['reserve_gib'] < settings['warning_gib'] or settings['budget_gib'] <= 0:
        raise ValueError('Invalid storage thresholds')
    return settings


def clip_path(root, event):
    if not isinstance(event, str) or not re.fullmatch(r'motion_\d{8}_\d{6}_\d{6}', event):
        return None
    path = root / 'event-videos' / (event + '.mp4')
    if path.parent.is_symlink() or path.is_symlink() or not path.is_file():
        return None
    return path


def storage_status(root):
    settings = policy()
    used = 0
    for directory in EVIDENCE:
        for folder, _, files in os.walk(root / directory):
            for name in files:
                try:
                    used += os.lstat(os.path.join(folder, name)).st_blocks * 512
                except FileNotFoundError:
                    continue
    free = shutil.disk_usage(root).free
    state = root / '.storage-budget' / 'capture-needed'
    try:
        needed = int(state.read_text())
    except FileNotFoundError:
        needed = 0
    paused = needed > min(free - settings['reserve_gib'] * GIB, settings['budget_gib'] * GIB - used)
    return dict(paused=paused, used=used, free=free, budget=int(settings['budget_gib'] * GIB),
                reserve=int(settings['reserve_gib'] * GIB), warning=int(settings['warning_gib'] * GIB))


def reserve(root, size, capture=False):
    """Return an open lease, or None. Kernel locks expire on process death."""
    state = root / '.storage-budget'
    state.mkdir(exist_ok=True)
    with (state / 'admission.lock').open('a+') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        pending = 0
        for path in state.glob('lease-*'):
            with path.open() as other:
                try:
                    fcntl.flock(other, fcntl.LOCK_EX | fcntl.LOCK_NB)
                except BlockingIOError:
                    pending += int(other.read())
                else:
                    path.unlink()
        def fits():
            status = storage_status(root)
            return pending + size <= min(status['free'] - status['reserve'], status['budget'] - status['used'])
        marker_needed = state / 'capture-needed'
        if capture:
            temporary = marker_needed.with_suffix('.tmp')
            temporary.write_text(str(size))
            temporary.replace(marker_needed)
        if not fits():
            # Limit cleanup retries across both services during sustained pressure.
            marker = state / 'last-cleanup'
            if marker.exists() and time.time() - marker.stat().st_mtime < 60:
                return None
            marker.touch()
            from retain_evidence import run_retention
            import sqlite3
            try:
                run_retention(root, json.loads((root / 'retention_config.json').read_text()),
                              Path('/var/lib/garden-dashboard/feedback.sqlite3'), apply=True)
            except (OSError, ValueError, sqlite3.Error) as error:
                print(f'Storage cleanup unavailable: {error}', flush=True)
            if not fits():
                return None
        if capture:
            marker_needed.unlink(missing_ok=True)
        lease = tempfile.NamedTemporaryFile(mode='w+', dir=state, prefix='lease-', delete=False)
        fcntl.flock(lease, fcntl.LOCK_EX)
        lease.write(str(size))
        lease.flush()
        return lease
