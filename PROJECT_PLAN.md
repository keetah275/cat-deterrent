# Garden cat-deterrent project

Last reconciled with code and configs: **30 November 2026**.

## Goal and current status

Deter cats from stalking birds or using the garden as a toilet. Target cats
lingering or moving slowly; missing a fast crossing is acceptable. Cat/dog
confusion is acceptable for the intended animal rule. People, furniture, and
unrelated motion must not cause activation.

The prototype currently captures movement, analyses bursts, and logs hypothetical
spray decisions for review. **No GPIO, relay, pump, or water control is implemented.**
The user intends to pause the experiment and reuse the Pi with another microSD
card. See [README.md](README.md#pause-swap-the-card-and-resume) for pause/resume,
camera-IP reminders, backup locations, and actual service-status commands. This
document does not verify whether pause commands have been run on the Pi.

## Implemented build

- Raspberry Pi 5; current field camera is the TC41 over RTSP. The original
  Raspberry Pi Camera Module 3 NoIR Wide and saved-image input are still supported.
  A Tapo C325WB PoE camera was an earlier camera choice.
- Continuous background RTSP decoding feeds motion processing at 640 × 360.
  A polygon and border limit the active paving area.
- The current field config uses threshold 25, minimum area 200, two consecutive
  motion comparisons, and a ten-second trigger cooldown. It is used day and night.
- Each event saves an annotated preview plus five native-resolution clean images
  at minimum 0.2-second spacing, with per-frame metadata and a completion marker.
- A separate persistent worker uses YOLO26 nano to review completed bursts, retries
  failures, and logs policy results without operating hardware.
- The current policy requires cat or dog in two of five frames at score 0.25 and
  vetoes a burst with any person detection at score 0.25. Furniture never qualifies.
- A local phone dashboard shows captures, decisions, service status, and persistent
  agree/disagree feedback. Reviews are paginated six events at a time.
- Hourly retention removes older unreviewed live NO SPRAY evidence after a two-hour
  grace period, retains one sample per capture hour, and protects positive/reviewed
  events. Decision summaries remain. Feedback is outside the repo in service mode.

## What testing has established

Continuous background capture resolved warnings in the user's comparison test;
this is evidence for the current capture approach, not proof against future outages.
Daylight cat bursts were captured and classified; one reviewed set had cat labels
in 9 of 15 images across three cat-containing bursts. Bursts provided multiple
chances to recognise an animal when individual frames failed.

Five-frame motion persistence missed a cat-sized object in darkness. Two comparisons
with area 200 detected the test object and reduced nuisance triggers versus the
original one-frame setup. Rain/bright foreground streaks can still trigger many
captures; the user reported these were correctly classified NO SPRAY. Real night
animal detection remains insufficiently validated. A quiet night is not proof
that no animals visited.

## Limits and next steps

Motion persistence does not measure speed. A stationary cat may not trigger, and
YOLO can miss people or confuse animals with other objects. The decision stage
has no animal-location check within the polygon, dwell-time tracking, or actuator
cooldown. Service restarts recover exits, but there is no complete feed-health
watchdog. Reviewed/positive evidence and hourly samples can grow indefinitely.
Feedback is for assessment; it does not automatically retrain or tune the model.

Before adding hardware, compare decisions with independently reviewed real animal
visits, especially at night. Review missed detections and false positives, and
consider location/dwell rules and more explicit feed/queue-health monitoring.

## Next phase: commission the pump Pi

The second Pi will control the 12 V pump. An earlier test confirmed the relay
could fire. Repeat it on the intended Pi to establish a fresh baseline.
Record the hardware used, expected outcome and observed result at each stage.

| Stage | Test | Pass condition |
| --- | --- | --- |
| 1. Local relay pulse | With the pump disconnected, request a short, timed pulse locally on the pump Pi. | The relay turns on once and releases at the end of the interval. |
| 2. Pump under load | Check the pump, relay and supply ratings, then repeat the local test under supervision with the outlet directed into a container and a physical power cutoff within reach. | Water flows during the pulse and stops afterwards. |
| 3. Shutoff and failure modes | Disconnect the pump again. Observe the relay during normal timeout, manual stop, controller crash or hang, reboot, and power loss and restoration. | Record the observed relay state and release time for each case. Power restoration leaves the output off. Resolve any stuck-on result before proceeding. |
| 4. Pi-to-Pi signal | Send a test “would spray” decision from the detector Pi with actuation disabled. Identify the event in both logs. Repeat with a duplicate, a delayed message and a network interruption. | The pump Pi acknowledges the fresh event once. Reconnect does not replay an expired event. |
| 5. Remote relay pulse | Repeat the signal test with the relay enabled and pump disconnected. Interrupt the link during a pulse. | One fresh event produces one bounded pulse. A duplicate or lost connection cannot extend it. |
| 6. Full-system test | Conduct a supervised trial with a test decision, the camera covering the outlet, and water directed into a container. Check the physical result, both Pi logs and dashboard playback together. | One event produces one pulse, the water stops, and the matching video is available for review. |

### Spray-event video requirement

Save a playable video for each spray event. Include footage from before the
relay fires through the end of the spray, with enough footage afterwards to
review the outcome. Associate the clip with the same event ID as the decision
and the pump Pi’s actuation report. Make it playable from that event in
Decision review, with a way back to the same review position.

During commissioning, verify that the clip shows the start and end of water
flow. Also test an unavailable camera: the event should show that the clip is
missing, and a recording failure must never delay pump shutoff or retry a
pulse. Choose pre-roll and post-roll during commissioning. Reserve space from the shared
evidence budget before starting each clip. Ordinary clips expire after 14 days;
the reviewer can select Keep clip for longer retention.
