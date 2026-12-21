# Home Alert Hub: gap analysis of existing tools

Checked: 21 December 2026. Every claim below links to a page that was opened for this review. "Last activity" for GitHub repos is the last push or release date from the GitHub API on that day. Where something could not be confirmed it says **unverified**. Prices are as listed on the page, in the page's currency. They change often.

## Summary

- The plumbing exists and is open source: ESPHome reads a switch and can POST to ntfy, Home Assistant's Alert integration repeats until someone acknowledges, and YAMNet runs on a phone in about 12 ms per window (Pixel 6 figure).
- What does not exist is the **closed loop** for a person who cannot move or speak: one switch press, a loud alarm that keeps going, escalation to a second person, a visible or audible "help is coming" back at the bed, and a record of how long it took. Cheap pagers describe no feedback to the person. Alexa needs a voice. AAC apps can speak but do not call for help.
- Open, self-hostable escalation with acknowledgement is missing. ntfy and Gotify have no acknowledgement. Pushover has it but is closed and cloud-only. Grafana OnCall OSS was archived in 2026.
- For deaf users, custom sounds are solid only on iPhone. On Android, Google announced custom sounds in 2022, but the current help page lists only fixed sound types. Open-source options are research or student projects.
- No public sound model has a pressure-cooker label. The AudioSet ontology has "Kettle whistle", but it is not one of the 527 classes that pretrained models (YAMNet, PANNs, EfficientAT, BEATs) output. A user-trained or locally trained class is the only route.
- Stove and dementia products are US-centric or expensive in India: iGuardStove's gas version is "Coming 2027", and an imported bed-exit kit costs Rs 28,300.

### Top 8 gaps, ranked

| Rank | Gap | Problems | Evidence in short |
|---:|---|---|---|
| 1 | A one-switch bedside call (3.5 mm switch, sip-puff, big button) under Rs 2,500 that tells the person "help is coming" | SMS-077, SMS-080 | A cheap pager (Rs 1,599-2,230 on Amazon.in) describes no feedback to the person; a Home Assistant user's mother kept pressing because nothing confirmed the call; AsTeRICS Grid, Cboard, Optikey have no call-for-help; Alexa is voice-triggered |
| 2 | Open, self-hostable escalation ladder with acknowledgement and delivery/response metrics | SMS-077, SMS-082, COG-092 | ntfy and Gotify: no acknowledgement; HA Alert repeats but does not escalate to the next person; Pushover has acknowledgement and receipts but is closed and cloud-only; Grafana OnCall OSS archived |
| 3 | Relay of a ventilator or oxygen-concentrator alarm sound to a caregiver's phone | SMS-082 | Wired nurse-call ports exist on some ventilators (e.g. Trilogy); the CAIRE app says it "is not intended for patient monitoring"; no product found that listens for the alarm and forwards it |
| 4 | User-recorded custom sounds on cheap Android phones | DHH-015, DHH-043 | Google help page lists 9 fixed sound types; iPhone has custom alarm/appliance/doorbell; open-source options need a Wear OS watch (Sonavi) or are unreleased research (ProtoSound) |
| 5 | Indian kitchen sounds, above all the pressure-cooker whistle | DHH-041, DHH-043 | No "pressure cooker" label in AudioSet; "Kettle whistle" is in the ontology but not in YAMNet's 521 or AudioSet's 527 output classes; whistle counters exist only on iOS or as hobby builds |
| 6 | A packaged dementia night mode (bed exit, door, calm prompt) for Indian homes | COG-092 | Only a hobby Home Assistant build, with false alarms when sensors went "unavailable"; imported bed-exit kit Rs 28,300 |
| 7 | An unattended gas-stove alert for Indian kitchens | COG-037 | iGuardStove gas "Coming 2027"; FireAvert reacts to a smoke alarm, US prices around USD 180-250; HA forum found no complete way to detect a lit gas burner |
| 8 | A phone-independent, low-cost sound alert hub with flash and bed shaker | MKT-043 | Bellman Visit works without Wi-Fi but one smoke transmitter is USD 219.95 and a smoke pack is $720 at an Australian retailer; Visualfy Home was EUR 499 + EUR 24/year (2021) |

### Reuse, do not rebuild

- **Reuse:** ESPHome (switch input, `http_request`, `sound_level`), ntfy (delivery, priorities, action buttons, insistent ringing), Home Assistant Alert (optional), YAMNet TFLite (detection and embeddings), Android Switch Access, AsTeRICS Grid (HTTP action as an AAC front end).
- **Build:** the acknowledgement and escalation service with metrics, the bedside node's confirmation feedback, the device-alarm relay, few-shot custom sounds on Android, Indian sound presets and a test set, night mode, and the stove module.

---

## 1. Call, nurse call and caregiver alerting

| Name | Open source? | Licence | Platform | Last activity | Cost | Does well | Misses for our users |
|---|---|---|---|---|---|---|---|
| DIY ESPHome call button (HA community, 2023) | Code shared in forum | Not stated | ESP32 + Home Assistant | Thread Feb 2023 | Parts only | One press sends a phone notification | The person kept pressing "until I respond": no "help is coming" feedback; acknowledgement and LED feedback were left unsolved in the thread |
| Home Assistant Alert integration | Yes | Apache-2.0 (HA core) | Home Assistant server | Core pushed 2026-12-21 | Free; needs an always-on server | Repeats until acknowledged; repeat list (e.g. 15, 30, 60 min); `done_message`; `can_acknowledge` | No built-in escalation to a next person; no response-time metrics; needs a server and Wi-Fi |
| HA Companion app notifications | Yes | Apache-2.0 | Android, iOS | Pushed 2026-12-21 | Free | Android `alarm_stream` rings on vibrate/silent; iOS critical alerts bypass DND; up to 3 action buttons on Android; tap fires an event back to HA | Acknowledgement tracking must be built with automations; page does not say alerts repeat |
| ntfy | Yes | Apache-2.0 / GPLv2 | Server, Android, iOS, web | Server v2.38.4, 2026-12-08; Android v1.25.2, 2026-07-23 | Free; self-hostable | Priorities 1-5 (5 = "really long vibration bursts"); per-priority channel can override DND; Android "insistent notifications that ring until dismissed" (v1.16.0, 2022); up to 3 action buttons incl. `http` | No acknowledgement, escalation or repeat-until-acknowledged on the server; phone calls need ntfy Pro on ntfy.sh; no SMS section found |
| Gotify | Yes | MIT | Server, Android | v3.2.0, 2026-12-04 | Free | Simple self-hosted push over WebSocket | No acknowledgement or escalation features listed |
| Apprise | Yes | BSD-2-Clause | Python library/CLI | v2.4.0, 2026-12-06 | Free (SMS providers charge) | 100+ services incl. ~50 SMS providers; priority tags give a failover chain | Its "escalation" fires the next group only when delivery **fails**, not when nobody responds; no acknowledgement |
| Grafana OnCall OSS | Was | AGPL-3.0 | Server + mobile apps | Maintenance mode 2025-03-11; archived 2026 (README says 2026-03-24, GitHub banner says 5 Jun 2026) | Free; SMS/calls via Grafana Cloud or Twilio | Schedules and automatic escalation chains | Archived, read-only; built for software on-call, heavy for a home |
| Pushover (reference, not open) | No | Proprietary | Android, iOS, desktop | n/a | USD 4.99 one-time per platform | Emergency priority repeats every >=30 s until acknowledged (max 3 h, 50 retries); first group member to acknowledge stops it for all; callback URL and receipts | Closed, cloud-only, no self-hosting, no SMS |
| Nightscout (analogue) | Yes | AGPL-3.0 | Web server | v15.0.9, 2026-10-21 | Free | Stale-data alarms when readings stop (15 and 30 min defaults); per-level snooze times; Pushover/IFTTT delivery | Diabetes-specific; its docs warn Pushover's "demanding acknowledgment requirement" can cause alarm fatigue |
| xDrip+ (analogue) | Yes | GPL-3.0 | Android | 2026.10.23 | Free | Ascending volume, replayed every minute until snoozed; "override silent mode" and "Force speaker" to beat DND | Diabetes-specific; shows how hard it is to make a phone alarm reliably audible |
| Open-source nurse-call repos | Yes | Mostly none stated | Arduino/ESP32 | Small student projects, 2012-2026 | Parts only | Prove the idea is simple | None found with switch-access input, acknowledgement, escalation or maintenance (none has more than 4 stars) |
| Wireless caregiver pager, e.g. CallToU (Amazon.in) | No | n/a | RF button + plug-in receiver | Price checked 16 Dec 2026 | Rs 2,230 now; low Rs 1,599; MRP Rs 3,999 | Cheap, no Wi-Fi, 500+ ft range | No feedback to the person described; one receiver; no escalation, no record; hand press only (no switch jack described) |
| IndiaMART call bells | No | n/a | RF/wired | Listings | Rs 800 (wireless call bell) to Rs 30,000 (8-user system) | Low entry price | Designed for waiters/peons/wards; no escalation or feedback described |
| Echo Pop + Alexa | No | n/a | Smart speaker | Launched in India 1 Jun 2023 | Rs 4,999 at launch | English, Hindi, Hinglish | Call for help is spoken ("Alexa, call for help"); Emergency Assist launched US-only (USD 6/month); Alexa Together ended May 2025 |
| Ventilator nurse-call port (e.g. Philips Respironics Trilogy) | No | n/a | Wired cable from ventilator | FDA GUDID record | Not checked | Device-native remote alarm output (RJ9 to 1/4" nurse-call cable listed) | Only some devices have it; needs a compatible receiver; home use and price unverified |
| myCAIRE (oxygen concentrator app) | No | n/a | iOS/Android | App listing | Free app | Shares concentrator data with the care provider | Listing says it "is not intended for patient monitoring" |

Takeaways:

- Delivery is solved; **closing the loop** is not. Use ntfy for delivery and its `http` action button for "I'm coming". Build a small service that records the acknowledgement, tells the bedside node, and escalates.
- Copy alarm behaviour from the diabetes tools: ascending volume, repeat every minute, override silent mode, and a "node stopped reporting" alarm like Nightscout's stale-data alert.
- Copy Pushover's semantics in open source: retry interval, expiry, group acknowledgement, receipts with timestamps. These give the "measures delivery and response" metrics no open tool has.
- Local first: the forum dementia build lost phone pushes in an internet outage while local lights and audio kept working. The node needs its own buzzer path that does not depend on the internet.

## 2. Sound awareness for deaf people

| Name | Open source? | Licence | Platform | Last activity | Cost | Custom user-recorded sounds? | Works without a phone nearby? | Indian cooker whistle? | Does well | Misses for our users |
|---|---|---|---|---|---|---|---|---|---|---|
| Google Sound Notifications | No | n/a | Android | Help page current | Free | Announced Sep 2022 (record and label your own); current help page lists only fixed types: **unverified** on today's phones | No | Not listed | On-device ("audio stays on your device"); flash and vibration; smoke/fire alarm, siren, baby, dog, knock, doorbell, appliance beeping, landline, water running (AbilityNet's Android 16 guide also lists shouting) | Custom sounds not confirmed; no forwarding to another person; phone must be near the sound |
| Live Transcribe sound labels | Client libs only (archived) | Apache-2.0 (speech engine client) | Android | Repo archived, 2022-07-20 | Free | No | No | No | Shows labels like "Doorbell" next to captions | Labels inside a captioning app, not alerts |
| iOS Sound Recognition | No | n/a | iPhone | Apple guide current | Needs an iPhone | Yes: Custom Alarm, Custom Appliance, Doorbell | No | Possibly via Custom Appliance: **unverified** | Trains on the user's own device sound | iPhone cost; Apple says not to rely on it where you "may be harmed or injured"; recordings needed not stated |
| SoundWatch (UW / Soundability Lab) | Yes | Apache-2.0 badge in README; no LICENSE file detected by GitHub | Wear OS watch + Android phone (+ optional server) | 2023-09-25 | Free; needs a smartwatch | No (select from a fixed list) | Watch-only mode exists, but needs a watch | No | Research-grade, four compute modes, private feature mode | Unmaintained since 2023; watch required |
| ProtoSound | Yes | MIT | Android app + Python | 2022-01-28 | Free | Yes, few-shot with prototypical networks, trains on device | Yes (Python on any device) | Only if user records it | Exactly the custom-sound method we need | README says "work-in-progress", no release; inactive since 2022 |
| Sonavi | Yes | GPL-3.0 | Wear OS 3+ watch + Android 8.1+ | 2026-02-18 | Free; needs a watch | Yes, at least 3 samples | No | Only if user records it | YAMNet on LiteRT, offline, per-sound vibration patterns | Capstone project; haptic only (no flash/torch); watch required |
| OpenHear | Yes | Apache-2.0 | Phone/laptop + nRF52840 wristband (in development) | 2026-12-19 | Free; DIY band | Not mentioned | No | No | 9 classes (incl. doorbell, alarm, knock, baby cry) to wrist vibration patterns | Experimental; horn detection weak, "not a safety feature" |
| IronEar | Docs on GitHub; licence **not stated** | Unknown | ESP32-S3 node, Home Assistant/MQTT, LoRa | Log Feb 2026 | Not stated | Yes: up to 5 sounds from 3-30 s recordings, embedding matching | Yes | Only if user teaches it | Full YAMNet int8 on ESP32-S3, about 1 s per 1 s window | Licence and price unknown; not aimed at deaf users |
| Visualfy Home | No | n/a | Hub + 3 detectors + app | Article 2021; current sale **unverified** | EUR 499 + EUR 24/year (2021) | Yes, users record each sound | Partly (main device shows colours) | Only if user records it | Colours on hub, phone, watch, TV, Hue lights | Price; availability in India unverified |
| Bellman & Symfon Visit | No | n/a | RF transmitters and receivers | Product page current | Smoke transmitter USD 219.95; smoke pack (detector, flash, bed shaker) 720 at an Australian retailer | No, fixed transmitters (door, phone, baby, smoke) | Yes, "doesn't rely on WiFi", years on batteries | No | Bed shaker, flash, pager; no phone needed | Expensive; no learned sounds; no remote alert |
| WhistleCount | No | n/a | iPhone/iPad (iOS 18.4+) | v1.3 | Free | No | No | Yes, counts pressure-cooker whistles | Proves whistle detection is in demand | iOS only; no deaf-specific alerts listed |
| DIY whistle counters (EFY 2023; WhistleSense) | Code download (EFY), no licence; WhistleSense not stated | Unknown | Arduino Mega / ESP32 + INMP441 | 2023 / undated | Parts only | No | Yes | Yes | Threshold + duration + 2-7 kHz band ratio works; WhistleSense caught 4 of 4 whistles in one run, ~760 ms delay | Speech, utensils, mixer and TV cause false positives; phone-played whistles did not match a real cooker |

Takeaways:

- Free Android detection exists for generic sounds, but it stays on the deaf person's phone. Nothing cheap forwards a sound event to another device or person, or works with the phone in another room.
- The custom-sound method is proven in research (ProtoSound, Sonavi's 3-sample profiles, IronEar's embedding match). Nobody ships it as a maintained Android app with flash and torch alerts.
- Pressure-cooker whistles are a real, served-only-on-iOS need. Hobby builds show that loudness alone gives false alarms from speech and clanks. Band ratio plus duration helps. Real cooker recordings are needed for testing.
- A lab study ran a PANNs CNN on a Raspberry Pi with an AIY Voice Kit microphone: fire alarms at 70 dB reached only 0.22 mean confidence. Generic models through cheap mics are weak on alarms. Plan for local recordings and per-home tuning.

## 3. Open audio models usable on-device

AudioSet label check (from the ontology file, the 527-class list, and YAMNet's 521-class map):

- In YAMNet and the 527 classes: "Smoke detector, smoke alarm", "Fire alarm", "Alarm", "Alarm clock", "Buzzer", "Doorbell", "Ding-dong", "Ding", "Knock", "Beep, bleep", "Whistle", "Steam whistle", "Microwave oven", "Baby cry, infant cry", "Boiling", "Hiss", "Steam", "Water tap, faucet", "Telephone bell ringing".
- In the ontology but **not** a trained output class: "Kettle whistle".
- Not in the ontology at all: pressure cooker, washing machine, dishwasher.
- YAMNet drops 6 of the 527 classes (gendered speech/singing, Battle cry, Funny music). None matter here.

| Model | Licence | Size | Smoke alarm | Doorbell | Beep | Whistle / kettle | Knock | Alarm | Low-end Android? | ESP32-S3? |
|---|---|---|---|---|---|---|---|---|---|---|
| YAMNet (Google) | Apache-2.0 (tensorflow/models `/research`) | 3.7M weights, 69.2M multiplies per 0.96 s frame; TFLite float32 4.1 MB; Keras weights 15.3 MB | Yes | Yes (+ Ding-dong) | Yes | Whistle, Steam whistle yes; Kettle whistle no | Yes | Yes | Yes: MediaPipe Audio Classifier 12.29 ms on Pixel 6 CPU; low-end phone timing **unverified**; 1024-d embeddings for transfer learning | Yes but slow: int8 YAMNet 508 ms p95 per tick (256 KB arena) in one ESP32-S3 report; about 1 s per 1 s window in IronEar |
| PANNs (Kong et al.) | Code MIT; weights CC BY 4.0 (Zenodo) | Cnn14 checkpoint 327 MB (mAP 0.431); MobileNetV1 23.6 MB (0.389); Cnn6 23.7 MB (0.343) | Yes | Yes | Yes | Same as AudioSet 527 | Yes | Yes | Small variants plausible after conversion: **unverified**; no official mobile build | No port found |
| EfficientAT (Schmid et al.) | MIT | mn04_as 0.98M params, 0.11 GMACs, mAP 43.2; mn10_as 4.88M, mAP 47.1; up to 68M | Yes | Yes | Yes | Same as AudioSet 527 | Yes | Yes | Likely (MobileNetV3) but PyTorch only in README; TFLite conversion **unverified** | mn04 size suggests possible; **unverified** |
| BEATs (Microsoft) | MIT | 90M params; 16 kHz input; AudioSet-2M mAP 50.6% (abstract) | Yes (AS2M fine-tuned) | Yes | Yes | Same as AudioSet 527 | Yes | Yes | No (too large) | No |
| LAION-CLAP | CC0-1.0 | 630k-audioset-best.pt file 1.86 GB | Any label by text | Any | Any | Any, incl. "pressure cooker whistle" by text: accuracy **unverified** | Any | Any | No | No |
| MS-CLAP (Microsoft) | Code MIT (repo archived); HF weights tagged MS-PL | 2023 weights 690 MB | Any label by text (ESC-50 zero-shot 93.9%) | Any | Any | Any: accuracy on cooker whistle **unverified** | Any | Any | No | No |
| Distilled DS-CNN student (yamnet-cry-distill-int8) | MIT | 80,713 params; 110 KB int8 | No (baby cry only) | No | No | No | No | No | Yes | Yes: 28 ms per tick vs 508 ms for YAMNet teacher (18x) |
| ST YAMNet-256 / 1024 | Apache-2.0 | ~130K params (256), ~3.2M (1024), int8 | Not in its 5 FSD50K demo classes | No | No | No | Yes (Knock) | No | Yes | Not ported; 280 ms on a 160 MHz Cortex-M33 suggests similar order on ESP32-S3: **unverified** |
| microWakeWord / ESPHome `micro_wake_word` | Apache-2.0 | Streaming MixConv; example tensor arena 22,860 bytes | n/a: trains on synthetic speech for wake words | | | | | | n/a | Yes, runs in ESPHome; using it for non-speech sounds is **unverified** |
| ESP-SR WakeNet / MultiNet | Espressif MIT (Espressif chips only) | Small, quantized via esp-dl | No sound-event classes (speech only) | | | | | | n/a | Yes |
| TFLite Micro / esp-tflite-micro, esp-dl | Apache-2.0 / Apache-2.0 / MIT | Runtimes, no model | n/a | | | | | | n/a | Yes |
| Edge Impulse (reference) | Firmware BSD-3-Clause-Clear; SDK licence not asserted on GitHub; platform is a hosted service | MFCC keyword model: 54 ms DSP + 4 ms inference on ESP32 with ESP-DSP | Train your own | | | | | | n/a | Yes; ESP32-S3 not named on the board page |

Last activity: YAMNet folder 2025-02-18; PANNs 2024-07-25; EfficientAT 2024-11-20; BEATs folder 2024-04-05; LAION-CLAP 2025-05-15; MS-CLAP 2024-09-18 (archived); microWakeWord 2026-07-09; esp-dl v3.3.14 2026-10-19; tflite-micro 2026-12-17.

**Recommendation (a), phone on-device:** use YAMNet TFLite (4.1 MB, Apache-2.0) through MediaPipe/LiteRT. Use its class head for the built-in set (smoke/fire alarm, alarm, buzzer, doorbell/ding-dong, knock, beep, whistle/steam whistle, microwave, baby cry). Use its 1024-d embedding for user-recorded sounds: store 3-5 recordings per sound and match new windows by nearest prototype (the ProtoSound and Sonavi pattern). This covers the cooker whistle and model-specific appliance beeps with no retraining. A/B test EfficientAT mn04/mn05 later, only if it converts to TFLite and beats YAMNet on our own Indian home recordings.

**Recommendation (b), ESP32-S3:** use an ESP32-S3 with 8 MB PSRAM (N16R8 board Rs 1,075 incl. GST at one Indian seller). Run three tiers:

1. Always-on DSP gate: ESPHome `sound_level` plus band-energy ratio and minimum duration, as the whistle-counter builds do.
2. Tiny int8 CNNs distilled from YAMNet for fixed safety classes (alarm beep, smoke alarm, cooker whistle): about 100 KB and about 30 ms per tick, as the distillation report shows.
3. Optional full YAMNet int8 in PSRAM, about 0.5-1 s per window, for user-taught sounds by embedding match, where that latency is acceptable.

Use CLAP only offline on a PC, to search and pre-label clips by text ("pressure cooker whistle") when building training and test sets. Never put it on a device.

## 4. Switch access and AAC for people who cannot move or speak

| Name | Open source? | Licence | Platform | Last activity | Cost | Does well | What it does for "call for help at night" | Misses |
|---|---|---|---|---|---|---|---|---|
| AsTeRICS Grid | Yes | AGPL-3.0 (docs CC BY-SA 4.0) | Browser PWA: Windows, Linux, Android, iOS | Release 2026-12-15 | Free | Single switch, scanning, eye gaze, head tracking; offline; TTS; **direct HTTP actions**; Home Assistant/openHAB control; Matrix messenger | A grid cell can fire an HTTP request, so it can trigger an ntfy alert | No alarm, acknowledgement or escalation; needs a screen on and in view; overnight reliability untested |
| Cboard | Yes | GPL-3.0 | Web, Android, iOS, Windows | 1.42.5, 2026-09-20 | Free | Symbol AAC, switch scanning, offline, 40+ languages | Can speak "help" aloud only | No notification or call feature; translations mostly machine-made; Indian languages not mentioned |
| Optikey | Yes | GPL-3.0 | Windows only (.NET 4.6) | v4.1.1, 2024-09-21; push 2026-09-03 | Free | Eye-tracker/webcam keyboard | None | No alerting; needs a PC and eye tracker |
| Android Switch Access + Camera Switches | No (part of Android) | n/a | Android | Current | Free | USB/Bluetooth switches or keys; Camera Switches turn 6 face gestures into switches | Can operate any app, so could tap a call button | Not a call system; scanning to a button at night is slow; phone must be mounted and awake |
| Project Activate (Google) | No | n/a | Android | 2021 launch | Free | One facial gesture can speak a phrase, play audio, **send a text or place a call** | Closest to a one-gesture "call caregiver" | English only (US, UK, Canada, Australia at launch); SMS has no acknowledgement or escalation; camera must see the face |
| Look to Speak (Google) | No (not stated) | n/a | Android | 17 languages added Nov 2021 | Free | Eye gaze picks pre-set phrases to speak; Hindi, Bengali, Marathi, Tamil, Telugu, Urdu | Can speak a phrase aloud in the room only | No remote alert |

Takeaways:

- None of these AAC tools raises an alarm that wakes a caregiver in another room or confirms that help is coming. They are communication tools, not call systems.
- Reuse them as **front ends**: AsTeRICS Grid's HTTP action and Project Activate's "send a text" can trigger our alert. Our node must accept the same physical switches (3.5 mm jack) so the bed setup does not need a phone or screen at night.
- Indian languages: only Look to Speak covers several Indian languages. Our confirmation prompts ("Help is coming", "Amma is on her way") should be recorded audio, so any language works.

## 5. Dementia night safety and stove safety

| Name | Open source? | Licence | Platform | Last activity | Cost | Does well | Misses for our users |
|---|---|---|---|---|---|---|---|
| iGuardStove | No | n/a | Plug-in device for electric stoves and cooktops | Site current | Price not listed: **unverified** | Presence sensor turns stove off after 5 min unattended; works locally without Wi-Fi; optional app alerts | Electric only; gas version "Coming 2027"; US/Canada plugs |
| FireAvert | No | n/a | Plug or gas valve behind stove | Site current | Retailer: USD 180.60-193.49 sale (electric and gas, 3/4" pipe); labelled Rx-only there | Hears the smoke alarm and cuts power or gas | Acts only after smoke; needs a smoke alarm; US-centric; reset by breaker |
| ESPHome stove monitor (HA community, 2024) | YAML in forum | Not stated | ESP32-S3 inside a gas range | Jul-Nov 2024 | Parts only | Knob potentiometers per burner, oven switch, temperature | Requires opening the appliance (a reply raised gas-appliance law); no alerts built |
| "Monitoring a gas stove" (HA community thread) | n/a | n/a | Ideas | 2020-2026 | n/a | Thermal switch, power draw, thermocouple ideas | Thread concludes no single complete way to detect a lit burner; power draw only sees the oven igniter |
| Dementia night-wandering automations (HA community, Oct 2026) | Shared as description | Not stated | Home Assistant, bed and motion sensors, speakers | 2026-10-19 | Hardware not listed | Tiered escalation: gentle voice prompt using her name, then other adults, then critical alarms; warm night light | False critical alerts when bed sensors went "unavailable"; fires on bathroom trips; internet outage blocked pushes; hobby project, not packaged |
| Smart Caregiver bed-exit kit (imported) | No | n/a | Weight pad + call button + monitor | Listing current | Rs 28,300 (incl. duties, GST) | Bed exit plus call button, 300 ft monitor | Price; local monitor only; no phone alert described |
| ESP32 bed-exit sensor repos | Yes, tiny | Mostly not stated | ESP32 + HC-SR04 ultrasonic | 2026-04 | Parts only | Shows a low-cost approach | Student-scale (1 star); descriptions mention only Slack or IFTTT notifications, no night mode or calm prompt |

Takeaways:

- For gas stoves, nothing ready-made fits Indian kitchens. The low-risk v1 is non-invasive: sense heat or flame near the burner (IR temperature, thermal switch) and time how long the stove stays on with nobody nearby. Do not modify the gas appliance.
- For night safety, the hobby build gives a tested recipe: night-mode schedule, gate on a real occupied-to-empty change (not "unavailable"), bathroom-aware delay, calm recorded prompt first, then escalation. Package that as a kit and blueprint.
- Sensor dropouts must be their own visible state, not silent and not a false alarm. The same rule applies to the bedside node and the sound relay.

## Weighted scoring matrix

Criteria and weights: C1 one switch / no hands [15], C2 confirms to the person that help is coming [10], C3 escalates if nobody responds [15], C4 works without Wi-Fi or phone nearby [10], C5 custom user-recorded sounds [10], C6 Indian sounds and languages [10], C7 cost under Rs 2,500 [10], C8 measures delivery and response [10], C9 open source [10]. Score 0-5; weighted = score x weight / 5.

| Option | C1 | C2 | C3 | C4 | C5 | C6 | C7 | C8 | C9 | Total /100 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| A. Wireless caregiver pager (CallToU type) | 2 | 0 | 0 | 5 | 0 | 2 | 5 | 0 | 0 | **30** |
| B. ESPHome button + Home Assistant Alert + Companion app | 4 | 2 | 3 | 2 | 1 | 1 | 3 | 2 | 5 | **53** |
| C. ESPHome button + ntfy (self-hosted) | 4 | 1 | 1 | 1 | 0 | 1 | 5 | 1 | 5 | **43** |
| D. ESPHome button + Pushover emergency priority | 4 | 3 | 3 | 1 | 0 | 1 | 4 | 3 | 1 | **47** |
| E. Echo Pop + Alexa (Drop In / Emergency Assist) | 0 | 2 | 1 | 0 | 1 | 3 | 2 | 0 | 0 | **19** |
| F. Google Sound Notifications | 0 | 0 | 0 | 2 | 1 | 1 | 5 | 0 | 0 | **18** |
| G. iOS Sound Recognition | 0 | 0 | 0 | 2 | 4 | 2 | 1 | 0 | 0 | **18** |
| H. Bellman & Symfon Visit | 1 | 0 | 0 | 5 | 1 | 1 | 0 | 0 | 0 | **17** |
| *Home Alert Hub v1 design target (not measured; shows the bar)* | *5* | *5* | *5* | *3* | *4* | *4* | *5* | *5* | *5* | *92* |

**A. Wireless caregiver pager**
- C1 2: a large button, but it needs a hand press; no switch jack described.
- C2 0: button-to-receiver only; no feedback to the person described.
- C3 0: rings one receiver only.
- C4 5: RF link, no Wi-Fi or phone.
- C5 0: no sound detection.
- C6 2: a chime needs no language; sold in India; no sound detection.
- C7 5: Rs 2,230 now, Rs 1,599 low on Amazon.in.
- C8 0: no log.
- C9 0: closed.

**B. ESPHome + Home Assistant Alert + Companion app**
- C1 4: ESPHome reads any contact switch; needs DIY wiring.
- C2 2: possible with automations; the forum thread shows people struggle to build it.
- C3 3: repeats until acknowledged with a repeat list; no ladder to the next person without custom automations.
- C4 2: needs Wi-Fi and a server; pushes failed in an internet outage; local siren possible.
- C5 1: no built-in sound learning.
- C6 1: no Indian sound presets; Indian-language UI not checked.
- C7 3: software free; ESP32-S3 about Rs 1,075; an always-on server adds cost (unverified total).
- C8 2: alert states are recorded; no delivery or response-time metrics.
- C9 5: Apache-2.0, ESPHome MIT/GPLv3.

**C. ESPHome + ntfy**
- C1 4: the ESPHome `http_request` POST can go straight to ntfy.
- C2 1: an `http` action button could call back; nothing built in.
- C3 1: Android insistent ringing until dismissed; no server-side escalation.
- C4 1: needs network and a phone.
- C5 0: none.
- C6 1: nothing Indian-specific.
- C7 5: free and self-hostable.
- C8 1: no acknowledgement or receipt tracking.
- C9 5: Apache-2.0/GPLv2.

**D. ESPHome + Pushover**
- C1 4: same button as C.
- C2 3: acknowledgement callback can drive a bedside LED (DIY).
- C3 3: repeats every >=30 s until acknowledged; the group shares acknowledgement; no tiered ladder.
- C4 1: cloud only.
- C5 0: none.
- C6 1: nothing Indian-specific.
- C7 4: USD 4.99 one-time per platform.
- C8 3: receipts API reports acknowledgement status.
- C9 1: button firmware open; the service is closed.

**E. Echo Pop + Alexa**
- C1 0: triggered by voice ("Alexa, call for help").
- C2 2: two-way voice once connected.
- C3 1: Emergency Assist notifies up to 25 contacts and an agent, but launched US-only.
- C4 0: cloud speaker on Wi-Fi.
- C5 1: Smart Alerts detect smoke/CO alarms and glass breaking, no custom sounds.
- C6 3: English, Hindi, Hinglish.
- C7 2: Rs 4,999 at launch.
- C8 0: no metrics.
- C9 0: closed.

**F. Google Sound Notifications**
- C1 0: not a call system.
- C2 0: none.
- C3 0: alerts only the phone's owner.
- C4 2: on-device, so no Wi-Fi, but the phone must be near the sound.
- C5 1: custom sounds announced in 2022, not confirmed on the current help page.
- C6 1: no cooker whistle.
- C7 5: free.
- C8 0: none.
- C9 0: closed.

**G. iOS Sound Recognition**
- C1, C2, C3: 0, not a call system and no forwarding.
- C4 2: on-device, but phone must be near.
- C5 4: Custom Alarm, Custom Appliance, Doorbell.
- C6 2: a custom appliance may cover the whistle (unverified).
- C7 1: needs an iPhone (price not checked).
- C8 0: none.
- C9 0: closed.

**H. Bellman & Symfon Visit**
- C1 1: alerting system for deaf users, not a switch-access call.
- C2 0: none.
- C3 0: local receivers only.
- C4 5: no Wi-Fi, battery powered, bed shaker.
- C5 1: fixed transmitters.
- C6 1: no cooker whistle.
- C7 0: USD 219.95 for one smoke transmitter.
- C8 0: none.
- C9 0: closed.

Reading the matrix: the best existing option is a DIY Home Assistant stack at 53/100. It is still weak on escalation, confirmation, offline operation and metrics. No option scores above 3 on escalation. The two that escalate at all (B, D) score 2 or less on working without Wi-Fi, and the two that work offline (A, H) do not escalate. Closing that pair is the core of what Home Alert Hub must add.

## What could not be verified

- Whether Google Sound Notifications offers custom sounds on current Android phones (announced 2022; current help page silent).
- iGuardStove price; Bellman Visit and Visualfy prices or availability in India; whether Visualfy Home is still sold.
- How many recordings iOS needs for a custom sound, and whether iOS custom sounds catch a pressure-cooker whistle.
- YAMNet latency on a low-end Android phone (only a Pixel 6 figure was found).
- Whether EfficientAT or PANNs small models convert to TFLite and run on phones or ESP32-S3 (no published port found).
- CLAP zero-shot accuracy for "pressure cooker whistle".
- Whether any Indian wireless pager offers two-way feedback or a 3.5 mm switch input.
- Alexa Emergency Assist availability in India after the US launch.
- Ventilator nurse-call cable prices and supported models beyond the Trilogy record.
- IronEar licence and price.
- Aqara FP2 fall detection (SMS-080) was not checked in this pass.

## Sources

Area 1: call and alerting
- https://www.home-assistant.io/integrations/alert/
- https://companion.home-assistant.io/docs/notifications/critical-notifications/
- https://companion.home-assistant.io/docs/notifications/actionable-notifications/
- https://github.com/home-assistant/core
- https://github.com/home-assistant/android
- https://github.com/esphome/esphome (and its LICENSE file)
- https://esphome.io/components/http_request/
- https://github.com/binwiederhier/ntfy
- https://github.com/binwiederhier/ntfy-android
- https://docs.ntfy.sh/publish/
- https://docs.ntfy.sh/subscribe/phone/
- https://docs.ntfy.sh/releases/
- https://github.com/gotify/server
- https://github.com/gotify/server/releases
- https://github.com/caronc/apprise
- https://github.com/caronc/apprise/releases
- https://github.com/grafana/oncall (now https://github.com/grafana-cold-storage/oncall)
- https://grafana.com/docs/oncall/latest/configure/escalation-chains-and-routes/
- https://pushover.net/pricing
- https://pushover.net/api#priority
- https://support.pushover.net/i19-receiving-the-same-notification-multiple-times
- https://github.com/nightscout/cgm-remote-monitor
- https://nightscout.github.io/_sources/nightscout/pushover.md.txt
- https://nightscout.github.io/_sources/nightscout/setup_variables.md.txt
- https://github.com/NightscoutFoundation/xDrip
- https://navid200.github.io/xDrip/docs/Ascending-volume-profile.html
- https://navid200.github.io/xDrip/docs/Silent-alert.html
- https://community.home-assistant.io/t/senior-citizen-help-button/540429
- https://github.com/search?q=nurse+call&type=repositories (GitHub repository search, run via the GitHub API)
- https://www.cheapestinindia.com/price-history/calltou-caregiver-pager-wireless-call-button-nurse-alert-system-help-button-for-homeelderlypatientdisabled-attention-pager-500-feet-1-plugin-receiver-1-waterproof-transmitter--680d5c6bb66c6715f85e9378
- https://m.indiamart.com/impcat/call-bell-system.html
- https://www.aboutamazon.in/news/devices/amazon-launches-the-all-new-echo-pop-in-india
- https://www.aboutamazon.com/news/devices/alexa-together-launches-to-help-customers-remotely-care-for-loved-ones
- https://www.aboutamazon.com/news/devices/alexa-emergency-assist
- https://techcrunch.com/2023/09/20/users-can-access-emergency-services-with-alexa/
- https://accessgudid.nlm.nih.gov/devices/00606959043183
- https://apps.apple.com/us/app/mycaire/id1541324233

Area 2: sound awareness
- https://support.google.com/accessibility/android/answer/10092548
- https://support.google.com/accessibility/android/answer/9158064?hl=en
- https://mcmw.abilitynet.org.uk/how-to-receive-alerts-when-important-sounds-are-detected-around-you-in-android-16
- https://9to5google.com/2022/09/08/custom-sound-notifications-pixel/
- https://support.apple.com/en-gb/guide/iphone/iphf2dc33312/ios
- https://github.com/SoundabilityLab/SoundWatch
- https://github.com/makeabilitylab/ProtoSound
- https://github.com/xyugen/sonavi
- https://github.com/ljbudgie/openhear
- https://github.com/google/live-transcribe-speech-engine
- https://hackaday.io/project/206797-ironear-on-device-sound-recognition
- https://hackaday.io/project/206797-ironear-on-device-sound-recognition/log/251397-some-core-firmware-functions
- https://www.compasslist.com/insights/visualfy-tech-for-autonomy-for-the-hearing-impaired-at-home-and-in-public
- https://accessible-eu-centre.ec.europa.eu/visualfy-home-making-homes-accessible-people-hearing-loss-spain_en
- https://bellman.com/en/our-solutions/visit-smart-home/
- https://www.maxiaids.com/bellman-visit-smoke-alarm-transmitter
- https://deafconnect.org.au/product/bellman-visit-smoke-alarm-pack
- https://apps.apple.com/ci/app/whistlecount/id6747302948
- https://www.electronicsforu.com/electronics-projects/a-smart-whistle-counter-for-cooking-and-more
- https://nkgowda13.github.io/portfolio/DetailedProjects/WhistleSense/whistlesense.html
- https://arxiv.org/html/2306.09106v2

Area 3: open audio models
- https://github.com/tensorflow/models/tree/master/research/audioset/yamnet (README and repo LICENSE)
- https://github.com/tensorflow/models/blob/master/research/audioset/yamnet/yamnet_class_map.csv
- https://github.com/audioset/ontology (ontology.json)
- http://storage.googleapis.com/us_audioset/youtube_corpus/v1/csv/class_labels_indices.csv
- https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite (file size)
- https://storage.googleapis.com/audioset/yamnet.h5 (file size)
- https://developers.google.com/edge/mediapipe/solutions/audio/audio_classifier
- https://www.tensorflow.org/tutorials/audio/transfer_learning_audio
- https://github.com/qiuqiangkong/audioset_tagging_cnn
- https://zenodo.org/records/3987831 (read via the Zenodo API)
- https://github.com/fschmid56/EfficientAT
- https://github.com/microsoft/unilm/tree/master/beats
- https://arxiv.org/abs/2212.09058
- https://arxiv.org/html/2212.09058
- https://github.com/LAION-AI/CLAP
- https://huggingface.co/lukewys/laion_clap
- https://github.com/microsoft/CLAP
- https://huggingface.co/microsoft/msclap
- https://huggingface.co/chayuto/yamnet-cry-distill-int8
- https://huggingface.co/STMicroelectronics/yamnet
- https://github.com/kahrendt/microWakeWord
- https://esphome.io/components/micro_wake_word/
- https://esphome.io/components/sensor/sound_level/
- https://github.com/espressif/esp-sr
- https://github.com/espressif/esp-tflite-micro
- https://github.com/espressif/esp-dl
- https://github.com/tensorflow/tflite-micro
- https://docs.edgeimpulse.com/hardware/boards/espressif-esp32
- https://github.com/edgeimpulse/firmware-espressif-esp32
- https://github.com/edgeimpulse/inferencing-sdk-cpp
- https://hubtronics.in/esp32-s3-dev-kit-n16r8?tag=MCU

Area 4: switch access and AAC
- https://github.com/asterics/Asterics-AAC (AsTeRICS Grid; https://grid.asterics.eu/)
- https://github.com/cboard-org/cboard
- https://github.com/OptiKey/OptiKey
- https://support.google.com/accessibility/android/answer/6122836?hl=en
- https://support.google.com/accessibility/android/answer/11348365?hl=en
- https://blog.google/outreach-initiatives/accessibility/making-android-more-accessible/
- https://9to5google.com/2021/11/24/googles-look-to-speak-accessibility-app-now-works-in-17-more-languages/
- https://experiments.withgoogle.com/looktospeak

Area 5: dementia night safety and stove safety
- https://www.iguardfire.com/
- https://fireavert.com/
- https://www.vitalitymedical.com/fireavert-automatic-shut-off-switch-for-microwaves-and-stoves.html
- https://community.home-assistant.io/t/stove-monitoring-with-esphome/744929
- https://community.home-assistant.io/t/monitoring-a-gas-stove/234049
- https://community.home-assistant.io/t/automations-to-address-dementia-related-night-wandering/1029521
- https://cart2india.com/bed-safety-handles-rails/smart-caregiver-wireless-bed-exit-alarm-system-weight-sensing-bed-pad-with-call-button-and-wireless-monitor-bed-alarm-automcatically-alerts-caregiver-when-they-get-up-to-help-prevent-falls/00000000004389117630
- https://github.com/search?q=bed+exit+sensor&type=repositories (GitHub repository search, run via the GitHub API; e.g. Gen1001/bed-exit-sensor-HTTP)
