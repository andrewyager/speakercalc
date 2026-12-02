/**
 * Web Audio graph for the precedence demo. One looping signal feeds two paths:
 *   main  → delay(max(0, −lag)) → gain → pan left  ┐
 *   delay → delay(max(0,  lag)) → gain → pan right ┴→ master → output
 * Browser-only; the maths for what you should hear is in acoustics/listen.ts.
 */
import { dbToGain } from '../acoustics/listen'
import { generateSignal, type SignalKind } from './signals'

export interface DemoParams {
  /** Delay speaker arrival minus main arrival, ms. Negative: delay speaker first. */
  lagMs: number
  /** Delay speaker level minus main level, dB. */
  levelDiffDb: number
  /** Overall level, dB (0 = full). */
  volumeDb: number
  /** 0 = both centred, 1 = main hard left, delay hard right. */
  width: number
  muteMain: boolean
  muteDelay: boolean
}

const MAX_DELAY_S = 1
const SMOOTH_S = 0.02

export class PrecedenceDemo {
  private ctx: AudioContext | null = null
  private source: AudioBufferSourceNode | null = null
  private nodes: {
    mainDelay: DelayNode; mainGain: GainNode; mainPan: StereoPannerNode
    delayDelay: DelayNode; delayGain: GainNode; delayPan: StereoPannerNode
    master: GainNode
  } | null = null

  get playing(): boolean {
    return this.source !== null
  }

  async start(kind: SignalKind, params: DemoParams): Promise<void> {
    this.stop()
    if (!this.ctx) this.ctx = new AudioContext()
    const ctx = this.ctx
    if (ctx.state === 'suspended') await ctx.resume()
    const samples = generateSignal(kind, ctx.sampleRate)
    const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate)
    buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0)

    const master = ctx.createGain()
    master.connect(ctx.destination)
    const path = () => {
      const d = ctx.createDelay(MAX_DELAY_S)
      const g = ctx.createGain()
      const p = ctx.createStereoPanner()
      d.connect(g).connect(p).connect(master)
      return [d, g, p] as const
    }
    const [mainDelay, mainGain, mainPan] = path()
    const [delayDelay, delayGain, delayPan] = path()
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.connect(mainDelay)
    source.connect(delayDelay)
    this.nodes = { mainDelay, mainGain, mainPan, delayDelay, delayGain, delayPan, master }
    this.set(params, true)
    source.start()
    this.source = source
  }

  set(params: DemoParams, immediate = false): void {
    if (!this.ctx || !this.nodes) return
    const n = this.nodes
    const now = this.ctx.currentTime
    const to = (param: AudioParam, value: number) => {
      if (immediate) param.setValueAtTime(value, now)
      else param.setTargetAtTime(value, now, SMOOTH_S)
    }
    const lag = Math.max(-MAX_DELAY_S * 1000, Math.min(MAX_DELAY_S * 1000, params.lagMs)) / 1000
    to(n.mainDelay.delayTime, Math.max(0, -lag))
    to(n.delayDelay.delayTime, Math.max(0, lag))
    // Keep the louder path at or below full scale.
    const diff = params.levelDiffDb
    to(n.mainGain.gain, params.muteMain ? 0 : dbToGain(Math.min(0, -diff)))
    to(n.delayGain.gain, params.muteDelay ? 0 : dbToGain(Math.min(0, diff)))
    to(n.mainPan.pan, -params.width)
    to(n.delayPan.pan, params.width)
    to(n.master.gain, dbToGain(params.volumeDb) * 0.5)
  }

  stop(): void {
    try {
      this.source?.stop()
    } catch {
      // Already stopped.
    }
    this.source?.disconnect()
    this.nodes?.master.disconnect()
    this.source = null
    this.nodes = null
  }
}
