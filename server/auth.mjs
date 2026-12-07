import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'

function getJwtSecret() {
  return process.env.JWT_SECRET || 'vimscare-fallback-dev-secret-change-me'
}

export function getSuperAdminCredentials() {
  const email = (process.env.SUPER_ADMIN_EMAIL || '').trim()
  const password = process.env.SUPER_ADMIN_PASSWORD || ''
  return { email, password }
}

function safeStringEqual(a, b) {
  const bufA = Buffer.from(String(a), 'utf8')
  const bufB = Buffer.from(String(b), 'utf8')
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

export function verifySuperAdminCredentials(inputEmail, inputPassword) {
  const { email, password } = getSuperAdminCredentials()
  if (!email || !password) return false
  const emailMatches = safeStringEqual(
    String(inputEmail || '').trim().toLowerCase(),
    email.toLowerCase(),
  )
  const passwordMatches = safeStringEqual(String(inputPassword || ''), password)
  return emailMatches && passwordMatches
}

export function signUserToken(user) {
  return jwt.sign(
    {
      role: 'customer',
      sub: String(user.id),
      email: user.email,
      name: user.name,
    },
    getJwtSecret(),
    { expiresIn: '7d' },
  )
}

export function signSuperAdminToken(email) {
  return jwt.sign(
    {
      role: 'super_admin',
      email: email.trim().toLowerCase(),
    },
    getJwtSecret(),
    { expiresIn: '12h' },
  )
}

function extractBearerToken(req) {
  const header = req.headers.authorization || ''
  if (!header.startsWith('Bearer ')) return null
  return header.slice(7).trim()
}

export function requireCustomerAuth(req, res, next) {
  const token = extractBearerToken(req)
  if (!token) {
    return res.status(401).json({ error: 'Please sign in with your customer email and password to continue.' })
  }
  try {
    const payload = jwt.verify(token, getJwtSecret())
    if (payload.role !== 'customer' || !payload.sub) {
      return res.status(403).json({ error: 'Customer account session required.' })
    }
    req.customer = {
      id: Number(payload.sub),
      email: payload.email,
      name: payload.name,
    }
    next()
  } catch {
    return res.status(401).json({ error: 'Your session expired. Please sign in again.' })
  }
}

export function requireSuperAdminAuth(req, res, next) {
  const token = extractBearerToken(req)
  if (!token) {
    return res.status(401).json({ error: 'Super Admin authentication required.' })
  }
  try {
    const payload = jwt.verify(token, getJwtSecret())
    const { email } = getSuperAdminCredentials()
    if (
      payload.role !== 'super_admin' ||
      !email ||
      String(payload.email || '').toLowerCase() !== email.toLowerCase()
    ) {
      return res.status(403).json({ error: 'Access restricted to the single authorized Super Admin account.' })
    }
    req.superAdmin = { email }
    next()
  } catch {
    return res.status(401).json({ error: 'Super Admin session expired. Please sign in again.' })
  }
}
