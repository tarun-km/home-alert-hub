# Home Alert Hub

**One press calls for help. The whole screen lights up when someone is coming.**

A free, open-source call button, sound alert and caregiver alarm for people who cannot move, speak or hear, and for the people who look after them. It runs on phones and PCs you already own.

![Home Alert Hub on five phones: caregiver, bedside call, "Anita is coming", sound alerts and night watch](docs/screenshots/hero.jpg)

## Download

| | |
|---|---|
| **Windows** | [HomeAlertHub-Setup.exe](https://github.com/tarun-km/home-alert-hub/releases/latest/download/HomeAlertHub-Setup.exe) (adds a desktop shortcut) |
| **Android** | [HomeAlertHub.apk](https://github.com/tarun-km/home-alert-hub/releases/latest/download/HomeAlertHub.apk) (Android 7 or newer) |
| **ESP32 call button** | [Build guide and firmware](firmware/README.md) |

Both apps are unsigned previews, so Windows SmartScreen and Android will ask you to confirm. To look around first, choose **Just look around** on the second screen: a pretend family, and nothing is sent.

> **This is an early preview, not a medical device or an emergency service.** It has not been tested with disabled users yet. Keep another way to call for help, and read [what is tested and what is not](#what-is-tested-and-what-is-not).

## A call, start to finish

<img src="docs/screenshots/call.webp" width="280" align="right" alt="Animation: the lens glows, the person presses a switch, beams sweep while calling, then the screen fills with orange light and says Anita is coming">

1. **Ready.** The lens glows like an ember. After a quiet minute the screen goes almost dark, so it can stay on all night.
2. **One press.** Any switch, key or touch. Every caregiver's phone rings, through silent mode if they allow it.
3. **Calling.** The light sweeps. The person sees who has received the call.
4. **"Anita is coming."** The whole screen fills with light, and a voice says it. You can understand it from a pillow, across the room, or without reading.
5. **No answer?** After 45 seconds it calls again and sounds a siren in the house. After 2 minutes it also texts backup numbers (Android). If a caregiver taps **I can't go**, the next call goes out at once.

That fourth step is what we could not find anywhere else. In our [comparison of existing tools](docs/research/gap-analysis.md), call bells, voice assistants and notification apps either do not tell the person that someone is coming, or need a voice to work.

<br clear="right">

## One app, five interfaces

Setup asks one question, *who is this device for?*, and the answer picks the whole interface.

| | | |
|:-:|:-:|:-:|
| <img src="docs/screenshots/call.jpg" width="230" alt="Bedside call screen with a large glowing lens and six needs"> | <img src="docs/screenshots/sound.jpg" width="230" alt="Sound screen showing a detected cooker whistle and a whistle counter"> | <img src="docs/screenshots/caregiver-alarm.jpg" width="230" alt="Full orange alarm: Ravi needs help, with On my way and I can't go"> |
| **Bedside call**<br>Paralysis, ALS/MND, muscular dystrophy | **Sound alerts**<br>Deaf and hard of hearing | **Caregiver**<br>Whoever gets up at night |
| <img src="docs/screenshots/night.jpg" width="230" alt="Dim night screen with a large clock: It is night. Time to sleep. Anita is nearby."> | <img src="docs/screenshots/relay.jpg" width="230" alt="Alarm relay screen listening for a smoke alarm"> | <img src="docs/screenshots/call-hindi.jpg" width="230" alt="Bedside call screen in Hindi"> |
| **Night watch**<br>Dementia | **Alarm relay**<br>Ventilator or oxygen at home | **English and Hindi**<br>Hindi is a draft; please help review it |

**Bedside call.** Works with one switch, one switch with scanning, two switches, eye gaze or head pointer (dwell), or touch. Filters tremor and spasms. A switch press can never open settings.

**Sound alerts.** Listens on the phone itself; no audio is stored or sent. Recognises smoke alarms, appliance beeps, knocking and the Indian pressure-cooker whistle, and *counts* the whistles. Teach it your own doorbell with three recordings. Each sound has its own colour and its own vibration rhythm.

**Caregiver.** An alarm that keeps going until someone answers, and one big button. It also warns you when a call button goes quiet, because a dead battery should not be discovered in an emergency. Night wake tests check that the alarm really wakes you, and compare two alarm sounds to find which works better for you.

**Night watch.** One calm sentence, a big clock and a familiar name, in warm dim light. If a door or bed sensor triggers, it says "Please wait. Anita is coming", in the caregiver's own recorded voice if you like.

**Alarm relay.** A spare phone next to a machine carries its alarm sound to caregivers' phones. It does not connect to the machine or replace its alarm.

It also adapts to larger screens, such as a tablet on a bed arm:

![Bedside call on a wide screen](docs/screenshots/wide-call.jpg)

## Set up in five minutes

1. Install the app on the bedside phone, choose **Call for help**, then **Set up a new home**.
2. Enter the person's name and test their switch.
3. On each caregiver's phone, scan the QR code with the free [ntfy app](https://ntfy.sh/). It rings even when the screen is off, and its **On my way** button works.
4. Caregivers who want the full alarm and history can also install Home Alert Hub, choose **Caregiver**, and enter the same code.
5. Press the switch. Then send a test every week; the app reminds you.

The code works like a door key: anyone who has it can read and send alerts.

## How it works

```mermaid
flowchart LR
  subgraph home[At home]
    S[Switch, sip-puff,<br>eye gaze, touch] --> B[Bedside phone or PC]
    E[ESP32 call button] 
    M[Phone listening for<br>a machine alarm]
  end
  B & E & M -- alert --> N[(ntfy server<br>public or your own)]
  N -- rings --> C1[Caregiver app]
  N -- rings --> C2[ntfy app]
  C1 & C2 -- on my way --> N -- "Anita is coming" --> B
  B -. no internet or no answer .-> F[Siren in the house<br>+ SMS]
```

There is no Home Alert Hub server and no account. Alerts travel through [ntfy](https://ntfy.sh), which is open source. For anything you truly depend on, [run your own ntfy server at home](docs/self-hosting.md): it has no daily limit and keeps working when the internet is down.

More: [architecture](docs/ARCHITECTURE.md), [design system](docs/DESIGN.md), [sound detection](docs/sound-detection.md), [gap analysis](docs/research/gap-analysis.md).

## What is tested, and what is not

| Checked | How |
|---|---|
| A real call between two copies of the Windows app over ntfy.sh | [Automated test](app/scripts/e2e-ntfy.mjs) through the real interface. In our run the other device rang 0.9 s after the press |
| The same on a home network with no internet server | Same test, own server |
| Android app sends a call from a switch press and shows the answer | [Automated test](app/scripts/e2e-android.mjs) on an emulator in CI |
| Escalation, fallback, message budget, switch filtering, sound rules, colour contrast | 43 unit tests |
| Every screen against WCAG 2.2 AA | Automated [axe audit](app/scripts/a11y.mjs). It finds common problems, not all of them |
| ESP32 firmware | Compiles. **Never run on real hardware** |

**Not tested yet:** with disabled people or caregivers, on low-end phones, overnight, SMS on a real SIM, and sound detection on real recordings (only on synthetic sounds). Our targets are delivery within 10 seconds in 95% of tests, and caregivers waking in 9 of 10 night tests. The app measures both on your own device, but nobody has measured them in a real home yet.

**Know these limits**

- Sound alerts and Alarm relay work only while the app is open on screen.
- The public ntfy.sh server allows 250 messages a day per home and may tighten its rules. The app keeps a reserve for real calls and shows what is left.
- A web browser cannot send alerts through ntfy.sh, so use the installed apps.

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

## Develop

```bash
cd app
npm install
npm run dev            # http://localhost:5173/?demo=call  (also sound, caregiver, night, relay)
npm test               # unit tests and accessibility checks
npm run build && NTFY=local node scripts/e2e-ntfy.mjs   # two Windows apps make a real call
npm run dist:win       # Windows installer
npm run android:sync && cd android && ./gradlew assembleRelease
```

Built with [ntfy](https://ntfy.sh), [ESPHome](https://esphome.io), React, Electron and Capacitor. Fonts: Urbanist and Anek Devanagari (SIL Open Font License).

## Contributing

If you live with the disability this serves, or care for someone who does, your feedback matters most: open an issue and tell us what does not work. Recordings of real cooker whistles, smoke alarms and appliances are the most useful thing you can send. Everyone is welcome; see [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).

Part of the [Open-Source Arena](https://github.com/tarun-km/opensource-arena): free tools that help disabled people live independently. Read [why this exists](ABOUT.md). The problem statements were researched with AI-assisted web research and may contain errors. Full disclaimer: [ABOUT.md](ABOUT.md#disclaimer-these-projects-belong-to-everyone).

[MIT licence](LICENSE). Free for everyone, forever.
