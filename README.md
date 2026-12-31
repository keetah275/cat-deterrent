# Garden cat-deterrent prototype

Documentation checked against the repository on **30 November 2026**.

The Raspberry Pi 5 prototype captures garden movement, reviews image bursts with
YOLO, logs hypothetical spray decisions, and provides a phone dashboard with
feedback. **There is no GPIO, relay, pump control, or actual spraying.** The user
has chosen to pause the experiment and reuse the Pi with another microSD card.
This records that intention; it does not claim services have been stopped.

## Development and Deployment

Develop on the MacBook Air and push changes to GitHub, the central repository.
The Raspberry Pi is the production environment and pulls updates from GitHub's
`main` branch.

On the Mac, review the changes you want to publish. For a README update, run
these commands on `main`:

```bash
cd ~/Developer/cat-deterrent
git diff -- README.md
git add README.md
git commit -m "Document the development and deployment workflow"
git push origin main
```

On the Pi, the systemd user timer `garden-update.timer` checks GitHub every
five minutes. Local changes in the Pi checkout prevent deployment. When an
update is deployed, only running services affected by the changes are restarted.

Run these commands on the Pi as the user that owns the timer. The first shows
the last and next scheduled checks. The second shows recent deployment logs.

```bash
systemctl --user list-timers --all garden-update.timer
journalctl _SYSTEMD_USER_UNIT=garden-update.service -n 50 --no-pager
```

See [Pi updater setup and rollback](deploy/README.md) for recovery instructions.

## Current pipeline

TC41 RTSP camera → continuous background capture → motion detection at 640 × 360
→ five clean native-resolution frames → persistent YOLO review worker →
WOULD SPRAY / NO SPRAY summary → dashboard feedback and evidence retention.

The original Pi Camera Module 3 NoIR Wide and saved-image replay remain supported.
The C325WB was an earlier camera choice; the current experiment uses the TC41.
The worker analyses completed motion bursts, not continuous video. Stationary
animals that never trigger motion can be missed.

| Component | Implementation | Runtime |
| --- | --- | --- |
| Capture | `motion_detector.py`, `frame_sources.py` | `.venv`, system OpenCV/Picamera2 |
| Animal detection | `cat_detector.py`, `review_worker.py` | `.venv-cat`, Ultralytics YOLO |
| Spray policy | `spray_decisions.py`, `spray_policy.json` | Logging only |
| Dashboard | `garden_dashboard.py`, `dashboard/` | System Python standard library, port 8080 |
| Feedback | SQLite | `/var/lib/garden-dashboard/feedback.sqlite3` in service mode |
| Retention | `retain_evidence.py` | Hourly systemd timer |

For saved-image tests and YOLO installation, see [CAT_DETECTION.md](CAT_DETECTION.md).
[PROJECT_PLAN.md](PROJECT_PLAN.md) records goals, results, and remaining work.
[DECISIONS.md](DECISIONS.md) documents an optional, separate OpenAI API experiment;
it is not used by the automatic local review worker.

## Pause, swap the card, and resume

### Pause without losing the experiment

Stop capture, review, and cleanup, and prevent them starting after reboot:

```bash
sudo systemctl stop garden-detector garden-review garden-retention.timer garden-retention.service
sudo systemctl disable garden-detector garden-review garden-retention.timer
```

Leave `garden-dashboard` running if you still want to review existing evidence.
To stop it as well, use `sudo systemctl stop garden-dashboard`. Check the actual
state with `systemctl is-active garden-detector garden-review garden-retention.timer`.
A disabled service can still be running; disable controls boot startup, stop
controls the current process. Stopping these services does not delete evidence.

Before removing the card:

```bash
sudo shutdown -h now
```

Wait for shutdown to finish, then disconnect power and swap the microSD card.
The original card retains this setup, its environments, files, database, and
installed services. Keep it labelled. Data stored on external disks would need
those disks too. A Git push is not a full backup.

### Important reminder: check the camera IP when returning

**The camera IP may have changed while this Pi was away.** Find the camera's
current IP in its app or your router. Check the stored URL locally on the Pi:

```bash
cd ~/cat-deterrent
nano camera-service.env
```

Update only the IP if necessary. Keep the camera-account username/password,
RTSP port, and selected path intact. The higher-resolution experiment uses
`/stream1`; `/stream2` is the lower-quality alternative. Do not paste the complete
URL into chat, logs, screenshots, or Git: it contains credentials. The file is
ignored by Git and should retain owner-only permissions (`chmod 600 camera-service.env`).
The setup helper refuses to overwrite an existing file; use an editor to change it.
Reserve the camera's IP using your router's DHCP/address reservation settings to
reduce future address changes. The Pi's own IP can change too; check `hostname -I`
if the phone dashboard bookmark no longer works.

Also check camera position and detection zone before interpreting missed captures.
The preview command in the configuration section shows the active area.

### Resume deliberately

Once the camera IP and zone are correct:

```bash
sudo systemctl start garden-dashboard garden-review garden-detector
sudo systemctl status garden-detector garden-review garden-dashboard --no-pager
```

Walk slowly through the zone and confirm a capture and a logged review. The
service units select their own Python interpreters; no venv activation is needed.
When ready to allow boot startup and automatic deletion again:

```bash
sudo systemctl enable garden-dashboard garden-review garden-detector
sudo systemctl enable --now garden-retention.timer
```

The retention timer is persistent: enabling it may catch up a missed cleanup.
Preview `python3 retain_evidence.py` first if you want to inspect expired evidence.
Changing the credentials file takes effect on detector startup/restart; it does
not require reinstalling the unit or `daemon-reload`.

### What to back up

A full image of the original card is the most complete backup. For a file backup,
stop capture/review/retention and stop the dashboard before copying SQLite, then
preserve these locations on another disk:

- `~/cat-deterrent/`: code, configs, private `camera-service.env`, model weights,
  evidence, decisions, and `.review-worker/queue.sqlite3` plus its lock/state directory.
- `/var/lib/garden-dashboard/`: feedback database. Manual dashboard runs can instead
  use `~/cat-deterrent/dashboard-data/` or a custom `--data-dir`.
- Installed `garden-*.service` and `garden-retention.timer` files under
  `/etc/systemd/system/`. Their tracked templates are also in the repository.

Most runtime data, both venvs, models, and credentials are intentionally ignored
by Git. Protect backups containing credentials and garden images. If moving to a
fresh OS rather than returning to the original card, recreate Python environments
and reinstall the units; simply cloning the repository does not restore feedback,
credentials, captured evidence, or enabled-service state.

## Current configuration

The services use `config-tc41-night.json` throughout the day and night. There is
no automatic day/night profile switching. Bare `python motion_detector.py` instead
uses `config.json`, whose source is the Pi camera; it is not the RTSP service profile.

| Night/service setting | Current value | Meaning |
| --- | --- | --- |
| `source` | `rtsp` | URL comes from the environment |
| `fps` | 10 | Motion processing rate; RTSP decoding reads continuously |
| `threshold` | 25 | Brightness-difference cutoff |
| `min_area` | 200 | Minimum dilated contour area inside the zone |
| `motion_frames` | 2 | Consecutive positive motion comparisons |
| `ignore_border` | 60 | Exclude 60 pixels on every side |
| `detection_polygon` | Six vertices in the config | Restrict detection to paving |
| `cooldown` | 10 seconds | Minimum spacing between trigger starts |
| `burst_frames` | 5, built-in default | Clean images per trigger |
| `burst_interval` | 0.2 seconds, built-in default | Minimum spacing between burst images |
| `output_dir` | `captures/tc41-night-test` | Preview, metadata, and `raw/` bursts |

Five consecutive motion comparisons proved too restrictive for the dark
cat-sized-object test. Two comparisons with area 200 detected that test object;
real night-time animal accuracy still needs evidence. Night streaks and rain can
produce nuisance captures that YOLO correctly rejects as NO SPRAY.

The active area is the intersection of the border and polygon. Polygon coordinates
always refer to the processed 640 × 360 image, even when the native stream is larger.
Preview it on a saved image without modifying that source:

```bash
source .venv/bin/activate
python preview_detection_zone.py YOUR_IMAGE.jpg --config config-tc41-night.json
```

By default this writes `captures-tc41/detection-zone-preview.jpg`; the yellow
outline marks the active area and dark regions are ignored. Recheck after moving
the camera. Motion outside the zone cannot trigger; YOLO labels in a triggered
burst are not themselves constrained to that polygon.

Additional motion options are listed by `python motion_detector.py --help`.
CLI options override JSON values. Missing keys use built-in defaults. Motion
settings are loaded once; restart capture after editing. `config-tc41.json` remains
an alternate profile with area 600, no explicit persistence setting, and output
`captures-tc41/`. Do not confuse it with the active service profile.

## First-time installation

These are setup instructions, not commands required when returning to the original
card. Units assume user `keets27` and path `/home/keets27/cat-deterrent`; edit their
paths if installing elsewhere.

### Capture environment

On Raspberry Pi OS with system Python:

```bash
sudo apt update
sudo apt install -y python3-picamera2 python3-opencv python3-venv rpicam-apps
/usr/bin/python3 -m venv --system-site-packages .venv
source .venv/bin/activate
python -c "import cv2; from picamera2 import Picamera2; print('Camera packages available')"
```

System site packages expose Picamera2 and its Pi camera libraries. RTSP does not
import Picamera2. Do not replace this environment's system packages with YOLO's
pip dependencies; install YOLO separately as described in [CAT_DETECTION.md](CAT_DETECTION.md).
For the original Pi camera, power off before connecting it and verify with:

```bash
rpicam-hello --list-cameras
rpicam-still --nopreview --timeout 2000 --output camera-test.jpg
```

### Camera credentials and services

Set up a dedicated camera account in the camera app (separate from the cloud
login), find its local IP, and obtain its RTSP URL. Store it with the hidden prompt:

```bash
python3 setup_camera_service_env.py
```

This writes private `camera-service.env`, taking an exported `CAT_CAMERA_RTSP_URL`
if present or prompting otherwise. It does not print credentials. For manual runs,
export the URL using the prompt below; do not shell-source `camera-service.env`.

Install all unit templates after preparing `.venv-cat` and the model:

```bash
sudo install -m 644 garden-detector.service garden-review.service garden-dashboard.service garden-retention.service garden-retention.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now garden-dashboard garden-review garden-detector
```

Verify capture, review, and feedback saving before enabling automatic cleanup:
`sudo systemctl enable --now garden-retention.timer`.
When a unit template changes, reinstall it, run `daemon-reload`, and restart that
service. Restart alone does not install a changed unit. The dashboard's current
unit creates its writable feedback directory using systemd `StateDirectory`;
its project directory remains read-only to that service.

## Capturing and reviewing manually

Stop the relevant service before launching a second copy. For RTSP capture:

```bash
source .venv/bin/activate
read -r -s -p "Camera RTSP URL: " CAT_CAMERA_RTSP_URL
echo
export CAT_CAMERA_RTSP_URL
export OPENCV_FFMPEG_CAPTURE_OPTIONS='rtsp_transport;tcp'
export OPENCV_FFMPEG_THREADS=1
python motion_detector.py --config config-tc41-night.json
```

Ctrl+C releases the camera; a stalled read may take about six seconds to finish.
`test_rtsp_capture.py` performs a 60-second continuous OpenCV decode test without
motion processing. RTSP open/read timeouts are five seconds; a failure exits
capture and systemd restarts it after ten seconds. The background reader keeps
only the latest frame; the motion loop does not hold up stream decoding.

Motion processing converts a 640 × 360 copy to greyscale, masks the zone, applies
21 × 21 Gaussian blur, thresholds frame differences, dilates twice, and filters
contours. It cannot measure speed or identify animals. A quiet comparison resets
motion persistence. Stationary animals stop registering as motion.

Each trigger saves an annotated preview and its JSON. The five raw JPEGs retain
the received RTSP resolution (quality 95, no drawn boxes); the Pi camera remains
configured at 640 × 360. Bursts start at the trigger and continue even if motion
stops. There is no pre-trigger buffer. Capture publishes `.complete.json` only
after writing the whole burst and its sidecars. An interrupted burst may be partial.
Saved-image replay also preserves native originals:

```bash
python motion_detector.py --source images --input-path garden-images --warmup 0 --cooldown 0
```

Single-image input cannot produce a frame difference. More burst images may be
pending when replay ends; burst spacing depends on FPS and write speed.

## Automatic decisions

`garden-review` watches completion markers under the configured capture `raw/`
directory. It processes each burst sequentially with a persistent SQLite queue,
keeps a model loaded, retries failures with backoff up to five minutes, and
publishes decisions atomically. Old captures without markers are not automatically
backfilled. Interrupted jobs recover after restart; an inference interrupted before
publication may run again. Do not remove queue state or queued source images.

The current policy in `spray_policy.json` requires:

- Cat **or dog**, score at least 0.25, in at least two distinct burst frames.
- No person detected at score 0.25 or above anywhere in the burst.
- A complete five-frame burst; invalid/inadequate reports produce NO SPRAY.

Furniture never counts as qualifying evidence. Person detection can fail, and
misclassifications can persist across frames; a positive decision is not validated
safe activation. There is no animal tracking, dwell-time rule, animal-location check,
or spray cooldown. Only capture has a cooldown. No hardware is controlled.

`cat_config.json` selects `yolo26n.pt` and inference size 640. Its standalone
confidence defaults to 0.5, but the worker deliberately uses the lower animal/person
policy threshold (currently 0.25). Policy/model settings are snapshotted when jobs
are discovered; changes affect new jobs, not past or already queued decisions.
Changing `burst_frames` also requires matching policy `expected_frames`.

Live results are in `spray-review/live/`; annotated evidence in `cat-results/live/`.
Manual historical review remains available:

```bash
source .venv-cat/bin/activate
python cat_detector.py captures/tc41-night-test/raw --confidence 0.25
python3 spray_decisions.py cat-results/YOUR_RUN_FOLDER
```

The second command uses saved YOLO reports and makes no API calls.

## WOULD SPRAY phone alerts

Subscribe to an access-controlled topic in the ntfy app and create an ntfy
access token with permission to publish to that topic. On the Pi, run the
following as the review service user (`keets27`):

```bash
cd ~/cat-deterrent
python3 setup_ntfy.py
```

Enter the full HTTPS topic URL, the optional private dashboard URL from
`tailscale serve status`, and the token at the hidden prompt. Settings are saved
outside Git in `~/.config/garden-review/ntfy.json` with owner-only permissions.
The worker reads them when it finishes a new positive review. Each alert includes
the event ID. Tap it with Tailscale connected to open the configured dashboard.

Delivery is best effort. A failed delivery is logged in `journalctl -u garden-review`
and is not retried. Completed historical decisions are not replayed. Remove the
settings file to disable future alerts.

### Test an ntfy alert from the Pi

After setup, run this on the Pi as `keets27`. It sends one test notification
using the review worker's saved settings, without creating a dashboard event.

```bash
cd ~/cat-deterrent
python3 - <<'PY'
from review_worker import notify_would_spray
notify_would_spray({"would_spray": True, "event_id": "TEST-phone-notification"})
PY
```

Look for **Garden: WOULD SPRAY** on your phone with the message
`Animal detected: TEST-phone-notification`. If you configured a dashboard link,
tap the alert with Tailscale connected to check that the dashboard opens.

If the alert doesn't arrive, check the terminal for `ntfy delivery failed`.
If the terminal is silent, confirm that `~/.config/garden-review/ntfy.json`
exists for the user running the test and that your phone subscribes to the same topic.

## Phone dashboard and feedback

Open `http://PI_IP:8080` on the same trusted home network, or try
`http://rpi-5.local:8080`. Find the Pi IP with `hostname -I`. The standard-library
web service is separate from capture/review, has no login or HTTPS, and must not
be port-forwarded to the internet. Do not use a project-wide `http.server`, which
could expose camera credentials. Only explicit UI/API routes and allowed JPEG/PNG
files are served. This is saved-event monitoring, not a live video stream.

Choose **Start detection** to start motion capture and the review worker.
Anyone with dashboard access can use this control. After deploying this version,
grant the dashboard account permission once on the Pi from the repository:

```bash
sudo install -o root -g root -m 0644 deploy/50-garden-dashboard-start.rules /etc/polkit-1/rules.d/
```

The rule allows the service account `keets27` to start those two units. The
button leaves their boot settings intact. Check both service states and the
latest saved capture to confirm operation.

Status shows the detector and reviewer services. A running service and a quiet
log do not prove live-feed health. The latest capture time is a separate signal.
The dashboard refreshes every 30 seconds; capture scans are cached for 15 seconds.
It reads up to 500 live decisions plus the latest manual batch's last 500 events.
Decisions are shown six events per page, not all evidence images at once.

Review defaults to **Not reviewed**. Enter an optional note and click Agree or
Disagree; an item disappears only after a successful save. Use All to revisit it,
or Disagreed to focus on mistakes. Unsaved notes are not submitted merely by typing.
Feedback is shared across home-network devices; revisions persist in SQLite.
Download feedback CSV exports the latest vote per decision. Votes are tied to the
specific evaluation, not future re-evaluations of the same scene. They do not
retrain YOLO or change detection settings. Expired evidence is hidden from Not
reviewed but summaries remain available under All.

Default manual dashboard storage is `dashboard-data/feedback.sqlite3`; the installed
service explicitly uses `/var/lib/garden-dashboard/feedback.sqlite3`. Keep that
location consistent. The dashboard checks write access at startup and reports
save failures rather than claiming success. If IDs/buttons/feedback look stale,
ensure the updated unit is installed, restart the dashboard, and reload the browser.

## Retention and cleanup

`garden-retention.timer` runs hourly (up to two minutes of scheduling jitter).
`retention_config.json` keeps unreviewed live NO SPRAY evidence for two hours after
analysis, plus one sample per source/capture hour. Actual deletion can be about
three hours after evaluation because cleanup is hourly. Samples accumulate and
are not governed by a separate maximum age.

WOULD SPRAY and feedback-reviewed events stay protected. An event positive in a
manual batch is also protected. Unprocessed/incomplete bursts and manual batch
outputs are not pruned. Nuisance captures can continue and still cost inference
time; retention reduces storage, not camera triggers or YOLO work.

Preview and apply using the same script as the timer:

```bash
python3 retain_evidence.py
python3 retain_evidence.py --apply
```

The tool requires the existing feedback database, locks it during cleanup, and
fails closed if it cannot read it. Manual storage users must pass
`--feedback-db dashboard-data/feedback.sqlite3` instead. Cleanup deletes eligible
previews, raw frames, live annotations, and associated sidecars; it keeps the live
decision JSON with embedded detections/settings, completion markers, queue state,
and feedback. The dashboard labels expired evidence. Later feedback cannot
restore deleted files.

For a one-off clear of unreviewed NO SPRAY evidence regardless of age or samples:

```bash
python3 retain_evidence.py --clear-no-spray
python3 retain_evidence.py --clear-no-spray --apply
```

Positive and reviewed events remain protected. Decision summaries are retained.
For manual filename-time selection, `cleanup_captures.py` previews by default:

```bash
python3 cleanup_captures.py captures/tc41-night-test --start '2026-11-27 10:25' --end '2026-11-27 13:00'
```

Append `--delete` only after checking matches. This older utility does **not** apply
feedback/positive protection and does not remove completion markers. Stop the
review worker before deliberate manual evidence removal; deleting pending input
can leave retrying jobs. The time range is start-inclusive, end-exclusive and uses
local filename timestamps, not file modification dates.

## Status and troubleshooting

```bash
sudo systemctl status garden-detector garden-review garden-dashboard --no-pager
systemctl list-timers garden-retention.timer
sudo journalctl -u garden-detector -n 60 --no-pager
sudo journalctl -u garden-review -n 60 --no-pager
sudo journalctl -u garden-dashboard -n 40 --no-pager
sudo journalctl -u garden-retention -n 40 --no-pager
```

`journalctl -f` follows logs; Ctrl+C only stops viewing. Redact credentials from
backend logs before sharing. Service restart recovery is not a feed watchdog.
Camera connection failures can still cause gaps. For missed motion, confirm the
camera IP, service status, polygon, and active config before changing sensitivity.
Test one setting at a time, including cat-sized movement in infrared mode. Daytime
walking tests do not establish night-time animal detection accuracy.

Useful local checks (OpenCV tests need `.venv`):

```bash
.venv/bin/python -m unittest test_cat_detector test_motion_zone test_frame_sources test_garden_dashboard test_review_worker test_retention
```

Hardware, real YOLO inference, home-network browser access, and night-time accuracy
need testing on the Pi. The earlier optional OpenAI experiment requires its own key
and incurs API usage; the current automatic worker runs YOLO locally.

### Evidence storage budget

The live capture and review services share an 8 GiB evidence budget, configured
in `storage_policy.json`. The dashboard warns below 6 GiB free. Before each
burst or annotation job, the writer reserves space for its output and leaves
4 GiB free for the OS, decisions and feedback. Under pressure it tries normal
retention, then defers writing if space is still insufficient. Writers retry
automatically. The hourly retention timer continues to use the existing
review, positive-event and hourly-sample protections.

Event recording is planned. Its writer should reserve a bounded clip size
before recording and publish completed clips as `event-videos/<event_id>.mp4`.
Hourly cleanup expires completed clips after 14 days. **Keep clip** in Decision
review protects a clip from expiry. Pinned clips still count toward the budget.
