# Home Alert Hub

> A low-cost bedside call button and alarm relay that sends alerts to caregivers' phones and accepts switch, sip-puff and big-button inputs.

Part of the **[Open-Source Arena](https://github.com/tarun-km/opensource-arena)**: free, open-source tools that help disabled people live independently. Read [why this exists](ABOUT.md).

Status: **Build**: a real gap remains, and this project designs and builds the answer.

## At a glance

| Metric | Value |
|---|---|
| Problems solved | 9 |
| Highest priority | 125/125 |
| Average severity / reach / feasibility | 4.1 / 4.2 / 4.2 (out of 5) |
| How well existing tools cover it | 2.2/5 on average (lower = bigger gap) |
| People it serves | Quadriplegia, Dementia, Deaf, ALS/MND |
| India-specific problems | 1 of 9 |
| Estimated effort for v1 | M |
| Problems backed by published sources | 0 of 9 (1 citations) |

## Who it is for

A bed-bound man with high spinal injury or ALS at home, whose caregiver sleeps in another room.

## The one job it must do flawlessly

Raise a clear alert with one switch press, and relay an alarm sound from a device to the caregiver's phone.

## Version 1

- BLE/3.5 mm switch input ESP32 node
- Loud local alarm and phone push/SMS escalation
- Alarm-sound relay (microphone classifier for beeps)
- Mains-failure and low-battery alert
- Home Assistant integration

**Also proposed for related problems** (candidates for later versions):

- Stove-area temperature/flame sensor with timed local buzzer and phone alert
- Door/bed-exit magnetic sensor night-mode alert
- Local siren plus Telegram/push notification to up to 3 people
- Wi-Fi-less fallback: local buzzer only
- Printed build guide in Indian languages with parts list under Rs 3,000
- Home Assistant/ESPHome blueprint
- Record 3-5 examples of a sound; on-device few-shot matching on audio embeddings
- Presets for Indian cooker whistle, doorbell chimes, knock, microwave, washing machine
- Alerts by phone vibration, camera flash, screen flash, and notification mirrored to a smart band or watch
- Always-on low-power listening with schedule
- Alert history and false-positive tuner
- Optional Home Assistant/MQTT output

**Deliberately not in v1:**

- Connecting to medical devices
- Replacing medical monitoring

## Usability bar (non-negotiable)

- Under Rs 2,500 BOM
- Works on Wi-Fi or SMS
- Self-test button

## How we will know it works

Success is measured with real users, not demos:

- Alert delivery within 10 seconds in 95 percent of tests
- Caregivers confirm they wake in 9 of 10 night tests

## Why people will use it

A cheap, open alternative to nurse-call installs.

## What exists today, and the gap

| Problem | Best existing solution | Covers it | What is still missing |
|---|---|---:|---|
| SMS-077 Calling for help at night from bed | Nurse call buttons, Alexa drop-in, voice assistants | 2/5 | Cheap multi-input bedside call. |
| COG-037 Stove or appliance left on | iGuardStove (US electric), smart plugs, FireAvert, gas leak detectors | 2/5 | Cheap gas-stove unattended alert for Indian kitchens |
| COG-092 Night-time safety for people with dementia | Bed sensors, door alarms, Ring/Nest | 2/5 | Cheap night door/bed alert for Indian homes |
| DHH-015 Customisable sound awareness on phones | Android Sound Notifications (free, fixed list of sounds); Live Transcribe sound labels; iPhone custom sound recognition | 3/5 | Custom user-recorded sounds on Android |
| MKT-043 Sound awareness at home for deaf people | Google Sound Notifications and iOS Sound Recognition (phone, free); Bellman and Serene (hardware, expensive); few Indian options | 3/5 | Standalone, low-cost alerts that do not depend on a phone nearby. |
| SMS-080 Falling or being stuck with no way to call | Smartwatch fall detection, mmWave fall sensors (Aqara FP2) with Home Assistant | 3/5 | Detection without pressing. |
| DHH-041 Pressure cooker whistle and kitchen sounds | No dedicated tool; generic sound alerts do not list the Indian cooker whistle | 1/5 | Pressure cooker whistle |
| SMS-082 Monitoring ventilator or oxygen alarms remotely | Pulse oximeters with alarms, nurse call, local alarms | 2/5 | Phone alerts for device alarm sounds. |
| DHH-043 Appliance beeps and status tones | Sound Notifications (some appliance beeps) | 2/5 | Appliance beeps |

We only build where a real gap remains. If you know a free, working solution we missed, please open an issue: we would rather point people to it than duplicate it.

## Problems this project solves

Each row is also an open issue you can pick up.

| ID | Problem | Group | Severity | Reach | Feasibility | Priority | Existing solution covers it | Verdict |
|---|---|---|---:|---:|---:|---:|---:|---|
| [SMS-077](docs/problems/SMS-077.md) | Calling for help at night from bed | Quadriplegia | 5/5 | 5/5 | 5/5 | **125**/125 | 2/5 | Build |
| [COG-037](docs/problems/COG-037.md) | Stove or appliance left on | Dementia | 5/5 | 4/5 | 4/5 | **80**/125 | 2/5 | Build |
| [COG-092](docs/problems/COG-092.md) | Night-time safety for people with dementia | Dementia | 5/5 | 4/5 | 4/5 | **80**/125 | 2/5 | Build |
| [DHH-015](docs/problems/DHH-015.md) | Customisable sound awareness on phones | Deaf | 4/5 | 5/5 | 4/5 | **80**/125 | 3/5 | Build |
| [MKT-043](docs/problems/MKT-043.md) | Sound awareness at home for deaf people | Deaf | 4/5 | 4/5 | 4/5 | **64**/125 | 3/5 | Build |
| [SMS-080](docs/problems/SMS-080.md) | Falling or being stuck with no way to call | Quadriplegia | 4/5 | 4/5 | 4/5 | **64**/125 | 3/5 | Upstream contribution |
| [DHH-041](docs/problems/DHH-041.md) | Pressure cooker whistle and kitchen sounds | Deaf | 3/5 | 4/5 | 5/5 | **60**/125 | 1/5 | Build |
| [SMS-082](docs/problems/SMS-082.md) | Monitoring ventilator or oxygen alarms remotely | ALS/MND | 5/5 | 3/5 | 4/5 | **60**/125 | 2/5 | Build |
| [DHH-043](docs/problems/DHH-043.md) | Appliance beeps and status tones | Deaf | 2/5 | 5/5 | 4/5 | **40**/125 | 2/5 | Build |

Scores are 1 to 5 and are researcher judgements, not measurements. Priority = severity x reach x feasibility (max 125).

## How it reaches people

Rehab centres, ALS associations, hardware kits via NGOs

## Technical direction

ESP32, ESPHome, Home Assistant, TinyML audio classifier

**Builds on or contributes to:**

- Home Assistant
- ESPHome
- ntfy
- YAMNet / TFLite
- Google Sound Notifications (reference)
- ESP-IDF
- TensorFlow Lite Micro

## Risks

Reliability for safety-critical use; Wi-Fi dropouts; liability.

## Validate with

Spinal cord injury and ALS families

## Citations

1. <https://support.google.com/accessibility/android/answer/9158064?hl=en>

Market context for assistive technology (prices, market sizes, WHO access figures) is in the hub: [market-context.md](https://github.com/tarun-km/opensource-arena/blob/main/research/market-context.md).

## Contributing

Everyone is welcome: fork this repo, create your own branch, and send a pull request. I am open to changes to anything here, including the scope and the design, as long as it serves the people this is for. If you live with the disability this project serves, your feedback matters most. See [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).

## Disclaimer

This project is at the research and design stage. The problem statements were researched with AI-assisted web research; unsourced entries and verdicts about existing tools are researcher judgement and may be wrong. It is not a medical device or an emergency service, and nothing here should be relied on for health or safety until it has been tested with real users and qualified professionals. Product names mentioned belong to their owners. Full disclaimer: [ABOUT.md](ABOUT.md#disclaimer-these-projects-belong-to-everyone).

## Licence

[MIT](LICENSE). Free for everyone, forever.
