// The store's sound, made in the browser with Web Audio (no audio files): a soft ambient pad for the room,
// a voice per department placed at its bay so it grows louder and moves between the ears as you walk past,
// and a chime when you pick something up. Created only after the shopper turns sound on (autoplay rules).
import { BAY_LAYOUT, BAYS, type Bay } from "@/lib/store";

/** Each bay's chord (Hz), so departments sound distinct but sit in one key. */
const BAY_CHORD: Record<Bay, number[]> = {
  Women: [392.0, 493.88, 587.33],
  Men: [196.0, 246.94, 293.66],
  Kids: [523.25, 659.25, 783.99],
  Footwear: [293.66, 369.99, 440.0],
};

export class StoreAudio {
  private readonly ctx: AudioContext;
  private readonly master: GainNode;
  private readonly nodes: AudioNode[] = [];
  private readonly sources: OscillatorNode[] = [];
  private timers: number[] = [];

  constructor() {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(this.ctx.destination);
    this.master.gain.linearRampToValueAtTime(0.5, this.ctx.currentTime + 1.5);
    this.pad();
    for (const bay of BAYS) this.bayVoice(bay);
  }

  /** Move the listener: x/z in metres, yaw as the camera's (0 looks towards -z). */
  update(x: number, z: number, yaw: number) {
    const l = this.ctx.listener;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    if (l.positionX) {
      const t = this.ctx.currentTime;
      l.positionX.setTargetAtTime(x, t, 0.05);
      l.positionY.setTargetAtTime(1.6, t, 0.05);
      l.positionZ.setTargetAtTime(z, t, 0.05);
      l.forwardX.setTargetAtTime(fx, t, 0.05);
      l.forwardY.setTargetAtTime(0, t, 0.05);
      l.forwardZ.setTargetAtTime(fz, t, 0.05);
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else {
      l.setPosition(x, 1.6, z);
      l.setOrientation(fx, 0, fz, 0, 1, 0);
    }
  }

  /** A short two-note bell, for picking a product. */
  chime() {
    const t = this.ctx.currentTime;
    [1046.5, 1568].forEach((f, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t + i * 0.09);
      g.gain.linearRampToValueAtTime(0.18, t + i * 0.09 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.09 + 1.2);
      o.connect(g).connect(this.master);
      o.start(t + i * 0.09);
      o.stop(t + i * 0.09 + 1.3);
    });
  }

  async dispose() {
    for (const id of this.timers) clearInterval(id);
    this.timers = [];
    this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
    await new Promise((r) => setTimeout(r, 400));
    for (const s of this.sources) { try { s.stop(); } catch { /* already stopped */ } }
    for (const n of this.nodes) n.disconnect();
    await this.ctx.close().catch(() => undefined);
  }

  private osc(type: OscillatorType, freq: number, detune = 0): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    o.start();
    this.sources.push(o);
    return o;
  }

  /** Room tone: a warm, slowly breathing chord through a low-pass filter. */
  private pad() {
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 700;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.05;
    const lfo = this.osc("sine", 0.07);
    const depth = this.ctx.createGain();
    depth.gain.value = 260;
    lfo.connect(depth).connect(filter.frequency);
    for (const [f, d] of [[130.81, -6], [196.0, 5], [261.63, -3], [329.63, 4]]) this.osc("sawtooth", f, d).connect(filter);
    filter.connect(gain).connect(this.master);
    this.nodes.push(filter, gain, depth);
  }

  /** A gentle arpeggio placed at the bay, audible within a few metres. */
  private bayVoice(bay: Bay) {
    const { centre } = BAY_LAYOUT[bay];
    const panner = this.ctx.createPanner();
    panner.panningModel = "HRTF";
    panner.distanceModel = "inverse";
    panner.refDistance = 2.5;
    panner.rolloffFactor = 1.6;
    if (panner.positionX) {
      panner.positionX.value = centre.x;
      panner.positionY.value = 1.8;
      panner.positionZ.value = centre.z;
    } else {
      panner.setPosition(centre.x, 1.8, centre.z);
    }
    const out = this.ctx.createGain();
    out.gain.value = 0.9;
    panner.connect(out).connect(this.master);
    this.nodes.push(panner, out);

    const chord = BAY_CHORD[bay];
    let step = 0;
    const pluck = () => {
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = "triangle";
      o.frequency.value = chord[step % chord.length] * (step % 6 === 5 ? 2 : 1);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.07, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
      o.connect(g).connect(panner);
      o.start(t);
      o.stop(t + 1.7);
      step++;
    };
    const offset = BAYS.indexOf(bay) * 170;
    this.timers.push(window.setTimeout(() => this.timers.push(window.setInterval(pluck, 720)), offset));
  }
}
