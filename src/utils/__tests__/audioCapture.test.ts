import { describe, expect, it } from 'vitest'
import {
  cleanWhisperTranscript,
  computeRmsEnergy,
  downmixToMono,
  SILENCE_RMS_THRESHOLD,
} from '../audioCapture'

describe('offline voice audio capture & cleanup utilities', () => {
  it('downmixes stereo channels cleanly to mono', () => {
    const left = new Float32Array([0.5, -0.5, 1.0, 0.0])
    const right = new Float32Array([0.5, 0.5, 0.0, -1.0])
    const mono = downmixToMono([left, right])
    expect(Array.from(mono)).toEqual([0.5, 0, 0.5, -0.5])
  })

  it('distinguishes silent clips from speech clips using RMS energy', () => {
    const silent = new Float32Array(1600)
    const quietNoise = new Float32Array(1600).fill(0.001)
    const speech = new Float32Array(1600).map((_, i) =>
      Math.sin(i * 0.1) * 0.12,
    )

    expect(computeRmsEnergy(silent)).toBe(0)
    expect(computeRmsEnergy(quietNoise)).toBeLessThan(SILENCE_RMS_THRESHOLD)
    expect(computeRmsEnergy(speech)).toBeGreaterThan(SILENCE_RMS_THRESHOLD)
  })

  it('strips Whisper non-speech artifacts while preserving Taglish transaction phrases', () => {
    expect(cleanWhisperTranscript(' [BLANK_AUDIO] ')).toBe('')
    expect(cleanWhisperTranscript(' (music) 150 Jollibee GCash. ')).toBe(
      '150 Jollibee GCash',
    )
    expect(
      cleanWhisperTranscript('Gumastos ng 85 sa Angkas [inaudible] cash!'),
    ).toBe('Gumastos ng 85 sa Angkas cash')
  })
})
