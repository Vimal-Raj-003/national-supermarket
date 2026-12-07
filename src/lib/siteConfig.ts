import type { SiteConfig, StoreGallerySlide, ThemePresetId } from '../types'

export interface ThemePresetDefinition {
  id: Exclude<ThemePresetId, 'custom'>
  label: string
  subtitle: string
  colorMode: 'light' | 'dark'
  primaryColor: string
  primaryHoverColor: string
  accentColor: string
  canvasColor: string
  surfaceColor: string
  tintColor: string
  ribbonBgColor: string
  departmentBarBgColor: string
}

export const STORE_DEPARTMENT_SECTIONS = [
  {
    key: 'Fruits & Vegetables',
    navLabel: 'Fruits & Vegetables',
    subtitle: 'Farm-fresh daily vegetables, onions, tomatoes, leafy greens & seasonal fruits',
  },
  {
    key: 'Rice, Atta & Grains',
    navLabel: 'Rice, Atta & Grains',
    subtitle: 'Ponni rice, Basmati, whole wheat atta, toor dal, urad dal & millets',
  },
  {
    key: 'Cooking Oils & Masala',
    navLabel: 'Cooking Oils & Masala',
    subtitle: 'Cold-pressed gingelly oil, sunflower oil, pure ghee, sambar & spice masalas',
  },
  {
    key: 'Dairy, Bread & Eggs',
    navLabel: 'Dairy, Bread & Eggs',
    subtitle: 'Fresh milk, thick curd, soft paneer, salted butter, sandwich bread & eggs',
  },
  {
    key: 'Snacks & Beverages',
    navLabel: 'Snacks & Beverages',
    subtitle: 'Filter coffee, Assam tea, biscuits, crispy namkeen, fruit juices & energy drinks',
  },
  {
    key: 'Household & Cleaning',
    navLabel: 'Household & Cleaning',
    subtitle: 'Washing powders, dishwash gels, floor disinfectants, scrubbers & kitchen wraps',
  },
  {
    key: 'Personal & Baby Care',
    navLabel: 'Personal & Baby Care',
    subtitle: 'Bathing soaps, shampoos, herbal toothpaste, baby diapers & gentle baby lotions',
  },
  {
    key: 'Instant Food & Bakery',
    navLabel: 'Instant Food & Bakery',
    subtitle: 'Masala noodles, idli-dosa batter, rolled oats, pure honey & breakfast mixes',
  },
] as const

export const THEME_PRESETS: ThemePresetDefinition[] = [
  {
    id: 'royal_indigo',
    label: 'Obsidian Monochrome Luxury',
    subtitle: 'Architectural black & gallery alabaster white with brushed champagne gold hairlines',
    colorMode: 'light',
    primaryColor: '#0a0a0a',
    primaryHoverColor: '#262626',
    accentColor: '#b89352',
    canvasColor: '#f8f7f4',
    surfaceColor: '#ffffff',
    tintColor: '#f2f0ec',
    ribbonBgColor: '#0a0a0a',
    departmentBarBgColor: '#ffffff',
  },
  {
    id: 'midnight_slate',
    label: 'Noir Flagship Dark',
    subtitle: 'Full obsidian architectural night mode with crisp alabaster ink & champagne accents',
    colorMode: 'dark',
    primaryColor: '#ffffff',
    primaryHoverColor: '#e5e5e5',
    accentColor: '#d4af37',
    canvasColor: '#0a0a0a',
    surfaceColor: '#141414',
    tintColor: '#1f1f1f',
    ribbonBgColor: '#050505',
    departmentBarBgColor: '#111111',
  },
  {
    id: 'warm_burgundy',
    label: 'Harrods Heritage Burgundy',
    subtitle: 'Warm bone canvas with deep espresso maroon & antique gold',
    colorMode: 'light',
    primaryColor: '#5c1622',
    primaryHoverColor: '#3f0e16',
    accentColor: '#b89352',
    canvasColor: '#faf7f4',
    surfaceColor: '#ffffff',
    tintColor: '#f5ecee',
    ribbonBgColor: '#1a090d',
    departmentBarBgColor: '#ffffff',
  },
  {
    id: 'clinical_navy',
    label: 'Architectural Midnight Navy',
    subtitle: 'Clean editorial navy on crisp alabaster',
    colorMode: 'light',
    primaryColor: '#111c36',
    primaryHoverColor: '#0a1224',
    accentColor: '#b89352',
    canvasColor: '#f7f8fa',
    surfaceColor: '#ffffff',
    tintColor: '#eef1f6',
    ribbonBgColor: '#090f1d',
    departmentBarBgColor: '#ffffff',
  },
  {
    id: 'medical_teal',
    label: 'Slate Charcoal Minimal',
    subtitle: 'Refined graphite slate & gallery white',
    colorMode: 'light',
    primaryColor: '#1f2937',
    primaryHoverColor: '#111827',
    accentColor: '#b89352',
    canvasColor: '#f8f9fa',
    surfaceColor: '#ffffff',
    tintColor: '#f1f3f5',
    ribbonBgColor: '#111827',
    departmentBarBgColor: '#ffffff',
  },
  {
    id: 'ayurveda_sage',
    label: 'Espresso & Sandstone',
    subtitle: 'Warm roasted espresso on soft limestone ivory',
    colorMode: 'light',
    primaryColor: '#2c1e16',
    primaryHoverColor: '#1a110c',
    accentColor: '#b89352',
    canvasColor: '#faf7f2',
    surfaceColor: '#ffffff',
    tintColor: '#f3ede4',
    ribbonBgColor: '#1a110c',
    departmentBarBgColor: '#ffffff',
  },
]

export const DEFAULT_GALLERY_SLIDES: StoreGallerySlide[] = [
  {
    id: 'ai-produce',
    src: '/images/studio/ai-supermarket-produce.jpg',
    title: 'Farm-Fresh Fruits, Vegetables & Daily Greens Aisle',
    focusPos: 'center center',
  },
  {
    id: 'ai-aisle',
    src: '/images/studio/ai-supermarket-aisle.jpg',
    title: 'Organized Rice, Pulses, Cooking Oils & Masala Aisle',
    focusPos: 'center center',
  },
  {
    id: 'ai-dairy',
    src: '/images/studio/ai-supermarket-dairy.jpg',
    title: 'Chilled Dairy, Fresh Bakery & Beverages Counter',
    focusPos: 'center center',
  },
  {
    id: 'ai-checkout',
    src: '/images/studio/ai-supermarket-checkout.jpg',
    title: 'Express POS Billing Counter & Same-Day Home Delivery',
    focusPos: 'center center',
  },
]

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  themePreset: 'royal_indigo',
  colorMode: 'light',
  primaryColor: '#0a0a0a',
  primaryHoverColor: '#262626',
  accentColor: '#b89352',
  canvasColor: '#f8f7f4',
  surfaceColor: '#ffffff',
  tintColor: '#f2f0ec',
  ribbonBgColor: '#0a0a0a',
  departmentBarBgColor: '#ffffff',
  showDepartmentBar: true,
  allowCustomerThemeToggle: true,
  cardDensity: 'comfortable',
  buttonRadius: 'rounded',
  searchBarSize: 'wide',

  pharmacyNameEn: 'National Supermarket',
  pharmacyNameTa: 'நேஷனல் சூப்பர் மார்க்கெட்',
  tagline: 'Farm-fresh groceries & daily essentials delivered home',
  customLogoUrl: '',
  phoneDisplay: '99432 00746',
  whatsappNumber: '919943200746',
  upiId: '9943200746@upi',
  addressShort: '',
  addressFull: '',
  storeHours: 'Mon - Sun: 10:00 AM - 10:30 PM',
  gstin: '',
  drugLicenseNo: 'FSSAI Certified Retail Supermarket',
  mapsUrl: '',
  googleRating: '5.0',
  googleReviewCount: 48,
  showGoogleRating: false,
  footerCredit: 'National Supermarket — Quality Groceries & Daily Essentials',

  showTopRibbon: false,
  ribbonBadgeText: 'FREE HOME DELIVERY',
  ribbonCallLabel: '99432 00746',
  showPhoneInTopRibbon: true,
  announcementBarText: '',
  cartButtonLabel: 'Cart',
  searchPlaceholder: 'Search rice, organic produce, cold-pressed oils, dairy...',
  heroHeadline: '',
  heroSubtext: '',
  heroBannerUrl: '',
  showDoctorsModule: false,
  showQuickRxHeroBtn: false,
  showStoreGalleryNav: true,
  showAdminNavLink: true,

  showQuickPickRoll: false,
  quickPickTitle: 'Fresh Deals & Quick Pick Aisle',
  autoScrollQuickPick: false,
  showDiscountBadges: true,
  showBuyNowButton: false,
  prescriptionBadgeLabel: 'Fresh Pick',
  showStoreShowcase: true,
  showcaseAutoSlideMs: 2600,
  gallerySlides: DEFAULT_GALLERY_SLIDES,
  showFloatingCartDock: false,
  showChatbot: true,
  chatbotWelcomeText:
    'வணக்கம்! அரிசி, எண்ணெய், காய்கறி, பால் அல்லது உங்கள் Order ID பற்றி தமிழிலோ ஆங்கிலத்திலோ கேளுங்கள்.',

  acceptingOnlineOrders: true,
  orderPausedMessage:
    'Online orders are temporarily paused. Please call us directly for immediate store pickup.',
  enableStorePickup: true,
  enableHomeDelivery: true,
  enableCodPayment: true,
  enableOnlineSlot: true,
  freeDeliveryMinAmount: 0,
  deliveryFeeAmount: 0,
  expressPincodesCsv: '602024, 602025, 602001, 600072, 600054, 600109',
  enforceRxAtCheckout: false,
  billTemplate: {
    sampleBillImageUrl: '',
    stampImageUrl: '',
    billStyle: 'CASH_MEMO_RULED',
    paperTint: 'white',
    headerTitle: 'TAX INVOICE / CASH BILL',
    showBatchAndExpiry: true,
    showGstBreakdown: true,
    showMrpSavings: true,
    showDoctorLine: false,
    footerNote: 'Thank you for shopping at National Supermarket! Freshness guaranteed.',
    signatoryLabel: 'Store Manager / Authorized Signatory',
  },
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim()
  if (clean.length !== 6) return { r: 26, g: 82, b: 138 }
  const num = parseInt(clean, 16)
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  }
}

function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex)
  const toLinear = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
}

function shadeHex(hex: string, factor: number): string {
  const { r, g, b } = hexToRgb(hex)
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
  const nr = factor < 0 ? clamp(r * (1 + factor)) : clamp(r + (255 - r) * factor)
  const ng = factor < 0 ? clamp(g * (1 + factor)) : clamp(g + (255 - g) * factor)
  const nb = factor < 0 ? clamp(b * (1 + factor)) : clamp(b + (255 - b) * factor)
  return `#${nr.toString(16).padStart(2, '0')}${ng.toString(16).padStart(2, '0')}${nb.toString(16).padStart(2, '0')}`
}

export function formatPhoneTelHref(phoneDisplay: string): string {
  const digits = String(phoneDisplay || '').replace(/\D/g, '')
  if (!digits) return 'tel:+919943200746'
  if (digits.length === 10) return `tel:+91${digits}`
  return `tel:+${digits}`
}

export function formatWhatsAppHref(whatsappNumber: string, pharmacyNameEn: string): string {
  const digits = String(whatsappNumber || '').replace(/\D/g, '') || '919943200746'
  const normalized = digits.length === 10 ? `91${digits}` : digits
  const msg = encodeURIComponent(
    `Hello ${pharmacyNameEn || 'National Supermarket'}, I would like to order groceries.`,
  )
  return `https://wa.me/${normalized}?text=${msg}`
}

export function applySiteConfigToDocument(
  cfg: SiteConfig,
  customerOverrideMode?: 'light' | 'dark' | null,
): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement

  const effectiveMode: 'light' | 'dark' =
    cfg.allowCustomerThemeToggle && customerOverrideMode
      ? customerOverrideMode
      : cfg.colorMode

  root.setAttribute('data-theme', effectiveMode)

  const switchedFromAdminMode = effectiveMode !== cfg.colorMode
  const canvas = switchedFromAdminMode
    ? effectiveMode === 'dark'
      ? '#0b111e'
      : '#f7f9fc'
    : cfg.canvasColor
  const surface = switchedFromAdminMode
    ? effectiveMode === 'dark'
      ? '#131c2e'
      : '#ffffff'
    : cfg.surfaceColor
  const tint = switchedFromAdminMode
    ? effectiveMode === 'dark'
      ? '#1b2740'
      : shadeHex(cfg.primaryColor, 0.9)
    : cfg.tintColor

  let primary = cfg.primaryColor
  if (effectiveMode === 'dark' && relativeLuminance(primary) < 0.14) {
    primary = shadeHex(primary, 0.36)
  }
  const primaryHover =
    cfg.primaryHoverColor && !switchedFromAdminMode
      ? cfg.primaryHoverColor
      : shadeHex(primary, effectiveMode === 'dark' ? 0.15 : -0.22)

  const primaryLum = relativeLuminance(primary)
  const brandOnPrimary = primaryLum > 0.42 ? '#0f172a' : '#ffffff'

  const surfaceIsDark = relativeLuminance(surface) < 0.25
  const inkPrimary = surfaceIsDark ? '#f8fafc' : '#162235'
  const inkSecondary = surfaceIsDark ? '#94a3b8' : '#526378'
  const borderColor = surfaceIsDark ? '#243047' : '#e2e8f0'
  const borderStrong = surfaceIsDark ? '#374766' : '#cbd5e1'
  const subtleBg = surfaceIsDark ? '#182236' : '#f1f5f9'

  let accent = cfg.accentColor
  if (surfaceIsDark && relativeLuminance(accent) < 0.16) {
    accent = shadeHex(accent, 0.42)
  }
  const accentRxBg = surfaceIsDark ? shadeHex(accent, -0.68) : shadeHex(accent, 0.88)

  const { r: pr, g: pg, b: pb } = hexToRgb(primary)

  root.style.setProperty('--bg-canvas', canvas)
  root.style.setProperty('--bg-surface', surface)
  root.style.setProperty('--bg-card-frame', '#ffffff')
  root.style.setProperty('--bg-tint', tint)
  root.style.setProperty('--bg-subtle', subtleBg)
  root.style.setProperty('--border-color', borderColor)
  root.style.setProperty('--border-strong', borderStrong)
  root.style.setProperty('--ink-primary', inkPrimary)
  root.style.setProperty('--ink-secondary', inkSecondary)
  root.style.setProperty('--brand-primary', primary)
  root.style.setProperty('--brand-primary-hover', primaryHover)
  root.style.setProperty('--brand-on-primary', brandOnPrimary)
  root.style.setProperty('--accent-rx', accent)
  root.style.setProperty('--accent-rx-bg', accentRxBg)
  root.style.setProperty('--ribbon-bg', cfg.ribbonBgColor || '#0f172a')
  root.style.setProperty('--dept-bar-bg', cfg.departmentBarBgColor || '#134e4a')
  root.style.setProperty('--shadow-card-hover', `0 12px 26px -8px rgba(${pr}, ${pg}, ${pb}, 0.18)`)

  const densityMap = {
    compact: { col: '186px', imgH: '150px' },
    comfortable: { col: '218px', imgH: '174px' },
    spacious: { col: '248px', imgH: '196px' },
  }
  const dens = densityMap[cfg.cardDensity] || densityMap.comfortable
  root.style.setProperty('--shelf-col-min', dens.col)
  root.style.setProperty('--shelf-img-h', dens.imgH)

  const radiusMap = {
    sharp: { btn: '4px', card: '6px' },
    rounded: { btn: '7px', card: '11px' },
    pill: { btn: '999px', card: '16px' },
  }
  const rad = radiusMap[cfg.buttonRadius] || radiusMap.rounded
  root.style.setProperty('--btn-radius', rad.btn)
  root.style.setProperty('--card-radius', rad.card)

  const searchWidthMap = {
    compact: '215px',
    medium: '340px',
    wide: '520px',
  }
  root.style.setProperty(
    '--hero-search-max-w',
    searchWidthMap[cfg.searchBarSize] || searchWidthMap.compact,
  )

  const titleTa = cfg.pharmacyNameTa ? ` (${cfg.pharmacyNameTa})` : ''
  document.title = `${cfg.pharmacyNameEn}${titleTa} | Groceries & Daily Essentials`
}
