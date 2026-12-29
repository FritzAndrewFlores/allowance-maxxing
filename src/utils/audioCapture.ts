export const WHISPER_SAMPLE_RATE = 16000
export const MAX_OFFLINE_RECORDING_MS = 15000
export const SILENCE_RMS_THRESHOLD = 0.0035

/**
 * Downmixes 1+ audio channels into a single mono Float32Array.
 */
export function downmixToMono(channels: readonly Float32Array[]): Float32Array {
  if (channels.length === 0) return new Float32Array(0)
  if (channels.length === 1) return new Float32Array(channels[0])

  const length = channels[0].length
  const mono = new Float32Array(length)
  const scale = 1 / channels.length
  for (let i = 0; i < length; i++) {
    let sum = 0
    for (let c = 0; c < channels.length; c++) {
      sum += channels[c][i] ?? 0
    }
    mono[i] = sum * scale
  }
  return mono
}

/**
 * Computes root-mean-square signal energy to reject completely silent clips
 * before invoking on-device Whisper inference.
 */
export function computeRmsEnergy(samples: Float32Array): number {
  if (samples.length === 0) return 0
  let sumSq = 0
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i]
    sumSq += s * s
  }
  return Math.sqrt(sumSq / samples.length)
}

/**
 * Cleans common Whisper non-speech tokens (e.g. [BLANK_AUDIO], (music))
 * and normalizes whitespace for downstream Taglish quick-log parsing.
 */
export function cleanWhisperTranscript(raw: string): string {
  return raw
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.,!?;:"'–—-]+|[\s.,!?;:"'–—-]+$/g, '')
    .trim()
}

export function isMicrophoneCaptureSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false
  }
  const hasGetUserMedia = Boolean(navigator.mediaDevices?.getUserMedia)
  const hasMediaRecorder = typeof MediaRecorder !== 'undefined'
  const hasAudioContext =
    typeof AudioContext !== 'undefined' ||
    typeof (window as unknown as { webkitAudioContext?: unknown })
      .webkitAudioContext !== 'undefined'
  return hasGetUserMedia && hasMediaRecorder && hasAudioContext
}

export function pickSupportedAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) {
    return undefined
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ]
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime
  }
  return undefined
}

/**
 * Decodes a recorded MediaRecorder audio Blob and resamples it to
 * 16 kHz mono Float32 PCM required by Whisper ONNX.
 */
export async function decodeBlobTo16kMono(blob: Blob): Promise<Float32Array> {
  const AudioCtx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext
  const ctx = new AudioCtx()
  try {
    const arrayBuffer = await blob.arrayBuffer()
    const decoded = await ctx.decodeAudioData(arrayBuffer)

    const targetLength = Math.max(
      1,
      Math.ceil(decoded.duration * WHISPER_SAMPLE_RATE),
    )

    if (
      decoded.sampleRate === WHISPER_SAMPLE_RATE &&
      decoded.numberOfChannels === 1
    ) {
      return new Float32Array(decoded.getChannelData(0))
    }

    const offlineCtx = new OfflineAudioContext(
      1,
      targetLength,
      WHISPER_SAMPLE_RATE,
    )
    const source = offlineCtx.createBufferSource()
    source.buffer = decoded
    source.connect(offlineCtx.destination)
    source.start(0)
    const rendered = await offlineCtx.startRendering()
    return new Float32Array(rendered.getChannelData(0))
  } finally {
    await ctx.close().catch(() => {})
  }
}
