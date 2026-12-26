#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ $(id -un) != keets27 || $PWD != /home/keets27/cat-deterrent/deploy ]]; then
  echo "Run as keets27 from the Pi checkout at ~/cat-deterrent" >&2
  exit 1
fi
git status --short
[[ -z $(git status --porcelain) && $(git branch --show-current) == main ]] || {
  echo "A clean main checkout is required" >&2
  exit 1
}
GIT_TERMINAL_PROMPT=0 git ls-remote --exit-code origin refs/heads/main
bash -n garden-update
systemd-analyze --user verify ./garden-update.service ./garden-update.timer
sudo /usr/sbin/visudo -cf garden-restarts
sudo install -o root -g root -m 0440 garden-restarts /etc/sudoers.d/garden-restarts
sudo loginctl enable-linger keets27
mkdir -p ~/.local/bin ~/.config/systemd/user
install -m 755 garden-update ~/.local/bin/
install -m 644 garden-update.service garden-update.timer ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now garden-update.timer
systemctl --user start garden-update.service
systemctl --user list-timers --all garden-update.timer
