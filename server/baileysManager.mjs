import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeWASocket,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys'
import pino from 'pino'
import QRCode from 'qrcode'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const AUTH_DIR = path.resolve(__dirname, '..', 'data', 'wa-baileys-auth')

let activeSock = null
let startingPromise = null
let stateChangeCallback = null
let reconnectTimer = null

const waState = {
  status: 'DISCONNECTED', // 'DISCONNECTED' | 'CONNECTING' | 'QR_READY' | 'CONNECTED'
  qrDataUrl: '',
  connectedPhone: '',
  connectedName: '',
  lastError: '',
  messagesSentCount: 0,
  updatedAt: new Date().toISOString(),
}

// Anti-ban sequential queue (3.5s natural delay between messages)
const sendQueue = []
let processingQueue = false

function notifyStateChange() {
  waState.updatedAt = new Date().toISOString()
  if (typeof stateChangeCallback === 'function') {
    try {
      stateChangeCallback(getBaileysState())
    } catch {
      // Ignore callback errors
    }
  }
}

function extractPhoneFromJid(jid = '') {
  const raw = String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '')
  if (!raw) return ''
  if (raw.length === 12 && raw.startsWith('91')) {
    return `+91 ${raw.slice(2, 7)} ${raw.slice(7)}`
  }
  return `+${raw}`
}

export function getBaileysState() {
  return { ...waState }
}

export function setBaileysStateListener(cb) {
  stateChangeCallback = cb
}

function hasSavedCreds() {
  try {
    return fs.existsSync(path.join(AUTH_DIR, 'creds.json'))
  } catch {
    return false
  }
}

function clearAuthFolder() {
  try {
    if (fs.existsSync(AUTH_DIR)) {
      fs.rmSync(AUTH_DIR, { recursive: true, force: true })
    }
  } catch {
    // Ignore file lock
  }
}

export async function startBaileysSession({ wipeExisting = false } = {}) {
  if (startingPromise) return startingPromise

  startingPromise = (async () => {
    try {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer)
        reconnectTimer = null
      }
      if (activeSock) {
        try {
          activeSock.ev.removeAllListeners('connection.update')
          activeSock.ev.removeAllListeners('creds.update')
          activeSock.end(undefined)
        } catch {
          // Ignore old socket close error
        }
        activeSock = null
      }

      if (wipeExisting) {
        clearAuthFolder()
      }
      fs.mkdirSync(AUTH_DIR, { recursive: true })

      waState.status = 'CONNECTING'
      waState.lastError = ''
      notifyStateChange()

      const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR)
      let version = [2, 3000, 1019707846]
      try {
        const latest = await fetchLatestBaileysVersion()
        if (latest?.version) version = latest.version
      } catch {
        // Use fallback version if GitHub/WA version endpoint is unreachable
      }

      const sock = makeWASocket({
        version,
        auth: state,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false,
        browser: ['Nangai Pharmacy POS', 'Chrome', '122.0.0'],
        syncFullHistory: false,
        markOnlineOnConnect: false,
      })

      activeSock = sock
      sock.ev.on('creds.update', saveCreds)

      sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update

        if (qr) {
          try {
            waState.qrDataUrl = await QRCode.toDataURL(qr, { width: 260, margin: 2 })
            waState.status = 'QR_READY'
            waState.lastError = ''
            notifyStateChange()
          } catch (qrErr) {
            waState.lastError = qrErr?.message || 'QR render failed'
          }
        }

        if (connection === 'open') {
          waState.status = 'CONNECTED'
          waState.qrDataUrl = ''
          waState.connectedPhone = extractPhoneFromJid(sock.user?.id || '')
          waState.connectedName = sock.user?.name || 'Pharmacy WhatsApp'
          waState.lastError = ''
          notifyStateChange()
        }

        if (connection === 'close') {
          const statusCode =
            lastDisconnect?.error?.output?.statusCode ||
            lastDisconnect?.error?.data?.statusCode ||
            0
          const loggedOut = statusCode === DisconnectReason.loggedOut || statusCode === 401

          activeSock = null
          if (loggedOut) {
            clearAuthFolder()
            waState.status = 'DISCONNECTED'
            waState.qrDataUrl = ''
            waState.connectedPhone = ''
            waState.connectedName = ''
            waState.lastError = 'Logged out from phone. Click Connect WhatsApp QR to link again.'
            notifyStateChange()
          } else if (hasSavedCreds()) {
            waState.status = 'CONNECTING'
            waState.qrDataUrl = ''
            notifyStateChange()
            reconnectTimer = setTimeout(() => {
              void startBaileysSession({ wipeExisting: false })
            }, 4000)
          } else {
            waState.status = 'DISCONNECTED'
            waState.qrDataUrl = ''
            notifyStateChange()
          }
        }
      })

      return getBaileysState()
    } catch (err) {
      waState.status = 'DISCONNECTED'
      waState.lastError = err?.message || 'Unable to start WhatsApp session'
      notifyStateChange()
      return getBaileysState()
    } finally {
      startingPromise = null
    }
  })()

  return startingPromise
}

export async function disconnectBaileysSession() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
  if (activeSock) {
    try {
      await activeSock.logout()
    } catch {
      try {
        activeSock.end(undefined)
      } catch {
        // Ignore
      }
    }
    activeSock = null
  }
  clearAuthFolder()
  waState.status = 'DISCONNECTED'
  waState.qrDataUrl = ''
  waState.connectedPhone = ''
  waState.connectedName = ''
  waState.lastError = ''
  notifyStateChange()
  return getBaileysState()
}

export function initBaileysIfPreviouslyLinked() {
  if (hasSavedCreds()) {
    void startBaileysSession({ wipeExisting: false })
  }
}

async function resolveWhatsAppJid(sock, phone10) {
  const clean = String(phone10 || '').replace(/\D/g, '').slice(-10)
  if (clean.length !== 10) throw new Error('Invalid 10-digit mobile number.')
  const fullNum = `91${clean}`
  const defaultJid = `${fullNum}@s.whatsapp.net`
  try {
    const results = await sock.onWhatsApp(fullNum)
    if (Array.isArray(results) && results.length > 0) {
      if (results[0].exists === false) {
        throw new Error(`+91 ${clean} is not registered on WhatsApp.`)
      }
      if (results[0].jid) return results[0].jid
    }
  } catch (err) {
    if (String(err?.message || '').includes('not registered')) throw err
  }
  return defaultJid
}

async function drainSendQueue() {
  if (processingQueue) return
  processingQueue = true
  while (sendQueue.length > 0) {
    const job = sendQueue.shift()
    if (!job) continue
    try {
      if (!activeSock || waState.status !== 'CONNECTED') {
        throw new Error('Shop WhatsApp is not connected.')
      }
      const jid = await resolveWhatsAppJid(activeSock, job.phone10)
      if (job.imageBuffer && Buffer.isBuffer(job.imageBuffer)) {
        await activeSock.sendMessage(jid, {
          image: job.imageBuffer,
          caption: job.textBody || '',
        })
      } else {
        await activeSock.sendMessage(jid, {
          text: job.textBody || '',
        })
      }
      waState.messagesSentCount += 1
      notifyStateChange()
      job.resolve({ sent: true, channel: 'OPEN_SOURCE_QR_WA' })
    } catch (err) {
      job.resolve({
        sent: false,
        channel: 'BAILEYS_ERROR',
        error: err?.message || 'WhatsApp send failed',
      })
    }

    // Safe 3.5-second anti-ban spacing before next queued message
    if (sendQueue.length > 0) {
      await new Promise((r) => setTimeout(r, 3500))
    }
  }
  processingQueue = false
}

export function sendViaBaileysQueue({ phone10, textBody, imageBuffer = null }) {
  if (!activeSock || waState.status !== 'CONNECTED') {
    return Promise.resolve({ sent: false, channel: 'NOT_CONNECTED' })
  }
  return new Promise((resolve) => {
    sendQueue.push({ phone10, textBody, imageBuffer, resolve })
    void drainSendQueue()
  })
}
