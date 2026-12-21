# Architecture

No server of our own, no accounts. Devices in a home share a random topic on an ntfy server and talk through it.

```
app/src/core      Rules with no browser code: alerts, escalation, protocol, budget, metrics, switches
app/src/audio     Sound detection
app/src/platform  Android, Windows or browser: vibration, speech, SMS, sending
app/src/roles     One file per role: Call, Sound, Caregiver, Night, Relay
app/src/ui        The light (scene.ts), shared parts, switch input
app/electron      Windows app
app/android       Android app, with a small SMS plugin
firmware          ESP32 call button (ESPHome)
```

## Messages

Each home has a code such as `hah-abcd-efgh-...` (100 random bits). It names two topics:

| Topic | Carries |
|---|---|
| `<code>` | Alerts, as normal ntfy messages. Anyone with the ntfy app can receive and answer them |
| `<code>-ctl` | Short machine messages |

The machine-readable part of an alert travels in its click link, which also opens the app:

```
homealerthub://alert?i=<id>&k=call&c=help&u=urgent&d=<device>&f=Ravi&t=<ms>&s=<step>
```

Control messages are plain text, so an ESP32 or an ntfy button can write them:

| Message | Meaning |
|---|---|
| `delivered\|<id>\|Anita\|<ms>` | Anita's app received it |
| `ack\|<id>\|Anita\|<ms>` | On my way (`phone` as the name when it came from the ntfy button) |
| `pass\|<id>\|Anita\|<ms>` | I can't go: take the next step now |
| `cancel`, `resolved` | It was a mistake / it is done |
| `hb\|<device>\|<name>\|<role>\|<ms>\|<battery>\|<mains>` | Health signal |

## Escalation

The device that raised the alert is responsible for it until someone answers. That way a caregiver's phone being off cannot stop it.

| After | Action |
|---|---|
| 0 s | Push to every caregiver |
| 45 s | Push again, siren in the house |
| 120 s | Push again, siren, SMS to backup numbers. Then every 3 minutes, up to 5 times |
| First push fails | Siren and SMS at once, and keep retrying |

## Sending

Since 16 December 2026 ntfy.sh [refuses messages published by web pages](https://docs.ntfy.sh/publish/#publishing-from-a-website), because of phishing. Installed apps may still publish. So the Windows app sends from its main process and the Android app from native code (`appSend` in [device.ts](../app/src/platform/device.ts)), never from the web layer. The test server in [mini-ntfy.mjs](../app/scripts/mini-ntfy.mjs) enforces the same rule. Receiving works everywhere.

## Message budget

ntfy.sh allows 250 messages a day per internet connection, shared by the whole home. Health signals may use at most 110 of them, so they are spaced by the number of devices, and stop when fewer than 80 messages are left ([budget.ts](../app/src/core/budget.ts)). On your own server they go out every 5 minutes.

## Privacy and safety

- Alerts contain the name you typed, what is needed and the time. ntfy.sh keeps them for 12 hours. They are not end-to-end encrypted.
- The code is a secret. If it leaks, set up a new home.
- Settings, history and metrics stay on the device. Android backups are off, because they would copy the code.
- The Windows app gives its page five narrow functions and nothing else.
