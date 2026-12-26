# Pi updater setup and rollback

## Restore on a replacement card

Use Raspberry Pi OS with Git, sudo and systemd. Log in as keets27 on the Pi.
For a fresh installation, clone once into the original service path.

```bash
git clone https://github.com/keetah275/cat-deterrent.git ~/cat-deterrent
cd ~/cat-deterrent
```

Follow [application setup](../README.md#first-time-installation) and restore
[private data and models](../README.md#what-to-back-up) separately. To keep
the experiment paused, skip enabling the detector, review and retention units.
The updater does not provision application services or start paused ones.

Review the files in deploy before running the installer. Anyone who can push
to main can change code that runs on this Pi. The sudoers rule permits keets27
to try restarting only the three named services without a password.

```bash
cd ~/cat-deterrent
cat deploy/garden-restarts
bash deploy/install.sh
journalctl _SYSTEMD_USER_UNIT=garden-update.service -n 10 --no-pager
```

The installer enables lingering so checks run after logout and reboot. It
also runs an immediate check. Every five minutes the updater checks for a
clean main branch and fast-forwards from GitHub. It compares affected files
against the last applied commit and retries failed restart requests. A successful
restart request does not guarantee application health. Check the dashboard
and service logs after code changes. Install dependencies and changed system
units manually. Review and rerun the installer to apply changed updater files.

## Undo a bad deployment

On the Mac, identify the offending ordinary commit. Start with a clean working
tree. Replace BAD_SHA with its short ID. Revert creates a new commit undoing
that change, so the Pi can still fast-forward.

```bash
cd ~/Developer/cat-deterrent
git status --short
git pull --ff-only origin main
git log -5 --oneline
git show --stat BAD_SHA
git revert --no-edit BAD_SHA
git show --stat HEAD
```

If a conflict occurs, stop and resolve it or run `git revert --abort`.
Merge commits need a separate choice of parent. Test the fix before running
`git push origin main`. Avoid force-pushing. A code revert cannot recover
deleted images, credentials, databases or other data outside Git.

On the Pi, wait up to five minutes or run the first command for an immediate
check. Compare the logged commit with the Mac and verify affected services.

```bash
systemctl --user start garden-update.service
git -C ~/cat-deterrent log -1 --oneline
journalctl _SYSTEMD_USER_UNIT=garden-update.service -n 10 --no-pager
systemctl is-active garden-dashboard garden-review garden-detector
```

To pause future checks across reboots, use
`systemctl --user disable --now garden-update.timer`. This does not stop a
check already running or roll back the current version. Resume with
`systemctl --user enable --now garden-update.timer`. If updates are blocked,
inspect `git -C ~/cat-deterrent status` and preserve local work before retrying.
