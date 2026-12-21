/**
 * Microphone capture. Echo cancellation, noise suppression and automatic gain are turned off:
 * they are tuned for speech and would remove exactly the beeps and whistles we listen for.
 */
import { FRAME_SIZE } from './detectors';
import { audioContext } from '../platform/sound';

export interface MicSession {
  sampleRate: number;
  stop(): void;
}

export async function openMic(onFrame: (frame: Float32Array, t: number) => void): Promise<MicSession> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
  });
  const ctx = audioContext();
  await ctx.resume();
  const source = ctx.createMediaStreamSource(stream);
  // ScriptProcessorNode is deprecated but works in every WebView and gives gap-free frames.
  const proc = ctx.createScriptProcessor(FRAME_SIZE, 1, 1);
  const mute = ctx.createGain();
  mute.gain.value = 0;
  proc.onaudioprocess = (ev) => {
    const data = ev.inputBuffer.getChannelData(0);
    onFrame(new Float32Array(data), ev.playbackTime || ctx.currentTime);
  };
  source.connect(proc);
  proc.connect(mute).connect(ctx.destination);
  return {
    sampleRate: ctx.sampleRate,
    stop() {
      proc.onaudioprocess = null;
      try {
        source.disconnect();
        proc.disconnect();
        mute.disconnect();
      } catch {
        /* already disconnected */
      }
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}

/** Record a few seconds for teaching a sound. Resolves with the samples and sample rate. */
export async function recordClip(seconds: number, onLevel?: (db: number) => void): Promise<{ samples: Float32Array; sampleRate: number }> {
  const chunks: Float32Array[] = [];
  let total = 0;
  let resolveFn: (v: { samples: Float32Array; sampleRate: number }) => void = () => {};
  const done = new Promise<{ samples: Float32Array; sampleRate: number }>((r) => (resolveFn = r));
  const session = await openMic((frame) => {
    chunks.push(frame);
    total += frame.length;
    if (onLevel) {
      let s = 0;
      for (let i = 0; i < frame.length; i++) s += frame[i] * frame[i];
      onLevel(10 * Math.log10(s / frame.length + 1e-12));
    }
    if (total >= seconds * session.sampleRate) {
      session.stop();
      const out = new Float32Array(total);
      let o = 0;
      for (const c of chunks) {
        out.set(c, o);
        o += c.length;
      }
      resolveFn({ samples: out, sampleRate: session.sampleRate });
    }
  });
  return done;
}
