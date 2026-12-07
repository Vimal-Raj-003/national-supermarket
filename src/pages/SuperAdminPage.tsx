import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CheckShieldIcon,
  CloseIcon,
  PharmacyCrossIcon,
  SearchIcon,
  UploadTrayIcon,
} from '../components/Icons'
import { AdminBillingPanel } from '../components/AdminBillingPanel'
import { WebsiteThemeControlPanel } from '../components/WebsiteThemeControlPanel'
import { useStore } from '../context/StoreContext'
import {
  apiRequest,
  formatRupees,
  getSuperAdminToken,
  setSuperAdminToken,
} from '../lib/api'
import {
  buildWhatsApp27DayRefillUrl,
  buildWhatsAppBillShareUrl,
} from '../lib/drugSafetyEngine'
import type { AdminDashboardData, DailySalesPoint, Product } from '../types'

// Exact Ordered Super Admin Pages Requested by Owner:
// 1. Daily Sales & Buyers (Executive Visual Analytics Dashboard)
// 2. Stock & Balance (Flexible +5 / Custom Qty Restock + Excel Sync)
// 3. Add Medicine & GST (Clean Medicine Form + 2-Step Sheet Access Approval + Hero Image)
// 4. Active Carts
// 5. Email Settings
// 6. Email Logins (Final)
type AdminPageKey =
  | 'sales'
  | 'stock'
  | 'catalog'
  | 'billing'
  | 'rx'
  | 'carts'
  | 'website'
  | 'smtp'
  | 'logins'

const ADMIN_PAGES: Array<{ key: AdminPageKey; label: string; subtitle: string; code: string }> = [
  { key: 'sales', label: 'Daily Sales', subtitle: '', code: 'DS' },
  { key: 'stock', label: 'Stock & Balance', subtitle: '', code: 'SB' },
  { key: 'catalog', label: 'Add Medicine', subtitle: '', code: 'AM' },
  { key: 'billing', label: 'Billing', subtitle: '', code: 'BL' },
  { key: 'rx', label: 'Prescriptions', subtitle: '', code: 'RX' },
  { key: 'carts', label: 'Active Carts', subtitle: '', code: 'AC' },
  { key: 'website', label: 'Website & Theme', subtitle: '', code: 'WT' },
  { key: 'smtp', label: 'Email', subtitle: '', code: 'EM' },
  { key: 'logins', label: 'Logins', subtitle: '', code: 'LG' },
]

const CATEGORY_OPTIONS = [
  'Baby Care',
  'Nutritional Drinks & Supplements',
  'Women Care',
  'Personal Care',
  'Ayurveda',
  'Health Devices',
  'Home Essentials',
  'Health Condition',
]

const DOSAGE_FORMS = [
  'Tablet',
  'Capsule',
  'Chewable Tablet',
  'Syrup',
  'Powder Sachet',
  'Topical Gel',
  'Liquid',
  'Drops',
  'Injection',
  'Device',
]

const GST_RATES = ['0', '5', '12', '18']
const DONUT_PALETTE = ['#1d4ed8', '#0284c7', '#e11d48', '#4f46e5', '#d97706', '#7c3aed']

interface ProductFormState {
  sku: string
  name: string
  genericName: string
  category: string
  dosageForm: string
  packSize: string
  price: string
  mrp: string
  gstPercent: string
  stock: string
  batchNumber: string
  expiryDate: string
  drugSchedule: string
  manufacturer: string
  prescriptionRequired: boolean
  featured: boolean
  description: string
  usageNotes: string
}

const EMPTY_FORM: ProductFormState = {
  sku: '',
  name: '',
  genericName: '',
  category: 'Fever & Pain',
  dosageForm: 'Tablet',
  packSize: 'Strip of 15 Tablets',
  price: '',
  mrp: '',
  gstPercent: '12',
  stock: '50',
  batchNumber: '',
  expiryDate: '2027-12-31',
  drugSchedule: 'OTC',
  manufacturer: '',
  prescriptionRequired: false,
  featured: true,
  description: '',
  usageNotes: '',
}

function formatIstDateTime(iso: string) {
  if (!iso) return '-'
  return new Date(iso).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  })
}

function formatDurationSpent(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0))
  if (s < 60) return `${s}s`
  const mins = Math.floor(s / 60)
  const rem = s % 60
  if (mins < 60) return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`
  const hrs = Math.floor(mins / 60)
  return `${hrs}h ${mins % 60}m`
}

function formatTodayBannerDate() {
  return new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  })
}

function extractEditableGoogleSheetUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim()
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/)
  if (match) {
    return `https://docs.google.com/spreadsheets/d/${match[1]}/edit`
  }
  return trimmed
}

function InteractiveRevenueTrendChart({
  series,
  rangeDays,
}: {
  series: DailySalesPoint[]
  rangeDays: 7 | 14
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const visible = useMemo(() => series.slice(-rangeDays), [series, rangeDays])

  const svgW = 640
  const svgH = 225
  const padL = 48
  const padR = 18
  const padT = 22
  const padB = 38
  const plotW = svgW - padL - padR
  const plotH = svgH - padT - padB

  const maxVal = useMemo(() => {
    let m = 0
    for (const d of visible) {
      m = Math.max(m, d.revenue, d.attemptedValue || 0)
    }
    return m > 0 ? Math.max(20, Math.ceil((m * 1.2) / 10) * 10) : 100
  }, [visible])

  const points = useMemo(() => {
    const count = Math.max(1, visible.length)
    return visible.map((d, idx) => {
      const x =
        count === 1 ? padL + plotW / 2 : padL + (idx / (count - 1)) * plotW
      const revY = padT + plotH - (d.revenue / maxVal) * plotH
      const attVal = d.attemptedValue || 0
      const attH = (attVal / maxVal) * plotH
      const attY = padT + plotH - attH
      return { x, revY, attY, attH, day: d }
    })
  }, [visible, maxVal, plotW, plotH])

  const linePath = useMemo(() => {
    if (points.length === 0) return ''
    return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.revY.toFixed(1)}`).join(' ')
  }, [points])

  const areaPath = useMemo(() => {
    if (points.length === 0) return ''
    const first = points[0]
    const last = points[points.length - 1]
    const baseY = padT + plotH
    return `${linePath} L ${last.x.toFixed(1)} ${baseY} L ${first.x.toFixed(1)} ${baseY} Z`
  }, [linePath, points, plotH])

  const activePoint =
    hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : points[points.length - 1]

  return (
    <div className="analytics-chart-wrap">
      {activePoint && (
        <div className="chart-live-readout">
          <div>
            <span className="chart-date-pill">
              {activePoint.day.fullDateLabel || activePoint.day.label}
            </span>
          </div>
          <div className="chart-legend-metrics">
            <span className="legend-dot-item">
              <i className="dot-paid" /> Paid: <strong>{formatRupees(activePoint.day.revenue)}</strong>
            </span>
            <span className="legend-dot-item">
              <i className="dot-attempt" /> Order Activity:{' '}
              <strong>
                {activePoint.day.attemptsCount || 0} ({formatRupees(activePoint.day.attemptedValue || 0)})
              </strong>
            </span>
            <span className="legend-dot-item">
              Buyers: <strong>{activePoint.day.buyersCount}</strong>
            </span>
          </div>
        </div>
      )}

      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="analytics-svg-chart"
        role="img"
        aria-label="Daily sales revenue and order activity chart"
      >
        <defs>
          <linearGradient id="sapphireAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1d4ed8" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {[0, 0.5, 1].map((ratio, idx) => {
          const y = padT + plotH - ratio * plotH
          const val = Math.round(ratio * maxVal)
          return (
            <g key={idx}>
              <line
                x1={padL}
                y1={y}
                x2={svgW - padR}
                y2={y}
                stroke="var(--border-color)"
                strokeDasharray={idx === 0 ? undefined : '4 4'}
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="10.5"
                fill="var(--ink-secondary)"
              >
                ₹{val}
              </text>
            </g>
          )
        })}

        {/* Order Activity Columns */}
        {points.map((p, idx) => {
          const barW = rangeDays === 7 ? 24 : 14
          const minVisualH = (p.day.attemptsCount || 0) > 0 ? Math.max(12, p.attH) : 3
          const barY = padT + plotH - minVisualH
          return (
            <rect
              key={`bar-${p.day.date}`}
              x={p.x - barW / 2}
              y={barY}
              width={barW}
              height={minVisualH}
              rx={4}
              fill={
                (p.day.attemptsCount || 0) > 0
                  ? 'rgba(29, 78, 216, 0.24)'
                  : 'var(--bg-subtle)'
              }
              onMouseEnter={() => setHoverIdx(idx)}
            />
          )
        })}

        {/* Paid Revenue Smooth Area + Line */}
        {areaPath && <path d={areaPath} fill="url(#sapphireAreaGrad)" />}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke="var(--brand-primary)"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Interactive Nodes + X-Axis Date Labels */}
        {points.map((p, idx) => {
          const isSelected = activePoint?.day.date === p.day.date
          const showLabel = rangeDays === 7 || idx % 2 === 0 || idx === points.length - 1
          return (
            <g
              key={`pt-${p.day.date}`}
              className="chart-hit-group"
              onMouseEnter={() => setHoverIdx(idx)}
            >
              <rect
                x={p.x - 18}
                y={padT}
                width={36}
                height={plotH + 24}
                fill="transparent"
              />
              <circle
                cx={p.x}
                cy={p.revY}
                r={isSelected ? 5.5 : 3.8}
                fill="var(--bg-surface)"
                stroke="var(--brand-primary)"
                strokeWidth={isSelected ? 3 : 2}
              />
              {showLabel && (
                <text
                  x={p.x}
                  y={svgH - 12}
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight={isSelected ? '700' : '500'}
                  fill={isSelected ? 'var(--brand-primary)' : 'var(--ink-secondary)'}
                >
                  {p.day.label}
                </text>
              )}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

function CategoryInventoryDonut({
  items,
}: {
  items: NonNullable<AdminDashboardData['categoryBreakdown']>
}) {
  const topItems = useMemo(() => items.slice(0, 6), [items])
  const totalValue = useMemo(
    () => Math.max(1, topItems.reduce((s, c) => s + c.stockValue, 0)),
    [topItems],
  )

  const radius = 58
  const circumference = 2 * Math.PI * radius
  let cumulativeOffset = 0

  return (
    <div className="donut-diagram-grid">
      <div className="donut-svg-box">
        <svg viewBox="0 0 160 160" width="156" height="156" aria-label="Category stock diagram">
          <circle
            cx="80"
            cy="80"
            r={radius}
            fill="none"
            stroke="var(--bg-subtle)"
            strokeWidth="18"
          />
          {topItems.map((cat, idx) => {
            const share = cat.stockValue / totalValue
            const segLen = share * circumference
            const dashArray = `${segLen.toFixed(2)} ${(circumference - segLen).toFixed(2)}`
            const dashOffset = -cumulativeOffset
            cumulativeOffset += segLen
            return (
              <circle
                key={cat.category}
                cx="80"
                cy="80"
                r={radius}
                fill="none"
                stroke={DONUT_PALETTE[idx % DONUT_PALETTE.length]}
                strokeWidth="18"
                strokeDasharray={dashArray}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 80 80)"
              />
            )
          })}
          <text
            x="80"
            y="75"
            textAnchor="middle"
            fontSize="10.5"
            fill="var(--ink-secondary)"
            fontWeight="600"
          >
            Stock Value
          </text>
          <text
            x="80"
            y="94"
            textAnchor="middle"
            fontSize="13.5"
            fill="var(--ink-primary)"
            fontWeight="800"
          >
            {formatRupees(Math.round(totalValue))}
          </text>
        </svg>
      </div>

      <div className="donut-legend-list">
        {topItems.map((cat, idx) => {
          const pct = Math.round((cat.stockValue / totalValue) * 100)
          return (
            <div key={cat.category} className="donut-legend-row">
              <span
                className="donut-swatch"
                style={{ backgroundColor: DONUT_PALETTE[idx % DONUT_PALETTE.length] }}
              />
              <div className="donut-legend-meta">
                <strong>{cat.category}</strong>
                <span>
                  {cat.stockUnits} packs • {pct}%
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function SuperAdminPage() {
  const { notify } = useStore()

  const [adminEmail, setAdminEmail] = useState<string | null>(null)
  const [checkingSession, setCheckingSession] = useState<boolean>(true)
  const [loginEmail, setLoginEmail] = useState<string>('')
  const [loginPassword, setLoginPassword] = useState<string>('')
  const [showPassword, setShowPassword] = useState<boolean>(false)
  const [loginError, setLoginError] = useState<string>('')
  const [loggingIn, setLoggingIn] = useState<boolean>(false)

  const [activePage, setActivePage] = useState<AdminPageKey>('sales')
  const [activityFilter, setActivityFilter] = useState<string>('ALL')
  const [chartRange, setChartRange] = useState<7 | 14>(7)
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false)
  const [railPinned, setRailPinned] = useState<boolean>(false)
  const [railHovered, setRailHovered] = useState<boolean>(false)
  const [sheetPopoverOpen, setSheetPopoverOpen] = useState<boolean>(false)
  const [catalogExpanded, setCatalogExpanded] = useState<boolean>(false)
  const [catalogRoomSearch, setCatalogRoomSearch] = useState<string>('')
  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null)
  const [loadingData, setLoadingData] = useState<boolean>(false)
  const [dataError, setDataError] = useState<string>('')

  // Custom Restock Qty per product row in 2. Stock & Balance
  const [customRestockInputs, setCustomRestockInputs] = useState<Record<number, string>>({})

  // Product Form + PNG/JPG Upload + GST %
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [form, setForm] = useState<ProductFormState>(EMPTY_FORM)
  const [selectedImageFile, setSelectedImageFile] = useState<File | null>(null)
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string>('')
  const [savingProduct, setSavingProduct] = useState<boolean>(false)
  const [formError, setFormError] = useState<string>('')
  const [adminSearch, setAdminSearch] = useState<string>('')
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null)
  const imageInputRef = useRef<HTMLInputElement | null>(null)

  // Hero Banner Uploader
  const [uploadingBanner, setUploadingBanner] = useState<boolean>(false)
  const heroBannerInputRef = useRef<HTMLInputElement | null>(null)

  // Clean 2-Step Google Sheet Connect + Optional Sheet File Upload
  const [excelFile, setExcelFile] = useState<File | null>(null)
  const [uploadingExcel, setUploadingExcel] = useState<boolean>(false)
  const [googleSheetUrl, setGoogleSheetUrl] = useState<string>('')
  const [syncingGoogleSheet, setSyncingGoogleSheet] = useState<boolean>(false)
  const [accessRequestedPopup, setAccessRequestedPopup] = useState<boolean>(false)
  const [excelSummary, setExcelSummary] = useState<{
    createdCount: number
    updatedCount: number
    skippedCount: number
    syncedSheets?: string[]
    diagnosticNote?: string
  } | null>(null)
  const excelInputRef = useRef<HTMLInputElement | null>(null)
  const adminCatalogVerRef = useRef<number>(0)

  // Clean SMTP Form
  const [smtpForm, setSmtpForm] = useState({
    host: 'email-smtp.ap-south-1.amazonaws.com',
    port: '587',
    user: '',
    pass: '',
    from: '',
    testRecipient: '',
  })
  const [savingSmtp, setSavingSmtp] = useState<boolean>(false)
  const [testingSmtp, setTestingSmtp] = useState<boolean>(false)
  const [drugLicenseInput, setDrugLicenseInput] = useState<string>('')
  const [savingLicense, setSavingLicense] = useState<boolean>(false)
  const [rxDoctorInputs, setRxDoctorInputs] = useState<Record<number, string>>({})
  const [rxNotesInputs, setRxNotesInputs] = useState<Record<number, string>>({})
  const [reviewingRxId, setReviewingRxId] = useState<number | null>(null)

  const loadDashboard = useCallback(async (silent = false) => {
    const token = getSuperAdminToken()
    if (!token) return
    if (!silent) setLoadingData(true)
    setDataError('')
    try {
      const data = await apiRequest<AdminDashboardData>('/api/admin/dashboard', { token })
      setDashboard(data)
      if (data.excelSync?.googleSheetStatus === 'CONNECTED') {
        setAccessRequestedPopup(false)
      }
      if (!silent) {
        setGoogleSheetUrl((prev) => prev || data.excelSync?.googleSheetUrl || '')
        setDrugLicenseInput((prev) => prev || data.drugLicenseNo || '')
        setSmtpForm((prev) => ({
          host: data.smtp.host,
          port: String(data.smtp.port),
          user: data.smtp.user,
          pass: '',
          from: data.smtp.from,
          testRecipient: prev.testRecipient || data.smtp.from,
        }))
      }
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to load Super Admin data.')
    } finally {
      if (!silent) setLoadingData(false)
    }
  }, [])

  useEffect(() => {
    const verifySession = async () => {
      const token = getSuperAdminToken()
      if (!token) {
        setCheckingSession(false)
        return
      }
      try {
        const res = await apiRequest<{ admin: { email: string } }>('/api/admin/me', { token })
        setAdminEmail(res.admin.email)
        await loadDashboard()
      } catch {
        setSuperAdminToken(null)
        setAdminEmail(null)
      } finally {
        setCheckingSession(false)
      }
    }
    void verifySession()
  }, [loadDashboard])

  // Real-time SSE trigger + 4s auto-refresh so Excel & Google Sheet edits update UI immediately
  useEffect(() => {
    if (!adminEmail) return
    let es: EventSource | null = null
    try {
      es = new EventSource('/api/catalog/events')
      es.onmessage = (ev) => {
        try {
          const payload = JSON.parse(ev.data) as {
            version?: number
            source?: string
            message?: string
          }
          const nextVer = Number(payload.version || 0)
          if (adminCatalogVerRef.current === 0) {
            adminCatalogVerRef.current = nextVer
            return
          }
          if (nextVer > adminCatalogVerRef.current) {
            adminCatalogVerRef.current = nextVer
            void loadDashboard(true)
            if (payload.source === 'excel' || payload.source === 'google_sheet') {
              notify(payload.message || 'Spreadsheet stock synced live', 'success')
            }
          }
        } catch {
          // Ignore keepalive frames
        }
      }
    } catch {
      // Fallback timer below
    }

    const timer = window.setInterval(() => {
      void loadDashboard(true)
    }, 4000)
    return () => {
      if (es) es.close()
      window.clearInterval(timer)
    }
  }, [adminEmail, loadDashboard, notify])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDeleteTarget(null)
        setSidebarOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoginError('')
    setLoggingIn(true)
    try {
      const res = await apiRequest<{ token: string; admin: { email: string } }>(
        '/api/admin/login',
        {
          method: 'POST',
          body: { email: loginEmail.trim(), password: loginPassword },
        },
      )
      setSuperAdminToken(res.token)
      setAdminEmail(res.admin.email)
      setLoginPassword('')
      notify('Welcome, Super Admin', 'success')
      await loadDashboard()
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Login failed.')
    } finally {
      setLoggingIn(false)
    }
  }

  const handleAdminLogout = () => {
    const token = getSuperAdminToken()
    if (token) {
      void fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {})
    }
    setSuperAdminToken(null)
    setAdminEmail(null)
    notify('Signed out', 'info')
  }

  const handleImageSelection = (file: File | null) => {
    setFormError('')
    if (!file) {
      setSelectedImageFile(null)
      setImagePreviewUrl(editingProduct?.hasCustomImage ? editingProduct.imageUrl : '')
      return
    }
    const lowerName = file.name.toLowerCase()
    const valid =
      file.type === 'image/png' ||
      file.type === 'image/jpeg' ||
      lowerName.endsWith('.png') ||
      lowerName.endsWith('.jpg') ||
      lowerName.endsWith('.jpeg')
    if (!valid) {
      setFormError('Select a .png or .jpg image file.')
      return
    }
    setSelectedImageFile(file)
    setImagePreviewUrl(URL.createObjectURL(file))
  }

  const resetProductForm = () => {
    setEditingProduct(null)
    setForm(EMPTY_FORM)
    setSelectedImageFile(null)
    setImagePreviewUrl('')
    setFormError('')
    if (imageInputRef.current) imageInputRef.current.value = ''
  }

  const startEditingProduct = (product: Product) => {
    setActivePage('catalog')
    setEditingProduct(product)
    setForm({
      sku: product.sku,
      name: product.name,
      genericName: product.genericName,
      category: product.category,
      dosageForm: product.dosageForm,
      packSize: product.packSize,
      price: String(product.price),
      mrp: String(product.mrp),
      gstPercent: String(product.gstPercent ?? 12),
      stock: String(product.stock),
      batchNumber: product.batchNumber || '',
      expiryDate: product.expiryDate || '2027-12-31',
      drugSchedule: product.drugSchedule || (product.prescriptionRequired ? 'H' : 'OTC'),
      manufacturer: product.manufacturer,
      prescriptionRequired: product.prescriptionRequired,
      featured: product.featured,
      description: product.description,
      usageNotes: product.usageNotes,
    })
    setSelectedImageFile(null)
    setImagePreviewUrl(product.imageUrl)
    setFormError('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleSaveDrugLicense = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingLicense(true)
    try {
      const token = getSuperAdminToken()
      await apiRequest('/api/admin/settings/compliance', {
        method: 'PUT',
        token,
        body: { drugLicenseNo: drugLicenseInput.trim() },
      })
      notify('Retail Drug License saved for GST Invoices', 'success')
      await loadDashboard(true)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save Drug License', 'error')
    } finally {
      setSavingLicense(false)
    }
  }

  const handleReviewPrescription = async (rxId: number, status: 'APPROVED' | 'REJECTED') => {
    setReviewingRxId(rxId)
    try {
      const token = getSuperAdminToken()
      await apiRequest(`/api/admin/prescriptions/${rxId}/review`, {
        method: 'PATCH',
        token,
        body: {
          status,
          doctorName: rxDoctorInputs[rxId] ?? '',
          pharmacistNotes: rxNotesInputs[rxId] ?? '',
        },
      })
      notify(
        status === 'APPROVED'
          ? 'Prescription verified & approved by Pharmacist'
          : 'Prescription marked for re-upload',
        status === 'APPROVED' ? 'success' : 'info',
      )
      await loadDashboard(true)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update prescription', 'error')
    } finally {
      setReviewingRxId(null)
    }
  }

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError('')
    const numericPrice = Number(form.price)
    const numericMrp = form.mrp ? Number(form.mrp) : numericPrice
    if (!form.name.trim() || !Number.isFinite(numericPrice) || numericPrice <= 0) {
      setFormError('Enter valid medicine name and price.')
      return
    }
    if (numericMrp < numericPrice) {
      setFormError('MRP must be >= selling price.')
      return
    }

    setSavingProduct(true)
    try {
      const fd = new FormData()
      fd.append('sku', form.sku.trim())
      fd.append('name', form.name.trim())
      fd.append('genericName', form.genericName.trim())
      fd.append('category', form.category)
      fd.append('dosageForm', form.dosageForm)
      fd.append('packSize', form.packSize.trim())
      fd.append('price', String(numericPrice))
      fd.append('mrp', String(numericMrp))
      fd.append('gstPercent', form.gstPercent)
      fd.append('stock', String(Math.max(0, Math.floor(Number(form.stock) || 0))))
      fd.append('batchNumber', form.batchNumber.trim())
      fd.append('expiryDate', form.expiryDate.trim())
      fd.append('drugSchedule', form.drugSchedule)
      fd.append('manufacturer', form.manufacturer.trim())
      fd.append(
        'prescriptionRequired',
        String(form.drugSchedule !== 'OTC' || form.prescriptionRequired),
      )
      fd.append('featured', String(form.featured))
      fd.append('description', form.description.trim())
      fd.append('usageNotes', form.usageNotes.trim())

      if (selectedImageFile) fd.append('image', selectedImageFile)
      else if (editingProduct?.hasCustomImage) fd.append('imageUrl', editingProduct.imageUrl)

      const token = getSuperAdminToken()
      if (editingProduct) {
        await apiRequest(`/api/admin/products/${editingProduct.id}`, {
          method: 'PUT',
          body: fd,
          token,
          isFormData: true,
        })
        notify(`Updated ${form.name.trim()}`, 'success')
      } else {
        await apiRequest('/api/admin/products', {
          method: 'POST',
          body: fd,
          token,
          isFormData: true,
        })
        notify(`Saved ${form.name.trim()}`, 'success')
      }
      resetProductForm()
      await loadDashboard()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Save failed.')
    } finally {
      setSavingProduct(false)
    }
  }

  const handleAdjustStock = async (productId: number, nextStock: number, labelMsg?: string) => {
    try {
      await apiRequest(`/api/admin/products/${productId}/stock`, {
        method: 'PATCH',
        token: getSuperAdminToken(),
        body: { stock: Math.max(0, Math.floor(nextStock)) },
      })
      notify(labelMsg || 'Stock balance updated', 'success')
      await loadDashboard(true)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Stock update failed.', 'error')
    }
  }

  const handleCustomDeltaRestock = async (productId: number, currentStock: number) => {
    const raw = (customRestockInputs[productId] || '').trim()
    const delta = Number(raw)
    if (!raw || !Number.isFinite(delta) || delta === 0) {
      notify('Enter how many packs to add (e.g. 2, 5, 20)', 'info')
      return
    }
    const nextStock = Math.max(0, Math.floor(currentStock + delta))
    await handleAdjustStock(
      productId,
      nextStock,
      delta > 0 ? `Added +${delta} packs (Balance: ${nextStock})` : `Updated balance to ${nextStock}`,
    )
    setCustomRestockInputs((prev) => ({ ...prev, [productId]: '' }))
  }

  const confirmDeleteProduct = async () => {
    if (!deleteTarget) return
    try {
      await apiRequest(`/api/admin/products/${deleteTarget.id}`, {
        method: 'DELETE',
        token: getSuperAdminToken(),
      })
      notify(`Deleted ${deleteTarget.name}`, 'info')
      setDeleteTarget(null)
      await loadDashboard()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed.', 'error')
    }
  }

  const handleHeroBannerUpload = async (file: File | null) => {
    if (!file) return
    setUploadingBanner(true)
    try {
      const fd = new FormData()
      fd.append('image', file)
      await apiRequest('/api/admin/hero-banner', {
        method: 'POST',
        body: fd,
        token: getSuperAdminToken(),
        isFormData: true,
      })
      notify('Storefront Hero image updated!', 'success')
      if (heroBannerInputRef.current) heroBannerInputRef.current.value = ''
      await loadDashboard(true)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Banner upload failed.', 'error')
    } finally {
      setUploadingBanner(false)
    }
  }

  const handleResetHeroBanner = async () => {
    setUploadingBanner(true)
    try {
      await apiRequest('/api/admin/hero-banner', {
        method: 'DELETE',
        token: getSuperAdminToken(),
      })
      notify('Reset to pharmacy shelves hero image', 'info')
      await loadDashboard(true)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reset failed.', 'error')
    } finally {
      setUploadingBanner(false)
    }
  }

  const handleQuickExcelFilePick = async (file: File | null) => {
    if (!file) return
    setUploadingExcel(true)
    setExcelSummary(null)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await apiRequest<{
        createdCount: number
        updatedCount: number
        skippedCount: number
      }>('/api/admin/products/import-excel', {
        method: 'POST',
        body: fd,
        token: getSuperAdminToken(),
        isFormData: true,
      })
      notify(`Imported: +${res.createdCount} added, ${res.updatedCount} updated`, 'success')
      await loadDashboard(true)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Import failed.', 'error')
    } finally {
      setUploadingExcel(false)
      if (excelInputRef.current) excelInputRef.current.value = ''
    }
  }

  const handleExportExcelDownload = async () => {
    try {
      const res = await fetch('/api/admin/products/export-xlsx', {
        headers: { Authorization: `Bearer ${getSuperAdminToken() || ''}` },
      })
      if (!res.ok) throw new Error('Export failed')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'supermarket-inventory.xlsx'
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch {
      notify('Unable to download Excel file', 'error')
    }
  }

  const handleExcelUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!excelFile) return
    setUploadingExcel(true)
    setExcelSummary(null)
    try {
      const fd = new FormData()
      fd.append('file', excelFile)
      const res = await apiRequest<{
        createdCount: number
        updatedCount: number
        skippedCount: number
        syncedSheets?: string[]
        diagnosticNote?: string
      }>('/api/admin/products/import-excel', {
        method: 'POST',
        body: fd,
        token: getSuperAdminToken(),
        isFormData: true,
      })
      setExcelSummary(res)
      notify(`Sheet Synced: ${res.createdCount} added, ${res.updatedCount} updated`, 'success')
      setExcelFile(null)
      if (excelInputRef.current) excelInputRef.current.value = ''
      await loadDashboard()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Sheet import failed.', 'error')
    } finally {
      setUploadingExcel(false)
    }
  }

  const handleGoogleSheetConnect = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    const targetUrl = (googleSheetUrl || dashboard?.excelSync?.googleSheetUrl || '').trim()
    if (!targetUrl) {
      notify('Paste your Google Sheet link first', 'info')
      return
    }
    setSyncingGoogleSheet(true)
    try {
      const res = await apiRequest<{
        cleared?: boolean
        createdCount?: number
        updatedCount?: number
        skippedCount?: number
        syncedSheets?: string[]
        diagnosticNote?: string
      }>('/api/admin/products/google-sheet-sync', {
        method: 'POST',
        token: getSuperAdminToken(),
        body: { googleSheetUrl: targetUrl },
      })
      if (res.cleared) {
        setExcelSummary(null)
        notify('Disconnected Google Sheet', 'info')
      } else {
        setAccessRequestedPopup(false)
        setExcelSummary({
          createdCount: res.createdCount || 0,
          updatedCount: res.updatedCount || 0,
          skippedCount: res.skippedCount || 0,
          syncedSheets: res.syncedSheets,
          diagnosticNote: res.diagnosticNote,
        })
        notify(
          `Accepted & Connected! ${res.createdCount || 0} added, ${res.updatedCount || 0} updated`,
          'success',
        )
      }
      await loadDashboard(true)
    } catch {
      setAccessRequestedPopup(true)
      await loadDashboard(true)
    } finally {
      setSyncingGoogleSheet(false)
    }
  }

  const handleOpenSheetToApproveAccess = () => {
    const raw = (googleSheetUrl || dashboard?.excelSync?.googleSheetUrl || '').trim()
    if (!raw) return
    const editUrl = extractEditableGoogleSheetUrl(raw)
    setAccessRequestedPopup(true)
    window.open(editUrl, '_blank', 'noopener,noreferrer,width=1020,height=720')
  }

  const handleDisconnectGoogleSheet = async () => {
    setSyncingGoogleSheet(true)
    setAccessRequestedPopup(false)
    try {
      await apiRequest('/api/admin/products/google-sheet-sync', {
        method: 'POST',
        token: getSuperAdminToken(),
        body: { googleSheetUrl: '' },
      })
      setGoogleSheetUrl('')
      setExcelSummary(null)
      notify('Google Sheet disconnected', 'info')
      await loadDashboard(true)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Disconnect failed.', 'error')
    } finally {
      setSyncingGoogleSheet(false)
    }
  }

  const handleOrderStatusUpdate = async (orderId: number, orderStatus: string) => {
    try {
      await apiRequest(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        body: { orderStatus },
        token: getSuperAdminToken(),
      })
      notify(
        orderStatus === 'CANCELLED'
          ? 'Order cancelled: stock restored & removed from sales'
          : `Order marked ${orderStatus}`,
        'success',
      )
      await loadDashboard(true)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error')
    }
  }

  const handleCollectCodPayment = async (orderId: number) => {
    try {
      await apiRequest(`/api/admin/orders/${orderId}/collect-payment`, {
        method: 'PATCH',
        token: getSuperAdminToken(),
      })
      notify('COD Cash/UPI marked PAID & added to sales!', 'success')
      await loadDashboard(true)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to mark COD paid.', 'error')
    }
  }

  const lastAlertedSosIdRef = useRef<number>(0)
  useEffect(() => {
    const latestUrgent = dashboard?.sosRequests?.find((s) => s.status === 'OPEN_URGENT')
    if (latestUrgent && latestUrgent.id > lastAlertedSosIdRef.current) {
      lastAlertedSosIdRef.current = latestUrgent.id
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
        if (AudioCtx) {
          const ctx = new AudioCtx()
          const osc = ctx.createOscillator()
          const gain = ctx.createGain()
          osc.type = 'triangle'
          osc.frequency.setValueAtTime(880, ctx.currentTime)
          osc.frequency.setValueAtTime(660, ctx.currentTime + 0.18)
          gain.gain.setValueAtTime(0.08, ctx.currentTime)
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.42)
          osc.connect(gain)
          gain.connect(ctx.destination)
          osc.start()
          osc.stop(ctx.currentTime + 0.44)
        }
      } catch {
        // Browser autoplay policy fallback
      }
    }
  }, [dashboard?.sosRequests])

  const handleSosStatusUpdate = async (sosId: number, status: string) => {
    try {
      await apiRequest(`/api/admin/sos/${sosId}`, {
        method: 'PATCH',
        body: { status },
        token: getSuperAdminToken(),
      })
      notify(`SOS marked ${status}`, 'success')
      await loadDashboard(true)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'SOS update failed.', 'error')
    }
  }

  const handleResendOrderEmail = async (orderId: number) => {
    try {
      const res = await apiRequest<{ sent: boolean; error: string | null }>(
        `/api/admin/orders/${orderId}/resend-email`,
        { method: 'POST', token: getSuperAdminToken() },
      )
      if (res.sent) notify('Order email sent', 'success')
      else notify('Configure SMTP credentials in Email Settings first', 'info')
      await loadDashboard(true)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Resend failed.', 'error')
    }
  }

  const handleSaveSmtp = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingSmtp(true)
    try {
      await apiRequest('/api/admin/smtp', {
        method: 'PUT',
        body: {
          host: smtpForm.host,
          port: Number(smtpForm.port),
          user: smtpForm.user,
          pass: smtpForm.pass,
          from: smtpForm.from,
        },
        token: getSuperAdminToken(),
      })
      notify('Email settings saved', 'success')
      await loadDashboard()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed.', 'error')
    } finally {
      setSavingSmtp(false)
    }
  }

  const handleSendTestEmail = async () => {
    setTestingSmtp(true)
    try {
      await apiRequest('/api/admin/smtp/test', {
        method: 'POST',
        body: { recipient: smtpForm.testRecipient || adminEmail },
        token: getSuperAdminToken(),
      })
      notify('Test email delivered!', 'success')
      await loadDashboard(true)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Check SMTP username & password.', 'error')
      await loadDashboard(true)
    } finally {
      setTestingSmtp(false)
    }
  }

  const [stockFilter, setStockFilter] = useState<'ALL' | 'SOLD' | 'LOW'>('ALL')
  const [saAccountMenuOpen, setSaAccountMenuOpen] = useState(false)

  const filteredStockLedger = useMemo(() => {
    if (!dashboard) return []
    const q = adminSearch.trim().toLowerCase()
    let list = dashboard.stockLedger
    if (stockFilter === 'SOLD') {
      list = list.filter((p) => p.unitsSold > 0)
    } else if (stockFilter === 'LOW') {
      list = list.filter((p) => p.remainingStock <= 10)
    }
    if (q) {
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q),
      )
    }
    // Sort items with sales first so newly bought/dispensed items appear immediately at the top
    return [...list].sort((a, b) => {
      if ((b.unitsSold > 0 ? 1 : 0) !== (a.unitsSold > 0 ? 1 : 0)) {
        return (b.unitsSold > 0 ? 1 : 0) - (a.unitsSold > 0 ? 1 : 0)
      }
      return b.unitsSold - a.unitsSold || b.id - a.id
    })
  }, [dashboard, adminSearch, stockFilter])

  const gstPreviewAmount = useMemo(() => {
    const p = Number(form.price) || 0
    const g = Number(form.gstPercent) || 0
    if (p <= 0 || g <= 0) return 0
    return Math.round((p - p / (1 + g / 100)) * 100) / 100
  }, [form.price, form.gstPercent])

  if (checkingSession) {
    return (
      <div className="page-loading-shell" role="status">
        <div className="spinner" />
      </div>
    )
  }

  if (!adminEmail) {
    return (
      <div className="auth-page admin-auth-page">
        <header className="minimal-auth-header">
          <Link to="/" className="brand-mark">
            <span className="brand-icon">
              <PharmacyCrossIcon size={21} />
            </span>
            <span>
              <strong>National Supermarket</strong> Super Admin
            </span>
          </Link>
          <div className="header-actions-inline">
            <Link to="/" className="btn btn-outline btn-sm">
              Storefront
            </Link>
          </div>
        </header>

        <main className="auth-card-wrap">
          <section className="auth-card" aria-labelledby="super-admin-heading">
            <span className="clinical-tag tag-teal">Single Admin Lock</span>
            <h1 id="super-admin-heading">Super Admin Sign In</h1>
            <p className="muted-copy">
              Enter your single authorized Super Admin email and password.
            </p>

            {loginError && (
              <div className="alert-banner alert-error" role="alert">
                {loginError}
              </div>
            )}

            <form onSubmit={handleAdminLogin} className="stacked-form">
              <div className="form-field">
                <label htmlFor="admin-email">Super Admin Email</label>
                <input
                  id="admin-email"
                  type="email"
                  required
                  autoComplete="username"
                  placeholder="Admin email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                />
              </div>

              <div className="form-field">
                <label htmlFor="admin-password">Password</label>
                <div className="password-input-row">
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    placeholder="Password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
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

              <button type="submit" className="btn btn-primary btn-block" disabled={loggingIn}>
                {loggingIn ? 'Signing In...' : 'Sign In'}
              </button>
            </form>
          </section>
        </main>
      </div>
    )
  }

  const currentPageMeta = ADMIN_PAGES.find((p) => p.key === activePage) || ADMIN_PAGES[0]
  const sheetNeedsApproval =
    accessRequestedPopup || dashboard?.excelSync?.googleSheetStatus === 'RESTRICTED'

  const funnelMax = dashboard
    ? Math.max(
        1,
        dashboard.stats.totalCustomers,
        dashboard.stats.activeCartsCount,
        dashboard.stats.totalOrdersAttempts || 0,
        dashboard.stats.paidOrdersCount,
      )
    : 1

  return (
    <div className="sa-layout sa-header-only-layout">
      <div className="sa-workspace">
        <header className="sa-topbar">
          <div className="sa-topbar-left">
            <Link to="/super-admin" className="sa-brand-compact">
              <span className="brand-icon">
                <PharmacyCrossIcon size={16} />
              </span>
              <strong>Admin</strong>
            </Link>

            <nav className="sa-header-tabs" aria-label="Admin header navigation">
              {ADMIN_PAGES.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  className={`sa-header-tab-btn ${activePage === tab.key ? 'active' : ''}`}
                  onClick={() => setActivePage(tab.key)}
                >
                  {tab.label}
                </button>
              ))}
            </nav>
          </div>

          <div className="sa-topbar-right">
            <Link to="/" className="btn btn-outline btn-sm">
              Storefront
            </Link>
            <div className="single-account-menu-wrap">
              <button
                type="button"
                className="account-chip account-dropdown-btn"
                onClick={() => setSaAccountMenuOpen((prev) => !prev)}
                aria-expanded={saAccountMenuOpen}
              >
                <span className="account-initial">A</span>
                <span className="account-name-short">Admin</span>
                <span style={{ fontSize: 10, opacity: 0.7 }}>▾</span>
              </button>
              {saAccountMenuOpen && (
                <div className="account-mini-dropdown" role="menu">
                  <button
                    type="button"
                    className="account-dropdown-item"
                    role="menuitem"
                    onClick={() => {
                      setSaAccountMenuOpen(false)
                      void loadDashboard()
                    }}
                  >
                    Refresh Data
                  </button>
                  <button
                    type="button"
                    className="account-dropdown-item danger"
                    role="menuitem"
                    onClick={() => {
                      setSaAccountMenuOpen(false)
                      handleAdminLogout()
                    }}
                  >
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="sa-content">
          {dashboard?.sosRequests &&
            dashboard.sosRequests.some((s) => s.status !== 'RESOLVED') && (
              <section className="sa-sos-alarm-banner" role="alert" aria-label="15-Min Emergency SOS Alerts">
                {dashboard.sosRequests
                  .filter((s) => s.status !== 'RESOLVED')
                  .map((s) => (
                    <div key={s.id} className="sa-sos-alarm-row">
                      <div>
                        <span className="sos-live-pill">{s.sosNumber} • 15-MIN SOS</span>
                        <strong style={{ marginLeft: 8 }}>
                          {s.customerName} ({s.customerPhone})
                        </strong>
                        <span className="sa-sos-meta">
                          {s.emergencyType} • {s.medicinesNeeded || 'Urgent call requested'} •{' '}
                          {s.address} ({s.pincode})
                        </span>
                      </div>
                      <div className="button-pair">
                        <a href={`tel:+91${s.customerPhone}`} className="btn btn-outline btn-sm">
                          Call
                        </a>
                        {s.status !== 'DISPATCHED_15M' && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => void handleSosStatusUpdate(s.id, 'DISPATCHED_15M')}
                          >
                            Dispatch 15m
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => void handleSosStatusUpdate(s.id, 'RESOLVED')}
                        >
                          Resolve
                        </button>
                      </div>
                    </div>
                  ))}
              </section>
            )}

          {dataError && (
            <div className="alert-banner alert-error" role="alert">
              <span>{dataError}</span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => void loadDashboard()}
              >
                Retry
              </button>
            </div>
          )}

          {loadingData && !dashboard && (
            <div className="section-loading" role="status">
              <div className="spinner" />
            </div>
          )}

          {/* PAGE 1: VISUAL EXECUTIVE ANALYTICS DASHBOARD - DAILY SALES & BUYERS */}
          {activePage === 'sales' && dashboard && (
            <div className="sa-page-stack">
              <section className="admin-kpi-strip">
                <div className="kpi-box kpi-highlight">
                  <span className="kpi-label">Total Sales (Online + Offline)</span>
                  <strong className="kpi-value">{formatRupees(dashboard.stats.paidRevenue)}</strong>
                  <span className="kpi-sub">{dashboard.stats.paidOrdersCount} bills</span>
                </div>
                <div className="kpi-box">
                  <span className="kpi-label">Online Website Sales</span>
                  <strong className="kpi-value">
                    {formatRupees(dashboard.stats.onlineRevenue ?? dashboard.stats.paidRevenue)}
                  </strong>
                  <span className="kpi-sub">
                    {dashboard.stats.onlineOrdersCount ?? dashboard.stats.paidOrdersCount} paid
                    {(dashboard.stats.codPendingCount ?? 0) > 0
                      ? ` • ${dashboard.stats.codPendingCount} COD due (${formatRupees(dashboard.stats.codPendingRevenue || 0)})`
                      : ''}
                  </span>
                </div>
                <div className="kpi-box">
                  <span className="kpi-label">Offline Counter Sales</span>
                  <strong className="kpi-value">
                    {formatRupees(dashboard.stats.offlineRevenue ?? 0)}
                  </strong>
                  <span className="kpi-sub">
                    {dashboard.stats.offlineOrdersCount ?? 0} counter bills
                  </span>
                </div>
                <div className="kpi-box">
                  <span className="kpi-label">Today&apos;s Sales</span>
                  <strong className="kpi-value">{formatRupees(dashboard.stats.todayRevenue)}</strong>
                  <span className="kpi-sub">
                    {dashboard.stats.todayOrdersCount} bills • {dashboard.stats.todayBuyersCount} buyers
                  </span>
                </div>
              </section>

              {/* Primary Graphs & Diagrams Row */}
              <div className="dashboard-charts-grid">
                <section className="admin-panel">
                  <div className="panel-header-row">
                    <div>
                      <h2>Sales Trend</h2>
                    </div>
                    <div className="chart-range-pills" role="group" aria-label="Chart date range">
                      <button
                        type="button"
                        className={`range-pill-btn ${chartRange === 7 ? 'active' : ''}`}
                        onClick={() => setChartRange(7)}
                      >
                        7 Days
                      </button>
                      <button
                        type="button"
                        className={`range-pill-btn ${chartRange === 14 ? 'active' : ''}`}
                        onClick={() => setChartRange(14)}
                      >
                        14 Days
                      </button>
                    </div>
                  </div>

                  <InteractiveRevenueTrendChart
                    series={dashboard.dailyBreakdown}
                    rangeDays={chartRange}
                  />
                </section>

                <section className="admin-panel">
                  <h2>Department Share</h2>
                  {dashboard.categoryBreakdown && dashboard.categoryBreakdown.length > 0 ? (
                    <CategoryInventoryDonut items={dashboard.categoryBreakdown} />
                  ) : (
                    <div className="empty-state-box compact-empty">
                      <h3>No categories yet</h3>
                    </div>
                  )}

                  <hr className="divider-line" />

                  <h3 className="funnel-heading">Customer Conversion Funnel</h3>
                  <div className="conversion-funnel-bars">
                    {[
                      {
                        label: 'Email Accounts',
                        val: dashboard.stats.totalCustomers,
                        tone: '#2563eb',
                      },
                      {
                        label: 'Active Baskets',
                        val: dashboard.stats.activeCartsCount,
                        tone: '#0ea5e9',
                      },
                      {
                        label: 'Checkout Attempts',
                        val: dashboard.stats.totalOrdersAttempts || 0,
                        tone: '#d97706',
                      },
                      {
                        label: 'Paid Orders',
                        val: dashboard.stats.paidOrdersCount,
                        tone: '#1d4ed8',
                      },
                    ].map((step) => {
                      const wPct = Math.max(8, Math.round((step.val / funnelMax) * 100))
                      return (
                        <div key={step.label} className="funnel-row">
                          <div className="funnel-row-top">
                            <span>{step.label}</span>
                            <strong>{step.val}</strong>
                          </div>
                          <div className="funnel-track">
                            <div
                              className="funnel-fill"
                              style={{ width: `${wPct}%`, backgroundColor: step.tone }}
                            />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </section>
              </div>

              {/* Daily Ledger & Recent Customer Orders */}
              <div className="admin-catalog-grid">
                <section className="admin-panel">
                  <h2>Daily Date-Wise Breakdown</h2>
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Calendar Date</th>
                          <th>Buyers</th>
                          <th>Who Bought</th>
                          <th>Packs</th>
                          <th>Paid Revenue</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...dashboard.dailyBreakdown]
                          .slice(-7)
                          .reverse()
                          .map((day) => (
                            <tr key={day.date}>
                              <td>
                                <strong>{day.fullDateLabel || day.label}</strong>
                              </td>
                              <td>{day.buyersCount}</td>
                              <td>
                                {day.buyersNames.length > 0 ? day.buyersNames.join(', ') : '-'}
                              </td>
                              <td>{day.unitsSold}</td>
                              <td>
                                <strong>{formatRupees(day.revenue)}</strong>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="admin-panel">
                  <h2>Customer Purchases ({dashboard.orders.length})</h2>
                  {dashboard.orders.length === 0 ? (
                    <div className="empty-state-box compact-empty">
                      <h3>No orders yet</h3>
                    </div>
                  ) : (
                    <div className="admin-product-list">
                      {dashboard.orders.map((order) => {
                        const isCancelled = order.orderStatus === 'CANCELLED'
                        const isCodPending =
                          !isCancelled && order.paymentStatus === 'COD_PENDING'
                        const isPaid = !isCancelled && order.paymentStatus === 'PAID'
                        const isFailed = order.paymentStatus === 'FAILED'
                        return (
                          <article key={order.id} className="order-admin-card">
                            <div className="order-admin-header">
                              <div>
                                <span className="mono-pill">{order.orderNumber}</span>
                                <strong>{order.customerName}</strong>
                                <span className="muted-inline">{order.customerPhone}</span>
                              </div>
                              <span
                                className={`clinical-tag ${
                                  isCancelled || isFailed
                                    ? 'tag-rx'
                                    : isCodPending
                                      ? 'tag-cod'
                                      : isPaid
                                        ? 'tag-teal'
                                        : 'tag-neutral'
                                }`}
                              >
                                {isCancelled
                                  ? 'CANCELLED • Stock Restored'
                                  : isCodPending
                                    ? 'COD • Pay on Delivery'
                                    : isPaid
                                      ? `PAID (${order.paymentMethod || 'UPI'})`
                                      : order.paymentStatus}
                              </span>
                            </div>

                            {isFailed && order.failureReason && (
                              <div className="muted-copy" style={{ marginTop: 6 }}>
                                Note: {order.failureReason}
                              </div>
                            )}

                            <div className="order-admin-meta">
                              <span>
                                <strong>Amount:</strong> {formatRupees(order.totalAmount)}
                              </span>
                              <span>
                                <strong>Mode:</strong> {order.paymentMethod}
                              </span>
                              <span>
                                <strong>Date:</strong> {formatIstDateTime(order.createdAt)}
                              </span>
                            </div>

                            <div className="order-items-mini">
                              {order.items.map((it) => (
                                <div key={it.id} className="order-item-line">
                                  <span>
                                    {it.productName} x {it.quantity}
                                  </span>
                                  <strong>{formatRupees(it.lineTotal)}</strong>
                                </div>
                              ))}
                            </div>

                            {!isFailed && (
                              <div className="order-admin-controls" style={{ marginTop: 10 }}>
                                <select
                                  aria-label="Order status"
                                  value={order.orderStatus}
                                  onChange={(e) =>
                                    handleOrderStatusUpdate(order.id, e.target.value)
                                  }
                                >
                                  <option value="CONFIRMED">CONFIRMED</option>
                                  <option value="PACKED">PACKED</option>
                                  <option value="OUT_FOR_DELIVERY">OUT FOR DELIVERY</option>
                                  <option value="DELIVERED">DELIVERED</option>
                                  <option value="CANCELLED">CANCELLED</option>
                                </select>
                                {isCodPending && (
                                  <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    onClick={() => void handleCollectCodPayment(order.id)}
                                  >
                                    Mark COD Paid
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="btn btn-outline btn-sm"
                                  onClick={() => handleResendOrderEmail(order.id)}
                                >
                                  Resend Receipt
                                </button>
                                <a
                                  href={buildWhatsAppBillShareUrl(
                                    order,
                                    dashboard.siteConfig || ({ pharmacyNameEn: 'National Supermarket', pharmacyNameTa: 'நங்கை சூப்பர் மார்க்கெட்', whatsappNumber: '919943200746' } as never),
                                  )}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="btn btn-primary btn-sm"
                                >
                                  WhatsApp Bill &amp; Status
                                </a>
                              </div>
                            )}
                          </article>
                        )
                      })}
                    </div>
                  )}
                </section>
              </div>

              {/* Monthly Medicine Refill Tracker & 1-Click WhatsApp Reminder */}
              <section className="admin-panel">
                <div className="panel-header-row">
                  <div>
                    <h2>Monthly Grocery Refill Tracker (Regular Household Buyers)</h2>
                    <p className="muted-copy">
                      Send a 1-click WhatsApp monthly ration refill reminder to repeat supermarket customers.
                    </p>
                  </div>
                </div>

                {!dashboard.refillCandidates || dashboard.refillCandidates.length === 0 ? (
                  <div className="empty-state-box compact-empty">
                    <h3>No completed orders for refill reminders yet</h3>
                  </div>
                ) : (
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Customer</th>
                          <th>Phone</th>
                          <th>Last Groceries</th>
                          <th>Last Order</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dashboard.refillCandidates.map((rc) => {
                          const cleanPh = rc.customerPhone.replace(/\D/g, '').slice(-10)
                          return (
                            <tr key={`${rc.userId}-${rc.lastOrderNumber}`}>
                              <td>
                                <strong>{rc.customerName}</strong>
                                <div className="muted-copy">{rc.customerEmail}</div>
                              </td>
                              <td>{rc.customerPhone || '-'}</td>
                              <td>{rc.medicinesSummary}</td>
                              <td>
                                <strong>{formatRupees(rc.lastAmount)}</strong>
                                <div className="muted-copy">
                                  {rc.daysSinceLastOrder === 0
                                    ? 'Ordered today'
                                    : `${rc.daysSinceLastOrder}d ago`}
                                </div>
                              </td>
                              <td>
                                {cleanPh.length === 10 ? (
                                  <a
                                    href={buildWhatsApp27DayRefillUrl(
                                      rc.customerName,
                                      cleanPh,
                                      rc.medicinesSummary,
                                      dashboard.siteConfig?.pharmacyNameEn || 'National Supermarket',
                                    )}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="btn btn-primary btn-sm"
                                  >
                                    27-Day WhatsApp Refill
                                  </a>
                                ) : (
                                  <span className="muted-inline">No mobile</span>
                                )}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* PAGE 2: STOCK & BALANCE (+5, CUSTOM QTY RESTOCK, OUT OF STOCK & LIVE EXCEL SYNC) */}
          {activePage === 'stock' && dashboard && (
            <div className="sa-page-stack">
              <section className="admin-kpi-strip">
                <div className="kpi-box">
                  <span className="kpi-label">Listed Medicines</span>
                  <strong className="kpi-value">{dashboard.stats.totalProducts}</strong>
                  <span className="kpi-sub">Synced live with Excel</span>
                </div>
                <div className="kpi-box kpi-highlight">
                  <span className="kpi-label">Total Sold Packs</span>
                  <strong className="kpi-value">{dashboard.stats.totalUnitsSold} Packs</strong>
                  <span className="kpi-sub">Paid & dispensed</span>
                </div>
                <div className="kpi-box">
                  <span className="kpi-label">Remaining Stock Balance</span>
                  <strong className="kpi-value">
                    {dashboard.stats.totalRemainingStock} Packs
                  </strong>
                  <span className="kpi-sub">Available across store</span>
                </div>
                <div className="kpi-box">
                  <span className="kpi-label">Low / Out of Stock</span>
                  <strong className="kpi-value">
                    {dashboard.stats.lowStockProducts} Low / {dashboard.stats.outOfStockProducts} Out
                  </strong>
                  <span className="kpi-sub">Restock alerts</span>
                </div>
              </section>

              {((dashboard.stats.nearExpiryCount ?? 0) > 0 ||
                (dashboard.stats.expiredCount ?? 0) > 0) && (
                <div className="alert-banner alert-error" role="status">
                  <span>
                    <strong>Batch Expiry Alert:</strong>{' '}
                    {dashboard.stats.expiredCount ?? 0} expired batch(es) auto-blocked from sale •{' '}
                    {dashboard.stats.nearExpiryCount ?? 0} medicine(s) expiring within 60 days.
                  </span>
                </div>
              )}

              <section className="admin-panel">
                <div className="panel-header-row">
                  <div className="button-pair">
                    <h2>Stock &amp; Balance</h2>
                    {(['ALL', 'SOLD', 'LOW'] as const).map((sf) => (
                      <button
                        key={sf}
                        type="button"
                        className={`btn btn-sm ${stockFilter === sf ? 'btn-primary' : 'btn-outline'}`}
                        onClick={() => setStockFilter(sf)}
                      >
                        {sf === 'ALL'
                          ? `All (${dashboard.stockLedger.length})`
                          : sf === 'SOLD'
                            ? `Sold (${dashboard.stockLedger.filter((x) => x.unitsSold > 0).length})`
                            : `Low / Out (${dashboard.stockLedger.filter((x) => x.remainingStock <= 10).length})`}
                      </button>
                    ))}
                  </div>
                  <div className="search-field-inline">
                    <SearchIcon size={16} />
                    <input
                      type="search"
                      aria-label="Filter stock ledger"
                      placeholder="Search medicine..."
                      value={adminSearch}
                      onChange={(e) => setAdminSearch(e.target.value)}
                    />
                  </div>
                </div>

                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Medicine</th>
                        <th>Price (GST)</th>
                        <th>Sold (Online / Offline)</th>
                        <th>Balance</th>
                        <th>Restock</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredStockLedger.map((item) => {
                        const nearExp =
                          item.daysToExpiry !== null &&
                          item.daysToExpiry !== undefined &&
                          item.daysToExpiry >= 0 &&
                          item.daysToExpiry <= 60
                        return (
                          <tr key={item.id}>
                            <td>
                              <div className="ledger-med-cell">
                                <img src={item.imageUrl} alt={item.name} className="ledger-thumb" />
                                <div>
                                  <strong>{item.name}</strong>
                                  <div className="muted-copy">{item.packSize}</div>
                                </div>
                              </div>
                            </td>
                            <td>
                              <strong>{formatRupees(item.price)}</strong>
                              <div className="muted-copy">GST {item.gstPercent ?? 12}%</div>
                            </td>
                            <td>
                              <strong>{item.unitsSold}</strong>
                              <div className="muted-copy">
                                Online: {item.onlineUnitsSold ?? item.unitsSold} • Offline:{' '}
                                {item.offlineUnitsSold ?? 0}
                              </div>
                            </td>
                            <td>
                              <span
                                className={`stock-pill ${item.remainingStock === 0 ? 'out' : item.remainingStock <= 10 ? 'low' : 'ok'}`}
                              >
                                {item.remainingStock === 0
                                  ? 'Out of Stock'
                                  : `${item.remainingStock} left`}
                              </span>
                            </td>
                            <td>
                              <div className="custom-restock-bar">
                                <button
                                  type="button"
                                  className="btn btn-outline btn-sm"
                                  onClick={() =>
                                    void handleAdjustStock(
                                      item.id,
                                      item.remainingStock + 5,
                                      `Added +5 packs to ${item.name}`,
                                    )
                                  }
                                >
                                  +5
                                </button>

                              <div className="custom-qty-inline">
                                <input
                                  type="number"
                                  step="1"
                                  aria-label={`Custom packs to add for ${item.name}`}
                                  placeholder="+Qty"
                                  value={customRestockInputs[item.id] || ''}
                                  onChange={(e) =>
                                    setCustomRestockInputs((prev) => ({
                                      ...prev,
                                      [item.id]: e.target.value,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault()
                                      void handleCustomDeltaRestock(item.id, item.remainingStock)
                                    }
                                  }}
                                />
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() =>
                                    void handleCustomDeltaRestock(item.id, item.remainingStock)
                                  }
                                >
                                  Add
                                </button>
                              </div>

                              {item.remainingStock > 0 && (
                                <button
                                  type="button"
                                  className="btn btn-danger-outline btn-sm"
                                  onClick={() =>
                                    void handleAdjustStock(
                                      item.id,
                                      0,
                                      `Marked ${item.name} Out of Stock`,
                                    )
                                  }
                                >
                                  Out
                                </button>
                              )}

                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => startEditingProduct(item)}
                              >
                                Edit
                              </button>
                            </div>
                          </td>
                        </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* PAGE 3: CLEAN FULL-WIDTH ADD MEDICINE + COMPACT SHEET BAR + COLLAPSIBLE SAVED CATALOG */}
          {activePage === 'catalog' && dashboard && (
            <div className="sa-page-stack">
              <section className="admin-panel add-medicine-wide-panel">
                <div className="panel-header-row compact-catalog-topbar">
                  <div className="button-pair">
                    <h2>{editingProduct ? `Edit: ${editingProduct.name}` : 'Add Medicine'}</h2>
                    {editingProduct && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={resetProductForm}
                      >
                        Cancel
                      </button>
                    )}
                  </div>

                  {/* Compact Right-Side Sheet / Import / Export Toolbar */}
                  <div className="compact-sheet-toolbar">
                    <label htmlFor="quick-excel-import" className="btn btn-outline btn-sm">
                      {uploadingExcel ? 'Importing...' : 'Import Excel'}
                    </label>
                    <input
                      ref={excelInputRef}
                      id="quick-excel-import"
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      className="sr-only-input"
                      onChange={(e) => void handleQuickExcelFilePick(e.target.files?.[0] || null)}
                    />

                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => void handleExportExcelDownload()}
                    >
                      Export Excel
                    </button>

                    {dashboard.excelSync?.googleSheetStatus === 'CONNECTED' ? (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={syncingGoogleSheet}
                        onClick={() => void handleDisconnectGoogleSheet()}
                      >
                        Disconnect Sheet
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={`btn btn-sm ${sheetPopoverOpen ? 'btn-primary' : 'btn-outline'}`}
                        onClick={() => setSheetPopoverOpen((prev) => !prev)}
                      >
                        Connect Sheet
                      </button>
                    )}
                  </div>
                </div>

                {sheetPopoverOpen && (
                  <form onSubmit={handleGoogleSheetConnect} className="sheet-mini-bar">
                    <input
                      type="url"
                      placeholder="Google Sheet URL..."
                      value={googleSheetUrl}
                      onChange={(e) => setGoogleSheetUrl(e.target.value)}
                      aria-label="Google Sheet URL"
                    />
                    <button
                      type="submit"
                      className="btn btn-primary btn-sm"
                      disabled={syncingGoogleSheet}
                    >
                      {syncingGoogleSheet ? 'Connecting...' : 'Connect'}
                    </button>
                    {(dashboard.excelSync?.googleSheetUrl || googleSheetUrl) && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => void handleDisconnectGoogleSheet()}
                      >
                        Disconnect
                      </button>
                    )}
                  </form>
                )}

                {formError && (
                  <div className="alert-banner alert-error" role="alert">
                    {formError}
                  </div>
                )}

                <form onSubmit={handleSaveProduct} className="wide-medicine-form">
                  <div className="wide-med-top-grid">
                    <div className="compact-img-picker">
                      {imagePreviewUrl ? (
                        <img
                          src={imagePreviewUrl}
                          alt="Preview"
                          className="compact-med-preview"
                        />
                      ) : (
                        <div className="compact-med-placeholder">
                          <UploadTrayIcon size={18} />
                        </div>
                      )}
                      <div>
                        <label htmlFor="medicine-image-input" className="btn btn-outline btn-sm">
                          {selectedImageFile ? 'Change Image' : 'Upload Image'}
                        </label>
                        <input
                          ref={imageInputRef}
                          id="medicine-image-input"
                          type="file"
                          accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                          className="sr-only-input"
                          onChange={(e) => handleImageSelection(e.target.files?.[0] || null)}
                        />
                      </div>
                    </div>

                    <div className="form-field">
                      <label htmlFor="med-name">Medicine / Product Name *</label>
                      <input
                        id="med-name"
                        type="text"
                        required
                        placeholder="e.g., Dolo 650 Tablet"
                        value={form.name}
                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                      />
                    </div>

                    <div className="form-field">
                      <label htmlFor="med-category">Section</label>
                      <select
                        id="med-category"
                        value={form.category}
                        onChange={(e) => setForm({ ...form, category: e.target.value })}
                      >
                        {CATEGORY_OPTIONS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="form-field">
                      <label htmlFor="med-pack">Pack Size *</label>
                      <input
                        id="med-pack"
                        type="text"
                        required
                        placeholder="Strip of 15 / 100g"
                        value={form.packSize}
                        onChange={(e) => setForm({ ...form, packSize: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="wide-med-metrics-grid">
                    <div className="form-field">
                      <label htmlFor="med-price">Price (Rs.) *</label>
                      <input
                        id="med-price"
                        type="number"
                        step="0.01"
                        min="1"
                        required
                        value={form.price}
                        onChange={(e) => setForm({ ...form, price: e.target.value })}
                      />
                    </div>

                    <div className="form-field">
                      <label htmlFor="med-mrp">MRP (Rs.)</label>
                      <input
                        id="med-mrp"
                        type="number"
                        step="0.01"
                        min="1"
                        value={form.mrp}
                        onChange={(e) => setForm({ ...form, mrp: e.target.value })}
                      />
                    </div>

                    <div className="form-field">
                      <label htmlFor="med-gst">GST %</label>
                      <select
                        id="med-gst"
                        value={form.gstPercent}
                        onChange={(e) => setForm({ ...form, gstPercent: e.target.value })}
                      >
                        {GST_RATES.map((rate) => (
                          <option key={rate} value={rate}>
                            {rate}%
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="form-field">
                      <label htmlFor="med-stock">Stock *</label>
                      <input
                        id="med-stock"
                        type="number"
                        min="0"
                        step="1"
                        required
                        value={form.stock}
                        onChange={(e) => setForm({ ...form, stock: e.target.value })}
                      />
                    </div>

                    <div className="form-field">
                      <label htmlFor="med-form">Type</label>
                      <select
                        id="med-form"
                        value={form.dosageForm}
                        onChange={(e) => setForm({ ...form, dosageForm: e.target.value })}
                      >
                        {DOSAGE_FORMS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="wide-med-footer-bar">
                    <div className="checkbox-row-group">
                      <label className="checkbox-label">
                        <input
                          type="checkbox"
                          checked={form.prescriptionRequired}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              prescriptionRequired: e.target.checked,
                              drugSchedule: e.target.checked ? 'H' : 'OTC',
                            })
                          }
                        />
                        <span>Prescription Required</span>
                      </label>
                      <label className="checkbox-label">
                        <input
                          type="checkbox"
                          checked={form.featured}
                          onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                        />
                        <span>Quick Pick Roll</span>
                      </label>
                    </div>

                    <button type="submit" className="btn btn-primary" disabled={savingProduct}>
                      {savingProduct
                        ? 'Saving...'
                        : editingProduct
                          ? 'Update Product'
                          : 'Save Product'}
                    </button>
                  </div>
                </form>
              </section>

              {/* Compact Collapsible Saved Catalog Room */}
              <section className="admin-panel collapsible-catalog-room">
                <div className="catalog-room-bar">
                  <button
                    type="button"
                    className="catalog-collapse-trigger"
                    aria-expanded={catalogExpanded}
                    onClick={() => setCatalogExpanded((prev) => !prev)}
                  >
                    <strong>Saved Catalog ({dashboard.stockLedger.length})</strong>
                    <span>{catalogExpanded ? 'Collapse ▴' : 'Open ▾'}</span>
                  </button>

                  {catalogExpanded && (
                    <div className="search-field-inline compact-room-search">
                      <SearchIcon size={14} />
                      <input
                        type="search"
                        placeholder="Filter catalog..."
                        value={catalogRoomSearch}
                        onChange={(e) => setCatalogRoomSearch(e.target.value)}
                      />
                    </div>
                  )}
                </div>

                {catalogExpanded && (
                  <div className="compact-catalog-scroll">
                    {dashboard.stockLedger
                      .filter((p) => {
                        const q = catalogRoomSearch.trim().toLowerCase()
                        return !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
                      })
                      .map((product) => (
                        <article key={product.id} className="compact-catalog-row">
                          <img src={product.imageUrl} alt={product.name} loading="lazy" />
                          <div className="compact-cat-meta">
                            <strong>{product.name}</strong>
                            <span>
                              {product.category} • {product.packSize} • {formatRupees(product.price)}{' '}
                              • Stock: {product.stock}
                            </span>
                          </div>
                          <div className="button-pair">
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => {
                                startEditingProduct(product)
                                window.scrollTo({ top: 0, behavior: 'smooth' })
                              }}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger-outline btn-sm"
                              onClick={() => setDeleteTarget(product)}
                            >
                              Delete
                            </button>
                          </div>
                        </article>
                      ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {activePage === 'billing' && dashboard && (
            <AdminBillingPanel
              products={dashboard.stockLedger}
              orders={dashboard.orders}
              doseSchedules={dashboard.doseSchedules}
              whatsappConfig={dashboard.whatsappConfig}
              onRefresh={async () => {
                await loadDashboard(true)
              }}
            />
          )}

          {/* PAGE 4: PHARMACIST PRESCRIPTION VERIFICATION QUEUE & SCHEDULE H/H1 REGISTER */}
          {activePage === 'rx' && dashboard && (
            <div className="sa-page-stack">
              <section className="admin-kpi-strip kpi-three">
                <div className="kpi-box kpi-highlight">
                  <span className="kpi-label">Pending Rx Verification</span>
                  <strong className="kpi-value">
                    {dashboard.stats.pendingPrescriptionsCount ?? 0}
                  </strong>
                  <span className="kpi-sub">Waiting for Registered Pharmacist</span>
                </div>
                <div className="kpi-box">
                  <span className="kpi-label">Total Uploaded Prescriptions</span>
                  <strong className="kpi-value">{(dashboard.prescriptions || []).length}</strong>
                  <span className="kpi-sub">Quick Rx + Checkout uploads</span>
                </div>
                <div className="kpi-box">
                  <span className="kpi-label">Schedule H / H1 Audit Rows</span>
                  <strong className="kpi-value">
                    {(dashboard.scheduleRegister || []).length}
                  </strong>
                  <span className="kpi-sub">3-year legal dispensing log</span>
                </div>
              </section>

              <section className="admin-panel">
                <h2>Registered Pharmacist Prescription Verification Queue</h2>
                <p className="muted-copy">
                  Inspect uploaded doctor prescriptions, record the prescribing doctor name, and
                  approve or request a clearer image.
                </p>

                {!dashboard.prescriptions || dashboard.prescriptions.length === 0 ? (
                  <div className="empty-state-box compact-empty" style={{ marginTop: 12 }}>
                    <h3>No prescriptions uploaded yet</h3>
                    <p>
                      Customer uploads from the Storefront &quot;Upload Prescription&quot; button
                      and Schedule H Checkout appear here live.
                    </p>
                  </div>
                ) : (
                  <div className="orders-stack" style={{ marginTop: 12 }}>
                    {dashboard.prescriptions.map((rx) => {
                      const docVal = rxDoctorInputs[rx.id] ?? rx.doctorName ?? ''
                      const noteVal = rxNotesInputs[rx.id] ?? rx.pharmacistNotes ?? ''
                      const tone =
                        rx.status === 'APPROVED'
                          ? 'tag-teal'
                          : rx.status === 'REJECTED'
                            ? 'tag-rx'
                            : 'tag-neutral'
                      return (
                        <article key={rx.id} className="order-admin-card">
                          <div className="order-admin-header">
                            <div>
                              <span className="mono-pill">{rx.rxNumber}</span>
                              <strong>{rx.customerName}</strong>
                              <span className="muted-inline">{rx.customerPhone}</span>
                              {rx.orderNumber && (
                                <span className="clinical-tag tag-neutral">
                                  Order: {rx.orderNumber}
                                </span>
                              )}
                            </div>
                            <div className="button-pair">
                              <span className={`clinical-tag ${tone}`}>{rx.status}</span>
                              {rx.fileUrl && (
                                <a
                                  href={rx.fileUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="btn btn-outline btn-sm"
                                >
                                  Open Full Rx
                                </a>
                              )}
                            </div>
                          </div>

                          <div className="rx-admin-review-grid">
                            {rx.fileUrl && rx.fileMime.startsWith('image/') ? (
                              <a
                                href={rx.fileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="rx-thumb-box"
                              >
                                <img src={rx.fileUrl} alt={`Prescription ${rx.rxNumber}`} />
                              </a>
                            ) : (
                              <div className="rx-thumb-box rx-pdf-box">
                                <span>{rx.fileUrl ? 'PDF / Rx Doc' : 'Callback Verification'}</span>
                              </div>
                            )}

                            <div className="stacked-form" style={{ marginTop: 0 }}>
                              <div className="order-admin-meta" style={{ padding: 0 }}>
                                <span>
                                  <strong>Mode:</strong>{' '}
                                  {rx.deliveryMode === 'STORE_PICKUP'
                                    ? 'Store Pickup'
                                    : `Delivery (${rx.shippingPincode})`}
                                </span>
                                <span>
                                  <strong>Uploaded:</strong> {formatIstDateTime(rx.createdAt)}
                                </span>
                                {rx.patientNotes && (
                                  <span>
                                    <strong>Note:</strong> {rx.patientNotes}
                                  </span>
                                )}
                              </div>

                              <div className="form-grid-two">
                                <div className="form-field">
                                  <label>Doctor Name &amp; Reg. No.</label>
                                  <input
                                    type="text"
                                    placeholder="Dr. Name"
                                    value={docVal}
                                    onChange={(e) =>
                                      setRxDoctorInputs((prev) => ({
                                        ...prev,
                                        [rx.id]: e.target.value,
                                      }))
                                    }
                                  />
                                </div>
                                <div className="form-field">
                                  <label>Pharmacist Remark</label>
                                  <input
                                    type="text"
                                    placeholder="Verified dosage / reason"
                                    value={noteVal}
                                    onChange={(e) =>
                                      setRxNotesInputs((prev) => ({
                                        ...prev,
                                        [rx.id]: e.target.value,
                                      }))
                                    }
                                  />
                                </div>
                              </div>

                              <div className="button-pair">
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  disabled={reviewingRxId === rx.id}
                                  onClick={() => void handleReviewPrescription(rx.id, 'APPROVED')}
                                >
                                  Approve Rx
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger-outline btn-sm"
                                  disabled={reviewingRxId === rx.id}
                                  onClick={() => void handleReviewPrescription(rx.id, 'REJECTED')}
                                >
                                  Reject / Ask Clear Photo
                                </button>
                              </div>
                            </div>
                          </div>
                        </article>
                      )
                    })}
                  </div>
                )}
              </section>

              <section className="admin-panel">
                <h2>Doctor Consultation Bookings ({(dashboard.consultations || []).length})</h2>
                {!dashboard.consultations || dashboard.consultations.length === 0 ? (
                  <div className="empty-state-box compact-empty">
                    <h3>No consultation bookings yet</h3>
                  </div>
                ) : (
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Booking ID</th>
                          <th>Patient</th>
                          <th>Specialty &amp; Desk</th>
                          <th>Mode &amp; Slot</th>
                          <th>Symptoms / Note</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dashboard.consultations.map((c) => (
                          <tr key={c.id}>
                            <td>
                              <span className="mono-sku">{c.bookingNumber}</span>
                            </td>
                            <td>
                              <strong>{c.patientName}</strong>
                              <div className="muted-copy">{c.patientPhone}</div>
                            </td>
                            <td>
                              <strong>{c.specialty}</strong>
                              <div className="muted-copy">{c.doctorName}</div>
                            </td>
                            <td>
                              {c.consultMode === 'CLINIC_VISIT' ? 'Clinic' : 'Online'} •{' '}
                              {c.preferredSlot}
                            </td>
                            <td>{c.symptoms || '-'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="admin-panel">
                <h2>Schedule H / H1 Dispensing Audit Register (3-Year Legal Record)</h2>
                {!dashboard.scheduleRegister || dashboard.scheduleRegister.length === 0 ? (
                  <div className="empty-state-box compact-empty">
                    <h3>No Schedule H / H1 medicines dispensed yet</h3>
                  </div>
                ) : (
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Order</th>
                          <th>Patient</th>
                          <th>Prescribing Doctor</th>
                          <th>Medicine &amp; Schedule</th>
                          <th>Batch &amp; Exp</th>
                          <th>Qty</th>
                          <th>Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dashboard.scheduleRegister.map((sr, i) => (
                          <tr key={`${sr.orderId}-${i}`}>
                            <td>
                              <span className="mono-sku">{sr.orderNumber}</span>
                            </td>
                            <td>
                              <strong>{sr.patientName}</strong>
                              <div className="muted-copy">{sr.patientPhone}</div>
                            </td>
                            <td>{sr.doctorName}</td>
                            <td>
                              <strong>{sr.medicineName}</strong>{' '}
                              <span className="clinical-tag tag-rx">Sch {sr.drugSchedule}</span>
                            </td>
                            <td>
                              {sr.batchNumber} ({sr.expiryDate})
                            </td>
                            <td>{sr.quantity}</td>
                            <td>{formatIstDateTime(sr.dispensedAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* PAGE 5: ACTIVE CARTS */}
          {activePage === 'carts' && dashboard && (
            <div className="sa-page-stack">
              <section className="admin-kpi-strip kpi-three">
                <div className="kpi-box kpi-highlight">
                  <span className="kpi-label">Shoppers With Active Carts</span>
                  <strong className="kpi-value">{dashboard.stats.activeCartsCount}</strong>
                  <span className="kpi-sub">Live shoppers holding medicines</span>
                </div>
                <div className="kpi-box">
                  <span className="kpi-label">Total Packs in Carts</span>
                  <strong className="kpi-value">{dashboard.stats.activeCartUnits} Packs</strong>
                  <span className="kpi-sub">Across all active bags</span>
                </div>
                <div className="kpi-box">
                  <span className="kpi-label">Cart Value</span>
                  <strong className="kpi-value">
                    {formatRupees(dashboard.stats.activeCartValue)}
                  </strong>
                  <span className="kpi-sub">Ready for checkout</span>
                </div>
              </section>

              <section className="admin-panel">
                <h2>Who Has Medicines in Bucket Right Now</h2>
                {dashboard.activeCarts.length === 0 ? (
                  <div className="empty-state-box compact-empty">
                    <h3>No active carts right now</h3>
                    <p>When any shopper clicks "+ Add", their name, email, and items appear here.</p>
                  </div>
                ) : (
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Customer / Visitor</th>
                          <th>Email</th>
                          <th>Medicines in Cart</th>
                          <th>Total Packs</th>
                          <th>Cart Amount</th>
                          <th>Last Active</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dashboard.activeCarts.map((c) => (
                          <tr key={c.sessionId}>
                            <td>
                              <strong>{c.customerName}</strong>
                            </td>
                            <td>{c.customerEmail || 'Guest'}</td>
                            <td>
                              <div className="cart-pill-items">
                                {c.items.map((it) => (
                                  <span key={it.id} className="mini-med-chip">
                                    {it.name} x{it.quantity} ({formatRupees(it.price * it.quantity)})
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td>
                              <strong>{c.itemsCount}</strong>
                            </td>
                            <td>
                              <strong>{formatRupees(c.cartTotal)}</strong>
                            </td>
                            <td>{formatIstDateTime(c.updatedAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* PAGE 5: CLEAN EMAIL SETTINGS (ZERO RED WARNING BOXES) */}
          {activePage === 'smtp' && dashboard && (
            <div className="admin-catalog-grid">
              <section className="admin-panel">
                <h2>Order Confirmation Email Setup</h2>

                <div className="preset-pills-row">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() =>
                      setSmtpForm({
                        ...smtpForm,
                        host: 'smtp.gmail.com',
                        port: '587',
                      })
                    }
                  >
                    Gmail SMTP
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() =>
                      setSmtpForm({
                        ...smtpForm,
                        host: 'email-smtp.ap-south-1.amazonaws.com',
                        port: '587',
                      })
                    }
                  >
                    AWS Mumbai
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() =>
                      setSmtpForm({
                        ...smtpForm,
                        host: 'email-smtp.ap-south-2.amazonaws.com',
                        port: '587',
                      })
                    }
                  >
                    AWS Hyderabad
                  </button>
                </div>

                <form onSubmit={handleSaveSmtp} className="stacked-form">
                  <div className="form-grid-two">
                    <div className="form-field">
                      <label htmlFor="smtp-host">SMTP Host</label>
                      <input
                        id="smtp-host"
                        type="text"
                        required
                        value={smtpForm.host}
                        onChange={(e) => setSmtpForm({ ...smtpForm, host: e.target.value })}
                      />
                    </div>
                    <div className="form-field">
                      <label htmlFor="smtp-port">Port</label>
                      <input
                        id="smtp-port"
                        type="number"
                        required
                        value={smtpForm.port}
                        onChange={(e) => setSmtpForm({ ...smtpForm, port: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="form-field">
                    <label htmlFor="smtp-user">SMTP Username</label>
                    <input
                      id="smtp-user"
                      type="text"
                      required
                      value={smtpForm.user}
                      onChange={(e) => setSmtpForm({ ...smtpForm, user: e.target.value })}
                    />
                  </div>

                  <div className="form-field">
                    <label htmlFor="smtp-pass">
                      SMTP Password {dashboard.smtp.hasPassword ? '(Saved)' : ''}
                    </label>
                    <input
                      id="smtp-pass"
                      type="password"
                      placeholder="Leave blank to keep saved password"
                      value={smtpForm.pass}
                      onChange={(e) => setSmtpForm({ ...smtpForm, pass: e.target.value })}
                    />
                  </div>

                  <div className="form-field">
                    <label htmlFor="smtp-from">Sender Email</label>
                    <input
                      id="smtp-from"
                      type="email"
                      required
                      value={smtpForm.from}
                      onChange={(e) => setSmtpForm({ ...smtpForm, from: e.target.value })}
                    />
                  </div>

                  <button type="submit" className="btn btn-primary" disabled={savingSmtp}>
                    {savingSmtp ? 'Saving...' : 'Save Email Settings'}
                  </button>
                </form>

                <hr className="divider-line" />

                <div className="form-field">
                  <label htmlFor="smtp-test-to">Send Test Email</label>
                  <div className="inline-input-action">
                    <input
                      id="smtp-test-to"
                      type="email"
                      value={smtpForm.testRecipient}
                      onChange={(e) => setSmtpForm({ ...smtpForm, testRecipient: e.target.value })}
                    />
                    <button
                      type="button"
                      className="btn btn-outline"
                      disabled={testingSmtp}
                      onClick={handleSendTestEmail}
                    >
                      {testingSmtp ? 'Sending...' : 'Send Test'}
                    </button>
                  </div>
                </div>
              </section>

              <section className="admin-panel">
                <h2>Email Delivery Logs ({dashboard.emailLogs.length})</h2>
                {dashboard.emailLogs.length === 0 ? (
                  <div className="empty-state-box compact-empty">
                    <h3>No emails dispatched yet</h3>
                  </div>
                ) : (
                  <div className="admin-product-list">
                    {dashboard.emailLogs.map((log) => (
                      <div key={log.id} className="email-log-card">
                        <div className="admin-row-top">
                          <strong>{log.recipient}</strong>
                          <span
                            className={`clinical-tag ${log.status === 'SENT' ? 'tag-teal' : 'tag-neutral'}`}
                          >
                            {log.status}
                          </span>
                        </div>
                        <div className="mono-sku">{log.providerResponse}</div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* PAGE 6 (FINAL): SIGNUPS, LOGINS, LOGOUTS & FULL LIVE APP ACTIVITY */}
          {activePage === 'logins' && dashboard && (
            <div className="sa-page-stack">
              <section className="admin-kpi-strip">
                <div className="kpi-box kpi-highlight">
                  <span className="kpi-label">Today's Signups & Logins</span>
                  <strong className="kpi-value">{dashboard.stats.todayLoginsCount}</strong>
                  <span className="kpi-sub">Active sign-ins today</span>
                </div>
                <div className="kpi-box">
                  <span className="kpi-label">Total Logouts Tracked</span>
                  <strong className="kpi-value">
                    {dashboard.loginEvents.filter((e) => e.eventType === 'LOGOUT').length}
                  </strong>
                  <span className="kpi-sub">Recorded sign-out sessions</span>
                </div>
                <div className="kpi-box">
                  <span className="kpi-label">Live App Activity Events</span>
                  <strong className="kpi-value">{(dashboard.activityEvents || []).length}</strong>
                  <span className="kpi-sub">Auth, carts, views, chats & orders</span>
                </div>
                <div className="kpi-box">
                  <span className="kpi-label">Registered Accounts</span>
                  <strong className="kpi-value">{dashboard.stats.totalCustomers}</strong>
                  <span className="kpi-sub">{dashboard.stats.uniquePaidBuyers} paying buyers</span>
                </div>
              </section>

              {/* Visitor & Customer Time Spent, Search, Click, Cart & Purchase Tracker */}
              <section className="admin-panel">
                <div className="panel-header-row">
                  <div>
                    <h2>User Session &amp; Full Activity Tracker ({(dashboard.visitorSessions || []).length})</h2>
                  </div>
                </div>

                {!dashboard.visitorSessions || dashboard.visitorSessions.length === 0 ? (
                  <div className="empty-state-box compact-empty">
                    <h3>No active visitor sessions recorded yet</h3>
                  </div>
                ) : (
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Visitor / Customer</th>
                          <th>Entered / Login / Exited</th>
                          <th>Time Spent</th>
                          <th>Searched</th>
                          <th>Added &amp; Bought</th>
                          <th>Clicked Icons / Buttons</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dashboard.visitorSessions.map((vs) => (
                          <tr key={vs.sessionId}>
                            <td>
                              <strong>{vs.customerName}</strong>
                              {vs.customerPhone && <div className="muted-copy">{vs.customerPhone}</div>}
                              <span
                                className={`clinical-tag ${vs.isOnline ? 'tag-teal' : 'tag-neutral'}`}
                                style={{ marginTop: 3 }}
                              >
                                {vs.isOnline ? 'Online Now' : 'Exited'}
                              </span>
                            </td>
                            <td>
                              <div className="tracker-time-lines">
                                <span>In: {formatIstDateTime(vs.enteredAt)}</span>
                                {vs.loginAt && <span>Login: {formatIstDateTime(vs.loginAt)}</span>}
                                {vs.exitedAt && <span>Out: {formatIstDateTime(vs.exitedAt)}</span>}
                              </div>
                            </td>
                            <td>
                              <strong>{formatDurationSpent(vs.durationSeconds)}</strong>
                            </td>
                            <td>
                              {vs.searches.length > 0 ? (
                                <div className="tracker-chips-cell">
                                  {vs.searches.slice(0, 5).map((sq, i) => (
                                    <span key={i} className="tracker-mini-chip">
                                      {sq}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span className="muted-inline">-</span>
                              )}
                            </td>
                            <td>
                              <div className="tracker-time-lines">
                                {vs.purchases.length > 0 && (
                                  <span>
                                    <strong>Bought:</strong> {vs.purchases.slice(0, 2).join(' | ')}
                                  </span>
                                )}
                                {vs.cartAdds.length > 0 && (
                                  <span>
                                    <strong>Cart:</strong> {vs.cartAdds.slice(0, 3).join(', ')}
                                  </span>
                                )}
                                {vs.purchases.length === 0 && vs.cartAdds.length === 0 && (
                                  <span className="muted-inline">-</span>
                                )}
                              </div>
                            </td>
                            <td>
                              {vs.clicks.length > 0 ? (
                                <div className="tracker-chips-cell">
                                  {vs.clicks.slice(0, 6).map((cl, i) => (
                                    <span key={i} className="tracker-mini-chip subtle">
                                      {cl}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span className="muted-inline">-</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Real-Time Full App Activity Stream */}
              <section className="admin-panel">
                <div className="panel-header-row">
                  <div>
                    <h2>Live App Activity Stream (Everything Happening in App)</h2>
                    <p className="muted-copy">
                      Tracks every Sign Up, Login, Logout, Bucket Update, Product View, Chat, and
                      Order in real time.
                    </p>
                  </div>
                  <div className="preset-pills-row" style={{ marginBottom: 0 }}>
                    {[
                      { id: 'ALL', label: 'All Activity' },
                      { id: 'SIGNUP', label: 'Sign Ups' },
                      { id: 'LOGIN', label: 'Logins' },
                      { id: 'LOGOUT', label: 'Logouts' },
                      { id: 'CART', label: 'Bucket / Cart' },
                      { id: 'INTERACT', label: 'Views & Chat' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        className={`btn btn-sm ${activityFilter === f.id ? 'btn-primary' : 'btn-outline'}`}
                        onClick={() => setActivityFilter(f.id)}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {(() => {
                  const allActs = dashboard.activityEvents || []
                  const filtered = allActs.filter((ev) => {
                    if (activityFilter === 'ALL') return true
                    if (activityFilter === 'SIGNUP') {
                      return ev.eventType === 'SIGNUP' || ev.eventType === 'REGISTER'
                    }
                    if (activityFilter === 'LOGIN') {
                      return ev.eventType === 'LOGIN' || ev.eventType === 'ADMIN_LOGIN'
                    }
                    if (activityFilter === 'LOGOUT') {
                      return ev.eventType === 'LOGOUT' || ev.eventType === 'ADMIN_LOGOUT'
                    }
                    if (activityFilter === 'CART') return ev.eventType.startsWith('CART_')
                    if (activityFilter === 'INTERACT') {
                      return ev.eventType === 'PRODUCT_VIEW' || ev.eventType === 'CHAT'
                    }
                    return true
                  })

                  if (filtered.length === 0) {
                    return (
                      <div className="empty-state-box compact-empty">
                        <h3>No matching events in this filter yet</h3>
                      </div>
                    )
                  }

                  return (
                    <div className="table-scroll">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Event</th>
                            <th>Who</th>
                            <th>What Happened</th>
                            <th>Time (IST)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filtered.slice(0, 50).map((act) => {
                            const isOut =
                              act.eventType === 'LOGOUT' || act.eventType === 'ADMIN_LOGOUT'
                            const isAuth =
                              act.eventType === 'SIGNUP' ||
                              act.eventType === 'LOGIN' ||
                              act.eventType === 'ADMIN_LOGIN'
                            return (
                              <tr key={act.id}>
                                <td>
                                  <span
                                    className={`clinical-tag ${isOut ? 'tag-rx' : isAuth ? 'tag-teal' : 'tag-neutral'}`}
                                  >
                                    {act.eventType}
                                  </span>
                                </td>
                                <td>
                                  <strong>{act.actorName}</strong>
                                  {act.actorEmail && (
                                    <div className="muted-copy">{act.actorEmail}</div>
                                  )}
                                </td>
                                <td>{act.summary}</td>
                                <td>{formatIstDateTime(act.createdAt)}</td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  )
                })()}
              </section>

              <div className="admin-catalog-grid">
                <section className="admin-panel">
                  <h2>Sign Up, Login & Logout History ({dashboard.loginEvents.length})</h2>
                  {dashboard.loginEvents.length === 0 ? (
                    <div className="empty-state-box compact-empty">
                      <h3>No customer logins yet</h3>
                    </div>
                  ) : (
                    <div className="table-scroll">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Email Address</th>
                            <th>Name</th>
                            <th>Event</th>
                            <th>Time (IST)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {dashboard.loginEvents.map((ev) => {
                            const displayType =
                              ev.eventType === 'REGISTER' ? 'SIGNUP' : ev.eventType
                            const tagTone =
                              displayType === 'LOGOUT'
                                ? 'tag-rx'
                                : displayType === 'SIGNUP'
                                  ? 'tag-teal'
                                  : 'tag-neutral'
                            return (
                              <tr key={ev.id}>
                                <td>
                                  <strong>{ev.customerEmail}</strong>
                                </td>
                                <td>{ev.customerName}</td>
                                <td>
                                  <span className={`clinical-tag ${tagTone}`}>{displayType}</span>
                                </td>
                                <td>{formatIstDateTime(ev.createdAt)}</td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                <section className="admin-panel">
                  <h2>All Registered Customer Emails ({dashboard.customers.length})</h2>
                  {dashboard.customers.length === 0 ? (
                    <div className="empty-state-box compact-empty">
                      <h3>No registered accounts</h3>
                    </div>
                  ) : (
                    <div className="table-scroll">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Name & Email</th>
                            <th>Phone</th>
                            <th>Logins</th>
                            <th>Last Seen</th>
                            <th>Spent</th>
                          </tr>
                        </thead>
                        <tbody>
                          {dashboard.customers.map((c) => (
                            <tr key={c.id}>
                              <td>
                                <strong>{c.name}</strong>
                                <div className="muted-copy">{c.email}</div>
                              </td>
                              <td>{c.phone || '-'}</td>
                              <td>{c.loginCount || 1}</td>
                              <td>{formatIstDateTime(c.lastLoginAt || c.createdAt)}</td>
                              <td>
                                <strong>{formatRupees(c.totalSpent)}</strong>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {dashboard && activePage === 'website' && (
            <WebsiteThemeControlPanel
              initialConfig={dashboard.siteConfig}
              initialDoctors={dashboard.doctorsDirectory}
              onSaved={async () => {
                await loadDashboard(true)
              }}
            />
          )}
        </main>
      </div>

      {deleteTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
          onClick={() => setDeleteTarget(null)}
        >
          <div className="modal-card modal-sm" onClick={(e) => e.stopPropagation()}>
            <h3 id="delete-modal-title">Delete "{deleteTarget.name}"?</h3>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </button>
              <button type="button" className="btn btn-danger" onClick={confirmDeleteProduct}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
