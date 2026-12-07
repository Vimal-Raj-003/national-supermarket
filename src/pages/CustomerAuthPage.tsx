import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useStore } from '../context/StoreContext'
import { apiRequest } from '../lib/api'
import type { CustomerUser } from '../types'

interface CustomerAuthPageProps {
  mode: 'login' | 'register'
}

interface SendOtpResponse {
  sent: boolean
  phone: string
  isExistingUser: boolean
  existingName: string
  expiresInSeconds: number
  sandboxOtp?: string
}

export function CustomerAuthPage({ mode }: CustomerAuthPageProps) {
  const isRegister = mode === 'register'
  const { customer, loginCustomer, notify } = useStore()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const redirectTarget = searchParams.get('redirect') || '/'

  const [authMethod, setAuthMethod] = useState<'otp' | 'email'>(isRegister ? 'email' : 'otp')

  // OTP state
  const [otpPhone, setOtpPhone] = useState('')
  const [otpCode, setOtpCode] = useState('')
  const [otpName, setOtpName] = useState('')
  const [otpSentInfo, setOtpSentInfo] = useState<SendOtpResponse | null>(null)

  // Email & Password state
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setAuthMethod(isRegister ? 'email' : 'otp')
    setError('')
  }, [isRegister])

  useEffect(() => {
    if (customer) {
      navigate(redirectTarget, { replace: true })
    }
  }, [customer, navigate, redirectTarget])

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    const cleanPhone = otpPhone.replace(/\D/g, '').slice(-10)
    if (cleanPhone.length !== 10) {
      setError('Enter a valid 10-digit mobile number.')
      return
    }
    setSubmitting(true)
    try {
      const res = await apiRequest<SendOtpResponse>('/api/auth/send-otp', {
        method: 'POST',
        body: { phone: cleanPhone },
      })
      setOtpSentInfo(res)
      if (res.sandboxOtp) {
        setOtpCode(res.sandboxOtp)
      }
      if (res.existingName && !otpName) {
        setOtpName(res.existingName)
      }
      notify(`OTP sent to +91 ${cleanPhone}`, 'success')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send OTP.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const res = await apiRequest<{ token: string; user: CustomerUser }>('/api/auth/verify-otp', {
        method: 'POST',
        body: {
          phone: otpPhone.replace(/\D/g, '').slice(-10),
          otp: otpCode.replace(/\D/g, '').slice(0, 6),
          name: otpName.trim(),
        },
      })
      loginCustomer(res.token, res.user)
      notify(`Welcome, ${res.user.name}!`, 'success')
      navigate(redirectTarget, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid OTP.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)

    try {
      const endpoint = isRegister ? '/api/auth/register' : '/api/auth/login'
      const payload = isRegister ? { name, email, phone, password } : { email, password }

      const data = await apiRequest<{ token: string; user: CustomerUser }>(endpoint, {
        method: 'POST',
        body: payload,
      })

      loginCustomer(data.token, data.user)
      notify(isRegister ? `Welcome, ${data.user.name}!` : `Welcome back, ${data.user.name}!`, 'success')
      navigate(redirectTarget, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-card-wrap">
      <section className="auth-card" aria-labelledby="auth-heading">
        <div className="auth-mode-tabs" role="tablist" aria-label="Sign in method">
          <button
            type="button"
            role="tab"
            aria-selected={authMethod === 'otp'}
            className={`auth-mode-tab ${authMethod === 'otp' ? 'active' : ''}`}
            onClick={() => {
              setAuthMethod('otp')
              setError('')
            }}
          >
            1-Click Mobile OTP
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={authMethod === 'email'}
            className={`auth-mode-tab ${authMethod === 'email' ? 'active' : ''}`}
            onClick={() => {
              setAuthMethod('email')
              setError('')
            }}
          >
            Email &amp; Password
          </button>
        </div>

        <h1 id="auth-heading">
          {authMethod === 'otp'
            ? 'Mobile OTP Sign In (மொபைல் உள்நுழைவு)'
            : isRegister
              ? 'Create Account'
              : 'Email Sign In'}
        </h1>

        {error && (
          <div className="alert-banner alert-error" role="alert">
            {error}
          </div>
        )}

        {authMethod === 'otp' ? (
          !otpSentInfo ? (
            <form onSubmit={handleRequestOtp} className="stacked-form">
              <div className="form-field">
                <label htmlFor="otp-phone">10-Digit Mobile Number (மொபைல் எண்) *</label>
                <input
                  id="otp-phone"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  required
                  placeholder="e.g. 9840012345"
                  value={otpPhone}
                  onChange={(e) => setOtpPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                />
              </div>

              <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
                {submitting ? 'Sending OTP...' : 'Get 6-Digit OTP'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="stacked-form">
              {otpSentInfo.sandboxOtp && (
                <div className="otp-instant-banner">
                  <span>
                    OTP for <strong>+91 {otpSentInfo.phone}</strong>:{' '}
                    <code>{otpSentInfo.sandboxOtp}</code>
                  </span>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => setOtpCode(otpSentInfo.sandboxOtp || '')}
                  >
                    Auto-Filled
                  </button>
                </div>
              )}

              {!otpSentInfo.isExistingUser && (
                <div className="form-field">
                  <label htmlFor="otp-name">Your Name (பெயர்)</label>
                  <input
                    id="otp-name"
                    type="text"
                    placeholder="Enter your name"
                    value={otpName}
                    onChange={(e) => setOtpName(e.target.value)}
                  />
                </div>
              )}

              <div className="form-field">
                <label htmlFor="otp-code">6-Digit OTP *</label>
                <input
                  id="otp-code"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  placeholder="Enter 6-digit OTP"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                />
              </div>

              <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
                {submitting ? 'Verifying...' : 'Verify OTP & Sign In'}
              </button>

              <button
                type="button"
                className="btn btn-ghost btn-sm btn-block"
                onClick={() => {
                  setOtpSentInfo(null)
                  setOtpCode('')
                }}
              >
                Change Mobile Number
              </button>
            </form>
          )
        ) : (
          <>
            <form onSubmit={handleEmailSubmit} className="stacked-form">
              {isRegister && (
                <div className="form-field">
                  <label htmlFor="cust-name">Full Name *</label>
                  <input
                    id="cust-name"
                    type="text"
                    required
                    autoComplete="name"
                    placeholder="e.g. Karthik Subramanian"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
              )}

              <div className="form-field">
                <label htmlFor="cust-email">Email Address *</label>
                <input
                  id="cust-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              {isRegister && (
                <div className="form-field">
                  <label htmlFor="cust-phone">Mobile Number</label>
                  <input
                    id="cust-phone"
                    type="tel"
                    autoComplete="tel"
                    placeholder="10-digit mobile number"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
              )}

              <div className="form-field">
                <label htmlFor="cust-pass">Password *</label>
                <div className="password-input-row">
                  <input
                    id="cust-pass"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete={isRegister ? 'new-password' : 'current-password'}
                    placeholder={isRegister ? 'Minimum 6 characters' : 'Enter your password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-password-toggle"
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>

              <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
                {submitting ? 'Please wait...' : isRegister ? 'Create Account' : 'Sign In'}
              </button>
            </form>

            <div className="auth-switch-footer">
              {isRegister ? (
                <span>
                  Already have an account?{' '}
                  <Link to={`/login?redirect=${encodeURIComponent(redirectTarget)}`}>Sign in</Link>
                </span>
              ) : (
                <span>
                  New customer?{' '}
                  <Link to={`/register?redirect=${encodeURIComponent(redirectTarget)}`}>
                    Create account
                  </Link>
                </span>
              )}
            </div>
          </>
        )}
      </section>
    </main>
  )
}
