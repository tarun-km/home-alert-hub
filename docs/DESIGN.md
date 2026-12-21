# Design system: the lamp

The interface has one idea: **a lighthouse lens, and the light says what is happening.** A lighthouse calls for attention, and tells people that someone is there. The fine concentric ridges are those of a real Fresnel lens.

| Light | Means | Where |
|---|---|---|
| Ember | Ready, all calm | Every role |
| Sweeping beams | Calling, not answered yet | Bedside, relay |
| The whole screen lit | Someone is coming, or an alert needs you | Bedside, caregiver, sound |
| Rings spreading out | Sound in the room, as it happens | Sound, relay |
| Almost dark | Resting; one press still calls | Bedside, night |

This is a functional choice. Someone lying on their side, without glasses, or who cannot read can still tell "nobody has answered" from "someone is coming". Words, a chime, a voice and vibration repeat the message, so it never depends on one sense.

![A call in progress](screenshots/call-sent.jpg)

## Rules by disability

| Who | What the interface does |
|---|---|
| Little or no movement | One press is enough. The scan highlight is a thick ring, not just a colour. Tremor filter and hold time. Switches can never reach settings. At rest, a press always means "call for help" |
| No speech | Six needs with pictures, so a caregiver knows what to bring |
| Deaf | Colour, words, a vibration rhythm for each sound, optional torch. Nothing is signalled by sound alone |
| Dementia | One short sentence, big clock, day and part of day, a familiar name and voice. The light gets warmer when someone is coming but never floods: a bright screen at 3 am would frighten |
| A caregiver, just woken | One sentence, one button a thumb cannot miss, Enter or Space on a PC |

## Colour

| Name | Value | Use |
|---|---|---|
| Black Hole | `#050505` | Background, text on light |
| Bold Orange | `#F26414` | The light, main buttons |
| Happy Orange | `#FDA73F` | Highlights, kitchen sounds |
| Full White | `#FFFFFF` | Selection, scan ring |
| Ink, Muted | `#F5F1ED`, `#B3ABA4` | Text, labels |
| Alarm, Door, Info | `#FF5A36`, `#9CC2FF`, `#D8D2CC` | Sound types only |

Every text pair passes WCAG AA, and [a test](../app/tests/design.test.ts) fails the build if a colour change breaks that. The app shows the same checks under **Is it working?**

## Type and parts

- **Urbanist**, with **Anek Devanagari** for Hindi. Both are bundled, so they work offline. Text scales to 200%.
- **Glass cards** are lit from the top left, where the lens would be.
- **The strip** is one component for three jobs: sound over time, progress of a call, delivery times. Ticks are quiet, white is activity, orange is what needs attention.
- **Captions** put a strong italic word over a plain one: ***Answer*** / typical time.

## Motion

- The light eases between states in about half a second. Content is readable from the first frame, even if a slow phone never runs the animation.
- Alerts flash once a second; the safety limit is three.
- **Reduce motion** keeps the changes of light and removes all movement.
- The scene is one WebGL2 shader with no library ([scene.ts](../app/src/ui/scene.ts)). It draws fewer frames when nothing changes, lowers its resolution on slow phones, and falls back to CSS where WebGL2 is missing.

## Measuring the design

| Metric | Why |
|---|---|
| Effort: first press to alert sent | The cost of the interface for the person using it |
| Cancelled calls | Is it too easy to press by mistake? |
| Calls that needed a second step | Is the alarm good enough? |
| Woke up in night tests, alarm A or B | Which alarm works for this caregiver? |
| "Wrong?" marks per sound | Can a deaf person trust this detector? |

All of it stays on the device.
