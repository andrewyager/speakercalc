/**
 * Plays a sound "as heard" at a position: source → convolver (room impulse
 * response) → volume → limiter → output. Two convolvers crossfade so moving
 * around or muting a speaker does not click. Browser only.
 */
import { dbToGain } from '../acoustics/listen'
import { generateSignal, type SignalKind } from './signals'

const FADE_S = 0.06

export class RoomPlayer {
  private ctx: AudioContext | null = null
  private source: AudioBufferSourceNode | null = null
  private input: GainNode | null = null
  private convolvers: { conv: ConvolverNode; gain: GainNode }[] = []
  private active = 0
  private volume: GainNode | null = null

  /** Create the audio context (must follow a click). Returns its sample rate. */
  async ready(): Promise<number> {
    if (!this.ctx) {
      const ctx = new AudioContext()
      this.ctx = ctx
      const limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = -3
      limiter.knee.value = 0
      limiter.ratio.value = 20
      limiter.attack.value = 0.002
      limiter.release.value = 0.1
      limiter.connect(ctx.destination)
      this.volume = ctx.createGain()
      this.volume.connect(limiter)
      this.input = ctx.createGain()
      for (let k = 0; k < 2; k++) {
        const conv = ctx.createConvolver()
        conv.normalize = false
        const gain = ctx.createGain()
        gain.gain.value = k === 0 ? 1 : 0
        this.input.connect(conv)
        conv.connect(gain).connect(this.volume)
        this.convolvers.push({ conv, gain })
      }
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume()
    return this.ctx.sampleRate
  }

  get sampleRate(): number | null {
    return this.ctx?.sampleRate ?? null
  }

  get playing(): boolean {
    return this.source !== null
  }

  /** Swap in a new impulse response, crossfading from the old one. */
  setImpulse(left: Float32Array, right: Float32Array): void {
    if (!this.ctx) return
    const ctx = this.ctx
    const buf = ctx.createBuffer(2, Math.max(1, left.length), ctx.sampleRate)
    buf.copyToChannel(left as Float32Array<ArrayBuffer>, 0)
    buf.copyToChannel(right as Float32Array<ArrayBuffer>, 1)
    const next = 1 - this.active
    const now = ctx.currentTime
    this.convolvers[next].conv.buffer = buf
    this.convolvers[next].gain.gain.setTargetAtTime(1, now, FADE_S / 3)
    this.convolvers[this.active].gain.gain.setTargetAtTime(0, now, FADE_S / 3)
    this.active = next
  }

  setVolume(db: number): void {
    if (this.volume && this.ctx) this.volume.gain.setTargetAtTime(dbToGain(db), this.ctx.currentTime, 0.03)
  }

  /** Decode an audio file the user picked. */
  async decode(data: ArrayBuffer): Promise<AudioBuffer> {
    await this.ready()
    return this.ctx!.decodeAudioData(data)
  }

  /** Start looping a generated signal or a decoded file. */
  async play(sound: SignalKind | AudioBuffer): Promise<void> {
    await this.ready()
    this.stop()
    const ctx = this.ctx!
    let buffer: AudioBuffer
    if (typeof sound === 'string') {
      const samples = generateSignal(sound, ctx.sampleRate)
      buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate)
      buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0)
    } else buffer = sound
    // A speaker plays one channel: fold stereo files to mono.
    const mono = ctx.createGain()
    mono.channelCount = 1
    mono.channelCountMode = 'explicit'
    mono.channelInterpretation = 'speakers'
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.loop = true
    src.connect(mono).connect(this.input!)
    src.start()
    this.source = src
  }

  stop(): void {
    try {
      this.source?.stop()
    } catch {
      // Already stopped.
    }
    this.source?.disconnect()
    this.source = null
  }

  close(): void {
    this.stop()
    void this.ctx?.close()
    this.ctx = null
    this.convolvers = []
  }
}
