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
    label: 'Fresh Botanical Emerald',
    subtitle: 'Farm-fresh emerald green, harvest citrus & soft organic mint-ivory canvas',
    colorMode: 'light',
    primaryColor: '#15803d',
    primaryHoverColor: '#166534',
    accentColor: '#ea580c',
    canvasColor: '#f5faf6',
    surfaceColor: '#ffffff',
    tintColor: '#e8f5ec',
    ribbonBgColor: '#0f4c25',
    departmentBarBgColor: '#ffffff',
  },
  {
    id: 'midnight_slate',
    label: 'Botanical Night Market',
    subtitle: 'Deep forest night mode with vibrant leaf green & warm citrus accents',
    colorMode: 'dark',
    primaryColor: '#22c55e',
    primaryHoverColor: '#16a34a',
    accentColor: '#fb923c',
    canvasColor: '#0b1510',
    surfaceColor: '#122119',
    tintColor: '#192e23',
    ribbonBgColor: '#07100b',
    departmentBarBgColor: '#0f1c15',
  },
  {
    id: 'ayurveda_sage',
    label: 'Organic Olive & Harvest Lime',
    subtitle: 'Natural olive grove green on warm cream canvas',
    colorMode: 'light',
    primaryColor: '#3f6212',
    primaryHoverColor: '#365314',
    accentColor: '#d97706',
    canvasColor: '#f8faf4',
    surfaceColor: '#ffffff',
    tintColor: '#eef5e4',
    ribbonBgColor: '#273d0b',
    departmentBarBgColor: '#ffffff',
  },
  {
    id: 'medical_teal',
    label: 'Fresh Mint & Teal Mart',
    subtitle: 'Crisp ocean-mint teal with clean white shelves',
    colorMode: 'light',
    primaryColor: '#0f766e',
    primaryHoverColor: '#115e59',
    accentColor: '#ea580c',
    canvasColor: '#f4fbf9',
    surfaceColor: '#ffffff',
    tintColor: '#e6f7f4',
    ribbonBgColor: '#134e4a',
    departmentBarBgColor: '#ffffff',
  },
  {
    id: 'warm_burgundy',
    label: 'Saffron & Spice Market',
    subtitle: 'Warm terracotta spice red on soft ivory',
    colorMode: 'light',
    primaryColor: '#c2410c',
    primaryHoverColor: '#9a3412',
    accentColor: '#15803d',
    canvasColor: '#fcf8f5',
    surfaceColor: '#ffffff',
    tintColor: '#ffedd5',
    ribbonBgColor: '#7c2d12',
    departmentBarBgColor: '#ffffff',
  },
  {
    id: 'clinical_navy',
    label: 'Classic Royal Mart Blue',
    subtitle: 'Clean retail cobalt on bright daylight white',
    colorMode: 'light',
    primaryColor: '#1d4ed8',
    primaryHoverColor: '#1e40af',
    accentColor: '#16a34a',
    canvasColor: '#f6f9fe',
    surfaceColor: '#ffffff',
    tintColor: '#e8f0fe',
    ribbonBgColor: '#172554',
    departmentBarBgColor: '#ffffff',
  },
]

export const DEFAULT_GALLERY_SLIDES: StoreGallerySlide[] = [
  {
    id: 'ai-produce',
    src: '/images/studio/ai-supermarket-produce.webp',
    title: 'Farm-Fresh Fruits, Vegetables & Daily Greens Aisle',
    focusPos: 'center center',
  },
  {
    id: 'ai-aisle',
    src: '/images/studio/ai-supermarket-aisle.webp',
    title: 'Organized Rice, Pulses, Cooking Oils & Masala Aisle',
    focusPos: 'center center',
  },
  {
    id: 'ai-dairy',
    src: '/images/studio/ai-supermarket-dairy.webp',
    title: 'Chilled Dairy, Fresh Bakery & Beverages Counter',
    focusPos: 'center center',
  },
  {
    id: 'ai-checkout',
    src: '/images/studio/ai-supermarket-checkout.webp',
    title: 'Express POS Billing Counter & Same-Day Home Delivery',
    focusPos: 'center center',
  },
]

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  themePreset: 'royal_indigo',
  colorMode: 'light',
  primaryColor: '#15803d',
  primaryHoverColor: '#166534',
  accentColor: '#ea580c',
  canvasColor: '#f5faf6',
  surfaceColor: '#ffffff',
  tintColor: '#e8f5ec',
  ribbonBgColor: '#0f4c25',
  departmentBarBgColor: '#ffffff',
  showDepartmentBar: false,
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
  searchPlaceholder: 'Search rice, vegetables, milk, cooking oils...',
  heroHeadline: '',
  heroSubtext: '',
  heroBannerUrl: '',
  showDoctorsModule: false,
  showQuickRxHeroBtn: false,
  showStoreGalleryNav: true,
  showAdminNavLink: false,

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
