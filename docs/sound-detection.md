# Sound detection

Everything runs on the phone, offline, in plain TypeScript. No audio is stored or sent. A taught sound is kept as 64 numbers per example, which cannot be played back.

**Status: tested only on synthetic sounds.** Expect missed and wrong alerts in a real kitchen until this is tuned on real recordings.

## Built-in sounds

Each detector looks at 2048-sample frames (43 ms at 48 kHz) and only reacts to sounds that stand out from the background.

| Sound | What it looks for |
|---|---|
| Smoke or CO alarm | Pure tone at 2.6-3.9 kHz in three or more even pulses, or continuous for 3 s |
| Appliance beep | Three or more short tones at the same pitch within 5 s |
| Cooker whistle | At least 1.2 s of loud, high, hissing sound. Each whistle is counted once |
| Knock | Three or more hits that rise within milliseconds and die within 130 ms |
| Doorbell | Two chime tones in a row. Doorbells vary a lot, so teaching works better |
| Loud sound | Anything far above the background for half a second (off by default) |

## Taught sounds

The person records 3 to 5 examples. The app averages the loud part of each into a small fingerprint and compares new sounds with it (cosine similarity). It warns when the examples do not resemble each other.

## Why not a neural network?

We looked at YAMNet and others in the [gap analysis](research/gap-analysis.md#3-open-audio-models-usable-on-device). None has a class for a pressure cooker, and rules are easy to explain when someone asks "why did it alert?". YAMNet is the likely next step: its fingerprints should make taught sounds more reliable. It should replace the rules only if it does better on real recordings.

## Help tune it

The most useful contribution is recordings: cooker whistles, smoke alarms, mixers, washing machines, doorbells, and ordinary kitchen noise that should *not* trigger anything. Open an issue with a phone recording, the appliance and roughly how far away you stood. Please leave out voices.

Code: [dsp.ts](../app/src/audio/dsp.ts), [detectors.ts](../app/src/audio/detectors.ts), [tests](../app/tests/audio.test.ts).
