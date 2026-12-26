"""Configure private ntfy delivery for the current user's garden review worker."""

from getpass import getpass
import json
import os
from pathlib import Path
import re
import tempfile
from urllib.parse import urlsplit


def main():
    topic = input('HTTPS topic URL (including your topic name): ').strip()
    url = urlsplit(topic)
    if (url.scheme != 'https' or not url.hostname or url.username or url.password
            or url.query or url.fragment or not re.fullmatch(r'/[A-Za-z0-9_-]+', url.path)):
        raise SystemExit('Enter an HTTPS URL ending in a single topic name.')
    dashboard = input('Tailscale dashboard HTTPS URL (optional): ').strip()
    if dashboard and not (dashboard.startswith('https://') and urlsplit(dashboard).hostname):
        raise SystemExit('Enter an HTTPS dashboard URL or leave it blank.')
    token = getpass('ntfy publishing token (hidden): ').strip()
    if not token:
        raise SystemExit('A publishing token is required.')
    directory = Path.home() / '.config/garden-review'
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    with tempfile.NamedTemporaryFile(mode='w', dir=directory, delete=False) as output:
        json.dump({'topic_url': topic, 'token': token, 'dashboard_url': dashboard}, output)
    os.replace(output.name, directory / 'ntfy.json')
    print('Configured notifications for new WOULD SPRAY decisions.')


if __name__ == '__main__':
    main()
