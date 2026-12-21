# Changelog

## 0.2.0 (22 December 2026)

First version you can download.

**New look.** Every screen is built around one light: an ember when ready, a sweeping beam while calling, the whole screen lit when someone is coming. Tablet and PC layouts, a rest mode dark enough for the bedside, simpler setup.

**New**
- "I can't go" calls the next person at once
- Invite caregivers with a QR code
- A notice when a call button or phone goes quiet
- Messages left today, with a reserve kept for real calls
- Your own ntfy server on the home network

**Fixed**
- Alerts were sent by the web layer, which ntfy.sh refuses since 16 December 2026. They now go out from the native apps
- Health signals could use up the daily message limit, so later calls would have been refused
- A press while the screen rests always calls for help, never an invisible choice
- Night wake tests that did not wake anyone were not counted

**Firmware 0.2.** Two switch jacks, a "help is coming" light, one escalation, power-cut and low-battery alerts, door or bed sensor at night. Compiles; not yet run on hardware. The buzzer moved from GPIO5 to GPIO23.

## 0.1.0 (21 December 2026)

First working slice: one switch, a buzzer and a push message. Not released.
