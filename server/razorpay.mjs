import crypto from 'node:crypto'

export function getRazorpayConfig() {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim()
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim()
  return {
    keyId,
    keySecret,
    configured: Boolean(keyId && keySecret),
    mode: keyId.startsWith('rzp_live_') ? 'LIVE' : keyId ? 'TEST' : 'UNCONFIGURED',
  }
}

function getBasicAuthHeader() {
  const { keyId, keySecret, configured } = getRazorpayConfig()
  if (!configured) {
    throw new Error('Online payment gateway credentials are not configured on the server.')
  }
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`
}

export async function createRazorpayOrder({ amountInRupees, receipt, notes = {} }) {
  const { keyId } = getRazorpayConfig()
  const authHeader = getBasicAuthHeader()

  const amountPaise = Math.round(Number(amountInRupees) * 100)
  if (!Number.isFinite(amountPaise) || amountPaise < 100) {
    throw new Error('Minimum payable order total is Rs. 1.00.')
  }

  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      payment_capture: 1,
      receipt: String(receipt).slice(0, 40),
      notes,
    }),
  })

  const data = await response.json().catch(() => ({}))
  if (!response.ok || !data.id) {
    const reason =
      data?.error?.description ||
      data?.error?.reason ||
      `Payment order initialization failed (${response.status})`
    throw new Error(reason)
  }

  return {
    razorpayOrderId: data.id,
    amountPaise: data.amount,
    currency: data.currency || 'INR',
    keyId,
  }
}

/**
 * Official Hosted Payment Link API (POST /v1/payment_links).
 * Used automatically when browsing from localhost/127.0.0.1 so Razorpay's website-whitelist
 * check on client-side checkout.js does not block live test/real UPI payments!
 */
export async function createHostedPaymentLink({
  amountInRupees,
  referenceId,
  description,
  customer,
  callbackUrl,
}) {
  const authHeader = getBasicAuthHeader()
  const amountPaise = Math.round(Number(amountInRupees) * 100)
  if (!Number.isFinite(amountPaise) || amountPaise < 100) {
    throw new Error('Minimum payable order total is Rs. 1.00.')
  }

  const cleanPhone = String(customer.phone || '').replace(/\D/g, '').slice(-10)

  const response = await fetch('https://api.razorpay.com/v1/payment_links', {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      accept_partial: false,
      reference_id: String(referenceId).slice(0, 40),
      description: String(description || `Order ${referenceId}`).slice(0, 120),
      customer: {
        name: String(customer.name || 'Customer').slice(0, 60),
        email: String(customer.email || '').trim(),
        ...(cleanPhone.length === 10 ? { contact: `+91${cleanPhone}` } : {}),
      },
      notify: {
        sms: false,
        email: false,
      },
      reminder_enable: false,
      callback_url: callbackUrl,
      callback_method: 'get',
    }),
  })

  const data = await response.json().catch(() => ({}))
  if (!response.ok || !data.id || !data.short_url) {
    const reason =
      data?.error?.description ||
      data?.error?.reason ||
      `Hosted payment page creation failed (${response.status})`
    throw new Error(reason)
  }

  return {
    paymentLinkId: data.id,
    shortUrl: data.short_url,
    amountPaise: data.amount,
    currency: data.currency || 'INR',
  }
}

export function verifyRazorpayPaymentSignature({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
}) {
  const { keySecret, configured } = getRazorpayConfig()
  if (!configured || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return false
  }

  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex')

  const expectedBuf = Buffer.from(expected, 'utf8')
  const receivedBuf = Buffer.from(String(razorpaySignature), 'utf8')
  if (expectedBuf.length !== receivedBuf.length) return false
  return crypto.timingSafeEqual(expectedBuf, receivedBuf)
}

export function verifyPaymentLinkSignature({
  paymentLinkId,
  paymentLinkReferenceId,
  paymentLinkStatus,
  razorpayPaymentId,
  razorpaySignature,
}) {
  const { keySecret, configured } = getRazorpayConfig()
  if (
    !configured ||
    !paymentLinkId ||
    !paymentLinkReferenceId ||
    !paymentLinkStatus ||
    !razorpayPaymentId ||
    !razorpaySignature
  ) {
    return false
  }

  const payload = `${paymentLinkId}|${paymentLinkReferenceId}|${paymentLinkStatus}|${razorpayPaymentId}`
  const expected = crypto.createHmac('sha256', keySecret).update(payload).digest('hex')

  const expectedBuf = Buffer.from(expected, 'utf8')
  const receivedBuf = Buffer.from(String(razorpaySignature), 'utf8')
  if (expectedBuf.length !== receivedBuf.length) return false
  return crypto.timingSafeEqual(expectedBuf, receivedBuf)
}

export async function fetchGatewayPaymentDetails(paymentId) {
  const authHeader = getBasicAuthHeader()
  const res = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
    { headers: { Authorization: authHeader } },
  )
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, data }
}

export async function fetchGatewayOrderPayments(gatewayOrderId) {
  const authHeader = getBasicAuthHeader()
  const res = await fetch(
    `https://api.razorpay.com/v1/orders/${encodeURIComponent(gatewayOrderId)}/payments`,
    { headers: { Authorization: authHeader } },
  )
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, items: Array.isArray(data.items) ? data.items : [] }
}
