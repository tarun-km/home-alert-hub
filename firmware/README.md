# ESP32 call button

A call button that needs no phone or tablet at the bedside. One press sounds a buzzer and rings every caregiver's phone. When a caregiver taps **On my way**, the buzzer stops, chirps twice, and a green light tells the person that someone is coming.

> **It compiles with ESPHome 2026.12, but nobody has run it on real hardware yet.** Try it on a desk first, and tell us what you find.

## Parts

| Part | Note |
|---|---|
| ESP32 DevKit (`esp32dev`) | Any common ESP32-WROOM board |
| 1 or 2 mono 3.5 mm jacks | Fits standard accessibility switches: big button, sip-puff, head or cheek switch |
| Active buzzer, loud | Use an NPN transistor (such as 2N2222) if it draws more than 12 mA |
| Green LED + 330 Ω resistor | The "help is coming" light. Mount it where the person can see it lying down |
| Push button | Self-test |
| Optional: reed switch and magnet | Door or bed exit at night |
| Optional: Li-ion cell with charger/boost board, four 100 kΩ resistors | Keeps working in a power cut |

The project aims for under Rs 2,500 in total. We have not priced a full build yet.

## Wiring

| Pin | Connect |
|---|---|
| GPIO4, GPIO16 | Switch jack 1 and 2, other side to GND |
| GPIO17 | Reed switch, other side to GND |
| GPIO18 | Self-test button, other side to GND |
| GPIO23 | Buzzer (through the transistor) |
| GPIO19 | Green LED through 330 Ω to GND |
| GPIO34 | Battery +, halved by two 100 kΩ resistors |
| GPIO35 | USB 5 V, halved by two 100 kΩ resistors |

GPIO34 and 35 accept 3.3 V at most, so do not skip the resistors. **Without a battery circuit, connect GPIO35 to 3.3 V**, or the node will report a power cut.

## Install

1. Install [ESPHome](https://esphome.io/guides/installing_esphome).
2. Copy `secrets.yaml.example` to `secrets.yaml`. Enter your Wi-Fi, and the home code from the app (Settings > Home) **without dashes after `hah-`**.
3. In `home-alert-node.yaml`, set `person` to the person's name. Caregivers will read "Ravi needs help".
4. Connect the board and flash it:

```bash
esphome run home-alert-node.yaml
```

On Windows, run this in PowerShell, not Git Bash. If your user folder has a space in its name, first set a cache folder without spaces: `$env:ESPHOME_ESP_IDF_PREFIX = 'C:\esp'`.

5. Press the self-test button. Caregivers get "Test: Ravi".

## What it does

| Event | Action |
|---|---|
| Switch pressed | Buzzer and urgent push. Another press calls again |
| No answer in 60 s | Second push |
| Someone answers | Buzzer off, two chirps, green light for 2 minutes |
| Nobody answers in 5 min | Buzzer stops; the next press starts a new call |
| Door or bed sensor opens, 21:00 to 7:00 | Urgent push, no buzzer |
| Power cut, or battery under 20% | Push |
| Every 30 min | Health signal, so caregivers notice a dead button |

## Limits

- It needs Wi-Fi to reach phones. The buzzer works without it.
- It does not send SMS.
- It is not a medical device or an emergency service.
