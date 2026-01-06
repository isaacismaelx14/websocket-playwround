import { useEffect, useMemo, useRef, useState } from 'react'
import Editor from '@monaco-editor/react'
import './App.css'
import StatusBadge from './components/StatusBadge'
import RawLog from './components/RawLog'
import SearchResultsView from './components/SearchResultsView'
import TextStreamView from './components/TextStreamView'

type Status = 'disconnected' | 'connecting' | 'open' | 'error'

type RawEntry = {
  id: number
  ts: string
  direction: 'in' | 'out'
  content: string
}

type OuterMessage = {
  type?: string
  data?: string
  chunked?: boolean
  totalChunks?: number
  chunkIndex?: number
  isLastChunk?: boolean
  timestamp?: string
}

type SearchResultsPayload = {
  success?: boolean
  response_type?: string
  content?: unknown
  answer?: string
  metadata?: Record<string, unknown>
  [key: string]: unknown
}

type SearchBuffer = {
  parts: string[]
  totalChunks?: number
}

const initialPayload = `{
  "event": "message",
  "payload": {
    "text": "Hello, WebSocket server!"
  }
}`

const STORAGE_URL_KEY = 'ws-playground:url'
const STORAGE_PAYLOAD_KEY = 'ws-playground:payload'
const COOLDOWN_MS = 30000

const makeTimestamp = () => new Date().toISOString()

function App() {
  const socketRef = useRef<WebSocket | null>(null)
  const nextId = useRef(1)
  const tipTimeout = useRef<ReturnType<typeof setTimeout> | null>(null)
  const cooldownTimer = useRef<ReturnType<typeof setInterval> | null>(null)

  const [wsUrl, setWsUrl] = useState('')
  const [status, setStatus] = useState<Status>('disconnected')
  const [editorValue, setEditorValue] = useState(initialPayload)
  const [rawLog, setRawLog] = useState<RawEntry[]>([])
  const [textStream, setTextStream] = useState('')
  const [searchResults, setSearchResults] = useState<SearchResultsPayload | null>(null)
  const [searchBuffer, setSearchBuffer] = useState<SearchBuffer | null>(null)
  const [messageError, setMessageError] = useState<string | null>(null)
  const [previewFullscreen, setPreviewFullscreen] = useState(false)
  const [showSendTip, setShowSendTip] = useState(false)
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null)
  const [cooldownLeft, setCooldownLeft] = useState<number>(0)

  useEffect(() => {
    const savedUrl = window.localStorage.getItem(STORAGE_URL_KEY)
    const savedPayload = window.localStorage.getItem(STORAGE_PAYLOAD_KEY)
    if (savedUrl) setWsUrl(savedUrl)
    if (savedPayload) setEditorValue(savedPayload)

    return () => {
      socketRef.current?.close()
      if (tipTimeout.current) {
        clearTimeout(tipTimeout.current)
      }
      if (cooldownTimer.current) {
        clearInterval(cooldownTimer.current)
      }
    }
  }, [])

  useEffect(() => {
    window.localStorage.setItem(STORAGE_URL_KEY, wsUrl)
  }, [wsUrl])

  useEffect(() => {
    window.localStorage.setItem(STORAGE_PAYLOAD_KEY, editorValue)
  }, [editorValue])

  useEffect(() => {
    if (!cooldownUntil) {
      setCooldownLeft(0)
      if (cooldownTimer.current) {
        clearInterval(cooldownTimer.current)
        cooldownTimer.current = null
      }
      return
    }

    const update = () => {
      const now = Date.now()
      const remaining = Math.max(0, cooldownUntil - now)
      setCooldownLeft(Math.ceil(remaining / 1000))
      if (remaining <= 0) {
        setCooldownUntil(null)
        if (cooldownTimer.current) {
          clearInterval(cooldownTimer.current)
          cooldownTimer.current = null
        }
      }
    }

    update()
    if (cooldownTimer.current) {
      clearInterval(cooldownTimer.current)
    }
    cooldownTimer.current = setInterval(update, 300)

    return () => {
      if (cooldownTimer.current) {
        clearInterval(cooldownTimer.current)
        cooldownTimer.current = null
      }
    }
  }, [cooldownUntil])

  const safeParse = <T,>(value: string | undefined | null): T | null => {
    if (!value) return null
    try {
      return JSON.parse(value) as T
    } catch (error) {
      console.warn('Failed to parse JSON', error)
      return null
    }
  }

  const appendRaw = (direction: 'in' | 'out', content: string) => {
    const entry: RawEntry = {
      id: nextId.current++,
      ts: makeTimestamp(),
      direction,
      content,
    }
    setRawLog((prev) => [...prev.slice(-199), entry])
  }

  const resetStreams = () => {
    setTextStream('')
    setSearchResults(null)
    setSearchBuffer(null)
    setRawLog([])
    setMessageError(null)
  }

  const handleSearchResults = (outer: OuterMessage) => {
    if (outer.chunked) {
      setSearchBuffer((prev) => {
        const parts = prev?.parts ? [...prev.parts] : []
        const index = outer.chunkIndex ?? parts.length
        parts[index] = outer.data ?? ''
        const total = outer.totalChunks ?? prev?.totalChunks
        const complete =
          outer.isLastChunk ||
          (typeof total === 'number' &&
            total > 0 &&
            parts.filter((p) => p !== undefined).length >= total)

        if (complete) {
          const joined = parts.join('')
          const parsed = safeParse<SearchResultsPayload>(joined)
          if (parsed) {
            setSearchResults(parsed)
            setMessageError(null)
          } else {
            setMessageError('Could not parse search_results payload')
          }
          return null
        }

        return { parts, totalChunks: total }
      })
    } else {
      const parsed = safeParse<SearchResultsPayload>(outer.data ?? '')
      if (parsed) {
        setSearchResults(parsed)
        setMessageError(null)
      } else {
        setMessageError('Could not parse search_results payload')
      }
    }
  }

  const handleMessage = (dataStr: string) => {
    appendRaw('in', dataStr)
    const outer = safeParse<OuterMessage>(dataStr)
    if (!outer?.type) {
      setMessageError('Received non-JSON message')
      return
    }

    switch (outer.type) {
      case 'text': {
        const inner = safeParse<{ text?: string }>(outer.data)
        if (inner?.text) {
          setTextStream((prev) => prev + inner.text)
          setMessageError(null)
        } else {
          setMessageError('text message missing .text field')
        }
        break
      }
      case 'raw_response': {
        // explicitly ignore raw_response types per requirements
        break
      }
      case 'search_results': {
        handleSearchResults(outer)
        break
      }
      default: {
        setMessageError(`Unhandled message type: ${outer.type}`)
      }
    }
  }

  const connect = () => {
    if (!wsUrl) {
      setMessageError('Enter a WebSocket URL')
      return
    }

    socketRef.current?.close()
    setStatus('connecting')
    setMessageError(null)

    try {
      const ws = new WebSocket(wsUrl)
      socketRef.current = ws

      ws.onopen = () => setStatus('open')
      ws.onclose = () => setStatus('disconnected')
      ws.onerror = () => {
        setStatus('error')
        setMessageError('WebSocket error encountered')
      }
      ws.onmessage = (event) => {
        const payload = typeof event.data === 'string' ? event.data : ''
        handleMessage(payload)
      }
    } catch (error) {
      setStatus('error')
      setMessageError(`Could not open WebSocket: ${String(error)}`)
    }
  }

  const disconnect = () => {
    socketRef.current?.close()
    setStatus('disconnected')
  }

  const send = () => {
    if (status !== 'open' || !socketRef.current) {
      setMessageError('Connect before sending')
      return
    }

    if (cooldownLeft > 0) {
      setMessageError(`Please wait ${cooldownLeft}s before sending again`)
      return
    }

    try {
      JSON.parse(editorValue)
    } catch {
      setMessageError('Payload must be valid JSON')
      return
    }

    socketRef.current.send(editorValue)
    appendRaw('out', editorValue)
    setShowSendTip(true)
    if (tipTimeout.current) {
      clearTimeout(tipTimeout.current)
    }
    tipTimeout.current = setTimeout(() => setShowSendTip(false), 4000)
    setCooldownUntil(Date.now() + COOLDOWN_MS)
  }

  const hasPendingSearch = useMemo(
    () => Boolean(searchBuffer && searchBuffer.parts.length),
    [searchBuffer],
  )

  const previewPanel = (
    <section className={`panel ${previewFullscreen ? 'fullscreen' : ''}`}>
      <div className="panel-header">
        <div>
          <p className="eyebrow">Parsed stream</p>
          <h2>Text + search_results</h2>
        </div>
        <div className="panel-actions">
          {hasPendingSearch && <span className="hint">Waiting for remaining chunks…</span>}
          <button
            className="secondary"
            onClick={() => setPreviewFullscreen((open) => !open)}
          >
            {previewFullscreen ? 'Exit full screen' : 'Full screen'}
          </button>
        </div>
      </div>
      <TextStreamView text={textStream} />
      <SearchResultsView result={searchResults} buffer={searchBuffer} />
      {messageError && <p className="error">{messageError}</p>}
    </section>
  )

  return (
    <div className="app">
      <header className="header">
        <div>
          <p className="eyebrow">WebSocket playground</p>
          <h1>Stream & chunk inspector</h1>
          <p className="subhead">
            Connect to any WebSocket, send JSON, and watch text/search_results
            responses assemble in real time.
          </p>
        </div>
        <div className="status-block">
          <StatusBadge status={status} />
          <span className="status-label">Connection</span>
        </div>
      </header>

      <section className="connection">
        <label className="field">
          <span>WebSocket URL</span>
          <input
            value={wsUrl}
            onChange={(e) => setWsUrl(e.target.value)}
            placeholder="wss://example.com/ws"
          />
        </label>
        <div className="controls">
          <button className="secondary" onClick={resetStreams}>
            Clear stream
          </button>
          <div className="spacer" />
          {status !== 'disconnected' && (
            <button className="secondary" onClick={disconnect}>
              Disconnect
            </button>
          )}
          <button className="primary" onClick={connect}>
            {status === 'open' ? 'Reconnect' : 'Connect'}
          </button>
        </div>
      </section>

      {previewFullscreen && <div className="fullscreen-overlay">{previewPanel}</div>}

      <div className="layout">
        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Outgoing</p>
              <h2>JSON payload</h2>
            </div>
            <div className="send-button-wrap">
              {showSendTip && (
                <div className="send-popover">
                  <span className="popover-title">Sent</span>
                  <span className="popover-body">Scroll to the parsed/raw panels to see incoming events.</span>
                </div>
              )}
              <button
                className="primary"
                onClick={send}
                disabled={status !== 'open' || cooldownLeft > 0}
              >
                {status !== 'open'
                  ? 'Connect first'
                  : cooldownLeft > 0
                    ? `Wait ${cooldownLeft}s`
                    : 'Send'}
              </button>
            </div>
          </div>
          <Editor
            height="260px"
            defaultLanguage="json"
            value={editorValue}
            onChange={(value) => setEditorValue(value ?? '')}
            options={{
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              fontSize: 14,
            }}
          />
        </section>

        {!previewFullscreen && previewPanel}

        <section className="panel wide">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Raw feed</p>
              <h2>Raw frames</h2>
            </div>
            <span className="hint">Latest 200 messages</span>
          </div>
          <RawLog entries={rawLog} />
        </section>
      </div>
    </div>
  )
}

export default App
