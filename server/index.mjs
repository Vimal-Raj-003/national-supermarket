import dotenv from 'dotenv'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import bcrypt from 'bcryptjs'
import cors from 'cors'
import express from 'express'
import jwt from 'jsonwebtoken'
import multer from 'multer'
import {
  UPLOADS_DIR,
  db,
  getSetting,
  mapProductRow,
  recordActivityEvent,
  seedInitialCatalogIfEmpty,
  setSetting,
} from './db.mjs'
import {
  getSuperAdminCredentials,
  requireCustomerAuth,
  requireSuperAdminAuth,
  signSuperAdminToken,
  signUserToken,
  verifySuperAdminCredentials,
} from './auth.mjs'
import { handlePharmacyChatQuery } from './chatbot.mjs'
import { serializeProductsToCsv } from './csv.mjs'
import {
  bumpCatalogVersion,
  clearGoogleSheetConnection,
  exportDatabaseToExcelFile,
  getCatalogVersionState,
  getExcelFilePath,
  getExcelSyncStatus,
  importWorkbookBufferToDb,
  startLiveExcelWatcher,
  subscribeCatalogEvents,
  syncFromGoogleSheetUrl,
} from './excelSync.mjs'
import {
  createHostedPaymentLink,
  createRazorpayOrder,
  fetchGatewayOrderPayments,
  fetchGatewayPaymentDetails,
  getRazorpayConfig,
  verifyPaymentLinkSignature,
  verifyRazorpayPaymentSignature,
} from './razorpay.mjs'
import {
  getEffectiveSmtpConfig,
  sendOrderConfirmationEmail,
  sendTestSmtpEmail,
} from './mailer.mjs'
import { renderStudioPackSvg } from './packArt.mjs'
import { scanPrescriptionAndMatchCatalog } from './aiPrescriptionScanner.mjs'
import {
  addDaysToIsoDate,
  autoDispatchStoredReceiptToWhatsApp,
  disconnectBaileysSession,
  dispatchWhatsAppMessage,
  getBaileysState,
  getWhatsAppConfig,
  initBaileysIfPreviouslyLinked,
  saveWhatsAppConfig,
  scheduleAutoOrderWhatsAppTrigger,
  setBaileysStateListener,
  startBaileysSession,
  startDoseReminderBackgroundTicker,
  triggerDoseScheduleReminderNow,
} from './whatsappService.mjs'
import {
  deleteDoctorEntry,
  getDoctorsDirectory,
  getSiteConfig,
  resetSiteConfig,
  saveDoctorEntry,
  saveSiteConfig,
} from './siteConfig.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
dotenv.config({ path: path.join(ROOT_DIR, '.env') })
const DIST_DIR = path.join(ROOT_DIR, 'dist')

seedInitialCatalogIfEmpty()
const savedHero = getSetting('hero_banner_url', '')
if (savedHero.includes('pharmacy-aisle') || savedHero.includes('/images/nangai/')) {
  setSetting('hero_banner_url', '')
}
startLiveExcelWatcher(ROOT_DIR)
setBaileysStateListener((st) => {
  bumpCatalogVersion('whatsapp_qr', `WhatsApp status: ${st.status}`)
})
initBaileysIfPreviouslyLinked()
startDoseReminderBackgroundTicker((row, slot) => {
  bumpCatalogVersion('dose_reminder', `Dose reminder (${slot}) triggered for ${row.customer_name}`)
})

async function syncPendingGatewayOrders() {
  try {
    const rzp = getRazorpayConfig()
    if (!rzp.configured) return
    const pending = db
      .prepare(
        `SELECT * FROM orders WHERE payment_status = 'PENDING' AND razorpay_order_id != '' LIMIT 15`,
      )
      .all()
    for (const o of pending) {
      const pList = await fetchGatewayOrderPayments(o.razorpay_order_id)
      if (!pList.ok || pList.items.length === 0) continue
      const captured = pList.items.find((p) => p.status === 'captured')
      if (captured) {
        db.prepare(`
          UPDATE orders
          SET payment_status = 'PAID', order_status = 'CONFIRMED', razorpay_payment_id = ?
          WHERE id = ?
        `).run(captured.id, o.id)
        continue
      }
      const latestFailed = pList.items.find((p) => p.status === 'failed')
      if (latestFailed) {
        db.prepare(`
          UPDATE orders
          SET payment_status = 'FAILED',
              order_status = 'PAYMENT_FAILED',
              razorpay_payment_id = ?,
              failure_reason = ?
          WHERE id = ?
        `).run(
          latestFailed.id || '',
          latestFailed.error_description || latestFailed.error_reason || 'Payment declined',
          o.id,
        )
      }
    }
  } catch {
    // Non-blocking startup sync
  }
}
void syncPendingGatewayOrders()

const app = express()
app.use(cors())
app.use(express.json({ limit: '10mb' }))
app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '1h' }))

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
})

function detectValidImageFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png'
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpg'
  }
  return null
}

function saveValidatedImageBuffer(buffer, originalName = '') {
  const extFromName = path.extname(originalName).toLowerCase()
  const allowedExts = new Set(['.png', '.jpg', '.jpeg'])
  if (extFromName && !allowedExts.has(extFromName)) {
    throw new Error('Only PNG and JPG/JPEG image files are accepted.')
  }
  const detected = detectValidImageFormat(buffer)
  if (!detected) {
    throw new Error('Invalid image file. Please upload a genuine PNG or JPG image.')
  }
  const fileName = `med-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${detected}`
  const destPath = path.join(UPLOADS_DIR, fileName)
  fs.writeFileSync(destPath, buffer)
  return `/uploads/${fileName}`
}

function detectValidPrescriptionFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8) return null
  const imgType = detectValidImageFormat(buffer)
  if (imgType === 'png') return { ext: 'png', mime: 'image/png' }
  if (imgType === 'jpg') return { ext: 'jpg', mime: 'image/jpeg' }
  // WEBP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.slice(0, 4).toString('ascii') === 'RIFF' &&
    buffer.slice(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' }
  }
  // PDF: %PDF-
  if (buffer.slice(0, 5).toString('ascii') === '%PDF-') {
    return { ext: 'pdf', mime: 'application/pdf' }
  }
  return null
}

function saveValidatedPrescriptionBuffer(buffer, originalName = '') {
  const extFromName = path.extname(originalName).toLowerCase()
  const allowedExts = new Set(['.png', '.jpg', '.jpeg', '.webp', '.pdf'])
  if (extFromName && !allowedExts.has(extFromName)) {
    throw new Error('Only JPG, PNG, WEBP, or PDF prescription files are accepted.')
  }
  const detected = detectValidPrescriptionFormat(buffer)
  if (!detected) {
    throw new Error('Invalid prescription file. Upload a clear JPG, PNG, or PDF document.')
  }
  const fileName = `rx-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${detected.ext}`
  const destPath = path.join(UPLOADS_DIR, fileName)
  fs.writeFileSync(destPath, buffer)
  return { fileUrl: `/uploads/${fileName}`, fileMime: detected.mime }
}

function mapPrescriptionRow(r, orderNumberMap = new Map()) {
  return {
    id: Number(r.id),
    rxNumber: r.rx_number,
    userId: r.user_id ? Number(r.user_id) : null,
    orderId: r.order_id ? Number(r.order_id) : null,
    orderNumber: r.order_id ? orderNumberMap.get(Number(r.order_id)) || '' : '',
    customerName: r.customer_name,
    customerEmail: r.customer_email || '',
    customerPhone: r.customer_phone,
    deliveryMode: r.delivery_mode || 'HOME_DELIVERY',
    shippingPincode: r.shipping_pincode || '',
    shippingAddress: r.shipping_address || '',
    patientNotes: r.patient_notes || '',
    fileUrl: r.file_url || '',
    fileMime: r.file_mime || 'image/jpeg',
    status: r.status || 'PENDING_REVIEW',
    doctorName: r.doctor_name || '',
    pharmacistNotes: r.pharmacist_notes || '',
    reviewedBy: r.reviewed_by || '',
    reviewedAt: r.reviewed_at || '',
    createdAt: r.created_at,
  }
}

function mapSosRow(s) {
  return {
    id: Number(s.id),
    sosNumber: s.sos_number,
    customerName: s.patient_name || s.customer_name || '',
    customerPhone: s.patient_phone || s.customer_phone || '',
    address: s.address_line || s.address || '',
    pincode: s.pincode || '602024',
    emergencyType: s.emergency_type || 'URGENT_MEDICINE',
    medicinesNeeded: s.medicines_needed || '',
    status: s.status || 'OPEN_URGENT',
    createdAt: s.created_at,
    resolvedAt: s.dispatched_at || s.resolved_at || '',
  }
}

function safeJsonList(raw) {
  try {
    const arr = JSON.parse(raw || '[]')
    return Array.isArray(arr) ? arr : []
  } catch {
    return []
  }
}

function appendRecentList(existingJson, nextItem, maxLen = 20) {
  if (!nextItem) return existingJson || '[]'
  const list = safeJsonList(existingJson)
  if (list[0] === nextItem) return JSON.stringify(list)
  return JSON.stringify([nextItem, ...list.filter((x) => x !== nextItem)].slice(0, maxLen))
}

function upsertVisitorSession({
  sessionId,
  userId = null,
  customerName = '',
  customerEmail = '',
  customerPhone = '',
  deltaSeconds = 0,
  isLogin = false,
  isExit = false,
  searchQuery = '',
  clickLabel = '',
  cartAddLabel = '',
  purchaseLabel = '',
}) {
  const cleanSess = String(sessionId || '').trim().slice(0, 80)
  if (!cleanSess) return
  const now = new Date().toISOString()
  const existing = db
    .prepare('SELECT * FROM visitor_sessions WHERE session_id = ?')
    .get(cleanSess)

  const addSec = Math.max(0, Math.min(60, Math.floor(Number(deltaSeconds) || 0)))

  if (!existing) {
    db.prepare(`
      INSERT INTO visitor_sessions (
        session_id, user_id, customer_name, customer_email, customer_phone,
        entered_at, login_at, last_seen_at, exited_at, duration_seconds, is_online,
        searches_json, clicks_json, cart_adds_json, purchases_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      cleanSess,
      userId || null,
      customerName || 'Guest Visitor',
      customerEmail || '',
      customerPhone || '',
      now,
      isLogin || userId ? now : '',
      now,
      isExit ? now : '',
      addSec,
      isExit ? 0 : 1,
      appendRecentList('[]', searchQuery, 15),
      appendRecentList('[]', clickLabel, 25),
      appendRecentList('[]', cartAddLabel, 20),
      appendRecentList('[]', purchaseLabel, 15),
    )
    return
  }

  const nextName =
    customerName && customerName !== 'Guest Visitor' && customerName !== 'Guest Shopper'
      ? customerName
      : existing.customer_name
  const nextEmail = customerEmail || existing.customer_email
  const nextPhone = customerPhone || existing.customer_phone
  const nextUserId = userId || existing.user_id || null
  const nextLoginAt =
    isLogin || (userId && !existing.login_at) ? now : existing.login_at || ''
  const nextExitedAt = isExit ? now : existing.exited_at || ''
  const nextOnline = isExit ? 0 : 1
  const nextDuration = Number(existing.duration_seconds || 0) + addSec

  db.prepare(`
    UPDATE visitor_sessions
    SET user_id = ?,
        customer_name = ?,
        customer_email = ?,
        customer_phone = ?,
        login_at = ?,
        last_seen_at = ?,
        exited_at = ?,
        duration_seconds = ?,
        is_online = ?,
        searches_json = ?,
        clicks_json = ?,
        cart_adds_json = ?,
        purchases_json = ?
    WHERE session_id = ?
  `).run(
    nextUserId,
    nextName,
    nextEmail,
    nextPhone,
    nextLoginAt,
    now,
    nextExitedAt,
    nextDuration,
    nextOnline,
    appendRecentList(existing.searches_json, searchQuery, 15),
    appendRecentList(existing.clicks_json, clickLabel, 25),
    appendRecentList(existing.cart_adds_json, cartAddLabel, 20),
    appendRecentList(existing.purchases_json, purchaseLabel, 15),
    cleanSess,
  )
}

function mapVisitorSessionRow(r) {
  const ageMs = Date.now() - Date.parse(r.last_seen_at || r.entered_at)
  const liveOnline = Boolean(r.is_online) && ageMs < 60000
  return {
    sessionId: r.session_id,
    userId: r.user_id ? Number(r.user_id) : null,
    customerName: r.customer_name || 'Guest Visitor',
    customerEmail: r.customer_email || '',
    customerPhone: r.customer_phone || '',
    enteredAt: r.entered_at,
    loginAt: r.login_at || '',
    lastSeenAt: r.last_seen_at,
    exitedAt: r.exited_at || '',
    durationSeconds: Number(r.duration_seconds || 0),
    isOnline: liveOnline,
    searches: safeJsonList(r.searches_json),
    clicks: safeJsonList(r.clicks_json),
    cartAdds: safeJsonList(r.cart_adds_json),
    purchases: safeJsonList(r.purchases_json),
  }
}

function mapDoseScheduleRow(d) {
  return {
    id: Number(d.id),
    orderId: d.order_id ? Number(d.order_id) : null,
    orderNumber: d.order_number || '',
    customerName: d.customer_name,
    customerPhone: d.customer_phone,
    medicineName: d.medicine_name,
    morning: Boolean(d.morning),
    afternoon: Boolean(d.afternoon),
    night: Boolean(d.night),
    foodTiming: d.food_timing || 'AFTER_FOOD',
    durationDays: Number(d.duration_days || 5),
    startDate: d.start_date,
    endDate: d.end_date,
    lastSentSlot: d.last_sent_slot || '',
    lastSentAt: d.last_sent_at || '',
    active: Boolean(d.active),
    createdAt: d.created_at,
  }
}

function saveOrderDoseSchedules({
  orderId = null,
  orderNumber = '',
  customerName,
  customerPhone,
  rawSchedules = [],
  todayIst,
}) {
  const cleanPhone = String(customerPhone || '').replace(/\D/g, '').slice(-10)
  if (cleanPhone.length !== 10 || !Array.isArray(rawSchedules) || rawSchedules.length === 0) {
    return []
  }
  const now = new Date().toISOString()
  const ins = db.prepare(`
    INSERT INTO dose_schedules (
      order_id, order_number, customer_name, customer_phone, medicine_name,
      morning, afternoon, night, food_timing, duration_days, start_date, end_date, active, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `)
  const createdIds = []
  for (const s of rawSchedules) {
    const medName = String(s.medicineName || '').trim()
    const m = s.morning ? 1 : 0
    const a = s.afternoon ? 1 : 0
    const n = s.night ? 1 : 0
    if (!medName || m + a + n === 0) continue
    const days = Math.max(1, Math.min(90, Math.floor(Number(s.durationDays) || 5)))
    const food = String(s.foodTiming || 'AFTER_FOOD').toUpperCase() === 'BEFORE_FOOD' ? 'BEFORE_FOOD' : 'AFTER_FOOD'
    const endDate = addDaysToIsoDate(todayIst, days - 1)
    const r = ins.run(
      orderId,
      orderNumber,
      customerName || 'Customer',
      cleanPhone,
      medName,
      m,
      a,
      n,
      food,
      days,
      todayIst,
      endDate,
      now,
    )
    createdIds.push(Number(r.lastInsertRowid))
  }
  return createdIds
}

app.get('/api/site-config', (_req, res) => {
  res.json({ siteConfig: getSiteConfig() })
})

app.get('/api/serviceability', (req, res) => {
  const pin = String(req.query.pincode || '').replace(/\D/g, '').slice(0, 6)
  if (pin.length !== 6) {
    return res.status(400).json({ error: 'Enter a valid 6-digit PIN code.' })
  }
  const cfg = getSiteConfig()
  const customPins = new Set(
    String(cfg.expressPincodesCsv || '')
      .split(/[\s,;]+/)
      .map((p) => p.replace(/\D/g, ''))
      .filter((p) => p.length === 6),
  )
  const expressPins = new Map([
    ['602024', { area: '', eta: '25 - 40 mins', tier: 'EXPRESS_FREE' }],
    ['602025', { area: 'Thiruninravur', eta: '35 - 50 mins', tier: 'EXPRESS_FREE' }],
    ['602001', { area: 'Tiruvallur', eta: '45 - 60 mins', tier: 'EXPRESS_FREE' }],
    ['600072', { area: 'Pattabiram', eta: '40 - 55 mins', tier: 'EXPRESS_FREE' }],
    ['600054', { area: 'Avadi', eta: '45 - 60 mins', tier: 'EXPRESS_FREE' }],
    ['600109', { area: 'Nemilichery', eta: '35 - 50 mins', tier: 'EXPRESS_FREE' }],
  ])

  if (customPins.has(pin)) {
    const info = expressPins.get(pin) || {
      area: 'Local Express Zone',
      eta: '30 - 50 mins',
      tier: 'EXPRESS_FREE',
    }
    return res.json({
      pincode: pin,
      homeDeliveryAvailable: cfg.enableHomeDelivery,
      storePickupAvailable: cfg.enableStorePickup,
      tier: info.tier,
      area: info.area,
      eta: info.eta,
      message: cfg.enableHomeDelivery
        ? `Express Delivery to ${info.area} (${pin}) in ${info.eta}, or 15-min Store Pickup.`
        : `Store Pickup ready in 15 mins at ${cfg.pharmacyNameEn}.`,
    })
  }

  if (pin.startsWith('600') || pin.startsWith('602') || pin.startsWith('601')) {
    return res.json({
      pincode: pin,
      homeDeliveryAvailable: true,
      storePickupAvailable: true,
      tier: 'SAME_DAY',
      area: 'Chennai / Tiruvallur Belt',
      eta: 'Same-Day Delivery',
      message: `Same-Day Delivery available for ${pin}, or ready in 15 mins for Store Pickup at Veppambaattu.`,
    })
  }

  return res.json({
    pincode: pin,
    homeDeliveryAvailable: false,
    storePickupAvailable: true,
    tier: 'PICKUP_ONLY',
    area: 'Outside Hyperlocal Belt',
    eta: 'Store Pickup Ready in 15 mins',
    message: `PIN ${pin} is outside our local rider zone. Choose Store Pickup at Veppambaattu or contact 99432 00746.`,
  })
})

const DOCTORS_DIRECTORY = [
  {
    id: 1,
    name: 'General Medicine & Fever Desk',
    qualification: 'MBBS, MD (General Medicine)',
    specialty: 'General Physician',
    experienceYears: 12,
    languages: 'Tamil, English',
    timings: 'Mon - Sat: 9:30 AM - 1:30 PM & 5:30 PM - 9:00 PM',
    fee: 250,
    mode: 'Phone / Video Consult & Rx',
    location: 'Store & Online Desk',
  },
  {
    id: 2,
    name: 'Diabetes, Thyroid & BP Care Desk',
    qualification: 'MBBS, Diabetology & Internal Medicine',
    specialty: 'Diabetology & Cardiac',
    experienceYears: 15,
    languages: 'Tamil, English',
    timings: 'Mon - Sat: 10:00 AM - 2:00 PM',
    fee: 350,
    mode: 'Online Consult & Monthly Rx Review',
    location: 'Chennai West / Online',
  },
  {
    id: 3,
    name: 'Child Care & Baby Wellness Desk',
    qualification: 'MBBS, DCH (Pediatrics)',
    specialty: 'Pediatrics',
    experienceYears: 10,
    languages: 'Tamil, English',
    timings: 'Mon - Sun: 5:00 PM - 8:30 PM',
    fee: 300,
    mode: 'Video Consult / Clinic Referral',
    location: 'Local Delivery Zone',
  },
  {
    id: 4,
    name: 'Skin, Acne & Hair Care Desk',
    qualification: 'MBBS, DDVL (Dermatology)',
    specialty: 'Dermatology',
    experienceYears: 9,
    languages: 'Tamil, English',
    timings: 'Tue, Thu, Sat: 4:00 PM - 8:00 PM',
    fee: 300,
    mode: 'Online Skin & Medicated Soap Consult',
    location: 'Online Tele-Consult',
  },
  {
    id: 5,
    name: 'Women Health & Maternity Desk',
    qualification: 'MBBS, DGO (Obstetrics & Gynecology)',
    specialty: 'Gynecology',
    experienceYears: 14,
    languages: 'Tamil, English',
    timings: 'Mon - Sat: 11:00 AM - 3:00 PM',
    fee: 350,
    mode: 'Private Phone / Video Consult',
    location: 'Avadi / Local Delivery Belt',
  },
  {
    id: 6,
    name: 'Joint, Bone & Pain Care Desk',
    qualification: 'MBBS, MS (Orthopedics)',
    specialty: 'Orthopedics',
    experienceYears: 11,
    languages: 'Tamil, English',
    timings: 'Mon - Sat: 6:00 PM - 9:00 PM',
    fee: 300,
    mode: 'Online Consult / Clinic Visit',
    location: 'Tiruvallur / Online',
  },
]

app.get('/api/doctors', (req, res) => {
  const specialty = String(req.query.specialty || '').trim()
  const q = String(req.query.q || '').trim().toLowerCase()
  let list = getDoctorsDirectory()
  if (specialty && specialty !== 'All') {
    list = list.filter((d) => d.specialty === specialty)
  }
  if (q) {
    list = list.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.specialty.toLowerCase().includes(q) ||
        d.qualification.toLowerCase().includes(q),
    )
  }
  res.json({ doctors: list })
})

app.post('/api/consultations', (req, res) => {
  const directory = getDoctorsDirectory()
  const doctorId = Number(req.body?.doctorId || 1)
  const doc = directory.find((d) => Number(d.id) === doctorId) || directory[0]
  const patientName = String(req.body?.patientName || '').trim()
  const patientPhone = String(req.body?.patientPhone || '').replace(/\D/g, '')
  const patientAge = String(req.body?.patientAge || '').trim().slice(0, 12)
  const consultMode =
    String(req.body?.consultMode || 'ONLINE_CALL').toUpperCase() === 'CLINIC_VISIT'
      ? 'CLINIC_VISIT'
      : 'ONLINE_CALL'
  const preferredSlot = String(
    req.body?.preferredSlot || 'Morning (10:00 AM - 1:00 PM)',
  ).trim()
  const symptoms = String(req.body?.symptoms || '').trim().slice(0, 400)

  if (!patientName || patientName.length < 2) {
    return res.status(400).json({ error: 'Enter patient name.' })
  }
  if (patientPhone.length < 10) {
    return res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' })
  }

  const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  const bookingNumber = `DOC-${dateStamp}-${crypto.randomInt(1000, 9999)}`
  const now = new Date().toISOString()

  const ins = db
    .prepare(`
      INSERT INTO doctor_consultations (
        booking_number, doctor_id, doctor_name, specialty, patient_name, patient_phone,
        patient_age, consult_mode, preferred_slot, symptoms, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BOOKED', ?)
    `)
    .run(
      bookingNumber,
      doc.id,
      doc.name,
      doc.specialty,
      patientName,
      patientPhone,
      patientAge,
      consultMode,
      preferredSlot,
      symptoms,
      now,
    )

  recordActivityEvent({
    actorType: 'CUSTOMER',
    actorName: patientName,
    eventType: 'DOCTOR_CONSULT',
    summary: `${patientName} (${patientPhone}) booked ${doc.specialty} consultation ${bookingNumber} (${preferredSlot})`,
  })
  bumpCatalogVersion('consult', `Doctor consultation ${bookingNumber} booked`)

  const created = db
    .prepare('SELECT * FROM doctor_consultations WHERE id = ?')
    .get(Number(ins.lastInsertRowid))
  res.status(201).json({
    consultation: {
      id: Number(created.id),
      bookingNumber: created.booking_number,
      doctorId: Number(created.doctor_id),
      doctorName: created.doctor_name,
      specialty: created.specialty,
      patientName: created.patient_name,
      patientPhone: created.patient_phone,
      patientAge: created.patient_age,
      consultMode: created.consult_mode,
      preferredSlot: created.preferred_slot,
      symptoms: created.symptoms,
      status: created.status,
      createdAt: created.created_at,
    },
  })
})

function istDateKey(isoString) {
  const date = isoString ? new Date(isoString) : new Date()
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

function istShortLabel(yyyyMmDd) {
  const [y, m, d] = yyyyMmDd.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0))
  return new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    day: 'numeric',
  }).format(dt)
}

app.get('/api/products/:id/pack-art.svg', (req, res) => {
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(req.params.id))
  const svg = renderStudioPackSvg(row || { id: Number(req.params.id) || 1 })
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8')
  res.setHeader('Cache-Control', 'no-cache')
  res.send(svg)
})

app.get('/api/health', (_req, res) => {
  const countRow = db.prepare('SELECT COUNT(*) AS count FROM products').get()
  const rzp = getRazorpayConfig()
  const smtp = getEffectiveSmtpConfig()
  res.json({
    status: 'ok',
    service: 'nangai-freshmart-supermarket-api',
    productCount: Number(countRow?.count || 0),
    paymentActive: rzp.configured,
    smtpConfigured: smtp.configured,
    excelWatcher: getExcelSyncStatus().watcherActive,
  })
})

app.post('/api/chat', (req, res) => {
  let userId = null
  const authHeader = req.headers.authorization || ''
  if (authHeader.startsWith('Bearer ')) {
    try {
      const decoded = jwt.verify(
        authHeader.slice(7).trim(),
        process.env.JWT_SECRET || 'vimscare-fallback-dev-secret-change-me',
      )
      if (decoded?.role === 'customer' && decoded?.sub) {
        userId = Number(decoded.sub)
      }
    } catch {
      userId = null
    }
  }
  const response = handlePharmacyChatQuery({
    message: req.body?.message || '',
    userId,
    lang: String(req.body?.lang || ''),
  })
  const cleanMsg = String(req.body?.message || '').trim().slice(0, 80)
  if (cleanMsg) {
    recordActivityEvent({
      actorType: userId ? 'CUSTOMER' : 'GUEST',
      userId,
      actorName: userId ? 'Signed-in Customer' : 'Store Visitor',
      eventType: 'CHAT',
      summary: `Asked Supermarket Assistant: "${cleanMsg}"`,
    })
    bumpCatalogVersion('activity', 'Live chat query')
  }
  res.json(response)
})

app.post('/api/activity/track', (req, res) => {
  const eventType = String(req.body?.eventType || 'VIEW').trim().toUpperCase().slice(0, 32)
  const summary = String(req.body?.summary || '').trim().slice(0, 180)
  const actorName = String(req.body?.actorName || 'Store Visitor').trim().slice(0, 80)
  const actorEmail = String(req.body?.actorEmail || '').trim().slice(0, 120)
  const actorPhone = String(req.body?.actorPhone || '').replace(/\D/g, '').slice(-10)
  const sessionId = String(req.body?.sessionId || '').trim().slice(0, 80)
  const userId = req.body?.userId ? Number(req.body.userId) : null

  if (sessionId) {
    upsertVisitorSession({
      sessionId,
      userId,
      customerName: actorName,
      customerEmail: actorEmail,
      customerPhone: actorPhone,
      deltaSeconds: Number(req.body?.deltaSeconds || 0),
      isLogin: eventType === 'LOGIN' || eventType === 'SIGNUP',
      isExit: eventType === 'APP_EXIT' || eventType === 'LOGOUT',
      searchQuery: eventType === 'SEARCH' ? String(req.body?.value || '').trim().slice(0, 60) : '',
      clickLabel: eventType === 'CLICK' ? String(req.body?.value || '').trim().slice(0, 60) : '',
      cartAddLabel: eventType === 'CART_ADD' ? String(req.body?.value || '').trim().slice(0, 80) : '',
    })
  }

  if (summary && eventType !== 'HEARTBEAT') {
    recordActivityEvent({
      actorType: userId ? 'CUSTOMER' : 'GUEST',
      userId,
      actorName,
      actorEmail,
      eventType,
      summary,
    })
    bumpCatalogVersion('activity', summary)
  }
  res.json({ ok: true })
})

app.post('/api/cart/sync', (req, res) => {
  const sessionId = String(req.body?.sessionId || '').trim().slice(0, 80)
  if (!sessionId) {
    return res.status(400).json({ error: 'Missing cart session ID.' })
  }

  const userId = req.body?.userId ? Number(req.body.userId) : null
  const customerName = String(req.body?.customerName || 'Guest Shopper').trim().slice(0, 80)
  const customerEmail = String(req.body?.customerEmail || '').trim().slice(0, 120)
  const rawItems = Array.isArray(req.body?.items) ? req.body.items : []

  const cleanItems = rawItems
    .map((item) => ({
      id: Number(item.id),
      name: String(item.name || '').slice(0, 120),
      quantity: Math.max(0, Math.floor(Number(item.quantity) || 0)),
      price: Math.max(0, Number(item.price) || 0),
    }))
    .filter((i) => i.id > 0 && i.quantity > 0)

  const itemsCount = cleanItems.reduce((sum, i) => sum + i.quantity, 0)
  const cartTotal =
    Math.round(cleanItems.reduce((sum, i) => sum + i.price * i.quantity, 0) * 100) / 100

  const prevSession = db
    .prepare('SELECT items_count FROM cart_sessions WHERE session_id = ?')
    .get(sessionId)
  const prevCount = prevSession ? Number(prevSession.items_count || 0) : 0

  if (itemsCount === 0) {
    db.prepare('DELETE FROM cart_sessions WHERE session_id = ?').run(sessionId)
    if (prevCount > 0) {
      recordActivityEvent({
        actorType: userId ? 'CUSTOMER' : 'GUEST',
        userId,
        actorName: customerName || 'Guest Shopper',
        actorEmail: customerEmail,
        eventType: 'CART_CLEAR',
        summary: `${customerName || 'Guest Shopper'} cleared their medicine bucket`,
      })
      bumpCatalogVersion('activity', 'Bucket cleared')
    }
    return res.json({ synced: true, active: false })
  }

  db.prepare(`
    INSERT INTO cart_sessions (
      session_id, user_id, customer_name, customer_email,
      items_count, cart_total, items_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(session_id) DO UPDATE SET
      user_id = excluded.user_id,
      customer_name = excluded.customer_name,
      customer_email = excluded.customer_email,
      items_count = excluded.items_count,
      cart_total = excluded.cart_total,
      items_json = excluded.items_json,
      updated_at = excluded.updated_at
  `).run(
    sessionId,
    userId,
    customerName || 'Guest Shopper',
    customerEmail,
    itemsCount,
    cartTotal,
    JSON.stringify(cleanItems),
    new Date().toISOString(),
  )

  if (itemsCount !== prevCount) {
    const namesPreview = cleanItems
      .slice(0, 2)
      .map((i) => `${i.name} x${i.quantity}`)
      .join(', ')
    recordActivityEvent({
      actorType: userId ? 'CUSTOMER' : 'GUEST',
      userId,
      actorName: customerName || 'Guest Shopper',
      actorEmail: customerEmail,
      eventType: 'CART_UPDATE',
      summary: `${customerName || 'Guest Shopper'} updated bucket (${itemsCount} packs, Rs. ${cartTotal}: ${namesPreview})`,
    })
    bumpCatalogVersion('activity', 'Bucket updated')
  }

  res.json({ synced: true, active: true, itemsCount })
})

app.get('/api/products', (req, res) => {
  const search = String(req.query.search || '').trim().toLowerCase()
  const category = String(req.query.category || '').trim()
  const rx = String(req.query.rx || '').trim()
  const inStockOnly = req.query.inStock === 'true'
  const sort = String(req.query.sort || 'featured').trim()

  const clauses = []
  const params = []

  if (search) {
    clauses.push(
      '(LOWER(name) LIKE ? OR LOWER(generic_name) LIKE ? OR LOWER(category) LIKE ? OR LOWER(manufacturer) LIKE ? OR LOWER(sku) LIKE ?)',
    )
    const pattern = `%${search}%`
    params.push(pattern, pattern, pattern, pattern, pattern)
  }

  if (category && category !== 'All') {
    clauses.push('category = ?')
    params.push(category)
  }

  if (rx === 'otc') {
    clauses.push('prescription_required = 0')
  } else if (rx === 'rx') {
    clauses.push('prescription_required = 1')
  }

  if (inStockOnly) {
    clauses.push('stock > 0')
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''
  let orderBySql = 'ORDER BY featured DESC, id DESC'
  if (sort === 'price_asc') orderBySql = 'ORDER BY price ASC, name ASC'
  else if (sort === 'price_desc') orderBySql = 'ORDER BY price DESC, name ASC'
  else if (sort === 'name_asc') orderBySql = 'ORDER BY name ASC'

  const rows = db.prepare(`SELECT * FROM products ${whereSql} ${orderBySql}`).all(...params)
  const catRows = db
    .prepare(
      'SELECT category, COUNT(*) AS count FROM products GROUP BY category ORDER BY category ASC',
    )
    .all()
  const totalRow = db.prepare('SELECT COUNT(*) AS count FROM products').get()

  const siteConfig = getSiteConfig()
  res.json({
    products: rows.map(mapProductRow),
    categories: catRows.map((c) => ({ name: c.category, count: Number(c.count) })),
    totalCatalogCount: Number(totalRow?.count || 0),
    heroBannerUrl: siteConfig.heroBannerUrl,
    drugLicenseNo: siteConfig.drugLicenseNo,
    siteConfig,
  })
})

app.post('/api/prescriptions/upload', memoryUpload.single('prescription'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Select a prescription photo (JPG/PNG) or PDF.' })
    }
    const saved = saveValidatedPrescriptionBuffer(req.file.buffer, req.file.originalname)
    res.status(201).json(saved)
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Unable to upload prescription.' })
  }
})

app.post('/api/ai/scan-prescription', memoryUpload.single('prescription'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Select or capture a doctor prescription image first.' })
    }
    const saved = saveValidatedPrescriptionBuffer(req.file.buffer, req.file.originalname)
    const absFilePath = path.join(UPLOADS_DIR, path.basename(saved.fileUrl))
    const allProducts = db
      .prepare('SELECT * FROM products ORDER BY featured DESC, id ASC')
      .all()
      .map(mapProductRow)
    const scanOut = await scanPrescriptionAndMatchCatalog({
      absFilePath,
      buffer: req.file.buffer,
      mimeType: saved.fileMime,
      originalName: req.file.originalname || '',
      manualHint: String(req.body?.manualHint || ''),
      products: allProducts,
    })
    recordActivityEvent({
      actorType: 'CUSTOMER',
      actorName: 'Customer',
      actorEmail: '',
      eventType: 'AI_RX_SCANNED',
      summary: `AI Prescription Scanner (${scanOut.engine}) matched ${scanOut.matchedItems.length} medicine(s)`,
    })
    res.json({
      fileUrl: saved.fileUrl,
      fileMime: saved.fileMime,
      ...scanOut,
    })
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Unable to scan prescription.' })
  }
})

app.post('/api/prescriptions/quick-order', memoryUpload.single('prescription'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Attach your doctor prescription photo or PDF.' })
    }
    const customerName = String(req.body?.customerName || '').trim()
    const customerPhone = String(req.body?.customerPhone || '').replace(/\D/g, '')
    const customerEmail = String(req.body?.customerEmail || '').trim().toLowerCase()
    const deliveryMode =
      String(req.body?.deliveryMode || 'HOME_DELIVERY').toUpperCase() === 'STORE_PICKUP'
        ? 'STORE_PICKUP'
        : 'HOME_DELIVERY'
    const shippingPincode = String(req.body?.shippingPincode || '602024').replace(/\D/g, '').slice(0, 6)
    const shippingAddress = String(
      req.body?.shippingAddress ||
        (deliveryMode === 'STORE_PICKUP'
          ? 'Store Pickup - National Supermarket'
          : ''),
    ).trim()
    const patientNotes = String(req.body?.patientNotes || '').trim().slice(0, 400)

    if (!customerName || customerName.length < 2) {
      return res.status(400).json({ error: 'Enter patient or customer name.' })
    }
    if (customerPhone.length < 10) {
      return res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' })
    }

    let userId = null
    const authHeader = String(req.headers.authorization || '')
    if (authHeader.startsWith('Bearer ')) {
      try {
        const decoded = jwt.verify(
          authHeader.slice(7).trim(),
          process.env.JWT_SECRET || 'vimscare-fallback-dev-secret-change-me',
        )
        if (decoded?.sub) userId = Number(decoded.sub)
      } catch {
        userId = null
      }
    }

    const saved = saveValidatedPrescriptionBuffer(req.file.buffer, req.file.originalname)
    const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
    const rxNumber = `RX-${dateStamp}-${crypto.randomInt(1000, 9999)}`
    const now = new Date().toISOString()

    const ins = db
      .prepare(`
        INSERT INTO prescriptions (
          rx_number, user_id, order_id, customer_name, customer_email, customer_phone,
          delivery_mode, shipping_pincode, shipping_address, patient_notes,
          file_url, file_mime, status, created_at
        ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_REVIEW', ?)
      `)
      .run(
        rxNumber,
        userId,
        customerName,
        customerEmail,
        customerPhone,
        deliveryMode,
        shippingPincode,
        shippingAddress,
        patientNotes,
        saved.fileUrl,
        saved.fileMime,
        now,
      )

    recordActivityEvent({
      actorType: userId ? 'CUSTOMER' : 'GUEST',
      userId,
      actorName: customerName,
      actorEmail: customerEmail,
      eventType: 'RX_UPLOADED',
      summary: `${customerName} (${customerPhone}) uploaded prescription ${rxNumber} (${deliveryMode === 'STORE_PICKUP' ? 'Store Pickup' : `Pin ${shippingPincode || 'Local'}`})`,
    })
    bumpCatalogVersion('rx', `New prescription ${rxNumber} uploaded`)

    const createdRow = db
      .prepare('SELECT * FROM prescriptions WHERE id = ?')
      .get(Number(ins.lastInsertRowid))
    res.status(201).json({ prescription: mapPrescriptionRow(createdRow) })
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Unable to submit prescription.' })
  }
})

app.get('/api/prescriptions/my', requireCustomerAuth, (req, res) => {
  const rows = db
    .prepare(
      'SELECT * FROM prescriptions WHERE user_id = ? OR LOWER(customer_email) = LOWER(?) ORDER BY id DESC LIMIT 30',
    )
    .all(req.customer.id, req.customer.email)
  res.json({ prescriptions: rows.map((r) => mapPrescriptionRow(r)) })
})

app.get('/api/products/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(req.params.id))
  if (!row) return res.status(404).json({ error: 'Medicine not found.' })
  res.json({ product: mapProductRow(row) })
})

app.get('/api/catalog/version', (_req, res) => {
  res.json(getCatalogVersionState())
})

app.get('/api/catalog/events', (req, res) => {
  subscribeCatalogEvents(req, res)
})

function mapCustomerRow(row) {
  return {
    id: Number(row.id),
    name: row.name,
    email: row.email,
    phone: row.phone || '',
    addressLine: row.address_line || '',
    city: row.city || '',
    state: row.state || 'Tamil Nadu',
    pincode: row.pincode || '',
    loginCount: Number(row.login_count || 1),
    lastLoginAt: row.last_login_at || row.created_at,
    createdAt: row.created_at,
  }
}

app.post('/api/auth/register', (req, res) => {
  const name = String(req.body?.name || '').trim()
  const email = String(req.body?.email || '').trim().toLowerCase()
  const phone = String(req.body?.phone || '').trim()
  const password = String(req.body?.password || '')

  if (!name || name.length < 2) {
    return res.status(400).json({ error: 'Enter your full name (at least 2 characters).' })
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Enter a valid email address.' })
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' })
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email)
  if (existing) {
    return res.status(409).json({ error: 'Email already registered. Please sign in.' })
  }

  const passwordHash = bcrypt.hashSync(password, 10)
  const now = new Date().toISOString()
  const result = db
    .prepare(
      'INSERT INTO users (name, email, phone, password_hash, login_count, last_login_at, created_at) VALUES (?, ?, ?, ?, 1, ?, ?)',
    )
    .run(name, email, phone, passwordHash, now, now)

  const newUserId = Number(result.lastInsertRowid)
  db.prepare(`
    INSERT INTO login_events (user_id, customer_name, customer_email, customer_phone, event_type, created_at)
    VALUES (?, ?, ?, ?, 'SIGNUP', ?)
  `).run(newUserId, name, email, phone, now)

  recordActivityEvent({
    actorType: 'CUSTOMER',
    userId: newUserId,
    actorName: name,
    actorEmail: email,
    eventType: 'SIGNUP',
    summary: `${name} (${email}) signed up for a new account`,
  })
  bumpCatalogVersion('activity', `${name} signed up`)

  const createdUser = db.prepare('SELECT * FROM users WHERE id = ?').get(newUserId)
  const user = mapCustomerRow(createdUser)
  const token = signUserToken(user)

  res.status(201).json({ token, user })
})

app.post('/api/auth/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase()
  const password = String(req.body?.password || '')

  if (!email || !password) {
    return res.status(400).json({ error: 'Enter both your email and password.' })
  }

  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email)
  if (!row || !bcrypt.compareSync(password, row.password_hash)) {
    return res.status(401).json({ error: 'Incorrect email or password.' })
  }

  const now = new Date().toISOString()
  db.prepare(`
    UPDATE users
    SET login_count = COALESCE(login_count, 0) + 1, last_login_at = ?
    WHERE id = ?
  `).run(now, row.id)

  db.prepare(`
    INSERT INTO login_events (user_id, customer_name, customer_email, customer_phone, event_type, created_at)
    VALUES (?, ?, ?, ?, 'LOGIN', ?)
  `).run(row.id, row.name, row.email, row.phone || '', now)

  recordActivityEvent({
    actorType: 'CUSTOMER',
    userId: Number(row.id),
    actorName: row.name,
    actorEmail: row.email,
    eventType: 'LOGIN',
    summary: `${row.name} (${row.email}) logged in`,
  })
  bumpCatalogVersion('activity', `${row.name} logged in`)

  const updatedRow = db.prepare('SELECT * FROM users WHERE id = ?').get(row.id)
  const user = mapCustomerRow(updatedRow)
  const token = signUserToken(user)
  res.json({ token, user })
})

app.post('/api/auth/send-otp', async (req, res) => {
  const phone = String(req.body?.phone || '').replace(/\D/g, '').slice(-10)
  if (phone.length !== 10) {
    return res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' })
  }

  const otpCode = String(crypto.randomInt(100000, 999999))
  const now = new Date().toISOString()
  const expiresAt = Date.now() + 5 * 60 * 1000

  db.prepare(`
    INSERT OR REPLACE INTO otp_codes (phone, otp_code, customer_name, expires_at, created_at)
    VALUES (?, ?, '', ?, ?)
  `).run(phone, otpCode, expiresAt, now)

  const existingUser = db
    .prepare(
      `SELECT id, name, email, phone FROM users WHERE REPLACE(REPLACE(phone, ' ', ''), '+91', '') LIKE '%' || ? OR email = ? LIMIT 1`,
    )
    .get(phone, `${phone}@otp.nangai.local`)

  const smsWebhook = String(process.env.SMS_WEBHOOK_URL || '').trim()
  if (smsWebhook) {
    try {
      await fetch(smsWebhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone,
          otp: otpCode,
          message: `Your National Supermarket 1-Click Login OTP is ${otpCode}. Valid for 5 minutes.`,
        }),
      })
    } catch {
      // Non-blocking SMS dispatch
    }
  }

  res.json({
    sent: true,
    phone,
    isExistingUser: Boolean(existingUser),
    existingName: existingUser?.name || '',
    expiresInSeconds: 300,
    sandboxOtp: smsWebhook ? undefined : otpCode,
  })
})

app.post('/api/auth/verify-otp', (req, res) => {
  const phone = String(req.body?.phone || '').replace(/\D/g, '').slice(-10)
  const otp = String(req.body?.otp || '').replace(/\D/g, '').slice(0, 6)
  const inputName = String(req.body?.name || '').trim()

  if (phone.length !== 10 || otp.length !== 6) {
    return res.status(400).json({ error: 'Enter both 10-digit mobile number and 6-digit OTP.' })
  }

  const otpRow = db
    .prepare(`SELECT * FROM otp_codes WHERE phone = ? AND otp_code = ? LIMIT 1`)
    .get(phone, otp)

  if (!otpRow) {
    return res.status(401).json({ error: 'Invalid OTP code. Check the 6-digit code and try again.' })
  }
  const expMs =
    typeof otpRow.expires_at === 'number' ? otpRow.expires_at : Date.parse(String(otpRow.expires_at))
  if (expMs < Date.now()) {
    return res.status(401).json({ error: 'OTP has expired. Click Get OTP again.' })
  }

  db.prepare('DELETE FROM otp_codes WHERE phone = ?').run(phone)

  const now = new Date().toISOString()
  let userRow = db
    .prepare(
      `SELECT * FROM users WHERE REPLACE(REPLACE(phone, ' ', ''), '+91', '') LIKE '%' || ? OR email = ? LIMIT 1`,
    )
    .get(phone, `${phone}@otp.nangai.local`)

  if (userRow) {
    const nextName =
      inputName && (!userRow.name || userRow.name.startsWith('Customer '))
        ? inputName
        : userRow.name
    db.prepare(`
      UPDATE users
      SET name = ?, phone = ?, login_count = COALESCE(login_count, 0) + 1, last_login_at = ?
      WHERE id = ?
    `).run(nextName, phone, now, userRow.id)

    db.prepare(`
      INSERT INTO login_events (user_id, customer_name, customer_email, customer_phone, event_type, created_at)
      VALUES (?, ?, ?, ?, 'LOGIN', ?)
    `).run(userRow.id, nextName, userRow.email, phone, now)

    recordActivityEvent({
      actorType: 'CUSTOMER',
      userId: Number(userRow.id),
      actorName: nextName,
      actorEmail: userRow.email,
      eventType: 'LOGIN',
      summary: `${nextName} (${phone}) signed in via 1-Click Mobile OTP`,
    })
    bumpCatalogVersion('activity', `${nextName} signed in via OTP`)
    userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userRow.id)
  } else {
    const customerName = inputName || `Customer ${phone.slice(-4)}`
    const syntheticEmail = `${phone}@otp.nangai.local`
    const randomHash = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 10)
    const ins = db
      .prepare(
        'INSERT INTO users (name, email, phone, password_hash, login_count, last_login_at, created_at) VALUES (?, ?, ?, ?, 1, ?, ?)',
      )
      .run(customerName, syntheticEmail, phone, randomHash, now, now)
    const newId = Number(ins.lastInsertRowid)

    db.prepare(`
      INSERT INTO login_events (user_id, customer_name, customer_email, customer_phone, event_type, created_at)
      VALUES (?, ?, ?, ?, 'SIGNUP', ?)
    `).run(newId, customerName, syntheticEmail, phone, now)

    recordActivityEvent({
      actorType: 'CUSTOMER',
      userId: newId,
      actorName: customerName,
      actorEmail: syntheticEmail,
      eventType: 'SIGNUP',
      summary: `${customerName} (${phone}) joined via 1-Click Mobile OTP`,
    })
    bumpCatalogVersion('activity', `${customerName} joined via OTP`)
    userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(newId)
  }

  const user = mapCustomerRow(userRow)
  const token = signUserToken(user)
  res.json({ token, user })
})

app.post('/api/auth/logout', (req, res) => {
  let userRow = null
  const authHeader = String(req.headers.authorization || '')
  if (authHeader.startsWith('Bearer ')) {
    try {
      const secret = process.env.JWT_SECRET || 'vimscare-fallback-dev-secret-change-me'
      const decoded = jwt.verify(authHeader.slice(7), secret)
      const tokenUserId = decoded?.sub || decoded?.id
      if (tokenUserId) {
        userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(tokenUserId))
      }
    } catch {
      // Fallback to body fields below
    }
  }

  if (!userRow && req.body?.userId) {
    userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.body.userId))
  }
  if (!userRow && req.body?.email) {
    userRow = db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(String(req.body.email).trim().toLowerCase())
  }

  const now = new Date().toISOString()
  if (userRow) {
    db.prepare(`
      INSERT INTO login_events (user_id, customer_name, customer_email, customer_phone, event_type, created_at)
      VALUES (?, ?, ?, ?, 'LOGOUT', ?)
    `).run(userRow.id, userRow.name, userRow.email, userRow.phone || '', now)

    recordActivityEvent({
      actorType: 'CUSTOMER',
      userId: Number(userRow.id),
      actorName: userRow.name,
      actorEmail: userRow.email,
      eventType: 'LOGOUT',
      summary: `${userRow.name} (${userRow.email}) logged out`,
    })
    bumpCatalogVersion('activity', `${userRow.name} logged out`)
  } else {
    const fallbackName = String(req.body?.name || 'Customer').trim()
    const fallbackEmail = String(req.body?.email || '').trim()
    recordActivityEvent({
      actorType: 'CUSTOMER',
      actorName: fallbackName,
      actorEmail: fallbackEmail,
      eventType: 'LOGOUT',
      summary: `${fallbackName}${fallbackEmail ? ` (${fallbackEmail})` : ''} logged out`,
    })
    bumpCatalogVersion('activity', `${fallbackName} logged out`)
  }

  res.json({ loggedOut: true })
})

app.get('/api/auth/me', requireCustomerAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(req.customer.id)
  if (!row) return res.status(404).json({ error: 'Account not found.' })
  res.json({ user: mapCustomerRow(row) })
})

app.put('/api/auth/profile', requireCustomerAuth, (req, res) => {
  const name = String(req.body?.name || '').trim()
  const phone = String(req.body?.phone || '').trim()
  const addressLine = String(req.body?.addressLine || '').trim()
  const city = String(req.body?.city || '').trim()
  const state = String(req.body?.state || 'Tamil Nadu').trim()
  const pincode = String(req.body?.pincode || '').trim()

  if (!name) return res.status(400).json({ error: 'Name cannot be empty.' })

  db.prepare(`
    UPDATE users
    SET name = ?, phone = ?, address_line = ?, city = ?, state = ?, pincode = ?
    WHERE id = ?
  `).run(name, phone, addressLine, city, state, pincode, req.customer.id)

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.customer.id)
  res.json({ user: mapCustomerRow(updated) })
})

function mapOrderWithItems(orderRow) {
  const itemRows = db
    .prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC')
    .all(Number(orderRow.id))

  return {
    id: Number(orderRow.id),
    orderNumber: orderRow.order_number,
    userId: Number(orderRow.user_id),
    customerName: orderRow.customer_name,
    customerEmail: orderRow.customer_email,
    customerPhone: orderRow.customer_phone,
    shippingAddress: orderRow.shipping_address,
    shippingCity: orderRow.shipping_city,
    shippingState: orderRow.shipping_state,
    shippingPincode: orderRow.shipping_pincode,
    deliveryMode: orderRow.delivery_mode || 'HOME_DELIVERY',
    orderChannel: orderRow.order_channel || 'ONLINE',
    prescriptionNote: orderRow.prescription_note,
    prescriptionUrl: orderRow.prescription_url || '',
    prescriptionStatus: orderRow.prescription_status || 'NOT_REQUIRED',
    doctorName: orderRow.doctor_name || '',
    subtotal: Number(orderRow.subtotal),
    deliveryFee: Number(orderRow.delivery_fee),
    totalAmount: Number(orderRow.total_amount),
    paymentMethod: orderRow.payment_method,
    paymentStatus: orderRow.payment_status,
    orderStatus: orderRow.order_status,
    paymentRef:
      orderRow.razorpay_payment_id ||
      orderRow.payment_link_id ||
      orderRow.razorpay_order_id ||
      '',
    failureReason: orderRow.failure_reason || '',
    emailSent: Boolean(orderRow.email_sent),
    emailError: orderRow.email_error || '',
    whatsappBillSent: Boolean(orderRow.whatsapp_bill_sent),
    whatsappSentAt: orderRow.whatsapp_sent_at || '',
    whatsappStatusNote: orderRow.whatsapp_status_note || '',
    createdAt: orderRow.created_at,
    items: itemRows.map((item) => ({
      id: Number(item.id),
      productId: Number(item.product_id),
      productName: item.product_name,
      packSize: item.pack_size,
      unitPrice: Number(item.unit_price),
      quantity: Number(item.quantity),
      lineTotal: Number(item.line_total),
      batchNumber: item.batch_number || '',
      expiryDate: item.expiry_date || '',
      gstPercent: item.gst_percent !== undefined ? Number(item.gst_percent) : 12,
      drugSchedule: item.drug_schedule || 'OTC',
    })),
  }
}

async function finalizePaidOrder({
  orderId,
  paymentId,
  signature = '',
  cartSessionId = '',
  userId,
}) {
  const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId)
  if (!existing) throw new Error('Order not found.')
  if (existing.payment_status === 'PAID') {
    return {
      order: mapOrderWithItems(existing),
      emailSent: Boolean(existing.email_sent),
      emailError: existing.email_error || null,
    }
  }

  const orderItems = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId)

  db.exec('BEGIN IMMEDIATE')
  try {
    const deductStmt = db.prepare(`
      UPDATE products
      SET stock = MAX(0, stock - ?), updated_at = ?
      WHERE id = ?
    `)
    const now = new Date().toISOString()
    for (const item of orderItems) {
      deductStmt.run(Number(item.quantity), now, Number(item.product_id))
    }

    db.prepare(`
      UPDATE orders
      SET payment_status = 'PAID',
          order_status = 'CONFIRMED',
          razorpay_payment_id = ?,
          razorpay_signature = ?,
          failure_reason = ''
      WHERE id = ?
    `).run(paymentId, signature, orderId)

    if (cartSessionId) {
      db.prepare('DELETE FROM cart_sessions WHERE session_id = ?').run(cartSessionId)
    }
    if (userId) {
      db.prepare('DELETE FROM cart_sessions WHERE user_id = ?').run(userId)
    }
    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }

  exportDatabaseToExcelFile(ROOT_DIR)
  bumpCatalogVersion('order', `Order ${existing.order_number} confirmed`)

  const paidOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId)
  const emailResult = await sendOrderConfirmationEmail(paidOrder, orderItems)

  db.prepare(`UPDATE orders SET email_sent = ?, email_error = ? WHERE id = ?`).run(
    emailResult.sent ? 1 : 0,
    emailResult.error || '',
    orderId,
  )

  const finalOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId)
  return {
    order: mapOrderWithItems(finalOrder),
    emailSent: emailResult.sent,
    emailError: emailResult.error || null,
  }
}

app.post('/api/checkout/create-order', requireCustomerAuth, async (req, res) => {
  try {
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.customer.id)
    if (!userRow) {
      return res.status(401).json({ error: 'Account not found. Please sign in again.' })
    }

    const rawItems = Array.isArray(req.body?.items) ? req.body.items : []
    if (rawItems.length === 0) {
      return res.status(400).json({ error: 'Your cart is empty.' })
    }

    const shipping = req.body?.shipping || {}
    const deliveryMode =
      String(req.body?.deliveryMode || shipping.deliveryMode || 'HOME_DELIVERY').toUpperCase() ===
      'STORE_PICKUP'
        ? 'STORE_PICKUP'
        : 'HOME_DELIVERY'
    const customerName = String(shipping.name || userRow.name || '').trim()
    const customerPhone = String(shipping.phone || userRow.phone || '').replace(/\D/g, '')
    const shippingAddress =
      deliveryMode === 'STORE_PICKUP' && !String(shipping.addressLine || '').trim()
        ? 'Store Pickup - National Supermarket'
        : String(shipping.addressLine || '').trim()
    const shippingCity =
      deliveryMode === 'STORE_PICKUP' && !String(shipping.city || '').trim()
        ? 'Local Store'
        : String(shipping.city || '').trim()
    const shippingState = String(shipping.state || 'Tamil Nadu').trim()
    const shippingPincode =
      deliveryMode === 'STORE_PICKUP' && !String(shipping.pincode || '').replace(/\D/g, '')
        ? '602024'
        : String(shipping.pincode || '').replace(/\D/g, '')
    const prescriptionNote = String(shipping.prescriptionNote || '').trim()
    const doctorName = String(shipping.doctorName || '').trim()
    const prescriptionUrl = String(
      req.body?.prescriptionUrl || shipping.prescriptionUrl || '',
    ).trim()
    const rxVerificationMode = String(
      req.body?.rxVerificationMode || (prescriptionUrl ? 'UPLOAD' : ''),
    )
      .trim()
      .toUpperCase()

    if (!customerName) return res.status(400).json({ error: 'Recipient name is required.' })
    if (customerPhone.length < 10) {
      return res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' })
    }
    if (!shippingAddress || shippingAddress.length < 4) {
      return res.status(400).json({ error: 'Enter your complete delivery address.' })
    }
    if (!shippingCity) return res.status(400).json({ error: 'Enter your city.' })
    if (shippingPincode.length !== 6) {
      return res.status(400).json({ error: 'Enter a valid 6-digit PIN code.' })
    }

    const validatedItems = []
    let subtotal = 0
    let requiresPrescription = false
    const todayIst = istDateKey()

    for (const entry of rawItems) {
      const productId = Number(entry.productId)
      const quantity = Math.floor(Number(entry.quantity))
      if (!productId || quantity < 1) {
        return res.status(400).json({ error: 'Invalid item quantity.' })
      }

      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId)
      if (!product) {
        return res.status(404).json({ error: 'Selected medicine is no longer available.' })
      }
      const expStr = String(product.expiry_date || '').trim()
      if (/^\d{4}-\d{2}-\d{2}$/.test(expStr) && expStr < todayIst) {
        return res.status(400).json({
          error: `"${product.name}" batch ${product.batch_number || ''} is expired and blocked from sale.`,
        })
      }
      if (Number(product.stock) < quantity) {
        return res.status(400).json({
          error: `Only ${product.stock} pack(s) of "${product.name}" available.`,
        })
      }

      const sched = String(
        product.drug_schedule || (product.prescription_required ? 'H' : 'OTC'),
      ).toUpperCase()
      if (Boolean(product.prescription_required) || sched === 'H' || sched === 'H1') {
        requiresPrescription = true
      }

      const unitPrice = Number(product.price)
      const lineTotal = Math.round(unitPrice * quantity * 100) / 100
      subtotal = Math.round((subtotal + lineTotal) * 100) / 100

      validatedItems.push({
        productId: Number(product.id),
        productName: product.name,
        packSize: product.pack_size,
        unitPrice,
        quantity,
        lineTotal,
        batchNumber: String(product.batch_number || ''),
        expiryDate: expStr,
        gstPercent: product.gst_percent !== undefined ? Number(product.gst_percent) : 12,
        drugSchedule: sched,
      })
    }

    if (requiresPrescription && !prescriptionUrl && rxVerificationMode !== 'CALLBACK') {
      return res.status(400).json({
        error:
          'Prescription required: Upload your doctor prescription (JPG/PNG/PDF) or select Pharmacist Call/WhatsApp Verification.',
      })
    }

    const prescriptionStatus = requiresPrescription
      ? prescriptionUrl
        ? 'PENDING_REVIEW'
        : 'CALLBACK_REQUESTED'
      : 'NOT_REQUIRED'

    const deliveryFee = 0
    const totalAmount = subtotal

    db.prepare(`
      UPDATE users
      SET name = ?, phone = ?, address_line = ?, city = ?, state = ?, pincode = ?
      WHERE id = ?
    `).run(
      customerName,
      customerPhone,
      shippingAddress,
      shippingCity,
      shippingState,
      shippingPincode,
      userRow.id,
    )

    const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
    const randSuffix = crypto.randomInt(1000, 9999)
    const orderNumber = `VCP-${dateStamp}-${randSuffix}`

    const clientOrigin = String(
      req.body?.origin || req.headers.origin || 'http://127.0.0.1:5175',
    ).replace(/\/$/, '')
    const isLocalOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(clientOrigin)
    const rzpCfg = getRazorpayConfig()

    let gatewayOrderId = ''
    let paymentLinkId = ''
    let hostedPaymentUrl = ''
    let amountPaise = Math.round(totalAmount * 100)
    let currency = 'INR'

    if (isLocalOrigin && rzpCfg.mode === 'LIVE') {
      const plink = await createHostedPaymentLink({
        amountInRupees: totalAmount,
        referenceId: orderNumber,
        description: `National Supermarket Order ${orderNumber}`,
        customer: {
          name: customerName,
          email: userRow.email,
          phone: customerPhone,
        },
        callbackUrl: `${clientOrigin}/checkout`,
      })
      paymentLinkId = plink.paymentLinkId
      hostedPaymentUrl = plink.shortUrl
      amountPaise = plink.amountPaise
      currency = plink.currency
    } else {
      const gwOrder = await createRazorpayOrder({
        amountInRupees: totalAmount,
        receipt: orderNumber,
        notes: {
          order_number: orderNumber,
          customer_email: userRow.email,
        },
      })
      gatewayOrderId = gwOrder.razorpayOrderId
      amountPaise = gwOrder.amountPaise
      currency = gwOrder.currency
    }

    const now = new Date().toISOString()
    db.exec('BEGIN IMMEDIATE')
    let orderId
    try {
      const insertOrder = db.prepare(`
        INSERT INTO orders (
          order_number, user_id, customer_name, customer_email, customer_phone,
          shipping_address, shipping_city, shipping_state, shipping_pincode,
          delivery_mode, prescription_note, prescription_url, prescription_status, doctor_name,
          subtotal, delivery_fee, total_amount,
          payment_method, payment_status, order_status,
          razorpay_order_id, payment_link_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ONLINE', 'PENDING', 'PENDING_PAYMENT', ?, ?, ?)
      `)
      const resOrder = insertOrder.run(
        orderNumber,
        userRow.id,
        customerName,
        userRow.email,
        customerPhone,
        shippingAddress,
        shippingCity,
        shippingState,
        shippingPincode,
        deliveryMode,
        prescriptionNote,
        prescriptionUrl,
        prescriptionStatus,
        doctorName,
        subtotal,
        deliveryFee,
        totalAmount,
        gatewayOrderId,
        paymentLinkId,
        now,
      )
      orderId = Number(resOrder.lastInsertRowid)

      const insertItem = db.prepare(`
        INSERT INTO order_items (
          order_id, product_id, product_name, pack_size, unit_price, quantity, line_total,
          batch_number, expiry_date, gst_percent, drug_schedule
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      for (const item of validatedItems) {
        insertItem.run(
          orderId,
          item.productId,
          item.productName,
          item.packSize,
          item.unitPrice,
          item.quantity,
          item.lineTotal,
          item.batchNumber,
          item.expiryDate,
          item.gstPercent,
          item.drugSchedule,
        )
      }

      if (requiresPrescription) {
        const rxNumber = `RX-${dateStamp}-${crypto.randomInt(1000, 9999)}`
        const inferredMime = prescriptionUrl.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'
        db.prepare(`
          INSERT INTO prescriptions (
            rx_number, user_id, order_id, customer_name, customer_email, customer_phone,
            delivery_mode, shipping_pincode, shipping_address, patient_notes,
            file_url, file_mime, status, doctor_name, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          rxNumber,
          userRow.id,
          orderId,
          customerName,
          userRow.email,
          customerPhone,
          deliveryMode,
          shippingPincode,
          shippingAddress,
          prescriptionNote || `Linked to Order ${orderNumber}`,
          prescriptionUrl,
          inferredMime,
          prescriptionStatus,
          doctorName,
          now,
        )
      }
      db.exec('COMMIT')
    } catch (txErr) {
      db.exec('ROLLBACK')
      throw txErr
    }

    recordActivityEvent({
      actorType: 'CUSTOMER',
      userId: Number(userRow.id),
      actorName: customerName,
      actorEmail: userRow.email,
      eventType: 'CHECKOUT_STARTED',
      summary: `${customerName} initiated checkout ${orderNumber} (Rs.${totalAmount.toFixed(2)})`,
    })
    bumpCatalogVersion('checkout', `Checkout started ${orderNumber}`)

    res.status(201).json({
      orderId,
      orderNumber,
      checkoutFlow: hostedPaymentUrl ? 'hosted_redirect' : 'modal',
      hostedPaymentUrl: hostedPaymentUrl || null,
      gatewayOrderId,
      amountPaise,
      currency,
      gatewayKey: rzpCfg.keyId,
      customer: {
        name: customerName,
        email: userRow.email,
        contact: customerPhone,
      },
    })
  } catch (err) {
    res.status(500).json({ error: err?.message || 'Unable to initiate payment.' })
  }
})

// Direct Order Placement (Supports both Signed-In & 2-Step Guest Express Checkout)
app.post('/api/checkout/place-order', async (req, res) => {
  try {
    const siteCfg = getSiteConfig()
    if (!siteCfg.acceptingOnlineOrders) {
      return res.status(403).json({
        error:
          siteCfg.orderPausedMessage ||
          'Online orders are temporarily paused. Please call the supermarket directly.',
      })
    }

    let userRow = null
    let issuedGuestSession = false
    const authHeader = String(req.headers.authorization || '')
    if (authHeader.startsWith('Bearer ')) {
      try {
        const decoded = jwt.verify(
          authHeader.slice(7).trim(),
          process.env.JWT_SECRET || 'vimscare-fallback-dev-secret-change-me',
        )
        const tokenUid = decoded?.sub || decoded?.id
        if (tokenUid) {
          userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(tokenUid))
        }
      } catch {
        userRow = null
      }
    }

    const rawItems = Array.isArray(req.body?.items) ? req.body.items : []
    if (rawItems.length === 0) {
      return res.status(400).json({ error: 'Your cart is empty.' })
    }

    const shipping = req.body?.shipping || {}
    const deliveryMode =
      String(req.body?.deliveryMode || shipping.deliveryMode || 'HOME_DELIVERY').toUpperCase() ===
      'STORE_PICKUP'
        ? 'STORE_PICKUP'
        : 'HOME_DELIVERY'
    const paymentMethod = String(req.body?.paymentMethod || 'PAY_ON_DELIVERY').trim().toUpperCase()
    const cartSessionId = String(req.body?.sessionId || '').trim()

    const customerName = String(shipping.name || userRow?.name || '').trim()
    const customerPhone = String(shipping.phone || userRow?.phone || '').replace(/\D/g, '').slice(-10)
    const shippingAddress =
      deliveryMode === 'STORE_PICKUP' && !String(shipping.addressLine || '').trim()
        ? 'Store Pickup - National Supermarket'
        : String(shipping.addressLine || '').trim()
    const shippingCity =
      deliveryMode === 'STORE_PICKUP' && !String(shipping.city || '').trim()
        ? 'Local Store'
        : String(shipping.city || '').trim()
    const shippingState = String(shipping.state || 'Tamil Nadu').trim()
    const shippingPincode =
      deliveryMode === 'STORE_PICKUP' && !String(shipping.pincode || '').replace(/\D/g, '')
        ? '602024'
        : String(shipping.pincode || '').replace(/\D/g, '')
    const prescriptionNote = String(shipping.prescriptionNote || '').trim()
    const doctorName = String(shipping.doctorName || '').trim()
    const prescriptionUrl = String(req.body?.prescriptionUrl || '').trim()

    if (!customerName) return res.status(400).json({ error: 'Recipient name is required.' })
    if (customerPhone.length < 10) {
      return res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' })
    }
    if (!shippingAddress || shippingAddress.length < 4) {
      return res.status(400).json({ error: 'Enter your complete delivery address.' })
    }
    if (!shippingCity) return res.status(400).json({ error: 'Enter your city.' })
    if (shippingPincode.length !== 6) {
      return res.status(400).json({ error: 'Enter a valid 6-digit PIN code.' })
    }

    if (!userRow) {
      userRow = db
        .prepare(
          `SELECT * FROM users WHERE REPLACE(REPLACE(phone, ' ', ''), '+91', '') LIKE '%' || ? OR email = ? LIMIT 1`,
        )
        .get(customerPhone, `${customerPhone}@express.nangai.local`)
      if (!userRow) {
        const guestEmail = `${customerPhone}@express.nangai.local`
        const guestHash = bcrypt.hashSync(`express-${customerPhone}-${Date.now()}`, 8)
        const nowGuest = new Date().toISOString()
        const insGuest = db
          .prepare(
            `INSERT INTO users (name, email, phone, password_hash, address_line, city, state, pincode, login_count, last_login_at, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
          )
          .run(
            customerName,
            guestEmail,
            customerPhone,
            guestHash,
            shippingAddress,
            shippingCity,
            shippingState,
            shippingPincode,
            nowGuest,
            nowGuest,
          )
        userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(insGuest.lastInsertRowid))
      }
      issuedGuestSession = true
    }

    const validatedItems = []
    let subtotal = 0
    let requiresPrescription = false
    const todayIst = istDateKey()

    for (const entry of rawItems) {
      const productId = Number(entry.productId)
      const quantity = Math.floor(Number(entry.quantity))
      if (!productId || quantity < 1) {
        return res.status(400).json({ error: 'Invalid item quantity.' })
      }
      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId)
      if (!product) {
        return res.status(404).json({ error: 'Selected medicine is no longer available.' })
      }
      const expStr = String(product.expiry_date || '').trim()
      if (/^\d{4}-\d{2}-\d{2}$/.test(expStr) && expStr < todayIst) {
        return res.status(400).json({
          error: `"${product.name}" batch is expired and blocked from sale.`,
        })
      }
      if (Number(product.stock) < quantity) {
        return res.status(400).json({
          error: `Only ${product.stock} pack(s) of "${product.name}" available.`,
        })
      }

      const sched = String(
        product.drug_schedule || (product.prescription_required ? 'H' : 'OTC'),
      ).toUpperCase()
      if (Boolean(product.prescription_required) || sched === 'H' || sched === 'H1') {
        requiresPrescription = true
      }

      const unitPrice = Number(product.price)
      const lineTotal = Math.round(unitPrice * quantity * 100) / 100
      subtotal = Math.round((subtotal + lineTotal) * 100) / 100

      validatedItems.push({
        productId: Number(product.id),
        productName: product.name,
        packSize: product.pack_size,
        unitPrice,
        quantity,
        lineTotal,
        batchNumber: String(product.batch_number || ''),
        expiryDate: expStr,
        gstPercent: product.gst_percent !== undefined ? Number(product.gst_percent) : 12,
        drugSchedule: sched,
      })
    }

    if (requiresPrescription && !prescriptionUrl) {
      return res.status(400).json({
        error:
          'Doctor prescription upload is mandatory to buy Prescription medicines.',
      })
    }

    const deliveryFee =
      deliveryMode === 'STORE_PICKUP'
        ? 0
        : siteCfg.freeDeliveryMinAmount > 0 && subtotal < siteCfg.freeDeliveryMinAmount
          ? Math.round(Number(siteCfg.deliveryFeeAmount || 0) * 100) / 100
          : 0
    const totalAmount = Math.round((subtotal + deliveryFee) * 100) / 100

    const prescriptionStatus = requiresPrescription
      ? prescriptionUrl
        ? 'PENDING_REVIEW'
        : 'CALLBACK_REQUESTED'
      : 'NOT_REQUIRED'

    const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
    const orderNumber = `NP-${dateStamp}-${crypto.randomInt(1000, 9999)}`
    const isOnlineUpi =
      paymentMethod === 'ONLINE_UPI' || paymentMethod === 'UPI' || paymentMethod === 'UPI_COUNTER'
    const normalizedPayMethod = isOnlineUpi ? 'ONLINE_UPI' : 'COD'
    const initialPaymentStatus = isOnlineUpi ? 'PAID' : 'COD_PENDING'
    const upiRefClean = String(req.body?.upiRef || '')
      .trim()
      .replace(/[^A-Za-z0-9_-]/g, '')
      .slice(0, 36)
    const payRef = isOnlineUpi
      ? upiRefClean
        ? `UTR-${upiRefClean}`
        : `UPI-${crypto.randomInt(100000, 999999)}`
      : 'COD-PAY-ON-DELIVERY'
    const now = new Date().toISOString()

    db.prepare(`
      UPDATE users
      SET name = ?, phone = ?, address_line = ?, city = ?, state = ?, pincode = ?
      WHERE id = ?
    `).run(
      customerName,
      customerPhone,
      shippingAddress,
      shippingCity,
      shippingState,
      shippingPincode,
      userRow.id,
    )

    let orderId = 0
    db.exec('BEGIN IMMEDIATE')
    try {
      const resOrder = db
        .prepare(`
          INSERT INTO orders (
            order_number, user_id, customer_name, customer_email, customer_phone,
            shipping_address, shipping_city, shipping_state, shipping_pincode,
            delivery_mode, prescription_note, prescription_url, prescription_status, doctor_name,
            subtotal, delivery_fee, total_amount,
            payment_method, payment_status, order_status,
            razorpay_payment_id, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED', ?, ?)
        `)
        .run(
          orderNumber,
          userRow.id,
          customerName,
          userRow.email,
          customerPhone,
          shippingAddress,
          shippingCity,
          shippingState,
          shippingPincode,
          deliveryMode,
          prescriptionNote,
          prescriptionUrl,
          prescriptionStatus,
          doctorName,
          subtotal,
          deliveryFee,
          totalAmount,
          normalizedPayMethod,
          initialPaymentStatus,
          payRef,
          now,
        )
      orderId = Number(resOrder.lastInsertRowid)

      const insertItem = db.prepare(`
        INSERT INTO order_items (
          order_id, product_id, product_name, pack_size, unit_price, quantity, line_total,
          batch_number, expiry_date, gst_percent, drug_schedule
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      const deductStmt = db.prepare(`
        UPDATE products SET stock = MAX(0, stock - ?), updated_at = ? WHERE id = ?
      `)

      for (const item of validatedItems) {
        insertItem.run(
          orderId,
          item.productId,
          item.productName,
          item.packSize,
          item.unitPrice,
          item.quantity,
          item.lineTotal,
          item.batchNumber,
          item.expiryDate,
          item.gstPercent,
          item.drugSchedule,
        )
        deductStmt.run(item.quantity, now, item.productId)
      }

      if (requiresPrescription) {
        const rxNumber = `RX-${dateStamp}-${crypto.randomInt(1000, 9999)}`
        const inferredMime = prescriptionUrl.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'
        db.prepare(`
          INSERT INTO prescriptions (
            rx_number, user_id, order_id, customer_name, customer_email, customer_phone,
            delivery_mode, shipping_pincode, shipping_address, patient_notes,
            file_url, file_mime, status, doctor_name, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          rxNumber,
          userRow.id,
          orderId,
          customerName,
          userRow.email,
          customerPhone,
          deliveryMode,
          shippingPincode,
          shippingAddress,
          prescriptionNote || `Order ${orderNumber}`,
          prescriptionUrl,
          inferredMime,
          prescriptionStatus,
          doctorName,
          now,
        )
      }

      if (cartSessionId) {
        db.prepare('DELETE FROM cart_sessions WHERE session_id = ?').run(cartSessionId)
      }
      db.prepare('DELETE FROM cart_sessions WHERE user_id = ?').run(userRow.id)
      db.exec('COMMIT')
    } catch (txErr) {
      db.exec('ROLLBACK')
      throw txErr
    }

    exportDatabaseToExcelFile(ROOT_DIR)
    const itemSummaryShort = validatedItems
      .map((i) => `${i.productName} x${i.quantity}`)
      .join(', ')

    if (cartSessionId) {
      upsertVisitorSession({
        sessionId: cartSessionId,
        userId: Number(userRow.id),
        customerName,
        customerEmail: userRow.email,
        customerPhone,
        purchaseLabel: `${orderNumber}: ${itemSummaryShort} (Rs.${totalAmount})`,
      })
    }

    if (Array.isArray(req.body?.doseSchedules) && req.body.doseSchedules.length > 0) {
      saveOrderDoseSchedules({
        orderId,
        orderNumber,
        customerName,
        customerPhone,
        rawSchedules: req.body.doseSchedules,
        todayIst,
      })
    }

    recordActivityEvent({
      actorType: 'CUSTOMER',
      userId: Number(userRow.id),
      actorName: customerName,
      actorEmail: userRow.email,
      eventType: 'ORDER_PLACED',
      summary: `${customerName} placed Order ${orderNumber} (${itemSummaryShort} • Rs.${totalAmount.toFixed(2)})`,
    })
    bumpCatalogVersion('order', `Order ${orderNumber} confirmed & stock updated`)

    const finalOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId)
    const mappedFinalOrder = mapOrderWithItems(finalOrder)
    const clientOrigin = String(req.headers.origin || 'http://127.0.0.1:5175')
    scheduleAutoOrderWhatsAppTrigger(mappedFinalOrder, clientOrigin, (ordNum) => {
      bumpCatalogVersion('whatsapp_sent', `Receipt ${ordNum} auto-sent to WhatsApp`)
    })

    const updatedUser = mapCustomerRow(db.prepare('SELECT * FROM users WHERE id = ?').get(userRow.id))
    const autoToken = issuedGuestSession ? signUserToken(updatedUser) : undefined

    res.status(201).json({
      order: mappedFinalOrder,
      token: autoToken,
      user: issuedGuestSession ? updatedUser : undefined,
    })
  } catch (err) {
    res.status(500).json({ error: err?.message || 'Unable to place order.' })
  }
})

app.post('/api/checkout/verify-payment', requireCustomerAuth, async (req, res) => {
  try {
    const orderId = Number(req.body?.orderId)
    const gatewayOrderId = String(
      req.body?.razorpay_order_id || req.body?.gatewayOrderId || '',
    ).trim()
    const gatewayPaymentId = String(
      req.body?.razorpay_payment_id || req.body?.gatewayPaymentId || '',
    ).trim()
    const gatewaySignature = String(
      req.body?.razorpay_signature || req.body?.gatewaySignature || '',
    ).trim()
    const cartSessionId = String(req.body?.sessionId || '').trim()

    if (!orderId || !gatewayOrderId || !gatewayPaymentId || !gatewaySignature) {
      return res.status(400).json({ error: 'Incomplete payment verification parameters.' })
    }

    const orderRow = db
      .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
      .get(orderId, req.customer.id)

    if (!orderRow) return res.status(404).json({ error: 'Order not found.' })
    if (orderRow.razorpay_order_id !== gatewayOrderId) {
      return res.status(400).json({ error: 'Order reference mismatch.' })
    }

    const isSignatureValid = verifyRazorpayPaymentSignature({
      razorpayOrderId: gatewayOrderId,
      razorpayPaymentId: gatewayPaymentId,
      razorpaySignature: gatewaySignature,
    })

    if (!isSignatureValid) {
      db.prepare(
        `UPDATE orders SET payment_status = 'FAILED', failure_reason = 'Signature verification failed' WHERE id = ?`,
      ).run(orderId)
      return res.status(400).json({ error: 'Payment signature verification failed.' })
    }

    const result = await finalizePaidOrder({
      orderId,
      paymentId: gatewayPaymentId,
      signature: gatewaySignature,
      cartSessionId,
      userId: req.customer.id,
    })
    res.json(result)
  } catch (err) {
    res.status(500).json({ error: err?.message || 'Verification failed.' })
  }
})

app.post('/api/checkout/verify-payment-link', requireCustomerAuth, async (req, res) => {
  try {
    const paymentLinkId = String(req.body?.razorpay_payment_link_id || '').trim()
    const referenceId = String(req.body?.razorpay_payment_link_reference_id || '').trim()
    const linkStatus = String(req.body?.razorpay_payment_link_status || '').trim()
    const paymentId = String(req.body?.razorpay_payment_id || '').trim()
    const signature = String(req.body?.razorpay_signature || '').trim()
    const cartSessionId = String(req.body?.sessionId || '').trim()

    if (!paymentLinkId || !referenceId || !paymentId || !signature) {
      return res.status(400).json({ error: 'Missing payment callback parameters.' })
    }

    const orderRow = db
      .prepare('SELECT * FROM orders WHERE order_number = ? AND user_id = ?')
      .get(referenceId, req.customer.id)

    if (!orderRow) return res.status(404).json({ error: 'Order not found for this account.' })

    const isValidSig = verifyPaymentLinkSignature({
      paymentLinkId,
      paymentLinkReferenceId: referenceId,
      paymentLinkStatus: linkStatus,
      razorpayPaymentId: paymentId,
      razorpaySignature: signature,
    })

    if (!isValidSig || linkStatus !== 'paid') {
      db.prepare(
        `UPDATE orders SET payment_status = 'FAILED', failure_reason = 'Payment link not completed' WHERE id = ?`,
      ).run(orderRow.id)
      return res.status(400).json({ error: 'Payment could not be verified as paid.' })
    }

    const livePayment = await fetchGatewayPaymentDetails(paymentId)
    if (livePayment.ok && livePayment.data?.status === 'failed') {
      const reason = livePayment.data?.error_description || 'Payment declined by bank'
      db.prepare(`UPDATE orders SET payment_status = 'FAILED', failure_reason = ? WHERE id = ?`).run(
        reason,
        orderRow.id,
      )
      return res.status(400).json({ error: reason })
    }

    const result = await finalizePaidOrder({
      orderId: orderRow.id,
      paymentId,
      signature,
      cartSessionId,
      userId: req.customer.id,
    })
    res.json(result)
  } catch (err) {
    res.status(500).json({ error: err?.message || 'Payment callback verification failed.' })
  }
})

app.post('/api/checkout/payment-failed', requireCustomerAuth, (req, res) => {
  const orderId = Number(req.body?.orderId)
  const paymentId = String(req.body?.paymentId || '').trim()
  const reason = String(req.body?.reason || 'Payment declined or cancelled').trim().slice(0, 300)

  if (orderId) {
    db.prepare(`
      UPDATE orders
      SET payment_status = CASE WHEN payment_status = 'PAID' THEN 'PAID' ELSE 'FAILED' END,
          order_status = CASE WHEN payment_status = 'PAID' THEN order_status ELSE 'PAYMENT_FAILED' END,
          razorpay_payment_id = CASE WHEN razorpay_payment_id = '' THEN ? ELSE razorpay_payment_id END,
          failure_reason = CASE WHEN payment_status = 'PAID' THEN '' ELSE ? END
      WHERE id = ? AND user_id = ?
    `).run(paymentId, reason, orderId, req.customer.id)
  }
  res.json({ recorded: true })
})

app.get('/api/orders/my', requireCustomerAuth, (req, res) => {
  const userRow = db.prepare('SELECT phone FROM users WHERE id = ?').get(req.customer.id)
  const cleanUserPhone = String(userRow?.phone || '').replace(/\D/g, '').slice(-10)
  const rows = cleanUserPhone.length === 10
    ? db
        .prepare(`
          SELECT * FROM orders
          WHERE (user_id = ? OR REPLACE(REPLACE(customer_phone, ' ', ''), '+91', '') LIKE '%' || ?)
            AND payment_status IN ('PAID', 'COD_PENDING', 'CANCELLED', 'REFUNDED', 'FAILED')
          ORDER BY id DESC
        `)
        .all(req.customer.id, cleanUserPhone)
    : db
        .prepare(`
          SELECT * FROM orders
          WHERE user_id = ?
            AND payment_status IN ('PAID', 'COD_PENDING', 'CANCELLED', 'REFUNDED', 'FAILED')
          ORDER BY id DESC
        `)
        .all(req.customer.id)
  const rxRows = db
    .prepare(
      'SELECT * FROM prescriptions WHERE user_id = ? OR LOWER(customer_email) = LOWER(?) ORDER BY id DESC LIMIT 30',
    )
    .all(req.customer.id, req.customer.email)
  res.json({
    orders: rows.map(mapOrderWithItems),
    prescriptions: rxRows.map((r) => mapPrescriptionRow(r)),
    drugLicenseNo: getSetting('drug_license_no', ''),
  })
})

// ─── Super Admin Exclusive Authentication & Multi-Page Dashboard API ─────────

app.post('/api/admin/login', (req, res) => {
  const email = String(req.body?.email || '').trim()
  const password = String(req.body?.password || '')

  if (!email || !password) {
    return res.status(400).json({ error: 'Enter Super Admin email and password.' })
  }

  if (!verifySuperAdminCredentials(email, password)) {
    return res.status(401).json({
      error: 'Access denied. Authorized Super Admin email and password required.',
    })
  }

  const { email: canonicalEmail } = getSuperAdminCredentials()
  const token = signSuperAdminToken(canonicalEmail)
  recordActivityEvent({
    actorType: 'ADMIN',
    actorName: 'Super Admin',
    actorEmail: canonicalEmail,
    eventType: 'ADMIN_LOGIN',
    summary: `Super Admin (${canonicalEmail}) signed into console`,
  })
  res.json({
    token,
    admin: { email: canonicalEmail, role: 'super_admin' },
  })
})

app.post('/api/admin/logout', requireSuperAdminAuth, (req, res) => {
  recordActivityEvent({
    actorType: 'ADMIN',
    actorName: 'Super Admin',
    actorEmail: req.superAdmin.email,
    eventType: 'ADMIN_LOGOUT',
    summary: `Super Admin (${req.superAdmin.email}) signed out`,
  })
  res.json({ loggedOut: true })
})

app.get('/api/admin/me', requireSuperAdminAuth, (req, res) => {
  res.json({ admin: { email: req.superAdmin.email, role: 'super_admin' } })
})

app.get('/api/admin/dashboard', requireSuperAdminAuth, async (_req, res) => {
  await syncPendingGatewayOrders()

  const allProductRows = db.prepare('SELECT * FROM products ORDER BY id DESC').all()
  const products = allProductRows.map(mapProductRow)

  const paidOrders = db
    .prepare(
      `SELECT * FROM orders WHERE payment_status = 'PAID' AND order_status != 'CANCELLED' ORDER BY id DESC`,
    )
    .all()
  const codPendingOrders = db
    .prepare(
      `SELECT * FROM orders WHERE payment_status = 'COD_PENDING' AND order_status != 'CANCELLED' ORDER BY id DESC`,
    )
    .all()
  const allOrderRows = db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 100').all()

  const allActiveSoldItems = db
    .prepare(`
      SELECT oi.*, o.created_at, o.order_channel, o.payment_status
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      WHERE o.payment_status IN ('PAID', 'COD_PENDING') AND o.order_status != 'CANCELLED'
    `)
    .all()

  const soldByProduct = new Map()
  const onlineSoldByProduct = new Map()
  const offlineSoldByProduct = new Map()
  const revenueByProduct = new Map()
  const unitsByOrder = new Map()
  let totalUnitsSold = 0

  for (const oi of allActiveSoldItems) {
    const pid = Number(oi.product_id)
    const qty = Number(oi.quantity || 0)
    const lineAmt = Number(oi.line_total || 0)
    const isOffline = String(oi.order_channel || 'ONLINE').toUpperCase() === 'OFFLINE'
    totalUnitsSold += qty
    soldByProduct.set(pid, (soldByProduct.get(pid) || 0) + qty)
    if (isOffline) {
      offlineSoldByProduct.set(pid, (offlineSoldByProduct.get(pid) || 0) + qty)
    } else {
      onlineSoldByProduct.set(pid, (onlineSoldByProduct.get(pid) || 0) + qty)
    }
    if (oi.payment_status === 'PAID') {
      revenueByProduct.set(pid, Math.round(((revenueByProduct.get(pid) || 0) + lineAmt) * 100) / 100)
    }
    unitsByOrder.set(oi.order_id, (unitsByOrder.get(oi.order_id) || 0) + qty)
  }

  const todayKey = istDateKey(new Date().toISOString())
  const last14Keys = []
  for (let i = 13; i >= 0; i -= 1) {
    const d = new Date(Date.now() - i * 86400 * 1000)
    last14Keys.push(istDateKey(d.toISOString()))
  }

  const dailyMap = new Map()
  for (const key of last14Keys) {
    const parsedDate = new Date(`${key}T06:30:00Z`)
    const fullDateLabel = parsedDate.toLocaleDateString('en-IN', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Kolkata',
    })
    dailyMap.set(key, {
      date: key,
      label: istShortLabel(key),
      fullDateLabel,
      ordersCount: 0,
      attemptsCount: 0,
      attemptedValue: 0,
      buyersSet: new Set(),
      buyersNames: [],
      unitsSold: 0,
      revenue: 0,
    })
  }

  for (const o of allOrderRows) {
    const oKey = istDateKey(o.created_at)
    if (dailyMap.has(oKey)) {
      const bucket = dailyMap.get(oKey)
      bucket.attemptsCount += 1
      bucket.attemptedValue =
        Math.round((bucket.attemptedValue + Number(o.total_amount || 0)) * 100) / 100
    }
  }

  let todayOrdersCount = 0
  const todayBuyersSet = new Set()
  let todayRevenue = 0
  let todayUnitsSold = 0

  for (const o of paidOrders) {
    const oKey = istDateKey(o.created_at)
    const emailLower = String(o.customer_email).toLowerCase()
    const amt = Number(o.total_amount || 0)
    const units = unitsByOrder.get(o.id) || 0

    if (oKey === todayKey) {
      todayOrdersCount += 1
      todayBuyersSet.add(emailLower)
      todayRevenue = Math.round((todayRevenue + amt) * 100) / 100
      todayUnitsSold += units
    }

    if (dailyMap.has(oKey)) {
      const bucket = dailyMap.get(oKey)
      bucket.ordersCount += 1
      if (!bucket.buyersSet.has(emailLower)) {
        bucket.buyersSet.add(emailLower)
        bucket.buyersNames.push(o.customer_name)
      }
      bucket.unitsSold += units
      bucket.revenue = Math.round((bucket.revenue + amt) * 100) / 100
    }
  }

  const dailyBreakdown = Array.from(dailyMap.values()).map((b) => ({
    date: b.date,
    label: b.label,
    fullDateLabel: b.fullDateLabel,
    ordersCount: b.ordersCount,
    attemptsCount: b.attemptsCount,
    attemptedValue: b.attemptedValue,
    buyersCount: b.buyersSet.size,
    buyersNames: b.buyersNames,
    unitsSold: b.unitsSold,
    revenue: b.revenue,
  }))

  const cartRows = db
    .prepare('SELECT * FROM cart_sessions WHERE items_count > 0 ORDER BY updated_at DESC LIMIT 60')
    .all()
  const cartQtyByProduct = new Map()

  const activeCarts = cartRows.map((c) => {
    let parsedItems = []
    try {
      parsedItems = JSON.parse(c.items_json || '[]')
    } catch {
      parsedItems = []
    }
    for (const it of parsedItems) {
      const pid = Number(it.id)
      cartQtyByProduct.set(pid, (cartQtyByProduct.get(pid) || 0) + Number(it.quantity || 0))
    }
    return {
      sessionId: c.session_id,
      userId: c.user_id ? Number(c.user_id) : null,
      customerName: c.customer_name || 'Guest Shopper',
      customerEmail: c.customer_email || '',
      itemsCount: Number(c.items_count || 0),
      cartTotal: Number(c.cart_total || 0),
      items: parsedItems,
      updatedAt: c.updated_at,
    }
  })

  const loginRows = db.prepare('SELECT * FROM login_events ORDER BY id DESC LIMIT 100').all()
  const activityRows = db
    .prepare('SELECT * FROM activity_events ORDER BY id DESC LIMIT 120')
    .all()
  const todayLoginsCount = loginRows.filter(
    (l) => istDateKey(l.created_at) === todayKey && l.event_type !== 'LOGOUT',
  ).length

  const userRows = db
    .prepare(`
      SELECT u.*,
        (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id AND o.payment_status = 'PAID') AS orders_count,
        (SELECT COALESCE(SUM(o.total_amount), 0) FROM orders o WHERE o.user_id = u.id AND o.payment_status = 'PAID') AS total_spent
      FROM users u
      ORDER BY COALESCE(NULLIF(u.last_login_at, ''), u.created_at) DESC
    `)
    .all()

  const customers = userRows.map((r) => ({
    ...mapCustomerRow(r),
    ordersCount: Number(r.orders_count || 0),
    totalSpent: Number(r.total_spent || 0),
  }))

  const stockLedger = products.map((p) => ({
    ...p,
    unitsSold: soldByProduct.get(p.id) || 0,
    onlineUnitsSold: onlineSoldByProduct.get(p.id) || 0,
    offlineUnitsSold: offlineSoldByProduct.get(p.id) || 0,
    salesRevenue: revenueByProduct.get(p.id) || 0,
    inActiveCarts: cartQtyByProduct.get(p.id) || 0,
    remainingStock: p.stock,
  }))

  const totalRemainingStock = products.reduce((s, p) => s + p.stock, 0)
  const lowStockProducts = products.filter((p) => p.stock > 0 && p.stock <= 10).length
  const outOfStockProducts = products.filter((p) => p.stock === 0).length
  const paidRevenue =
    Math.round(paidOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0) * 100) / 100
  const offlinePaidOrders = paidOrders.filter(
    (o) => String(o.order_channel || 'ONLINE').toUpperCase() === 'OFFLINE',
  )
  const onlinePaidOrders = paidOrders.filter(
    (o) => String(o.order_channel || 'ONLINE').toUpperCase() !== 'OFFLINE',
  )
  const offlineRevenue =
    Math.round(offlinePaidOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0) * 100) / 100
  const onlineRevenue =
    Math.round(onlinePaidOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0) * 100) / 100
  const uniquePaidBuyers = new Set(paidOrders.map((o) => String(o.customer_email).toLowerCase()))
    .size

  const categoryMap = new Map()
  for (const p of stockLedger) {
    const cat = p.category || 'General Wellness'
    if (!categoryMap.has(cat)) {
      categoryMap.set(cat, {
        category: cat,
        productCount: 0,
        stockUnits: 0,
        stockValue: 0,
        soldUnits: 0,
        salesRevenue: 0,
      })
    }
    const entry = categoryMap.get(cat)
    entry.productCount += 1
    entry.stockUnits += p.remainingStock
    entry.stockValue = Math.round((entry.stockValue + p.remainingStock * p.price) * 100) / 100
    entry.soldUnits += p.unitsSold
    entry.salesRevenue = Math.round((entry.salesRevenue + p.salesRevenue) * 100) / 100
  }
  const categoryBreakdown = Array.from(categoryMap.values()).sort(
    (a, b) => b.stockValue - a.stockValue,
  )

  const smtp = getEffectiveSmtpConfig()
  const emailLogs = db.prepare('SELECT * FROM email_logs ORDER BY id DESC LIMIT 30').all()

  const orderNumMap = new Map(allOrderRows.map((o) => [Number(o.id), o.order_number]))
  const rxRows = db.prepare('SELECT * FROM prescriptions ORDER BY id DESC LIMIT 80').all()
  const prescriptions = rxRows.map((r) => mapPrescriptionRow(r, orderNumMap))
  const pendingPrescriptionsCount = prescriptions.filter(
    (r) => r.status === 'PENDING_REVIEW' || r.status === 'CALLBACK_REQUESTED',
  ).length
  const sosRows = db.prepare('SELECT * FROM sos_requests ORDER BY id DESC LIMIT 40').all()
  const sosRequests = sosRows.map(mapSosRow)
  const openSosCount = sosRequests.filter((s) => s.status !== 'RESOLVED').length

  const visitorRows = db
    .prepare('SELECT * FROM visitor_sessions ORDER BY last_seen_at DESC LIMIT 60')
    .all()
  const visitorSessions = visitorRows.map(mapVisitorSessionRow)

  const doseRows = db
    .prepare('SELECT * FROM dose_schedules ORDER BY active DESC, id DESC LIMIT 60')
    .all()
  const doseSchedules = doseRows.map(mapDoseScheduleRow)

  const reminderLogRows = db
    .prepare('SELECT * FROM dose_reminder_logs ORDER BY id DESC LIMIT 40')
    .all()
  const doseReminderLogs = reminderLogRows.map((l) => ({
    id: Number(l.id),
    scheduleId: Number(l.schedule_id),
    customerName: l.customer_name,
    customerPhone: l.customer_phone,
    medicineName: l.medicine_name,
    slotLabel: l.slot_label,
    dayNumber: Number(l.day_number || 1),
    totalDays: Number(l.total_days || 5),
    messageText: l.message_text,
    deliveryChannel: l.delivery_channel,
    createdAt: l.created_at,
  }))
  const waCfg = getWhatsAppConfig()

  const nearExpiryCount = products.filter(
    (p) =>
      p.daysToExpiry !== null &&
      p.daysToExpiry !== undefined &&
      p.daysToExpiry >= 0 &&
      p.daysToExpiry <= 60,
  ).length
  const expiredCount = products.filter((p) => Boolean(p.isExpired)).length

  // Schedule H / H1 3-Year Dispensing Audit Register
  const scheduleRows = db
    .prepare(`
      SELECT
        o.id AS order_id,
        o.order_number,
        o.customer_name,
        o.customer_phone,
        o.doctor_name,
        o.created_at,
        oi.product_name,
        oi.drug_schedule,
        oi.batch_number,
        oi.expiry_date,
        oi.quantity
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      WHERE o.payment_status = 'PAID' AND oi.drug_schedule IN ('H', 'H1')
      ORDER BY o.id DESC
      LIMIT 100
    `)
    .all()
  const scheduleRegister = scheduleRows.map((sr) => ({
    orderId: Number(sr.order_id),
    orderNumber: sr.order_number,
    patientName: sr.customer_name,
    patientPhone: sr.customer_phone,
    doctorName: sr.doctor_name || 'Verified Rx',
    medicineName: sr.product_name,
    drugSchedule: sr.drug_schedule || 'H',
    batchNumber: sr.batch_number || '-',
    expiryDate: sr.expiry_date || '-',
    quantity: Number(sr.quantity || 1),
    dispensedAt: sr.created_at,
  }))

  // Monthly Refill Candidates (repeat buyers from paid orders)
  const latestOrderByEmail = new Map()
  for (const po of paidOrders) {
    const em = String(po.customer_email || '').toLowerCase()
    if (!em || latestOrderByEmail.has(em)) continue
    latestOrderByEmail.set(em, po)
  }
  const refillCandidates = Array.from(latestOrderByEmail.values()).map((po) => {
    const itemsForOrder = db
      .prepare('SELECT product_name, quantity FROM order_items WHERE order_id = ?')
      .all(po.id)
    const medNames = itemsForOrder.map((i) => `${i.product_name} x${i.quantity}`).join(', ')
    const daysSince = Math.max(
      0,
      Math.floor((Date.now() - Date.parse(po.created_at)) / 86400000),
    )
    return {
      userId: Number(po.user_id),
      customerName: po.customer_name,
      customerEmail: po.customer_email,
      customerPhone: po.customer_phone,
      lastOrderNumber: po.order_number,
      lastOrderDate: po.created_at,
      daysSinceLastOrder: daysSince,
      medicinesSummary: medNames || 'Regular medicines',
      lastAmount: Number(po.total_amount || 0),
    }
  })

  res.json({
    stats: {
      totalProducts: products.length,
      totalRemainingStock,
      totalUnitsSold,
      lowStockProducts,
      outOfStockProducts,
      totalCustomers: customers.length,
      todayLoginsCount,
      paidOrdersCount: paidOrders.length,
      onlineOrdersCount: onlinePaidOrders.length,
      offlineOrdersCount: offlinePaidOrders.length,
      totalOrdersAttempts: allOrderRows.length,
      uniquePaidBuyers,
      paidRevenue,
      onlineRevenue,
      offlineRevenue,
      todayOrdersCount,
      todayBuyersCount: todayBuyersSet.size,
      todayRevenue,
      todayUnitsSold,
      activeCartsCount: activeCarts.length,
      activeCartUnits: activeCarts.reduce((s, c) => s + c.itemsCount, 0),
      activeCartValue:
        Math.round(activeCarts.reduce((s, c) => s + c.cartTotal, 0) * 100) / 100,
      pendingPrescriptionsCount,
      nearExpiryCount,
      expiredCount,
      openSosCount,
      codPendingCount: codPendingOrders.length,
      codPendingRevenue:
        Math.round(
          codPendingOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0) * 100,
        ) / 100,
    },
    siteConfig: getSiteConfig(),
    doctorsDirectory: getDoctorsDirectory(),
    heroBannerUrl: getSiteConfig().heroBannerUrl,
    drugLicenseNo: getSiteConfig().drugLicenseNo,
    prescriptions,
    sosRequests,
    visitorSessions,
    doseSchedules,
    doseReminderLogs,
    whatsappConfig: {
      provider: waCfg.provider,
      phoneNumberId: waCfg.phoneNumberId,
      hasAccessToken: waCfg.hasAccessToken,
      webhookUrl: waCfg.webhookUrl,
      configured: waCfg.configured,
      baileys: waCfg.baileys,
    },
    consultations: db
      .prepare('SELECT * FROM doctor_consultations ORDER BY id DESC LIMIT 60')
      .all()
      .map((c) => ({
        id: Number(c.id),
        bookingNumber: c.booking_number,
        doctorId: Number(c.doctor_id),
        doctorName: c.doctor_name,
        specialty: c.specialty,
        patientName: c.patient_name,
        patientPhone: c.patient_phone,
        patientAge: c.patient_age || '',
        consultMode: c.consult_mode || 'ONLINE_CALL',
        preferredSlot: c.preferred_slot || '',
        symptoms: c.symptoms || '',
        status: c.status || 'BOOKED',
        createdAt: c.created_at,
      })),
    scheduleRegister,
    refillCandidates,
    categoryBreakdown,
    dailyBreakdown,
    orders: allOrderRows.map(mapOrderWithItems),
    activeCarts,
    loginEvents: loginRows.map((l) => ({
      id: Number(l.id),
      userId: Number(l.user_id),
      customerName: l.customer_name,
      customerEmail: l.customer_email,
      customerPhone: l.customer_phone,
      eventType: l.event_type,
      createdAt: l.created_at,
    })),
    activityEvents: activityRows.map((a) => ({
      id: Number(a.id),
      actorType: a.actor_type,
      userId: a.user_id ? Number(a.user_id) : null,
      actorName: a.actor_name,
      actorEmail: a.actor_email,
      eventType: a.event_type,
      summary: a.summary,
      createdAt: a.created_at,
    })),
    customers,
    stockLedger,
    excelSync: getExcelSyncStatus(),
    smtp: {
      host: smtp.host,
      port: smtp.port,
      user: smtp.user,
      hasPassword: Boolean(smtp.pass),
      from: smtp.from,
      configured: smtp.configured,
    },
    emailLogs: emailLogs.map((l) => ({
      id: Number(l.id),
      orderId: l.order_id ? Number(l.order_id) : null,
      recipient: l.recipient,
      subject: l.subject,
      status: l.status,
      providerResponse: l.provider_response,
      createdAt: l.created_at,
    })),
  })
})

function normalizeBooleanFlag(val) {
  if (typeof val === 'boolean') return val ? 1 : 0
  const s = String(val ?? '').trim().toLowerCase()
  return s === '1' || s === 'true' || s === 'yes' || s === 'rx' || s === 'y' ? 1 : 0
}

function validateAndNormalizeProductPayload(body, uploadedImageUrl = null) {
  const name = String(body.name || '').trim()
  if (!name) throw new Error('Medicine name is required.')

  const genericName = String(body.genericName ?? body.generic_name ?? '').trim()
  const category = String(body.category || 'Fever & Pain').trim() || 'Fever & Pain'
  const dosageForm = String(body.dosageForm ?? body.dosage_form ?? 'Tablet').trim() || 'Tablet'
  const packSize =
    String(body.packSize ?? body.pack_size ?? 'Strip of 10 Tablets').trim() || 'Strip of 10 Tablets'

  const price = Number(body.price)
  if (!Number.isFinite(price) || price <= 0) {
    throw new Error('Selling price must be greater than Rs. 0.')
  }

  const rawMrp = body.mrp !== undefined && body.mrp !== '' ? Number(body.mrp) : price
  const mrp = Number.isFinite(rawMrp) && rawMrp >= price ? rawMrp : price

  const rawGst =
    body.gstPercent !== undefined && body.gstPercent !== ''
      ? Number(body.gstPercent)
      : body.gst_percent !== undefined && body.gst_percent !== ''
        ? Number(body.gst_percent)
        : 12
  const gstPercent = Number.isFinite(rawGst) && rawGst >= 0 && rawGst <= 28 ? rawGst : 12

  const rawStock = body.stock !== undefined && body.stock !== '' ? Math.floor(Number(body.stock)) : 0
  if (!Number.isFinite(rawStock) || rawStock < 0) {
    throw new Error('Stock quantity must be 0 or greater.')
  }

  const manufacturer = String(body.manufacturer || '').trim()
  const batchNumber =
    String(body.batchNumber ?? body.batch_number ?? '').trim() ||
    `NP26B${Math.floor(100 + Math.random() * 899)}`
  const expiryDate =
    String(body.expiryDate ?? body.expiry_date ?? '').trim() || '2027-12-31'
  const rawSchedule = String(body.drugSchedule ?? body.drug_schedule ?? '')
    .trim()
    .toUpperCase()
  const rawRxFlag = normalizeBooleanFlag(
    body.prescriptionRequired ?? body.prescription_required,
  )
  const drugSchedule =
    rawSchedule === 'H1' || rawSchedule === 'H'
      ? rawSchedule
      : rawSchedule === 'OTC'
        ? 'OTC'
        : rawRxFlag === 1
          ? 'H'
          : 'OTC'
  const prescriptionRequired = drugSchedule === 'OTC' ? rawRxFlag : 1
  const featured = normalizeBooleanFlag(body.featured)
  const imageUrl =
    uploadedImageUrl !== null
      ? uploadedImageUrl
      : String(body.imageUrl ?? body.image_url ?? '').trim()
  const description = String(body.description || '').trim()
  const usageNotes = String(body.usageNotes ?? body.usage_notes ?? '').trim()
  const rawSku = String(body.sku || '').trim()
  const sku =
    rawSku ||
    `VCP-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`

  return {
    sku,
    name,
    genericName,
    category,
    dosageForm,
    packSize,
    price: Math.round(price * 100) / 100,
    mrp: Math.round(mrp * 100) / 100,
    gstPercent,
    stock: rawStock,
    batchNumber,
    expiryDate,
    drugSchedule,
    manufacturer,
    prescriptionRequired,
    featured,
    imageUrl,
    description,
    usageNotes,
  }
}

app.post(
  '/api/admin/products',
  requireSuperAdminAuth,
  memoryUpload.single('image'),
  (req, res) => {
    try {
      let uploadedImageUrl = null
      if (req.file) {
        uploadedImageUrl = saveValidatedImageBuffer(req.file.buffer, req.file.originalname)
      }
      const data = validateAndNormalizeProductPayload(req.body || {}, uploadedImageUrl)
      const dupSku = db.prepare('SELECT id FROM products WHERE sku = ?').get(data.sku)
      if (dupSku) return res.status(409).json({ error: `SKU "${data.sku}" already exists.` })

      const now = new Date().toISOString()
      const result = db
        .prepare(`
          INSERT INTO products (
            sku, name, generic_name, category, dosage_form, pack_size,
            price, mrp, gst_percent, stock, batch_number, expiry_date, drug_schedule,
            manufacturer, prescription_required, featured,
            image_url, description, usage_notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          data.sku,
          data.name,
          data.genericName,
          data.category,
          data.dosageForm,
          data.packSize,
          data.price,
          data.mrp,
          data.gstPercent,
          data.stock,
          data.batchNumber,
          data.expiryDate,
          data.drugSchedule,
          data.manufacturer,
          data.prescriptionRequired,
          data.featured,
          data.imageUrl,
          data.description,
          data.usageNotes,
          now,
          now,
        )

      exportDatabaseToExcelFile(ROOT_DIR)
      recordActivityEvent({
        actorType: 'ADMIN',
        actorName: 'Super Admin',
        actorEmail: req.superAdmin.email,
        eventType: 'PRODUCT_ADDED',
        summary: `Super Admin added medicine "${data.name}" (${data.stock} packs @ Rs.${data.price})`,
      })
      bumpCatalogVersion('admin', `Added ${data.name}`)
      const created = db.prepare('SELECT * FROM products WHERE id = ?').get(result.lastInsertRowid)
      res.status(201).json({ product: mapProductRow(created) })
    } catch (err) {
      res.status(400).json({ error: err?.message || 'Unable to save medicine.' })
    }
  },
)

app.put(
  '/api/admin/products/:id',
  requireSuperAdminAuth,
  memoryUpload.single('image'),
  (req, res) => {
    try {
      const productId = Number(req.params.id)
      const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(productId)
      if (!existing) return res.status(404).json({ error: 'Medicine not found.' })

      let uploadedImageUrl = null
      if (req.file) {
        uploadedImageUrl = saveValidatedImageBuffer(req.file.buffer, req.file.originalname)
      }

      const mergedBody = {
        sku: req.body?.sku ?? existing.sku,
        name: req.body?.name ?? existing.name,
        genericName: req.body?.genericName ?? req.body?.generic_name ?? existing.generic_name,
        category: req.body?.category ?? existing.category,
        dosageForm: req.body?.dosageForm ?? req.body?.dosage_form ?? existing.dosage_form,
        packSize: req.body?.packSize ?? req.body?.pack_size ?? existing.pack_size,
        price: req.body?.price ?? existing.price,
        mrp: req.body?.mrp ?? existing.mrp,
        gstPercent: req.body?.gstPercent ?? req.body?.gst_percent ?? existing.gst_percent,
        stock: req.body?.stock ?? existing.stock,
        batchNumber: req.body?.batchNumber ?? req.body?.batch_number ?? existing.batch_number,
        expiryDate: req.body?.expiryDate ?? req.body?.expiry_date ?? existing.expiry_date,
        drugSchedule: req.body?.drugSchedule ?? req.body?.drug_schedule ?? existing.drug_schedule,
        manufacturer: req.body?.manufacturer ?? existing.manufacturer,
        prescriptionRequired:
          req.body?.prescriptionRequired ??
          req.body?.prescription_required ??
          existing.prescription_required,
        featured: req.body?.featured ?? existing.featured,
        imageUrl: req.body?.imageUrl ?? req.body?.image_url ?? existing.image_url,
        description: req.body?.description ?? existing.description,
        usageNotes: req.body?.usageNotes ?? req.body?.usage_notes ?? existing.usage_notes,
      }

      const data = validateAndNormalizeProductPayload(mergedBody, uploadedImageUrl)
      const dupSku = db
        .prepare('SELECT id FROM products WHERE sku = ? AND id != ?')
        .get(data.sku, productId)
      if (dupSku) {
        return res.status(409).json({ error: `Another medicine already uses SKU "${data.sku}".` })
      }

      const now = new Date().toISOString()
      db.prepare(`
        UPDATE products
        SET sku = ?, name = ?, generic_name = ?, category = ?, dosage_form = ?,
            pack_size = ?, price = ?, mrp = ?, gst_percent = ?, stock = ?,
            batch_number = ?, expiry_date = ?, drug_schedule = ?,
            manufacturer = ?, prescription_required = ?, featured = ?, image_url = ?,
            description = ?, usage_notes = ?, updated_at = ?
        WHERE id = ?
      `).run(
        data.sku,
        data.name,
        data.genericName,
        data.category,
        data.dosageForm,
        data.packSize,
        data.price,
        data.mrp,
        data.gstPercent,
        data.stock,
        data.batchNumber,
        data.expiryDate,
        data.drugSchedule,
        data.manufacturer,
        data.prescriptionRequired,
        data.featured,
        data.imageUrl,
        data.description,
        data.usageNotes,
        now,
        productId,
      )

      exportDatabaseToExcelFile(ROOT_DIR)
      bumpCatalogVersion('admin', `Updated ${data.name}`)
      const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(productId)
      res.json({ product: mapProductRow(updated) })
    } catch (err) {
      res.status(400).json({ error: err?.message || 'Unable to update medicine.' })
    }
  },
)

app.patch('/api/admin/products/:id/stock', requireSuperAdminAuth, (req, res) => {
  const productId = Number(req.params.id)
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(productId)
  if (!existing) return res.status(404).json({ error: 'Medicine not found.' })

  const nextStock = Math.max(0, Math.floor(Number(req.body?.stock ?? existing.stock)))
  db.prepare('UPDATE products SET stock = ?, updated_at = ? WHERE id = ?').run(
    nextStock,
    new Date().toISOString(),
    productId,
  )
  exportDatabaseToExcelFile(ROOT_DIR)
  bumpCatalogVersion('admin', `Stock updated for ${existing.name}`)
  const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(productId)
  res.json({ product: mapProductRow(updated) })
})

app.delete('/api/admin/products/:id', requireSuperAdminAuth, (req, res) => {
  const productId = Number(req.params.id)
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(productId)
  if (!existing) return res.status(404).json({ error: 'Medicine not found.' })
  db.prepare('DELETE FROM products WHERE id = ?').run(productId)
  exportDatabaseToExcelFile(ROOT_DIR)
  bumpCatalogVersion('admin', `Deleted ${existing.name}`)
  res.json({ deleted: true, id: productId })
})

// ─── Excel (.xlsx) & CSV Auto-Sync / Download / Upload Endpoints ─────────────

app.get('/api/admin/products/export-xlsx', requireSuperAdminAuth, (_req, res) => {
  exportDatabaseToExcelFile(ROOT_DIR)
  const excelPath = getExcelFilePath(ROOT_DIR)
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  res.setHeader('Content-Disposition', 'attachment; filename="medicines-inventory.xlsx"')
  res.sendFile(excelPath)
})

app.get('/api/admin/products/export-csv', requireSuperAdminAuth, (_req, res) => {
  const rows = db.prepare('SELECT * FROM products ORDER BY id ASC').all()
  const csvContent = serializeProductsToCsv(rows.map(mapProductRow))
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="vimscare-products-export.csv"')
  res.send(csvContent)
})

app.post(
  '/api/admin/products/import-excel',
  requireSuperAdminAuth,
  memoryUpload.single('file'),
  (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Select an Excel (.xlsx) or .csv file.' })
      }
      const summary = importWorkbookBufferToDb(req.file.buffer)
      exportDatabaseToExcelFile(ROOT_DIR)
      bumpCatalogVersion(
        'excel_upload',
        `Sheet uploaded: +${summary.createdCount} added, ${summary.updatedCount} updated`,
      )
      res.json(summary)
    } catch (err) {
      res.status(400).json({ error: err?.message || 'Spreadsheet import failed.' })
    }
  },
)

app.post('/api/admin/products/google-sheet-sync', requireSuperAdminAuth, async (req, res) => {
  try {
    const sheetUrl = String(req.body?.googleSheetUrl || '').trim()
    if (!sheetUrl) {
      clearGoogleSheetConnection()
      return res.json({ cleared: true })
    }
    const summary = await syncFromGoogleSheetUrl(sheetUrl, { onlyIfChanged: false })
    exportDatabaseToExcelFile(ROOT_DIR)
    bumpCatalogVersion(
      'google_sheet',
      `Google Sheet synced: +${summary.createdCount} added, ${summary.updatedCount} updated`,
    )
    res.json(summary)
  } catch (err) {
    res.status(400).json({
      error: err?.message || 'Google Sheet sync failed.',
      excelSync: getExcelSyncStatus(),
    })
  }
})

app.patch('/api/admin/orders/:id/status', requireSuperAdminAuth, async (req, res) => {
  try {
    const orderId = Number(req.params.id)
    const nextStatus = String(req.body?.orderStatus || '').trim().toUpperCase()
    const allowed = new Set(['CONFIRMED', 'PACKED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'])
    if (!allowed.has(nextStatus)) {
      return res.status(400).json({ error: 'Invalid order status.' })
    }

    const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId)
    if (!existing) return res.status(404).json({ error: 'Order not found.' })

    const prevStatus = String(existing.order_status || '').toUpperCase()
    if (prevStatus === nextStatus) {
      return res.json({ order: mapOrderWithItems(existing) })
    }

    const orderItems = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId)
    const now = new Date().toISOString()
    let restoredUnits = 0

    db.exec('BEGIN IMMEDIATE')
    try {
      // Case 1: Transitioning FROM active order TO CANCELLED -> Restore stock, exclude from sales & stop dose reminders
      if (nextStatus === 'CANCELLED' && prevStatus !== 'CANCELLED') {
        const restoreStmt = db.prepare(
          'UPDATE products SET stock = stock + ?, updated_at = ? WHERE id = ?',
        )
        for (const it of orderItems) {
          const qty = Math.max(0, Number(it.quantity || 0))
          restoreStmt.run(qty, now, Number(it.product_id))
          restoredUnits += qty
        }

        const cancelledPayStatus =
          existing.payment_status === 'PAID' ? 'REFUNDED' : 'CANCELLED'
        db.prepare(
          'UPDATE orders SET order_status = ?, payment_status = ? WHERE id = ?',
        ).run('CANCELLED', cancelledPayStatus, orderId)

        db.prepare(
          'UPDATE dose_schedules SET active = 0 WHERE order_id = ? OR order_number = ?',
        ).run(orderId, existing.order_number)
      }
      // Case 2: Re-activating a previously CANCELLED order -> Re-deduct stock & restore payment status
      else if (prevStatus === 'CANCELLED' && nextStatus !== 'CANCELLED') {
        for (const it of orderItems) {
          const prod = db.prepare('SELECT stock, name FROM products WHERE id = ?').get(Number(it.product_id))
          const qty = Math.max(0, Number(it.quantity || 0))
          if (!prod || Number(prod.stock) < qty) {
            throw new Error(`Insufficient stock to re-open cancelled order for "${it.product_name}".`)
          }
        }
        const deductStmt = db.prepare(
          'UPDATE products SET stock = MAX(0, stock - ?), updated_at = ? WHERE id = ?',
        )
        for (const it of orderItems) {
          deductStmt.run(Math.max(0, Number(it.quantity || 0)), now, Number(it.product_id))
        }
        const isCodMethod =
          String(existing.payment_method || '').toUpperCase().includes('COD') ||
          String(existing.payment_method || '').toUpperCase().includes('DELIVERY')
        const restoredPayStatus =
          nextStatus === 'DELIVERED' || !isCodMethod ? 'PAID' : 'COD_PENDING'
        db.prepare(
          'UPDATE orders SET order_status = ?, payment_status = ? WHERE id = ?',
        ).run(nextStatus, restoredPayStatus, orderId)
      }
      // Case 3: Normal status progression (e.g. CONFIRMED -> PACKED -> OUT_FOR_DELIVERY -> DELIVERED)
      else {
        const nextPayStatus =
          nextStatus === 'DELIVERED' && existing.payment_status === 'COD_PENDING'
            ? 'PAID'
            : existing.payment_status
        db.prepare(
          'UPDATE orders SET order_status = ?, payment_status = ? WHERE id = ?',
        ).run(nextStatus, nextPayStatus, orderId)
      }

      db.exec('COMMIT')
    } catch (txErr) {
      db.exec('ROLLBACK')
      return res.status(400).json({ error: txErr?.message || 'Unable to update order status.' })
    }

    exportDatabaseToExcelFile(ROOT_DIR)
    recordActivityEvent({
      actorType: 'ADMIN',
      actorName: 'Super Admin',
      actorEmail: req.superAdmin.email,
      eventType: nextStatus === 'CANCELLED' ? 'ORDER_CANCELLED' : 'ORDER_STATUS',
      summary:
        nextStatus === 'CANCELLED'
          ? `Order ${existing.order_number} cancelled (restored +${restoredUnits} pack(s) to stock & stopped reminders)`
          : `Order ${existing.order_number} marked ${nextStatus}`,
    })
    bumpCatalogVersion('order_status', `Order ${existing.order_number} -> ${nextStatus}`)

    // Auto-notify patient on WhatsApp when order status changes
    const cleanPhone = String(existing.customer_phone || '').replace(/\D/g, '').slice(-10)
    if (cleanPhone.length === 10) {
      const siteCfg = getSiteConfig()
      const statusMessages = {
        PACKED: `உங்கள் ஆர்டர் *${existing.order_number}* பேக் செய்யப்பட்டுத் தயாராக உள்ளது!`,
        OUT_FOR_DELIVERY: `உங்கள் ஆர்டர் *${existing.order_number}* டெலிவரிக்குப் புறப்பட்டுவிட்டது!`,
        DELIVERED: `உங்கள் ஆர்டர் *${existing.order_number}* வெற்றிகரமாக வழங்கப்பட்டது. நன்றி!`,
        CANCELLED: `உங்கள் ஆர்டர் *${existing.order_number}* ரத்து செய்யப்பட்டது (Cancelled). உதவிக்கு: ${siteCfg.phoneDisplay}`,
      }
      if (statusMessages[nextStatus]) {
        const msg = `*${siteCfg.pharmacyNameEn} (${siteCfg.pharmacyNameTa})*\nவணக்கம் ${existing.customer_name}!\n${statusMessages[nextStatus]}`
        void dispatchWhatsAppMessage(cleanPhone, msg).catch(() => {})
      }
    }

    const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId)
    res.json({ order: mapOrderWithItems(updated) })
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Status update failed.' })
  }
})

app.patch('/api/admin/orders/:id/collect-payment', requireSuperAdminAuth, (req, res) => {
  const orderId = Number(req.params.id)
  const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId)
  if (!existing) return res.status(404).json({ error: 'Order not found.' })
  if (existing.order_status === 'CANCELLED') {
    return res.status(400).json({ error: 'Cannot mark a cancelled order as paid.' })
  }
  db.prepare(`UPDATE orders SET payment_status = 'PAID' WHERE id = ?`).run(orderId)
  recordActivityEvent({
    actorType: 'ADMIN',
    actorName: 'Super Admin',
    actorEmail: req.superAdmin.email,
    eventType: 'COD_COLLECTED',
    summary: `Collected Rs.${existing.total_amount} for COD Order ${existing.order_number}`,
  })
  bumpCatalogVersion('order_status', `COD collected for ${existing.order_number}`)
  const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId)
  res.json({ order: mapOrderWithItems(updated) })
})

app.post('/api/admin/orders/:id/resend-email', requireSuperAdminAuth, async (req, res) => {
  const orderId = Number(req.params.id)
  const orderRow = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId)
  if (!orderRow) return res.status(404).json({ error: 'Order not found.' })
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId)
  const result = await sendOrderConfirmationEmail(orderRow, items)
  db.prepare('UPDATE orders SET email_sent = ?, email_error = ? WHERE id = ?').run(
    result.sent ? 1 : 0,
    result.error || '',
    orderId,
  )
  const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId)
  res.json({
    sent: result.sent,
    error: result.error || null,
    order: mapOrderWithItems(updated),
  })
})

app.post(
  '/api/admin/hero-banner',
  requireSuperAdminAuth,
  memoryUpload.single('image'),
  (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Select a PNG or JPG banner image.' })
      }
      const savedUrl = saveValidatedImageBuffer(req.file.buffer, req.file.originalname)
      const siteConfig = saveSiteConfig({ heroBannerUrl: savedUrl })
      bumpCatalogVersion('site_config', 'Hero banner image updated')
      res.json({ heroBannerUrl: savedUrl, siteConfig })
    } catch (err) {
      res.status(400).json({ error: err?.message || 'Unable to update hero banner.' })
    }
  },
)

app.delete('/api/admin/hero-banner', requireSuperAdminAuth, (_req, res) => {
  const siteConfig = saveSiteConfig({ heroBannerUrl: '' })
  bumpCatalogVersion('site_config', 'Hero banner cleared')
  res.json({ heroBannerUrl: '', siteConfig })
})

app.put('/api/admin/site-config', requireSuperAdminAuth, (req, res) => {
  try {
    const siteConfig = saveSiteConfig(req.body || {})
    recordActivityEvent({
      actorType: 'ADMIN',
      actorName: 'Super Admin',
      actorEmail: req.superAdmin.email,
      eventType: 'SITE_CONFIG_UPDATED',
      summary: `Super Admin updated website theme (${siteConfig.themePreset}) & frontend controls`,
    })
    bumpCatalogVersion('site_config', 'Website theme & frontend settings updated')
    res.json({ siteConfig })
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Unable to save website settings.' })
  }
})

app.post('/api/admin/site-config/reset', requireSuperAdminAuth, (req, res) => {
  const siteConfig = resetSiteConfig()
  recordActivityEvent({
    actorType: 'ADMIN',
    actorName: 'Super Admin',
    actorEmail: req.superAdmin.email,
    eventType: 'SITE_CONFIG_RESET',
    summary: 'Super Admin reset website theme and frontend controls to defaults',
  })
  bumpCatalogVersion('site_config', 'Website theme & settings reset to default')
  res.json({ siteConfig })
})

app.post(
  '/api/admin/site-config/logo',
  requireSuperAdminAuth,
  memoryUpload.single('image'),
  (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Select a PNG or JPG logo image.' })
      }
      const savedUrl = saveValidatedImageBuffer(req.file.buffer, req.file.originalname)
      const siteConfig = saveSiteConfig({ customLogoUrl: savedUrl })
      bumpCatalogVersion('site_config', 'Pharmacy logo updated')
      res.json({ customLogoUrl: savedUrl, siteConfig })
    } catch (err) {
      res.status(400).json({ error: err?.message || 'Unable to upload logo.' })
    }
  },
)

app.delete('/api/admin/site-config/logo', requireSuperAdminAuth, (_req, res) => {
  const siteConfig = saveSiteConfig({ customLogoUrl: '' })
  bumpCatalogVersion('site_config', 'Pharmacy logo reset to default')
  res.json({ customLogoUrl: '', siteConfig })
})

app.post(
  '/api/admin/site-config/gallery-slide',
  requireSuperAdminAuth,
  memoryUpload.single('image'),
  (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Select a PNG or JPG store photo.' })
      }
      const savedUrl = saveValidatedImageBuffer(req.file.buffer, req.file.originalname)
      const title =
        String(req.body?.title || 'National Supermarket Storefront View').trim().slice(0, 120) ||
        'National Supermarket Storefront View'
      const current = getSiteConfig()
      const nextSlides = [
        {
          id: `slide-${Date.now()}`,
          src: savedUrl,
          title,
          focusPos: 'center center',
        },
        ...(current.gallerySlides || []),
      ].slice(0, 12)
      const siteConfig = saveSiteConfig({ gallerySlides: nextSlides })
      bumpCatalogVersion('site_config', 'Store showcase photo added')
      res.json({ siteConfig })
    } catch (err) {
      res.status(400).json({ error: err?.message || 'Unable to upload store photo.' })
    }
  },
)

app.post('/api/admin/doctors', requireSuperAdminAuth, (req, res) => {
  try {
    const doctorsDirectory = saveDoctorEntry(req.body || {})
    bumpCatalogVersion('site_config', 'Doctors directory updated')
    res.json({ doctorsDirectory })
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Unable to save doctor entry.' })
  }
})

app.delete('/api/admin/doctors/:id', requireSuperAdminAuth, (req, res) => {
  try {
    const doctorsDirectory = deleteDoctorEntry(Number(req.params.id))
    bumpCatalogVersion('site_config', 'Doctor entry removed')
    res.json({ doctorsDirectory })
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Unable to remove doctor entry.' })
  }
})

// ─── Offline Counter POS Billing, CRM Sync & Custom Store Bill Structure ─────

function readImageDimensions(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 24) return null
  // PNG IHDR width/height at bytes 16..23
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return {
      width: buffer.readUInt32BE(16),
      height: buffer.readUInt32BE(20),
    }
  }
  // JPEG SOF0/SOF2 scan
  if (buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) {
        offset += 1
        continue
      }
      const marker = buffer[offset + 1]
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        return {
          height: buffer.readUInt16BE(offset + 5),
          width: buffer.readUInt16BE(offset + 7),
        }
      }
      const segLen = buffer.readUInt16BE(offset + 2)
      if (segLen < 2) break
      offset += 2 + segLen
    }
  }
  return null
}

function getOrCreateWalkInCrmUser(customerName, customerPhone) {
  const cleanPhone = String(customerPhone || '').replace(/\D/g, '').slice(-10)
  const cleanName = String(customerName || '').trim() || 'Walk-In Customer'
  const now = new Date().toISOString()

  if (cleanPhone.length === 10) {
    const existingByPhone = db
      .prepare('SELECT * FROM users WHERE phone = ? ORDER BY id ASC LIMIT 1')
      .get(cleanPhone)
    if (existingByPhone) {
      if (cleanName !== 'Walk-In Customer' && existingByPhone.name !== cleanName) {
        db.prepare('UPDATE users SET name = ?, last_login_at = ? WHERE id = ?').run(
          cleanName,
          now,
          existingByPhone.id,
        )
      }
      return db.prepare('SELECT * FROM users WHERE id = ?').get(existingByPhone.id)
    }

    const walkinEmail = `${cleanPhone}@walkin.pharmacy.local`
    const existingByEmail = db.prepare('SELECT * FROM users WHERE email = ?').get(walkinEmail)
    if (existingByEmail) return existingByEmail

    const hash = bcrypt.hashSync(`walkin-${cleanPhone}`, 8)
    const ins = db
      .prepare(
        `INSERT INTO users (name, email, phone, password_hash, address_line, city, state, pincode, login_count, last_login_at, created_at)
         VALUES (?, ?, ?, ?, 'Offline Counter Sale', '', 'Tamil Nadu', '602024', 1, ?, ?)`,
      )
      .run(cleanName, walkinEmail, cleanPhone, hash, now, now)
    return db.prepare('SELECT * FROM users WHERE id = ?').get(Number(ins.lastInsertRowid))
  }

  const counterEmail = 'counter@walkin.pharmacy.local'
  const counterUser = db.prepare('SELECT * FROM users WHERE email = ?').get(counterEmail)
  if (counterUser) return counterUser

  const hash = bcrypt.hashSync('counter-walkin', 8)
  const ins = db
    .prepare(
      `INSERT INTO users (name, email, phone, password_hash, address_line, city, state, pincode, login_count, last_login_at, created_at)
       VALUES ('Walk-In Counter', ?, '', ?, 'Offline Counter Sale', '', 'Tamil Nadu', '602024', 1, ?, ?)`,
    )
    .run(counterEmail, hash, now, now)
  return db.prepare('SELECT * FROM users WHERE id = ?').get(Number(ins.lastInsertRowid))
}

function createOfflineCounterOrder(body = {}, actorEmail = 'admin') {
  const rawItems = Array.isArray(body.items) ? body.items : []
  if (rawItems.length === 0) {
    throw new Error('Add at least one medicine to generate a counter bill.')
  }

  const customerName = String(body.customerName || 'Walk-In Customer').trim() || 'Walk-In Customer'
  const customerPhone = String(body.customerPhone || '').replace(/\D/g, '').slice(-10)
  const doctorName = String(body.doctorName || '').trim()
  const paymentMethod = String(body.paymentMethod || 'CASH_COUNTER').trim().toUpperCase()
  const crmUser = getOrCreateWalkInCrmUser(customerName, customerPhone)

  const validatedItems = []
  let subtotal = 0

  for (const entry of rawItems) {
    let product = null
    if (entry.productId) {
      product = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(entry.productId))
    } else if (entry.sku) {
      product = db.prepare('SELECT * FROM products WHERE sku = ?').get(String(entry.sku).trim())
    }
    if (!product) throw new Error('Selected medicine not found in inventory.')

    const quantity = Math.max(1, Math.floor(Number(entry.quantity || 1)))
    if (Number(product.stock) < quantity) {
      throw new Error(`Only ${product.stock} pack(s) of "${product.name}" remaining in stock.`)
    }

    const unitPrice = Number(product.price)
    const lineTotal = Math.round(unitPrice * quantity * 100) / 100
    subtotal = Math.round((subtotal + lineTotal) * 100) / 100
    const sched = String(
      product.drug_schedule || (product.prescription_required ? 'H' : 'OTC'),
    ).toUpperCase()

    validatedItems.push({
      productId: Number(product.id),
      productName: product.name,
      packSize: product.pack_size,
      unitPrice,
      quantity,
      lineTotal,
      batchNumber: String(product.batch_number || ''),
      expiryDate: String(product.expiry_date || ''),
      gstPercent: product.gst_percent !== undefined ? Number(product.gst_percent) : 12,
      drugSchedule: sched,
    })
  }

  const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  const orderNumber = `POS-${dateStamp}-${crypto.randomInt(1000, 9999)}`
  const now = new Date().toISOString()

  let orderId = 0
  db.exec('BEGIN IMMEDIATE')
  try {
    const resOrder = db
      .prepare(`
        INSERT INTO orders (
          order_number, user_id, customer_name, customer_email, customer_phone,
          shipping_address, shipping_city, shipping_state, shipping_pincode,
          delivery_mode, order_channel, prescription_note, prescription_url, prescription_status, doctor_name,
          subtotal, delivery_fee, total_amount,
          payment_method, payment_status, order_status,
          razorpay_payment_id, created_at
        ) VALUES (?, ?, ?, ?, ?, 'Offline Store Counter', '', 'Tamil Nadu', '602024',
          'COUNTER_POS', 'OFFLINE', 'Counter Walk-In Sale', '', 'APPROVED', ?,
          ?, 0, ?, ?, 'PAID', 'DELIVERED', ?, ?)
      `)
      .run(
        orderNumber,
        crmUser.id,
        customerName,
        crmUser.email,
        customerPhone,
        doctorName,
        subtotal,
        subtotal,
        paymentMethod,
        `POS-${paymentMethod}`,
        now,
      )
    orderId = Number(resOrder.lastInsertRowid)

    const insertItem = db.prepare(`
      INSERT INTO order_items (
        order_id, product_id, product_name, pack_size, unit_price, quantity, line_total,
        batch_number, expiry_date, gst_percent, drug_schedule
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    const deductStmt = db.prepare(`
      UPDATE products SET stock = MAX(0, stock - ?), updated_at = ? WHERE id = ?
    `)

    for (const item of validatedItems) {
      insertItem.run(
        orderId,
        item.productId,
        item.productName,
        item.packSize,
        item.unitPrice,
        item.quantity,
        item.lineTotal,
        item.batchNumber,
        item.expiryDate,
        item.gstPercent,
        item.drugSchedule,
      )
      deductStmt.run(item.quantity, now, item.productId)
    }
    db.exec('COMMIT')
  } catch (txErr) {
    db.exec('ROLLBACK')
    throw txErr
  }

  exportDatabaseToExcelFile(ROOT_DIR)
  const todayIstPos = istDateKey()
  if (Array.isArray(body.doseSchedules) && body.doseSchedules.length > 0) {
    saveOrderDoseSchedules({
      orderId,
      orderNumber,
      customerName,
      customerPhone,
      rawSchedules: body.doseSchedules,
      todayIst: todayIstPos,
    })
  }
  recordActivityEvent({
    actorType: 'ADMIN',
    actorName: 'Offline Counter POS',
    actorEmail,
    eventType: 'OFFLINE_POS_SALE',
    summary: `Offline counter bill ${orderNumber} for ${customerName} (Rs.${subtotal.toFixed(2)})`,
  })
  bumpCatalogVersion('pos_sale', `Counter bill ${orderNumber} synced & stock reduced`)

  const finalOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId)
  const mappedPosOrder = mapOrderWithItems(finalOrder)
  scheduleAutoOrderWhatsAppTrigger(mappedPosOrder, 'http://127.0.0.1:5175', (ordNum) => {
    bumpCatalogVersion('whatsapp_sent', `Counter receipt ${ordNum} auto-sent to WhatsApp`)
  })
  return mappedPosOrder
}

app.post('/api/admin/billing/pos-order', requireSuperAdminAuth, (req, res) => {
  try {
    const order = createOfflineCounterOrder(req.body || {}, req.superAdmin.email)
    res.status(201).json({ order })
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Unable to create counter bill.' })
  }
})

// External Offline Store CRM / POS Sync Webhook (accepts Admin Bearer token)
app.post('/api/crm/offline-sale', requireSuperAdminAuth, (req, res) => {
  try {
    const order = createOfflineCounterOrder(req.body || {}, req.superAdmin.email)
    res.status(201).json({ synced: true, order })
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Unable to sync offline sale.' })
  }
})

app.post(
  '/api/admin/billing/sample-bill',
  requireSuperAdminAuth,
  memoryUpload.single('image'),
  (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Select a PNG or JPG image of your shop bill.' })
      }
      const savedUrl = saveValidatedImageBuffer(req.file.buffer, req.file.originalname)
      const dims = readImageDimensions(req.file.buffer)
      const current = getSiteConfig()
      const curBt = current.billTemplate || {}
      let detectedStyle = curBt.billStyle || 'CASH_MEMO_RULED'
      if (dims && dims.height > 0) {
        const ratio = dims.width / dims.height
        detectedStyle = ratio < 0.66 ? 'THERMAL_RECEIPT' : 'CASH_MEMO_RULED'
      }

      const siteConfig = saveSiteConfig({
        billTemplate: {
          ...curBt,
          sampleBillImageUrl: savedUrl,
          billStyle: detectedStyle,
        },
      })
      bumpCatalogVersion('site_config', 'Offline bill sample structure updated')
      res.json({ sampleBillImageUrl: savedUrl, detectedStyle, siteConfig })
    } catch (err) {
      res.status(400).json({ error: err?.message || 'Unable to upload bill image.' })
    }
  },
)

app.delete('/api/admin/billing/sample-bill', requireSuperAdminAuth, (_req, res) => {
  const current = getSiteConfig()
  const siteConfig = saveSiteConfig({
    billTemplate: {
      ...(current.billTemplate || {}),
      sampleBillImageUrl: '',
    },
  })
  bumpCatalogVersion('site_config', 'Sample bill cleared')
  res.json({ siteConfig })
})

app.post(
  '/api/admin/billing/stamp',
  requireSuperAdminAuth,
  memoryUpload.single('image'),
  (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Select a PNG or JPG stamp/signature image.' })
      }
      const savedUrl = saveValidatedImageBuffer(req.file.buffer, req.file.originalname)
      const current = getSiteConfig()
      const siteConfig = saveSiteConfig({
        billTemplate: {
          ...(current.billTemplate || {}),
          stampImageUrl: savedUrl,
        },
      })
      bumpCatalogVersion('site_config', 'Bill stamp updated')
      res.json({ stampImageUrl: savedUrl, siteConfig })
    } catch (err) {
      res.status(400).json({ error: err?.message || 'Unable to upload stamp.' })
    }
  },
)

app.delete('/api/admin/billing/stamp', requireSuperAdminAuth, (_req, res) => {
  const current = getSiteConfig()
  const siteConfig = saveSiteConfig({
    billTemplate: {
      ...(current.billTemplate || {}),
      stampImageUrl: '',
    },
  })
  bumpCatalogVersion('site_config', 'Bill stamp cleared')
  res.json({ siteConfig })
})

app.patch('/api/admin/prescriptions/:id/review', requireSuperAdminAuth, (req, res) => {
  const rxId = Number(req.params.id)
  const existing = db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(rxId)
  if (!existing) return res.status(404).json({ error: 'Prescription record not found.' })

  const nextStatus = String(req.body?.status || '').trim().toUpperCase()
  if (!['APPROVED', 'REJECTED', 'PENDING_REVIEW'].includes(nextStatus)) {
    return res.status(400).json({ error: 'Choose APPROVED or REJECTED.' })
  }

  const doctorName = String(req.body?.doctorName ?? existing.doctor_name ?? '').trim().slice(0, 120)
  const pharmacistNotes = String(
    req.body?.pharmacistNotes ?? existing.pharmacist_notes ?? '',
  )
    .trim()
    .slice(0, 300)
  const now = new Date().toISOString()

  db.prepare(`
    UPDATE prescriptions
    SET status = ?, doctor_name = ?, pharmacist_notes = ?, reviewed_by = ?, reviewed_at = ?
    WHERE id = ?
  `).run(nextStatus, doctorName, pharmacistNotes, req.superAdmin.email, now, rxId)

  if (existing.order_id) {
    db.prepare(`
      UPDATE orders
      SET prescription_status = ?, doctor_name = CASE WHEN ? != '' THEN ? ELSE doctor_name END
      WHERE id = ?
    `).run(nextStatus, doctorName, doctorName, Number(existing.order_id))
  }

  recordActivityEvent({
    actorType: 'ADMIN',
    actorName: 'Registered Pharmacist',
    actorEmail: req.superAdmin.email,
    eventType: nextStatus === 'APPROVED' ? 'RX_APPROVED' : 'RX_REJECTED',
    summary: `Pharmacist marked ${existing.rx_number} (${existing.customer_name}) as ${nextStatus}${doctorName ? ` - Dr. ${doctorName.replace(/^Dr\.?\s*/i, '')}` : ''}`,
  })
  bumpCatalogVersion('rx', `Prescription ${existing.rx_number} ${nextStatus}`)

  const updated = db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(rxId)
  res.json({ prescription: mapPrescriptionRow(updated) })
})

app.put('/api/admin/settings/compliance', requireSuperAdminAuth, (req, res) => {
  const drugLicenseNo = String(req.body?.drugLicenseNo || '').trim().slice(0, 100)
  const siteConfig = saveSiteConfig({ drugLicenseNo })
  recordActivityEvent({
    actorType: 'ADMIN',
    actorName: 'Super Admin',
    actorEmail: req.superAdmin.email,
    eventType: 'LICENSE_UPDATED',
    summary: `Updated Retail Drug License (Form 20/21): ${drugLicenseNo || 'Cleared'}`,
  })
  bumpCatalogVersion('site_config', 'Drug License updated')
  res.json({ drugLicenseNo: siteConfig.drugLicenseNo, siteConfig })
})

app.put('/api/admin/smtp', requireSuperAdminAuth, (req, res) => {
  const host = String(req.body?.host || '').trim()
  const port = Number(req.body?.port || 587)
  const user = String(req.body?.user || '').trim()
  const pass = String(req.body?.pass || '').trim()
  const from = String(req.body?.from || '').trim()

  if (!host || !user || !from) {
    return res.status(400).json({ error: 'SMTP Host, Username, and Sender Email are required.' })
  }

  setSetting('smtp_host', host)
  setSetting('smtp_port', String(port))
  setSetting('smtp_user', user)
  if (pass) setSetting('smtp_pass', pass)
  setSetting('smtp_from', from)

  const cfg = getEffectiveSmtpConfig()
  res.json({
    smtp: {
      host: cfg.host,
      port: cfg.port,
      user: cfg.user,
      hasPassword: Boolean(cfg.pass),
      from: cfg.from,
      configured: cfg.configured,
    },
  })
})

app.post('/api/admin/smtp/test', requireSuperAdminAuth, async (req, res) => {
  try {
    const recipient = String(req.body?.recipient || req.superAdmin.email).trim()
    if (!recipient) return res.status(400).json({ error: 'Recipient email is required.' })
    const result = await sendTestSmtpEmail(recipient)
    res.json(result)
  } catch (err) {
    res.status(400).json({ error: err?.message || 'SMTP test failed.' })
  }
})

app.post('/api/bills/save-png', async (req, res) => {
  try {
    const safeOrderNum = String(req.body?.orderNumber || '')
      .trim()
      .replace(/[^A-Za-z0-9_-]/g, '')
    const pngDataUrl = String(req.body?.pngDataUrl || '')
    const customerPhone = String(req.body?.customerPhone || '').replace(/\D/g, '').slice(-10)

    if (!safeOrderNum || !pngDataUrl.startsWith('data:image/png;base64,')) {
      return res.status(400).json({ error: 'Valid orderNumber and PNG image data are required.' })
    }

    const base64Body = pngDataUrl.slice('data:image/png;base64,'.length)
    const imgBuf = Buffer.from(base64Body, 'base64')
    const billsDir = path.join(UPLOADS_DIR, 'bills')
    fs.mkdirSync(billsDir, { recursive: true })
    const destFile = path.join(billsDir, `Bill-${safeOrderNum}.png`)
    fs.writeFileSync(destFile, imgBuf)
    const billImageUrl = `/uploads/bills/Bill-${safeOrderNum}.png`

    // Auto-Trigger: The moment the Receipt PNG is stored on the server, auto-dispatch it to the patient's WhatsApp!
    let autoWhatsAppSent = false
    let autoWhatsAppChannel = ''
    const existingOrderRow = db
      .prepare('SELECT * FROM orders WHERE order_number = ?')
      .get(safeOrderNum)
    if (existingOrderRow) {
      const mappedOrder = mapOrderWithItems(existingOrderRow)
      const clientOrigin = String(req.headers.origin || 'http://127.0.0.1:5175')
      const autoOut = await autoDispatchStoredReceiptToWhatsApp({
        order: mappedOrder,
        pngBuffer: imgBuf,
        clientOrigin,
        forceResend: false,
        onSentCallback: (ordNum, ch) => {
          bumpCatalogVersion('whatsapp_sent', `Receipt ${ordNum} auto-sent via ${ch}`)
        },
      })
      autoWhatsAppSent = Boolean(autoOut.sent)
      autoWhatsAppChannel = autoOut.channel || ''
    }

    res.json({
      saved: true,
      billImageUrl,
      autoWhatsAppSent,
      autoWhatsAppChannel,
    })
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Unable to save bill PNG.' })
  }
})

app.get('/api/bills/public/:orderNumber', (req, res) => {
  const safeOrderNum = String(req.params.orderNumber || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '')
  if (!safeOrderNum) return res.status(400).json({ error: 'Order number required.' })

  const orderRow = db.prepare('SELECT * FROM orders WHERE order_number = ?').get(safeOrderNum)
  if (!orderRow) return res.status(404).json({ error: 'Bill not found.' })

  const order = mapOrderWithItems(orderRow)
  const productInfoStmt = db.prepare(
    'SELECT generic_name, usage_notes, category, dosage_form FROM products WHERE id = ?',
  )
  const itemGuides = order.items.map((it) => {
    const pRow = productInfoStmt.get(it.productId)
    return {
      ...it,
      genericName: pRow?.generic_name || '',
      usageNotes: pRow?.usage_notes || '',
      category: pRow?.category || '',
      dosageForm: pRow?.dosage_form || '',
    }
  })

  const billPngDisk = path.join(UPLOADS_DIR, 'bills', `Bill-${safeOrderNum}.png`)
  const billImageUrl = fs.existsSync(billPngDisk) ? `/uploads/bills/Bill-${safeOrderNum}.png` : ''
  const orderDoseSchedules = db
    .prepare('SELECT * FROM dose_schedules WHERE order_number = ? ORDER BY id ASC')
    .all(safeOrderNum)
    .map(mapDoseScheduleRow)

  res.json({
    order,
    itemGuides,
    doseSchedules: orderDoseSchedules,
    billImageUrl,
    siteConfig: getSiteConfig(),
  })
})

app.post('/api/admin/dose-schedules', requireSuperAdminAuth, (req, res) => {
  const customerName = String(req.body?.customerName || 'Customer').trim() || 'Customer'
  const customerPhone = String(req.body?.customerPhone || '').replace(/\D/g, '').slice(-10)
  const medicineName = String(req.body?.medicineName || '').trim()
  const morning = Boolean(req.body?.morning)
  const afternoon = Boolean(req.body?.afternoon)
  const night = Boolean(req.body?.night)
  const foodTiming =
    String(req.body?.foodTiming || 'AFTER_FOOD').toUpperCase() === 'BEFORE_FOOD'
      ? 'BEFORE_FOOD'
      : 'AFTER_FOOD'
  const durationDays = Math.max(1, Math.min(90, Math.floor(Number(req.body?.durationDays) || 5)))

  if (customerPhone.length !== 10) {
    return res.status(400).json({ error: 'Enter a valid 10-digit customer mobile number.' })
  }
  if (!medicineName) {
    return res.status(400).json({ error: 'Enter tablet or medicine name.' })
  }
  if (!morning && !afternoon && !night) {
    return res.status(400).json({ error: 'Select at least one slot (Morning, Afternoon, or Night).' })
  }

  const todayIst = istDateKey()
  const ids = saveOrderDoseSchedules({
    orderNumber: String(req.body?.orderNumber || 'MANUAL'),
    customerName,
    customerPhone,
    todayIst,
    rawSchedules: [
      {
        medicineName,
        morning,
        afternoon,
        night,
        foodTiming,
        durationDays,
      },
    ],
  })
  bumpCatalogVersion('dose_reminder', `Added ${durationDays}-day reminder for ${customerName}`)
  const created = db.prepare('SELECT * FROM dose_schedules WHERE id = ?').get(ids[0])
  res.status(201).json({ schedule: mapDoseScheduleRow(created) })
})

app.post('/api/admin/dose-schedules/:id/send-now', requireSuperAdminAuth, async (req, res) => {
  try {
    const out = await triggerDoseScheduleReminderNow(
      Number(req.params.id),
      String(req.body?.slot || ''),
    )
    bumpCatalogVersion('dose_reminder', 'Dose reminder sent')
    res.json(out)
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Unable to trigger reminder.' })
  }
})

app.delete('/api/admin/dose-schedules/:id', requireSuperAdminAuth, (req, res) => {
  db.prepare('UPDATE dose_schedules SET active = 0 WHERE id = ?').run(Number(req.params.id))
  bumpCatalogVersion('dose_reminder', 'Dose schedule stopped')
  res.json({ stopped: true })
})

app.put('/api/admin/whatsapp-config', requireSuperAdminAuth, (req, res) => {
  const saved = saveWhatsAppConfig({
    provider: req.body?.provider,
    phoneNumberId: req.body?.phoneNumberId,
    accessToken: req.body?.accessToken,
    webhookUrl: req.body?.webhookUrl,
  })
  res.json({
    whatsappConfig: {
      provider: saved.provider,
      phoneNumberId: saved.phoneNumberId,
      hasAccessToken: saved.hasAccessToken,
      webhookUrl: saved.webhookUrl,
      configured: saved.configured,
      baileys: saved.baileys,
    },
  })
})

app.get('/api/admin/whatsapp/status', requireSuperAdminAuth, (_req, res) => {
  const saved = getWhatsAppConfig()
  res.json({
    whatsappConfig: {
      provider: saved.provider,
      phoneNumberId: saved.phoneNumberId,
      hasAccessToken: saved.hasAccessToken,
      webhookUrl: saved.webhookUrl,
      configured: saved.configured,
      baileys: saved.baileys,
    },
  })
})

app.post('/api/admin/whatsapp/connect-qr', requireSuperAdminAuth, async (req, res) => {
  try {
    const baileys = await startBaileysSession({
      wipeExisting: Boolean(req.body?.fresh !== false),
    })
    res.json({ baileys })
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Unable to start WhatsApp QR session.' })
  }
})

app.post('/api/admin/whatsapp/disconnect', requireSuperAdminAuth, async (_req, res) => {
  const baileys = await disconnectBaileysSession()
  res.json({ baileys })
})

app.post('/api/admin/whatsapp/test-send', requireSuperAdminAuth, async (req, res) => {
  try {
    const phone = String(req.body?.phone || '').replace(/\D/g, '').slice(-10)
    if (phone.length !== 10) {
      return res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' })
    }
    const siteCfg = getSiteConfig()
    const msg = `*${siteCfg.pharmacyNameEn} (${siteCfg.pharmacyNameTa})*\nWhatsApp Auto-Receipt System Connected Successfully! Bills & 5-day dose reminders will now dispatch automatically.`
    const out = await dispatchWhatsAppMessage(phone, msg)
    res.json(out)
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Test message failed.' })
  }
})

app.post('/api/admin/orders/:id/send-whatsapp-receipt', requireSuperAdminAuth, async (req, res) => {
  try {
    const orderRow = db.prepare('SELECT * FROM orders WHERE id = ?').get(Number(req.params.id))
    if (!orderRow) return res.status(404).json({ error: 'Receipt not found.' })
    const mapped = mapOrderWithItems(orderRow)
    const clientOrigin = String(req.headers.origin || 'http://127.0.0.1:5175')
    const out = await autoDispatchStoredReceiptToWhatsApp({
      order: mapped,
      pngBuffer: null,
      clientOrigin,
      forceResend: true,
      onSentCallback: (ordNum, ch) => {
        bumpCatalogVersion('whatsapp_sent', `Receipt ${ordNum} sent via ${ch}`)
      },
    })
    res.json(out)
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Unable to send WhatsApp receipt.' })
  }
})

app.post('/api/sos', (req, res) => {
  const customerName = String(req.body?.customerName || '').trim()
  const customerPhone = String(req.body?.customerPhone || '').replace(/\D/g, '').slice(-10)
  const address = String(req.body?.address || '').trim()
  const pincode = String(req.body?.pincode || '602024').replace(/\D/g, '').slice(0, 6) || '602024'
  const emergencyType = String(req.body?.emergencyType || 'URGENT_MEDICINE').trim().slice(0, 80)
  const medicinesNeeded = String(req.body?.medicinesNeeded || '').trim().slice(0, 300)

  if (!customerName || customerName.length < 2) {
    return res.status(400).json({ error: 'Enter patient or caller name.' })
  }
  if (customerPhone.length !== 10) {
    return res.status(400).json({ error: 'Enter a valid 10-digit emergency contact number.' })
  }
  if (!address || address.length < 4) {
    return res.status(400).json({ error: 'Enter delivery address or landmark for 15-min dispatch.' })
  }

  const sosNumber = `SOS-${crypto.randomInt(1000, 9999)}`
  const now = new Date().toISOString()

  const ins = db
    .prepare(`
      INSERT INTO sos_requests (
        sos_number, patient_name, patient_phone, address_line, pincode,
        emergency_type, medicines_needed, status, dispatched_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'OPEN_URGENT', '', ?)
    `)
    .run(
      sosNumber,
      customerName,
      customerPhone,
      address,
      pincode,
      emergencyType,
      medicinesNeeded,
      now,
    )

  recordActivityEvent({
    actorType: 'CUSTOMER',
    actorName: customerName,
    actorEmail: '',
    eventType: 'SOS_EMERGENCY',
    summary: `15-Min SOS ${sosNumber}: ${customerName} (${customerPhone}) - ${emergencyType} - ${medicinesNeeded || 'Urgent call'}`,
  })
  bumpCatalogVersion('sos_emergency', `SOS ${sosNumber} from ${customerName}`)

  const created = db.prepare('SELECT * FROM sos_requests WHERE id = ?').get(Number(ins.lastInsertRowid))
  res.status(201).json({ sos: mapSosRow(created) })
})

app.get('/api/admin/sos', requireSuperAdminAuth, (_req, res) => {
  const rows = db.prepare('SELECT * FROM sos_requests ORDER BY id DESC LIMIT 40').all()
  res.json({ sosRequests: rows.map(mapSosRow) })
})

app.patch('/api/admin/sos/:id', requireSuperAdminAuth, (req, res) => {
  const sosId = Number(req.params.id)
  const existing = db.prepare('SELECT * FROM sos_requests WHERE id = ?').get(sosId)
  if (!existing) return res.status(404).json({ error: 'SOS alert not found.' })

  const nextStatus = String(req.body?.status || 'DISPATCHED_15M').trim().toUpperCase()
  const dispatchedAt =
    nextStatus === 'RESOLVED' || nextStatus === 'DISPATCHED_15M'
      ? new Date().toISOString()
      : existing.dispatched_at || ''

  db.prepare(`
    UPDATE sos_requests
    SET status = ?, dispatched_at = ?
    WHERE id = ?
  `).run(nextStatus, dispatchedAt, sosId)

  recordActivityEvent({
    actorType: 'ADMIN',
    actorName: 'Super Admin',
    actorEmail: req.superAdmin.email,
    eventType: 'SOS_UPDATED',
    summary: `SOS ${existing.sos_number} (${existing.patient_name}) marked ${nextStatus}`,
  })
  bumpCatalogVersion('sos_emergency', `SOS ${existing.sos_number} ${nextStatus}`)

  const updated = db.prepare('SELECT * FROM sos_requests WHERE id = ?').get(sosId)
  res.json({ sos: mapSosRow(updated) })
})

// Seamless .jpg/.png -> .webp fallback for optimized image assets + aggressive HTTP caching
app.use('/images', (req, res, next) => {
  res.setHeader('Cache-Control', 'public, max-age=604800')
  if (/\.(jpe?g|png)$/i.test(req.path)) {
    const webpRel = req.path.replace(/\.(jpe?g|png)$/i, '.webp')
    const prodFile = path.join(DIST_DIR, 'images', webpRel)
    const pubFile = path.join(ROOT_DIR, 'public', 'images', webpRel)
    const target = fs.existsSync(prodFile) ? prodFile : fs.existsSync(pubFile) ? pubFile : ''
    if (target) {
      res.type('image/webp')
      return res.sendFile(target)
    }
  }
  return next()
})

if (fs.existsSync(DIST_DIR)) {
  app.use(
    express.static(DIST_DIR, {
      maxAge: '7d',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-cache')
        }
      },
    }),
  )
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next()
    res.sendFile(path.join(DIST_DIR, 'index.html'))
  })
}

const PORT = Number(process.env.PORT || 4060)
const HOST = process.env.HOST || '0.0.0.0'
app.listen(PORT, HOST, () => {
  console.log(`[National Supermarket API] Running at http://${HOST}:${PORT}`)
})
