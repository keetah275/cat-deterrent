# Private phone access to the garden dashboard

Use Tailscale Serve to reach the Raspberry Pi from an iPhone over mobile data or Wi-Fi. The Mac can be switched off. The Pi needs power and internet access.

## Everyday use

1. Connect Tailscale on the iPhone.
2. Open the Pi's HTTPS address in Safari. To find it again, run `tailscale serve status` on the Pi and copy the URL labelled **Available within your tailnet**.
3. For a shortcut, choose **Share → Add to Home Screen** and name it **Garden Monitor**.

The address looks like `https://<pi-name>.<tailnet>.ts.net/`. Use the actual address printed by Tailscale, without `:8080`. Keep the bookmark on the phone so the repository can be shared without publishing device details.

## How access works

The phone connects through the private Tailscale network (the tailnet). Tailscale Serve accepts HTTPS on port 443 and forwards requests to `http://127.0.0.1:8080` on the Pi. The existing `garden-dashboard.service` provides the web application.

- Leave Tailscale Funnel off. No router port forwarding is needed.
- Tailnet access rules determine which users and devices can reach the Pi. Review those rules before adding other users.
- The dashboard still listens on `0.0.0.0:8080`. Devices that can reach that port, including home network devices, can use HTTP directly. Serve does not restrict that separate route.
- Keep sign-in links, authentication keys, Tailscale state files and camera credentials out of Git.

## Restore on a replacement Pi or SD card

Run the following commands in a **Pi terminal**. The [deployment installer](README.md) handles GitHub updates separately. It does not install Tailscale or restore the Pi's identity.

### 1. Check the dashboard locally

Follow the [application installation guide](../README.md#first-time-installation) to install the dashboard service. For dashboard-only operation, leave the detector, review worker and retention timer paused.

```bash
sudo systemctl enable --now garden-dashboard.service
curl -sS -o /dev/null -w 'HTTP %{http_code}\n' http://127.0.0.1:8080/
```

Expect `HTTP 200`. Resolve any local failure before setting up remote access.

### 2. Connect the Pi and phone

On a fresh Raspberry Pi OS installation, use the [official Linux installer](https://tailscale.com/docs/install/linux).

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo systemctl enable --now tailscaled
sudo tailscale up
```

Open the sign-in URL in a trusted browser. Join the same tailnet as the iPhone. Install the Tailscale app on the phone if needed, sign in and allow the VPN configuration. Run `tailscale status` on the Pi to check the devices.

### 3. Enable private HTTPS

On a replacement Pi, first check for an existing proxy. If port 443 already serves another application, review it before changing the configuration.

```bash
tailscale serve status
sudo tailscale serve --bg http://127.0.0.1:8080
```

If prompted, follow the approval link to enable Serve and HTTPS, then rerun the command if needed. Leave Funnel disabled. The background configuration persists across reboots. A replacement device may receive a new name, so check the printed address and update the phone shortcut.

### 4. Verify from outside the home

```bash
systemctl is-enabled tailscaled garden-dashboard.service
tailscale serve status
tailscale funnel status
```

Both services should be enabled. Confirm the HTTPS address points to `http://127.0.0.1:8080` and no public Funnel is enabled. Turn off Wi-Fi on the iPhone, keep Tailscale connected and load the HTTPS address over mobile data. Check that the dashboard displays current content. Restore Wi-Fi afterwards.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Local check fails | Run `journalctl -u garden-dashboard.service -n 30 --no-pager` on the Pi. |
| Phone cannot connect | Check that the phone VPN is connected, both devices are online in the same tailnet and access rules permit HTTPS to the Pi. |
| HTTPS fails but local HTTP works | Check `tailscale serve status`, use the exact printed hostname and allow time for the first certificate. Do not bypass certificate warnings. |
| Access stops after months | Check the Pi's key expiry in [Machines](https://login.tailscale.com/admin/machines). Arrange local access before reauthenticating. Disabling expiry extends the lifetime of a compromised device key. |
| Dashboard opens but no new images appear | Check whether the detector and review worker are intentionally paused. Remote access does not start them. |

To stop this HTTPS proxy while leaving the local dashboard running, use the following command on the Pi.

```bash
sudo tailscale serve --https=443 off
```

This removes the HTTPS proxy only. Direct access to port 8080 may still work. Repeat step 3 to restore HTTPS.

See [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve) and [device key expiry](https://tailscale.com/docs/features/access-control/key-expiry) for details.
