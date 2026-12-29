import { useCallback, useEffect, useRef, useState } from 'react'
import {
  computeRmsEnergy,
  decodeBlobTo16kMono,
  isMicrophoneCaptureSupported,
  MAX_OFFLINE_RECORDING_MS,
  pickSupportedAudioMimeType,
  SILENCE_RMS_THRESHOLD,
} from '../utils/audioCapture'
import {
  checkOfflineModelCached,
  clearOfflineVoiceModelCache,
  downloadOfflineVoiceModel,
  readCachedOfflineModelFlag,
  scheduleOfflineSpeechIdleDispose,
  transcribeOfflineAudio,
} from '../utils/offlineSpeechClient'

export type VoiceMode = 'auto' | 'offline'
export type OfflineModelState =
  | 'not-downloaded'
  | 'downloading'
  | 'ready'
  | 'error'

const VOICE_MODE_STORAGE_KEY = 'am_voice_mode_v1'

interface SpeechRecognitionAlternativeLike {
  readonly transcript: string
  readonly confidence: number
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean
  readonly length: number
  [index: number]: SpeechRecognitionAlternativeLike
}

interface SpeechRecognitionEventLike extends Event {
  readonly resultIndex: number
  readonly results: {
    readonly length: number
    [index: number]: SpeechRecognitionResultLike
  }
}

interface SpeechRecognitionErrorEventLike extends Event {
  readonly error: string
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  onstart: (() => void) | null
  onend: (() => void) | null
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null
}

function readSavedVoiceMode(): VoiceMode {
  if (typeof window === 'undefined') return 'auto'
  try {
    return window.localStorage.getItem(VOICE_MODE_STORAGE_KEY) === 'offline'
      ? 'offline'
      : 'auto'
  } catch {
    return 'auto'
  }
}

interface UseSpeechRecognitionOptions {
  lang?: string
  onTranscript: (text: string, isFinal: boolean) => void
}

export function useSpeechRecognition({
  lang = 'en-PH',
  onTranscript,
}: UseSpeechRecognitionOptions) {
  const [listening, setListening] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [voiceMode, setVoiceModeState] = useState<VoiceMode>(readSavedVoiceMode)
  const [offlineModelState, setOfflineModelState] = useState<OfflineModelState>(
    () => (readCachedOfflineModelFlag() ? 'ready' : 'not-downloaded'),
  )
  const [downloadProgress, setDownloadProgress] = useState(0)
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const mediaStreamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const recordTimerRef = useRef<number | null>(null)
  const maxDurationTimerRef = useRef<number | null>(null)
  const unmountedRef = useRef(false)
  const onTranscriptRef = useRef(onTranscript)

  useEffect(() => {
    onTranscriptRef.current = onTranscript
  }, [onTranscript])

  useEffect(() => {
    unmountedRef.current = false
    let active = true
    void checkOfflineModelCached().then((cached) => {
      if (!active) return
      setOfflineModelState((curr) =>
        curr === 'downloading' ? curr : cached ? 'ready' : 'not-downloaded',
      )
    })

    const onOnline = () => setIsOnline(true)
    const onOffline = () => setIsOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      active = false
      unmountedRef.current = true
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  const webSpeechSupported = getSpeechRecognitionCtor() !== null
  const micCaptureSupported = isMicrophoneCaptureSupported()
  const supported = webSpeechSupported || micCaptureSupported

  const useOfflineEngine =
    voiceMode === 'offline' || !isOnline || !webSpeechSupported

  const setVoiceMode = useCallback((next: VoiceMode) => {
    setVoiceModeState(next)
    setError(null)
    try {
      window.localStorage.setItem(VOICE_MODE_STORAGE_KEY, next)
    } catch {
      // Ignore storage errors
    }
  }, [])

  const cleanupOfflineCapture = useCallback(() => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current)
      recordTimerRef.current = null
    }
    if (maxDurationTimerRef.current !== null) {
      window.clearTimeout(maxDurationTimerRef.current)
      maxDurationTimerRef.current = null
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop()
      }
      mediaStreamRef.current = null
    }
    recorderRef.current = null
    setRecordingSeconds(0)
  }, [])

  const downloadOfflineModel = useCallback(async () => {
    if (offlineModelState === 'downloading') return
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setError('Connect to the internet once to download the offline voice pack.')
      return
    }
    setError(null)
    setDownloadProgress(2)
    setOfflineModelState('downloading')
    try {
      await downloadOfflineVoiceModel((pct) => {
        if (!unmountedRef.current) {
          setDownloadProgress(Math.max(2, pct))
        }
      })
      if (!unmountedRef.current) {
        setDownloadProgress(100)
        setOfflineModelState('ready')
      }
    } catch (err) {
      if (!unmountedRef.current) {
        setOfflineModelState('error')
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to download offline voice model.',
        )
      }
    }
  }, [offlineModelState])

  const clearOfflineModel = useCallback(async () => {
    await clearOfflineVoiceModelCache()
    if (!unmountedRef.current) {
      setOfflineModelState('not-downloaded')
      setDownloadProgress(0)
      if (voiceMode === 'offline') {
        setVoiceMode('auto')
      }
    }
  }, [voiceMode, setVoiceMode])

  const stop = useCallback(() => {
    const rec = recognitionRef.current
    if (rec) {
      try {
        rec.stop()
      } catch {
        // Ignore stop errors if already ended
      }
    }
    const recorder = recorderRef.current
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop()
      } catch {
        cleanupOfflineCapture()
        setListening(false)
      }
    }
  }, [cleanupOfflineCapture])

  const startOfflineRecording = useCallback(async () => {
    if (!micCaptureSupported) {
      setError('Microphone recording is not supported in this browser.')
      return
    }
    if (offlineModelState === 'downloading') {
      setError('Offline voice pack is still downloading...')
      return
    }
    if (offlineModelState !== 'ready') {
      if (!isOnline) {
        setError(
          'Offline voice pack is not downloaded yet. Connect once to download (~40 MB).',
        )
      } else {
        setError('Tap "Download Offline Voice" below first (~40 MB once).')
      }
      return
    }

    setError(null)
    chunksRef.current = []

    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
    } catch {
      setError('Microphone permission denied.')
      return
    }

    if (unmountedRef.current) {
      for (const t of stream.getTracks()) t.stop()
      return
    }

    mediaStreamRef.current = stream
    const mimeType = pickSupportedAudioMimeType()
    const recorder = mimeType
      ? new MediaRecorder(stream, { mimeType })
      : new MediaRecorder(stream)
    recorderRef.current = recorder

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data)
      }
    }

    recorder.onstop = () => {
      const recordedChunks = chunksRef.current
      chunksRef.current = []
      const blobType = recorder.mimeType || mimeType || 'audio/webm'
      cleanupOfflineCapture()
      if (unmountedRef.current) return
      setListening(false)

      if (recordedChunks.length === 0) {
        setError('No audio captured. Try again.')
        return
      }

      const blob = new Blob(recordedChunks, { type: blobType })
      setTranscribing(true)
      void decodeBlobTo16kMono(blob)
        .then(async (pcm) => {
          if (unmountedRef.current) return
          if (pcm.length < 1600 || computeRmsEnergy(pcm) < SILENCE_RMS_THRESHOLD) {
            setError('No speech detected. Speak closer and try again.')
            return
          }
          const text = await transcribeOfflineAudio(pcm)
          if (unmountedRef.current) return
          if (!text) {
            setError('Could not catch that. Try speaking clearly.')
            return
          }
          onTranscriptRef.current(text, true)
        })
        .catch((err) => {
          if (!unmountedRef.current) {
            setError(
              err instanceof Error
                ? err.message
                : 'Offline transcription failed. Try typing instead.',
            )
          }
        })
        .finally(() => {
          if (!unmountedRef.current) {
            setTranscribing(false)
          }
        })
    }

    recorder.onerror = () => {
      cleanupOfflineCapture()
      if (!unmountedRef.current) {
        setListening(false)
        setError('Microphone recording failed.')
      }
    }

    setRecordingSeconds(0)
    setListening(true)
    recorder.start(250)

    recordTimerRef.current = window.setInterval(() => {
      setRecordingSeconds((s) => s + 1)
    }, 1000)

    maxDurationTimerRef.current = window.setTimeout(() => {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop()
      }
    }, MAX_OFFLINE_RECORDING_MS)
  }, [micCaptureSupported, offlineModelState, isOnline, cleanupOfflineCapture])

  const startOnlineRecognition = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor) {
      void startOfflineRecording()
      return
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort()
      } catch {
        // Ignore abort errors
      }
      recognitionRef.current = null
    }

    setError(null)
    const rec = new Ctor()
    rec.lang = lang
    rec.continuous = false
    rec.interimResults = true
    rec.maxAlternatives = 1

    rec.onstart = () => {
      setListening(true)
    }

    rec.onresult = (event) => {
      let fullTranscript = ''
      let hasFinal = false
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i]
        if (res && res[0]) {
          fullTranscript += res[0].transcript
          if (res.isFinal) hasFinal = true
        }
      }
      const cleaned = fullTranscript.trim()
      if (cleaned) {
        onTranscriptRef.current(cleaned, hasFinal)
      }
    }

    rec.onerror = (event) => {
      setListening(false)
      if (
        event.error === 'not-allowed' ||
        event.error === 'service-not-allowed'
      ) {
        setError('Microphone permission denied.')
      } else if (event.error === 'no-speech') {
        setError('No speech detected. Try again.')
      } else if (event.error === 'network') {
        if (offlineModelState === 'ready') {
          void startOfflineRecording()
        } else {
          setError(
            'No internet for online voice. Download the Offline Voice pack below to use without internet.',
          )
        }
      } else if (event.error !== 'aborted') {
        setError('Voice input failed. Try typing instead.')
      }
    }

    rec.onend = () => {
      setListening(false)
      recognitionRef.current = null
    }

    recognitionRef.current = rec
    try {
      rec.start()
    } catch {
      setListening(false)
      recognitionRef.current = null
      setError('Could not start microphone.')
    }
  }, [lang, offlineModelState, startOfflineRecording])

  const start = useCallback(() => {
    if (transcribing) return
    if (useOfflineEngine) {
      void startOfflineRecording()
    } else {
      startOnlineRecognition()
    }
  }, [transcribing, useOfflineEngine, startOfflineRecording, startOnlineRecognition])

  const toggle = useCallback(() => {
    if (transcribing) return
    if (listening) {
      stop()
    } else {
      start()
    }
  }, [listening, transcribing, start, stop])

  useEffect(() => {
    return () => {
      const rec = recognitionRef.current
      if (rec) {
        try {
          rec.abort()
        } catch {
          // Ignore cleanup errors
        }
        recognitionRef.current = null
      }
      const recorder = recorderRef.current
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.ondataavailable = null
          recorder.onstop = null
          recorder.stop()
        } catch {
          // Ignore cleanup errors
        }
      }
      cleanupOfflineCapture()
      scheduleOfflineSpeechIdleDispose()
    }
  }, [cleanupOfflineCapture])

  return {
    supported,
    micCaptureSupported,
    listening,
    transcribing,
    recordingSeconds,
    error,
    isOnline,
    voiceMode,
    activeEngine: useOfflineEngine ? ('offline' as const) : ('online' as const),
    offlineModelState,
    downloadProgress,
    setVoiceMode,
    downloadOfflineModel,
    clearOfflineModel,
    start,
    stop,
    toggle,
  }
}
