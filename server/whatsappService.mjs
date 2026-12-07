import fs from 'node:fs'
import path from 'node:path'
import { UPLOADS_DIR, db, getSetting, setSetting } from './db.mjs'
import {
  disconnectBaileysSession,
  getBaileysState,
  initBaileysIfPreviouslyLinked,
  sendViaBaileysQueue,
  setBaileysStateListener,
  startBaileysSession,
} from './baileysManager.mjs'
import { getSiteConfig } from './siteConfig.mjs'

// Prevent duplicate auto-send if both order-create fallback and save-png fire
const dispatchedOrderSet = new Set()
const pendingFallbackTimers = new Map()

export {
  disconnectBaileysSession,
  getBaileysState,
  initBaileysIfPreviouslyLinked,
  setBaileysStateListener,
  startBaileysSession,
}

export function getWhatsAppConfig() {
  const provider = getSetting('wa_provider', process.env.WA_PROVIDER || 'BAILEYS_QR')
  const phoneNumberId = getSetting('wa_phone_number_id', process.env.WA_PHONE_NUMBER_ID || '')
  const accessToken = getSetting('wa_access_token', process.env.WA_ACCESS_TOKEN || '')
  const webhookUrl = getSetting('wa_webhook_url', process.env.WHATSAPP_WEBHOOK_URL || '')
  const baileys = getBaileysState()

  const configured = Boolean(
    baileys.status === 'CONNECTED' || (phoneNumberId && accessToken) || webhookUrl,
  )
  return {
    provider,
    phoneNumberId,
    hasAccessToken: Boolean(accessToken),
    accessToken,
    webhookUrl,
    configured,
    baileys,
  }
}

export function saveWhatsAppConfig({ provider, phoneNumberId, accessToken, webhookUrl }) {
  if (provider !== undefined) setSetting('wa_provider', String(provider || 'BAILEYS_QR').trim())
  if (phoneNumberId !== undefined) setSetting('wa_phone_number_id', String(phoneNumberId || '').trim())
  if (accessToken !== undefined && String(accessToken).trim() !== '') {
    setSetting('wa_access_token', String(accessToken).trim())
  }
  if (webhookUrl !== undefined) setSetting('wa_webhook_url', String(webhookUrl || '').trim())
  return getWhatsAppConfig()
}

export async function dispatchWhatsAppMessage(
  phone10,
  textBody,
  { imageBuffer = null, extraPayload = {} } = {},
) {
  const cleanPhone = String(phone10 || '').replace(/\D/g, '').slice(-10)
  if (cleanPhone.length !== 10) {
    return { sent: false, channel: 'INVALID_PHONE', waLink: '' }
  }
  const fullRecipient = `91${cleanPhone}`
  const waLink = `https://wa.me/${fullRecipient}?text=${encodeURIComponent(textBody)}`

  // 1. Primary: Free Open-Source Linked-Device WhatsApp (Baileys)
  const bState = getBaileysState()
  if (bState.status === 'CONNECTED') {
    const bRes = await sendViaBaileysQueue({
      phone10: cleanPhone,
      textBody,
      imageBuffer,
    })
    if (bRes.sent) {
      return { sent: true, channel: 'OPEN_SOURCE_QR_WA', waLink }
    }
  }

  const cfg = getWhatsAppConfig()

  // 2. Optional Fallback: Meta Official WhatsApp Business Cloud API
  if (cfg.phoneNumberId && cfg.accessToken) {
    try {
      const url = `https://graph.facebook.com/v20.0/${encodeURIComponent(cfg.phoneNumberId)}/messages`
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: fullRecipient,
          type: 'text',
          text: { preview_url: true, body: textBody },
        }),
      })
      if (resp.ok) {
        return { sent: true, channel: 'META_CLOUD_API', waLink }
      }
    } catch {
      // Fallback below
    }
  }

  // 3. Optional Fallback: Custom Webhook
  if (cfg.webhookUrl) {
    try {
      const resp = await fetch(cfg.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: fullRecipient,
          phone: cleanPhone,
          message: textBody,
          ...extraPayload,
        }),
      })
      if (resp.ok) {
        return { sent: true, channel: 'WEBHOOK_GATEWAY', waLink }
      }
    } catch {
      // Fallback below
    }
  }

  return { sent: false, channel: 'WA_LINK_READY', waLink }
}

export function buildOrderReceiptCaption(order, clientOrigin = 'http://127.0.0.1:5175') {
  const siteCfg = getSiteConfig()
  const itemsText = (order.items || [])
    .map(
      (it, i) =>
        `${i + 1}. ${it.productName} x${it.quantity} = Rs.${Number(it.lineTotal).toFixed(2)}`,
    )
    .join('\n')

  const billUrl = `${clientOrigin.replace(/\/$/, '')}/bill/${order.orderNumber}`
  const payLine =
    order.paymentStatus === 'COD_PENDING'
      ? `*மொத்த தொகை: Rs.${Number(order.totalAmount).toFixed(2)}* (Cash on Delivery - டெலிவரியின்போது செலுத்தவும்)`
      : `*மொத்த தொகை (PAID): Rs.${Number(order.totalAmount).toFixed(2)}* (${order.paymentMethod || 'UPI / CASH'})`
  return [
    `*${siteCfg.pharmacyNameEn}${siteCfg.pharmacyNameTa ? ` (${siteCfg.pharmacyNameTa})` : ''}*`,
    `வணக்கம் ${order.customerName}! உங்கள் மருந்து பில் ரெசிப்ட்:`,
    `Bill No: *${order.orderNumber}*`,
    itemsText,
    payLine,
    '',
    `தமிழ் ஆடியோ மருந்து வழிகாட்டி & Live Status:`,
    billUrl,
  ].join('\n')
}

function markOrderWhatsAppSent(orderNumber, channelNote) {
  const now = new Date().toISOString()
  db.prepare(`
    UPDATE orders
    SET whatsapp_bill_sent = 1, whatsapp_sent_at = ?, whatsapp_status_note = ?
    WHERE order_number = ?
  `).run(now, channelNote, orderNumber)
}

// Auto-Triggered the instant a Receipt PNG is stored on the server (or manually re-triggered)
export async function autoDispatchStoredReceiptToWhatsApp({
  order,
  pngBuffer = null,
  clientOrigin = 'http://127.0.0.1:5175',
  forceResend = false,
  onSentCallback = null,
}) {
  if (!order || !order.orderNumber) return { sent: false, channel: 'NO_ORDER' }

  const pendingTimer = pendingFallbackTimers.get(order.orderNumber)
  if (pendingTimer) {
    clearTimeout(pendingTimer)
    pendingFallbackTimers.delete(order.orderNumber)
  }

  if (!forceResend && (dispatchedOrderSet.has(order.orderNumber) || order.whatsappBillSent)) {
    return { sent: true, channel: 'ALREADY_SENT' }
  }

  const cleanPhone = String(order.customerPhone || '').replace(/\D/g, '').slice(-10)
  if (cleanPhone.length !== 10) {
    return { sent: false, channel: 'NO_PHONE' }
  }

  let finalBuffer = pngBuffer
  if (!finalBuffer) {
    const diskPng = path.join(UPLOADS_DIR, 'bills', `Bill-${order.orderNumber}.png`)
    if (fs.existsSync(diskPng)) {
      try {
        finalBuffer = fs.readFileSync(diskPng)
      } catch {
        finalBuffer = null
      }
    }
  }

  const caption = buildOrderReceiptCaption(order, clientOrigin)
  const result = await dispatchWhatsAppMessage(cleanPhone, caption, {
    imageBuffer: finalBuffer,
    extraPayload: {
      type: 'ORDER_BILL',
      orderNumber: order.orderNumber,
    },
  })

  if (result.sent) {
    dispatchedOrderSet.add(order.orderNumber)
    markOrderWhatsAppSent(
      order.orderNumber,
      finalBuffer ? 'Auto-Sent Receipt PNG' : 'Auto-Sent Receipt Text',
    )
    if (typeof onSentCallback === 'function') {
      onSentCallback(order.orderNumber, result.channel)
    }
  } else {
    db.prepare(`
      UPDATE orders SET whatsapp_status_note = ? WHERE order_number = ? AND whatsapp_bill_sent = 0
    `).run('Waiting for Shop WhatsApp QR Link', order.orderNumber)
  }

  return result
}

// Schedules a 3.5-second auto-trigger right when an order is created in Super Admin / Checkout:
// If StoreBillReceipt uploads the PNG within 3.5s, save-png sends the PNG Receipt immediately;
// otherwise this fallback auto-triggers so the customer ALWAYS gets their WhatsApp receipt automatically!
export function scheduleAutoOrderWhatsAppTrigger(
  order,
  clientOrigin = 'http://127.0.0.1:5175',
  onSentCallback = null,
) {
  const cleanPhone = String(order?.customerPhone || '').replace(/\D/g, '').slice(-10)
  if (!order?.orderNumber || cleanPhone.length !== 10) return

  const existing = pendingFallbackTimers.get(order.orderNumber)
  if (existing) clearTimeout(existing)

  const timer = setTimeout(() => {
    pendingFallbackTimers.delete(order.orderNumber)
    void autoDispatchStoredReceiptToWhatsApp({
      order,
      pngBuffer: null,
      clientOrigin,
      forceResend: false,
      onSentCallback,
    })
  }, 3500)

  pendingFallbackTimers.set(order.orderNumber, timer)
}

function getIstParts(now = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]))
  return {
    dateStr: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour || 0),
    minute: Number(parts.minute || 0),
  }
}

export function addDaysToIsoDate(startDateStr, daysToAdd) {
  const [y, m, d] = startDateStr.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + Math.max(0, daysToAdd)))
  return dt.toISOString().slice(0, 10)
}

export function buildDoseReminderTamilMessage(sched, slotKey, dayNum) {
  const siteCfg = getSiteConfig()
  const slotNames = {
    MORNING: 'காலை (Morning)',
    AFTERNOON: 'மதியம் (Afternoon)',
    NIGHT: 'இரவு (Night)',
  }
  const foodText =
    sched.food_timing === 'BEFORE_FOOD'
      ? 'உணவுக்கு முன் (Before Food)'
      : 'உணவுக்குப் பின் (After Food)'
  const slotTa = slotNames[slotKey] || slotKey
  return [
    `*${siteCfg.pharmacyNameEn} (${siteCfg.pharmacyNameTa || 'நங்கை மருந்தகம்'}) - மாத்திரை நினைவூட்டல்*`,
    `வணக்கம் ${sched.customer_name}!`,
    `நேரம்: *${slotTa}* • நாள் *${dayNum} / ${sched.duration_days}*`,
    `மருந்து: *${sched.medicine_name}* (${foodText} 1 மாத்திரை தண்ணீருடன் எடுத்துக்கொள்ளவும்).`,
    `உதவிக்கு: ${siteCfg.phoneDisplay || '99432 00746'}`,
  ].join('\n')
}

export async function triggerDoseScheduleReminderNow(scheduleId, forcedSlot = '') {
  const sched = db.prepare('SELECT * FROM dose_schedules WHERE id = ?').get(Number(scheduleId))
  if (!sched) throw new Error('Dose schedule not found.')

  const { dateStr } = getIstParts()
  const startMs = Date.parse(`${sched.start_date}T00:00:00Z`)
  const curMs = Date.parse(`${dateStr}T00:00:00Z`)
  const dayNum = Math.min(
    Number(sched.duration_days || 5),
    Math.max(1, Math.floor((curMs - startMs) / 86400000) + 1),
  )

  const slotKey =
    forcedSlot || (sched.afternoon ? 'AFTERNOON' : sched.morning ? 'MORNING' : 'NIGHT')
  const msg = buildDoseReminderTamilMessage(sched, slotKey, dayNum)
  const res = await dispatchWhatsAppMessage(sched.customer_phone, msg, {
    extraPayload: {
      type: 'DOSE_REMINDER',
      scheduleId: sched.id,
      slot: slotKey,
      dayNum,
    },
  })

  const nowIso = new Date().toISOString()
  db.prepare(`
    UPDATE dose_schedules
    SET last_sent_slot = ?, last_sent_at = ?
    WHERE id = ?
  `).run(`${dateStr}:${slotKey}`, nowIso, sched.id)

  db.prepare(`
    INSERT INTO dose_reminder_logs (
      schedule_id, customer_name, customer_phone, medicine_name,
      slot_label, day_number, total_days, message_text, delivery_channel, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    sched.id,
    sched.customer_name,
    sched.customer_phone,
    sched.medicine_name,
    slotKey,
    dayNum,
    sched.duration_days,
    msg,
    res.channel,
    nowIso,
  )

  return {
    sent: res.sent,
    channel: res.channel,
    waLink: res.waLink,
    message: msg,
    dayNum,
    slotKey,
  }
}

export function startDoseReminderBackgroundTicker(onReminderLogged) {
  setInterval(async () => {
    try {
      const { dateStr, hour, minute } = getIstParts()

      db.prepare(`UPDATE dose_schedules SET active = 0 WHERE active = 1 AND end_date < ?`).run(
        dateStr,
      )

      let currentSlot = ''
      if (hour === 8 || (hour === 9 && minute <= 30)) currentSlot = 'MORNING'
      else if (hour === 13 || (hour === 14 && minute <= 30)) currentSlot = 'AFTERNOON'
      else if (hour === 20 || (hour === 21 && minute <= 30)) currentSlot = 'NIGHT'

      if (!currentSlot) return

      const slotCol =
        currentSlot === 'MORNING'
          ? 'morning'
          : currentSlot === 'AFTERNOON'
            ? 'afternoon'
            : 'night'

      const dueRows = db
        .prepare(
          `SELECT * FROM dose_schedules
           WHERE active = 1
             AND start_date <= ?
             AND end_date >= ?
             AND ${slotCol} = 1
             AND last_sent_slot != ?`,
        )
        .all(dateStr, dateStr, `${dateStr}:${currentSlot}`)

      for (const row of dueRows) {
        await triggerDoseScheduleReminderNow(row.id, currentSlot)
        if (typeof onReminderLogged === 'function') {
          onReminderLogged(row, currentSlot)
        }
      }
    } catch {
      // Non-blocking background ticker
    }
  }, 45000)
}
