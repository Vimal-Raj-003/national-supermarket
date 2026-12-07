import nodemailer from 'nodemailer'
import { db, getSetting } from './db.mjs'
import { getSiteConfig } from './siteConfig.mjs'

export function getEffectiveSmtpConfig() {
  const host = getSetting(
    'smtp_host',
    process.env.SMTP_HOST || 'email-smtp.ap-south-1.amazonaws.com',
  ).trim()
  const port = Number(getSetting('smtp_port', process.env.SMTP_PORT || '587')) || 587
  const user = getSetting('smtp_user', process.env.SMTP_USER || '').trim()
  const pass = getSetting('smtp_pass', process.env.SMTP_PASS || '').trim()
  const from = getSetting(
    'smtp_from',
    process.env.SMTP_FROM || process.env.SUPER_ADMIN_EMAIL || 'orders@nationalsupermarket.in',
  ).trim()

  return {
    host,
    port,
    user,
    pass,
    from,
    configured: Boolean(host && user && pass && from),
  }
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function logEmailAttempt({ orderId = null, recipient, subject, status, providerResponse }) {
  db.prepare(`
    INSERT INTO email_logs (order_id, recipient, subject, status, provider_response, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    orderId,
    recipient,
    subject,
    status,
    String(providerResponse || '').slice(0, 500),
    new Date().toISOString(),
  )
}

export async function sendOrderConfirmationEmail(order, items) {
  const cfg = getEffectiveSmtpConfig()
  const site = getSiteConfig()
  const storeEn = site.pharmacyNameEn || 'National Supermarket'
  const storeTa = site.pharmacyNameTa || 'நேஷனல் சூப்பர் மார்க்கெட்'
  const storePhone = site.phoneDisplay || '99432 00746'
  const storeAddress = site.addressFull || ''
  const storeGstin = site.gstin || ''
  const storeHours = site.storeHours || 'Mon - Sun: 10:00 AM - 10:30 PM'
  const subject = `Order Confirmed: ${order.order_number} | ${storeEn} (${storeTa})`

  if (!cfg.configured) {
    const msg =
      'SMTP credentials incomplete; configure SMTP Host, Username, Password, and Verified Sender Email.'
    logEmailAttempt({
      orderId: order.id,
      recipient: order.customer_email,
      subject,
      status: 'FAILED',
      providerResponse: msg,
    })
    return { sent: false, error: msg }
  }

  const rowsHtml = items
    .map(
      (item) => `
      <tr>
        <td style="padding:11px 12px;border-bottom:1px solid #e6e2da;color:#0a0a0a;font-size:14px;">
          <strong>${escapeHtml(item.product_name)}</strong><br/>
          <span style="color:#6b6860;font-size:12px;">${escapeHtml(item.pack_size)}</span>
        </td>
        <td style="padding:11px 12px;border-bottom:1px solid #e6e2da;text-align:center;font-size:14px;color:#0a0a0a;">
          ${Number(item.quantity)}
        </td>
        <td style="padding:11px 12px;border-bottom:1px solid #e6e2da;text-align:right;font-size:14px;color:#0a0a0a;">
          Rs. ${Number(item.unit_price).toFixed(2)}
        </td>
        <td style="padding:11px 12px;border-bottom:1px solid #e6e2da;text-align:right;font-weight:700;font-size:14px;color:#0a0a0a;">
          Rs. ${Number(item.line_total).toFixed(2)}
        </td>
      </tr>`,
    )
    .join('')

  const headerMetaParts = [`Helpline: ${storePhone}`, storeHours]
  if (storeGstin) headerMetaParts.unshift(`GSTIN: ${storeGstin}`)

  const footerParts = [storeEn]
  if (storeAddress) footerParts.push(storeAddress)
  footerParts.push(`Call/WhatsApp: ${storePhone}`)

  const html = `
    <div style="font-family:'Segoe UI',Arial,sans-serif;background:#f8f7f4;padding:24px;color:#0a0a0a;">
      <div style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #e6e2da;border-radius:12px;overflow:hidden;box-shadow:0 12px 32px rgba(10,10,10,0.08);">
        <div style="background:#0a0a0a;color:#ffffff;padding:26px 24px;border-bottom:2px solid #b89352;">
          <div style="font-size:11px;letter-spacing:0.14em;font-weight:700;color:#d4af37;">${escapeHtml(storeEn.toUpperCase())} • ${escapeHtml(storeTa)}</div>
          <h1 style="margin:8px 0 0;font-size:22px;font-weight:700;font-family:Georgia,serif;">Your Order is Confirmed</h1>
          <div style="font-size:12px;margin-top:6px;color:#d4d0c8;">${escapeHtml(headerMetaParts.join(' • '))}</div>
        </div>
        <div style="padding:24px;">
          <p style="margin:0 0 16px;font-size:15px;line-height:1.55;">
            Hello <strong>${escapeHtml(order.customer_name)}</strong>, thank you for shopping with <strong>${escapeHtml(storeEn)}</strong>! Your order has been confirmed and our team is packing your farm-fresh groceries for Free Home Delivery.
          </p>
          <div style="background:#f8f7f4;border:1px solid #e6e2da;border-radius:8px;padding:14px 16px;margin-bottom:20px;font-size:13px;line-height:1.65;">
            <div><strong>Order Number:</strong> ${escapeHtml(order.order_number)}</div>
            <div><strong>Payment Mode / Ref:</strong> ${escapeHtml(order.payment_method || 'ONLINE')} (${escapeHtml(order.razorpay_payment_id || order.payment_status || 'CONFIRMED')})</div>
            <div><strong>Order Status:</strong> ${escapeHtml(order.order_status)}</div>
            <div><strong>Delivery Address:</strong> ${escapeHtml(order.shipping_address)}${order.shipping_city ? `, ${escapeHtml(order.shipping_city)}` : ''}${order.shipping_state ? `, ${escapeHtml(order.shipping_state)}` : ''}${order.shipping_pincode ? ` - ${escapeHtml(order.shipping_pincode)}` : ''}</div>
          </div>

          <table style="width:100%;border-collapse:collapse;margin-bottom:18px;">
            <thead>
              <tr style="background:#f8f7f4;">
                <th style="padding:10px 12px;text-align:left;font-size:12px;color:#5c5953;border-bottom:1.5px solid #0a0a0a;">Grocery Item</th>
                <th style="padding:10px 12px;text-align:center;font-size:12px;color:#5c5953;border-bottom:1.5px solid #0a0a0a;">Qty</th>
                <th style="padding:10px 12px;text-align:right;font-size:12px;color:#5c5953;border-bottom:1.5px solid #0a0a0a;">Unit Price</th>
                <th style="padding:10px 12px;text-align:right;font-size:12px;color:#5c5953;border-bottom:1.5px solid #0a0a0a;">Amount</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>

          <div style="text-align:right;font-size:17px;font-weight:800;color:#0a0a0a;padding-top:8px;">
            Net Total: Rs. ${Number(order.total_amount).toFixed(2)}
          </div>

          <hr style="border:none;border-top:1px solid #e6e2da;margin:20px 0;" />
          <p style="margin:0;color:#6b6860;font-size:12px;line-height:1.5;">
            ${escapeHtml(footerParts.join(' • '))}
          </p>
        </div>
      </div>
    </div>
  `

  const textLines = [
    `${storeEn} (${storeTa}) - Grocery Order Confirmation (${order.order_number})`,
    `Hello ${order.customer_name},`,
    `Thank you for ordering from ${storeEn}! Your groceries are being packed fresh.`,
    '',
    'Items Ordered:',
    ...items.map(
      (i) =>
        `- ${i.product_name} (${i.pack_size}) x ${i.quantity} = Rs. ${Number(i.line_total).toFixed(2)}`,
    ),
    '',
    `Net Total: Rs. ${Number(order.total_amount).toFixed(2)} (${order.payment_status})`,
    `Delivery Address: ${order.shipping_address}${order.shipping_city ? `, ${order.shipping_city}` : ''}`,
    `Store Helpline: ${storePhone}${storeGstin ? ` | GSTIN: ${storeGstin}` : ''}`,
  ].join('\n')

  try {
    const transporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.port === 465,
      auth: {
        user: cfg.user,
        pass: cfg.pass,
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 12000,
    })

    const info = await transporter.sendMail({
      from: `"${storeEn}" <${cfg.from}>`,
      to: order.customer_email,
      subject,
      text: textLines,
      html,
    })

    logEmailAttempt({
      orderId: order.id,
      recipient: order.customer_email,
      subject,
      status: 'SENT',
      providerResponse: info.response || info.messageId || 'Accepted by SMTP server',
    })

    return { sent: true, messageId: info.messageId }
  } catch (err) {
    const errMsg = err?.message || 'SMTP transmission failed'
    logEmailAttempt({
      orderId: order.id,
      recipient: order.customer_email,
      subject,
      status: 'FAILED',
      providerResponse: errMsg,
    })
    return { sent: false, error: errMsg }
  }
}

export async function sendTestSmtpEmail(recipientEmail) {
  const cfg = getEffectiveSmtpConfig()
  const site = getSiteConfig()
  const storeEn = site.pharmacyNameEn || 'National Supermarket'
  const subject = `SMTP Verification Test | ${storeEn}`
  if (!cfg.configured) {
    throw new Error('SMTP configuration is incomplete.')
  }

  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.port === 465,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 12000,
  })

  try {
    const info = await transporter.sendMail({
      from: `"${storeEn}" <${cfg.from}>`,
      to: recipientEmail,
      subject,
      text: `Your ${storeEn} SMTP gateway (${cfg.host}:${cfg.port}) is connected and delivering order confirmation emails.`,
    })
    logEmailAttempt({
      orderId: null,
      recipient: recipientEmail,
      subject,
      status: 'SENT',
      providerResponse: info.response || info.messageId || 'Sent',
    })
    return { sent: true, messageId: info.messageId, response: info.response }
  } catch (err) {
    logEmailAttempt({
      orderId: null,
      recipient: recipientEmail,
      subject,
      status: 'FAILED',
      providerResponse: err?.message || 'SMTP error',
    })
    throw err
  }
}
