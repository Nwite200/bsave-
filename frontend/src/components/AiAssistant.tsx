import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Loader2, MessageCircle, Mic, MicOff, Send, Volume2, VolumeX, X } from 'lucide-react'
import { api, apiErrorMessage } from '../lib/api'
import { cn } from '../lib/format'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import type { AiReply } from '../types'

interface SpeechRecognitionResultLike {
  results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }>
  resultIndex: number
}
interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: SpeechRecognitionResultLike) => void) | null
  onend: (() => void) | null
  onerror: (() => void) | null
  start: () => void
  stop: () => void
}
type SpeechConstructor = new () => SpeechRecognitionLike

interface Message { role: 'user' | 'assistant'; content: string; suggestions?: string[] }
interface Insight { label: string; value: string | number; link: string }

const starter: Message[] = [{
  role: 'assistant',
  content: "Hello, I'm Sandra, your Budget S Bank financial guide. I can calculate repayments, explain requirements, check authorised account records and prepare operational summaries. I never approve or move money.",
  suggestions: ['Calculate ₦100,000 for 6 months', 'What documents do I need?', 'How do I apply?'],
}]

export function AiAssistant() {
  const { user } = useAuth()
  const { push } = useToast()
  const location = useLocation()
  const navigate = useNavigate()
  const inApp = location.pathname.startsWith('/portal')
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<Message[]>(starter)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [listening, setListening] = useState(false)
  const [speakReplies, setSpeakReplies] = useState(false)
  const [sessionToken, setSessionToken] = useState<string | null>(() => localStorage.getItem('bs_ai_session'))
  const [suggestions, setSuggestions] = useState<string[]>(starter[0].suggestions ?? [])
  const [insights, setInsights] = useState<Insight[]>([])
  const [agent, setAgent] = useState({ name: 'Sandra', avatar: '/brand/sandra-agent.jpg' })
  const [greeted, setGreeted] = useState(false)
  const [teaser, setTeaser] = useState(false)

  useEffect(() => {
    const openAssistant = () => setOpen(true)
    window.addEventListener('budget-s:open-assistant', openAssistant)
    return () => window.removeEventListener('budget-s:open-assistant', openAssistant)
  }, [])
  const scrollRef = useRef<HTMLDivElement>(null)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)

  const mode = user?.is_admin ? 'admin' : user?.customer ? 'customer' : 'public'
  const aboveMobileNav = location.pathname.startsWith('/portal')
  const previousMode = useRef(mode)

  useEffect(() => {
    if (previousMode.current === mode) return
    previousMode.current = mode
    setGreeted(false)
    setMessages(starter)
    setSuggestions(starter[0].suggestions ?? [])
    setInsights([])
    setSessionToken(null)
    sessionStorage.removeItem('bs_ai_greeted_session')
    localStorage.removeItem('bs_ai_session')
  }, [mode])

  useEffect(() => {
    if (mode !== 'public' || open || sessionStorage.getItem('bs_ai_teaser_seen') === '1') return
    const timer = window.setTimeout(() => { setTeaser(true); sessionStorage.setItem('bs_ai_teaser_seen', '1') }, 4200)
    return () => window.clearTimeout(timer)
  }, [mode, open])

  useEffect(() => {
    if (!open || greeted) return
    if (messages.length > 1) { setGreeted(true); return }
    const frequency = localStorage.getItem('bs_ai_greeting_frequency') ?? 'once_per_session'
    const today = new Date().toISOString().slice(0, 10)
    if (frequency === 'once_per_session' && sessionStorage.getItem(`bs_ai_greeted_session_${mode}`) === '1') { setGreeted(true); return }
    if (frequency === 'once_per_day' && localStorage.getItem('bs_ai_greeted_day') === today) { setGreeted(true); return }

    const returning = Boolean(localStorage.getItem('bs_ai_last_seen'))
    setGreeted(true)
    sessionStorage.setItem(`bs_ai_greeted_session_${mode}`, '1')
    localStorage.setItem('bs_ai_greeted_day', today)
    localStorage.setItem('bs_ai_last_seen', new Date().toISOString())

    void api.get('/ai/greeting', { params: { mode, page: location.pathname, returning: returning ? 1 : 0 } })
      .then((response) => {
        if (response.data?.greeting) {
          setMessages([{ role: 'assistant', content: response.data.greeting }])
          setSuggestions(response.data.suggestions ?? [])
          setInsights(response.data.insights ?? [])
          if (response.data.agent) setAgent(response.data.agent)
          if (response.data.greeting_frequency) localStorage.setItem('bs_ai_greeting_frequency', response.data.greeting_frequency)
        }
      })
      .catch(() => undefined)
  }, [open, greeted, mode, location.pathname, messages.length])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, open])

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop()
      window.speechSynthesis?.cancel()
    }
  }, [])

  const speak = (text: string) => {
    if (!speakReplies || !window.speechSynthesis) return
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'en-NG'
    utterance.rate = 0.98
    window.speechSynthesis.speak(utterance)
  }

  const send = async (text: string) => {
    const trimmed = text.trim()
    if (!trimmed || sending) return
    setMessages((current) => [...current, { role: 'user', content: trimmed }])
    setInput('')
    setSending(true)
    try {
      const response = await api.post('/ai/chat', { message: trimmed, session_token: sessionToken, mode, page: location.pathname })
      const reply = response.data as AiReply
      setSessionToken(reply.session_token)
      localStorage.setItem('bs_ai_session', reply.session_token)
      setMessages((current) => [...current, { role: 'assistant', content: reply.message }])
      setSuggestions(reply.suggestions ?? [])
      speak(reply.message)
    } catch (error) {
      push(apiErrorMessage(error), 'error')
      setMessages((current) => [...current, { role: 'assistant', content: 'I could not reach the assistant service. Please try again, or contact support if the issue continues.' }])
    } finally {
      setSending(false)
    }
  }

  const toggleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop()
      setListening(false)
      return
    }

    const speechWindow = window as unknown as { SpeechRecognition?: SpeechConstructor; webkitSpeechRecognition?: SpeechConstructor }
    const Constructor = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition
    if (!Constructor) {
      push('Voice input is not supported in this browser. You can type your question instead.', 'info')
      return
    }

    const recognition = new Constructor()
    recognition.lang = 'en-NG'
    recognition.continuous = false
    recognition.interimResults = false
    recognition.onresult = (event) => {
      const transcript = event.results[event.resultIndex]?.[0]?.transcript
      if (transcript) void send(transcript)
    }
    recognition.onend = () => setListening(false)
    recognition.onerror = () => {
      setListening(false)
      push('Voice input stopped. Check microphone permission and try again.', 'info')
    }
    recognitionRef.current = recognition
    recognition.start()
    setListening(true)
  }

  return (
    <>
      {teaser && !open && (
        <div className={cn('no-print fixed right-5 z-[69] w-[min(300px,calc(100vw-40px))] rounded-2xl border bg-paper p-4 shadow-2xl animate-rise', aboveMobileNav ? 'bottom-44 lg:bottom-[86px]' : 'bottom-[86px]')}>
          <button onClick={() => setTeaser(false)} className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full text-muted hover:bg-cream" aria-label="Dismiss assistant introduction"><X className="h-3.5 w-3.5" /></button>
          <div className="flex items-center gap-2"><img src={agent.avatar} alt={agent.name} className="h-9 w-9 rounded-full object-cover" /><div><p className="text-[11px] font-bold">{agent.name} · Budget S Bank</p><p className="text-[8px] uppercase tracking-[0.1em] text-emerald">Online now</p></div></div>
          <p className="mt-3 text-[10.5px] leading-5 text-muted">Hello, I’m {agent.name}, your financial guide. I can help you explore loans, calculate repayments or plan a savings goal.</p>
          <button onClick={() => { setTeaser(false); setOpen(true) }} className="btn-dark mt-3 w-full !py-2 !text-[9.5px]">Chat with {agent.name}</button>
        </div>
      )}

      {!inApp && <button
        onClick={() => setOpen(true)}
        style={{ right: inApp ? 'max(12px, calc(50vw - 260px + 12px))' : undefined }}
        className={cn('no-print fixed right-5 z-[70] flex items-center justify-center gap-2 rounded-full bg-ink text-white shadow-[0_18px_45px_rgba(7,40,25,0.28)] transition hover:-translate-y-0.5 hover:bg-emerald-deep', inApp ? 'h-12 w-12 p-0' : 'py-3 pl-3 pr-3', !inApp && 'sm:pr-4', aboveMobileNav ? 'bottom-24 lg:bottom-5' : 'bottom-5', inApp && 'bottom-24 lg:bottom-24', open && 'hidden')}
        aria-label="Open Budget S Bank assistant"
      >
        {inApp ? (
          <span className="relative grid h-8 w-8 place-items-center">
            <MessageCircle className="h-5 w-5" />
            <span className="absolute -right-1 -top-1 h-2.5 w-2.5 animate-pulse rounded-full bg-[#6ee7a8] ring-2 ring-ink" />
          </span>
        ) : (
          <span className="relative h-8 w-8 overflow-hidden rounded-full border border-gold/50">
            <img src={agent.avatar} alt={agent.name} className="h-full w-full object-cover" />
            <span className="absolute -right-0.5 -top-0.5 h-2 w-2 animate-pulse rounded-full bg-[#6ee7a8] ring-2 ring-ink" />
          </span>
        )}
        {!inApp && <span className="hidden text-[11px] font-bold uppercase tracking-[0.1em] sm:inline">Ask {agent.name}</span>}
      </button>}

      {open && (
        <div className={cn('no-print fixed inset-0 z-[100] flex items-end justify-end bg-ink/25 backdrop-blur-[2px] sm:p-5', inApp && 'justify-center')} onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false) }}>
          <div className={cn('flex h-[92dvh] w-full flex-col overflow-hidden rounded-t-[1.5rem] border bg-paper shadow-2xl sm:h-[min(720px,88dvh)] sm:max-w-[430px] sm:rounded-[1.5rem]', inApp && 'sm:max-w-[500px]')}>
            <div className="flex items-center justify-between border-b bg-ink px-5 py-4 text-white">
              <div className="flex items-center gap-3">
                <img src={agent.avatar} alt={agent.name} className="h-9 w-9 rounded-full border border-gold/40 object-cover" />
                <div>
                  <p className="text-[13px] font-bold">{agent.name} · Budget S Bank</p>
                  <p className="flex items-center gap-1.5 text-[10px] text-white/55"><span className="h-1.5 w-1.5 rounded-full bg-[#6ee7a8]" /> Online · Your financial guide</p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button onClick={() => { setSpeakReplies((v) => !v); if (speakReplies) window.speechSynthesis?.cancel() }} className="grid h-8 w-8 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white" aria-label={speakReplies ? 'Disable spoken replies' : 'Enable spoken replies'}>
                  {speakReplies ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                </button>
                <button onClick={() => { setOpen(false); window.speechSynthesis?.cancel() }} className="grid h-8 w-8 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white" aria-label="Close assistant">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div ref={scrollRef} className="scrollbar-thin flex-1 space-y-4 overflow-y-auto px-4 py-5">
              {insights.length > 0 && (
                <div className="grid grid-cols-2 gap-2 rounded-xl border bg-cream/60 p-2.5">
                  {insights.slice(0, 4).map((insight) => (
                    <button key={insight.label} onClick={() => { navigate(insight.link); setOpen(false) }} className="rounded-lg border bg-paper px-2.5 py-2 text-left transition hover:border-emerald/30">
                      <p className="text-[8px] font-bold uppercase tracking-[0.1em] text-muted">{insight.label}</p>
                      <p className="mt-1 truncate text-[11px] font-bold text-ink">{insight.value}</p>
                    </button>
                  ))}
                </div>
              )}
              {messages.map((message, index) => (
                <div key={index} className={cn('flex gap-2.5', message.role === 'user' && 'justify-end')}>
                  {message.role === 'assistant' && <img src={agent.avatar} alt={agent.name} className="mt-1 h-7 w-7 shrink-0 rounded-full border border-emerald/20 object-cover" />}
                  <div className={cn('max-w-[86%] rounded-2xl px-4 py-3 text-[12.5px] leading-6', message.role === 'user' ? 'rounded-br-md bg-emerald text-white' : 'rounded-bl-md border bg-cream/70 text-ink')}>
                    {message.content}
                  </div>
                </div>
              ))}
              {sending && (
                <div className="flex items-center gap-2 pl-9 text-[11px] text-muted"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking authorised records…</div>
              )}
              {!sending && suggestions.length > 0 && (
                <div className="flex flex-wrap gap-2 pl-9">
                  {suggestions.slice(0, 4).map((suggestion) => (
                    <button key={suggestion} onClick={() => void send(suggestion)} className="rounded-full border bg-white px-3 py-1.5 text-[10.5px] font-semibold text-muted transition hover:border-emerald/30 hover:text-emerald">
                      {suggestion}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t bg-paper px-4 pb-4 pt-3">
              <div className="flex items-end gap-2 rounded-2xl border bg-white p-2 focus-within:border-emerald/40 focus-within:ring-4 focus-within:ring-emerald/5">
                <button onClick={toggleVoice} className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-full transition', listening ? 'bg-danger/10 text-danger' : 'bg-cream text-emerald hover:bg-emerald-soft')} aria-label={listening ? 'Stop voice input' : 'Speak your question'}>
                  {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
                <textarea
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(input) } }}
                  rows={1}
                  placeholder={listening ? 'Listening…' : 'Ask about loans, repayments or operations…'}
                  className="max-h-24 min-h-9 flex-1 resize-none bg-transparent px-1 py-2 text-[12px] outline-none placeholder:text-muted/60"
                />
                <button onClick={() => void send(input)} disabled={!input.trim() || sending} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald text-white transition hover:bg-emerald-deep disabled:opacity-40" aria-label="Send message">
                  <Send className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-2 text-center text-[9.5px] leading-4 text-muted/70">I cannot approve loans, move money or change permissions. Sensitive actions need a human.</p>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
