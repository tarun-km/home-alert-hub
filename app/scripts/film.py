"""Assemble docs/screenshots/frames into call.webp (needs Pillow). Run after screenshots.mjs."""
import json
from pathlib import Path

from PIL import Image

out = Path(__file__).resolve().parents[2] / "docs" / "screenshots"
frames_dir = out / "frames"
times = json.loads((frames_dir / "times.json").read_text())
frames, durations, last = [], [], -1000
for i, t in enumerate(times):
    if t - last < 75:  # about 13 frames a second is enough
        continue
    if durations:
        durations[-1] = t - last
    frames.append(Image.open(frames_dir / f"{i:03d}.jpg").convert("RGB").resize((330, 714), Image.LANCZOS))
    durations.append(80)
    last = t
durations[-1] = 1800
frames[0].save(out / "call.webp", save_all=True, append_images=frames[1:], duration=durations, loop=0, quality=72, method=4)
print(len(frames), "frames,", (out / "call.webp").stat().st_size // 1024, "KB")
