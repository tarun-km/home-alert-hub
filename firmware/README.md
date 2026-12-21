# Home Alert Node: firmware (v1 slice)

This is the first working slice of [Home Alert Hub](../README.md). It covers the one job the project must do flawlessly:

> Raise a clear alert with one switch press, and relay it to the caregiver's phone.

When the call switch is pressed, the node:

1. Sounds a loud local buzzer for 30 seconds.
2. Sends an urgent push alert to the caregiver's phone through [ntfy](https://ntfy.sh).

The self-test button sounds the buzzer and sends a test alert, so the caregiver can check the path works each week.

**Not in this slice yet:** BLE and 3.5 mm switch inputs beyond the one GPIO, the sound-relay classifier, mains and battery alerts, Home Assistant integration, and SMS fallback. See the Version 1 list in the [README](../README.md).

## Parts (indicative)

- ESP32 dev board (ESP32-DevKitC or similar)
- Normally-open push switch (or a 3.5 mm switch jack) on GPIO4 and GND
- Active 5 V buzzer on GPIO5 with a transistor or MOSFET driver if the buzzer draws more than the pin can supply

Check current prices and the Rs 2,500 BOM limit before ordering. Pinout must be checked against your board.

## Build

1. Install [ESPHome](https://esphome.io/guides/installing_esphome).
2. Copy `secrets.yaml.example` to `secrets.yaml` and fill it in. Use a long random ntfy topic.
3. Flash:

```powershell
esphome run home-alert-node.yaml
```

4. Install the ntfy app on the caregiver's phone and subscribe to the same topic.

## Test without hardware

The phone path can be checked before the node is built:

```powershell
$env:NTFY_TOPIC = "your-long-random-topic"
python tools/send_test_alert.py
```

Run the unit tests:

```powershell
python tools/test_send_test_alert.py
```

## Status and limits

- **Not yet tested** on a real ESP32, buzzer or switch. The YAML has not been compiled with ESPHome in this repo. Validate it with `esphome config home-alert-node.yaml` before flashing.
- Alerts depend on Wi-Fi and the internet. Local buzzer still works if they fail.
- This is not a medical device or an emergency service. Test it with real users and qualified professionals before anyone relies on it.
- ntfy topics are public secrets. Anyone who knows the topic can read and send alerts. Do not share it in issues or commits.
