import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CloseIcon, MicIcon, PharmacyCrossIcon } from './Icons'
import { useStore } from '../context/StoreContext'
import { apiRequest, formatRupees, getCustomerToken } from '../lib/api'
import { speakTamilText } from '../lib/drugSafetyEngine'
import type { ChatResponse, Product } from '../types'

interface BotTurn {
  id: string
  sender: 'bot' | 'user'
  text: string
  products?: Product[]
  action?: { type: 'route' | 'tel'; label: string; target: string }
}

const DEFAULT_CHIPS = [
  'அரிசி & பருப்பு',
  'காய்கறி & பழங்கள்',
  'எப்படி வாங்குவது?',
  'Oil & Masala',
]

export function PharmacyChatbot() {
  const { addToCart, openCart, siteConfig, notify } = useStore()
  const navigate = useNavigate()

  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const [voiceLang, setVoiceLang] = useState<'ta-IN' | 'en-IN'>('ta-IN')
  const [suggestions, setSuggestions] = useState<string[]>(DEFAULT_CHIPS)
  const [turns, setTurns] = useState<BotTurn[]>([
    {
      id: 'welcome',
      sender: 'bot',
      text:
        siteConfig.chatbotWelcomeText ||
        'வணக்கம்! அரிசி, எண்ணெய், காய்கறி, பால் அல்லது எப்படி ஆர்டர் செய்வது எனத் தமிழிலோ ஆங்கிலத்திலோ கேளுங்கள் (மைக் பட்டனும் உள்ளது).',
    },
  ])

  const bottomRef = useRef<HTMLDivElement | null>(null)
  const recRef = useRef<{ stop: () => void } | null>(null)

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [turns, open])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) setOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  const sendQuery = async (rawText: string, spokenViaMic = false) => {
    const clean = rawText.trim()
    if (!clean || busy) return

    if (clean.toLowerCase() === 'open cart') {
      setOpen(false)
      openCart()
      return
    }
    if (
      clean.toLowerCase() === 'proceed to checkout' ||
      clean.toLowerCase() === 'go to checkout' ||
      clean.toLowerCase() === 'cash on delivery ஆர்டர்'
    ) {
      setOpen(false)
      navigate('/checkout')
      return
    }
    if (clean.toLowerCase() === 'open my orders') {
      setOpen(false)
      navigate('/orders')
      return
    }

    setTurns((prev) => [...prev, { id: `u-${Date.now()}`, sender: 'user', text: clean }])
    setInput('')
    setBusy(true)

    try {
      const langHint = /[\u0B80-\u0BFF]/.test(clean) || (spokenViaMic && voiceLang === 'ta-IN') ? 'ta' : ''
      const res = await apiRequest<ChatResponse>('/api/chat', {
        method: 'POST',
        token: getCustomerToken(),
        body: { message: clean, lang: langHint },
      })

      setTurns((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          sender: 'bot',
          text: res.reply,
          products: res.products,
          action: res.action,
        },
      ])
      if (Array.isArray(res.suggestions) && res.suggestions.length > 0) {
        setSuggestions(res.suggestions.slice(0, 4))
      }
      if (spokenViaMic && res.reply) {
        speakTamilText(res.reply)
      }
    } catch {
      const phone = siteConfig.phoneDisplay || '99432 00746'
      setTurns((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: 'bot',
          text: `இணைப்பில் சிறு தாமதம். உடனடி உதவிக்கு மேலே உள்ள ${phone} எண்ணிற்கு கால் செய்யவும்.`,
          action: {
            type: 'tel',
            label: `📞 Call ${phone}`,
            target: `tel:${phone.replace(/[^\d+]/g, '')}`,
          },
        },
      ])
    } finally {
      setBusy(false)
    }
  }

  const handleChatMic = () => {
    if (listening && recRef.current) {
      recRef.current.stop()
      setListening(false)
      return
    }
    const SpeechRec =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition
    if (!SpeechRec || typeof SpeechRec !== 'function') {
      notify('Voice input requires Chrome or Edge microphone support.', 'info')
      return
    }
    try {
      const recognition = new (SpeechRec as new () => {
        lang: string
        interimResults: boolean
        maxAlternatives: number
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
        onerror: (() => void) | null
        onend: (() => void) | null
        start: () => void
        stop: () => void
      })()
      recRef.current = recognition
      recognition.lang = voiceLang
      recognition.interimResults = false
      recognition.maxAlternatives = 1
      setListening(true)
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript || ''
        if (transcript) {
          void sendQuery(transcript, true)
        }
      }
      recognition.onerror = () => setListening(false)
      recognition.onend = () => setListening(false)
      recognition.start()
    } catch {
      setListening(false)
    }
  }

  if (!siteConfig.showChatbot) return null

  return (
    <div className="chatbot-dock">
      {open && (
        <section
          className="chatbot-window"
          role="dialog"
          aria-label={`${siteConfig.pharmacyNameEn} Assistant`}
        >
          <header className="chatbot-header">
            <div className="chatbot-brand">
              <span className="chatbot-online-dot" />
              <div>
                <strong>{siteConfig.pharmacyNameEn} Help</strong>
                <span>Call: {siteConfig.phoneDisplay}</span>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="chat-lang-pill"
                onClick={() => setVoiceLang((prev) => (prev === 'ta-IN' ? 'en-IN' : 'ta-IN'))}
                title="Switch Mic Language (Tamil / English)"
              >
                {voiceLang === 'ta-IN' ? 'தமிழ் Mic' : 'EN Mic'}
              </button>
              <button
                type="button"
                className="chatbot-close-btn"
                onClick={() => setOpen(false)}
                aria-label="Close assistant"
              >
                <CloseIcon size={16} />
              </button>
            </div>
          </header>

          <div className="chatbot-messages">
            {turns.map((turn) => (
              <div key={turn.id} className={`chat-turn chat-${turn.sender}`}>
                <div className="chat-bubble" style={{ whiteSpace: 'pre-line' }}>
                  {turn.text}
                  {turn.sender === 'bot' && (
                    <button
                      type="button"
                      className="chat-speak-mini"
                      onClick={() => speakTamilText(turn.text)}
                      aria-label="Listen to answer"
                      title="கேட்க (Listen)"
                    >
                      🔊
                    </button>
                  )}
                </div>

                {turn.products && turn.products.length > 0 && (
                  <div className="chat-product-cards">
                    {turn.products.map((prod) => (
                      <div key={prod.id} className="chat-med-row">
                        <img src={prod.imageUrl} alt={prod.name} className="chat-med-thumb" />
                        <div className="chat-med-info">
                          <strong>{prod.name}</strong>
                          <span>
                            {prod.packSize} • {formatRupees(prod.price)}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="chat-med-add"
                          onClick={(e) => addToCart(prod, 1, e.currentTarget)}
                        >
                          + Add
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {turn.action &&
                  (turn.action.type === 'tel' ? (
                    <a href={turn.action.target} className="btn btn-primary btn-sm chat-action-btn">
                      {turn.action.label}
                    </a>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm chat-action-btn"
                      onClick={() => {
                        setOpen(false)
                        navigate(turn.action!.target)
                      }}
                    >
                      {turn.action.label}
                    </button>
                  ))}
              </div>
            ))}
            {busy && (
              <div className="chat-turn chat-bot">
                <div className="chat-bubble chat-typing">Checking...</div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <div className="chatbot-chips">
            {suggestions.map((chip) => (
              <button
                key={chip}
                type="button"
                className="chat-chip-btn"
                onClick={() => void sendQuery(chip)}
              >
                {chip}
              </button>
            ))}
          </div>

          <form
            className="chatbot-input-bar"
            onSubmit={(e) => {
              e.preventDefault()
              void sendQuery(input)
            }}
          >
            <input
              type="text"
              aria-label="Ask supermarket assistant"
              placeholder={
                listening
                  ? 'Listening...'
                  : 'அரிசி, எண்ணெய், காய்கறி, டெலிவரி என கேளுங்கள்...'
              }
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button
              type="button"
              className={`voice-mic-icon-btn ${listening ? 'listening' : ''}`}
              onClick={handleChatMic}
              aria-label="Speak your question"
              title="மைக்கில் பேசவும் (Speak in Tamil or English)"
            >
              <MicIcon size={15} />
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !input.trim()}>
              Send
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className="chatbot-fab lux-chat-round-fab"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Open Chat Concierge"
        title="Chat"
      >
        {open ? (
          <CloseIcon size={20} />
        ) : (
          <svg width="23" height="23" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </button>
    </div>
  )
}
