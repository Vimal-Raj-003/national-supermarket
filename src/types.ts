export interface Product {
  id: number
  sku: string
  name: string
  genericName: string
  category: string
  dosageForm: string
  packSize: string
  price: number
  mrp: number
  gstPercent: number
  stock: number
  batchNumber?: string
  expiryDate?: string
  drugSchedule?: 'OTC' | 'H' | 'H1' | string
  isExpired?: boolean
  daysToExpiry?: number | null
  manufacturer: string
  prescriptionRequired: boolean
  featured: boolean
  imageUrl: string
  hasCustomImage: boolean
  description: string
  usageNotes: string
  createdAt: string
  updatedAt: string
}

export interface CategorySummary {
  name: string
  count: number
}

export interface CustomerUser {
  id: number
  name: string
  email: string
  phone: string
  addressLine: string
  city: string
  state: string
  pincode: string
  loginCount?: number
  lastLoginAt?: string
  createdAt: string
}

export interface CartItem {
  product: Product
  quantity: number
}

export interface OrderItem {
  id: number
  productId: number
  productName: string
  packSize: string
  unitPrice: number
  quantity: number
  lineTotal: number
  batchNumber?: string
  expiryDate?: string
  gstPercent?: number
  drugSchedule?: string
}

export interface Order {
  id: number
  orderNumber: string
  userId: number
  customerName: string
  customerEmail: string
  customerPhone: string
  shippingAddress: string
  shippingCity: string
  shippingState: string
  shippingPincode: string
  deliveryMode?: 'HOME_DELIVERY' | 'STORE_PICKUP' | 'COUNTER_POS' | string
  orderChannel?: 'ONLINE' | 'OFFLINE' | string
  prescriptionNote: string
  prescriptionUrl?: string
  prescriptionStatus?: 'NOT_REQUIRED' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'CALLBACK_REQUESTED' | string
  doctorName?: string
  subtotal: number
  deliveryFee: number
  totalAmount: number
  paymentMethod: string
  paymentStatus: 'PAID' | 'FAILED' | 'PENDING' | string
  orderStatus: 'CONFIRMED' | 'PACKED' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED' | string
  paymentRef: string
  failureReason?: string
  emailSent: boolean
  emailError: string
  whatsappBillSent?: boolean
  whatsappSentAt?: string
  whatsappStatusNote?: string
  createdAt: string
  items: OrderItem[]
}

export interface PrescriptionEntry {
  id: number
  rxNumber: string
  userId: number | null
  orderId: number | null
  orderNumber?: string
  customerName: string
  customerEmail: string
  customerPhone: string
  deliveryMode: 'HOME_DELIVERY' | 'STORE_PICKUP' | string
  shippingPincode: string
  shippingAddress: string
  patientNotes: string
  fileUrl: string
  fileMime: string
  status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'CALLBACK_REQUESTED' | string
  doctorName: string
  pharmacistNotes: string
  reviewedBy: string
  reviewedAt: string
  createdAt: string
}

export interface ScheduleAuditEntry {
  orderId: number
  orderNumber: string
  patientName: string
  patientPhone: string
  doctorName: string
  medicineName: string
  drugSchedule: string
  batchNumber: string
  expiryDate: string
  quantity: number
  dispensedAt: string
}

export interface SosRequestEntry {
  id: number
  sosNumber: string
  customerName: string
  customerPhone: string
  address: string
  pincode: string
  emergencyType: string
  medicinesNeeded: string
  status: 'OPEN_URGENT' | 'DISPATCHED_15M' | 'RESOLVED' | string
  createdAt: string
  resolvedAt: string
}

export interface ScannedRxMatch {
  product: Product
  quantity: number
  dosageHint: string
  confidence: string
}

export interface AiScanPrescriptionResponse {
  fileUrl: string
  fileMime: string
  engine: string
  extractedText: string
  doctorName: string
  matchedItems: ScannedRxMatch[]
}

export interface VisitorSessionEntry {
  sessionId: string
  userId: number | null
  customerName: string
  customerEmail: string
  customerPhone: string
  enteredAt: string
  loginAt: string
  lastSeenAt: string
  exitedAt: string
  durationSeconds: number
  isOnline: boolean
  searches: string[]
  clicks: string[]
  cartAdds: string[]
  purchases: string[]
}

export interface DoseScheduleEntry {
  id: number
  orderId: number | null
  orderNumber: string
  customerName: string
  customerPhone: string
  medicineName: string
  morning: boolean
  afternoon: boolean
  night: boolean
  foodTiming: 'AFTER_FOOD' | 'BEFORE_FOOD' | string
  durationDays: number
  startDate: string
  endDate: string
  lastSentSlot: string
  lastSentAt: string
  active: boolean
  createdAt: string
}

export interface DoseReminderLogEntry {
  id: number
  scheduleId: number
  customerName: string
  customerPhone: string
  medicineName: string
  slotLabel: string
  dayNumber: number
  totalDays: number
  messageText: string
  deliveryChannel: string
  createdAt: string
}

export interface BaileysSessionState {
  status: 'DISCONNECTED' | 'CONNECTING' | 'QR_READY' | 'CONNECTED' | string
  qrDataUrl: string
  connectedPhone: string
  connectedName: string
  lastError: string
  messagesSentCount: number
  updatedAt: string
}

export interface WhatsAppConfigView {
  provider: string
  phoneNumberId: string
  hasAccessToken: boolean
  webhookUrl: string
  configured: boolean
  baileys?: BaileysSessionState
}

export interface RefillCandidate {
  userId: number
  customerName: string
  customerEmail: string
  customerPhone: string
  lastOrderNumber: string
  lastOrderDate: string
  daysSinceLastOrder: number
  medicinesSummary: string
  lastAmount: number
}

export interface DailySalesPoint {
  date: string
  label: string
  fullDateLabel?: string
  ordersCount: number
  attemptsCount?: number
  attemptedValue?: number
  buyersCount: number
  buyersNames: string[]
  unitsSold: number
  revenue: number
}

export interface CategoryBreakdownItem {
  category: string
  productCount: number
  stockUnits: number
  stockValue: number
  soldUnits: number
  salesRevenue: number
}

export interface ActiveCartSession {
  sessionId: string
  userId: number | null
  customerName: string
  customerEmail: string
  itemsCount: number
  cartTotal: number
  items: Array<{ id: number; name: string; quantity: number; price: number }>
  updatedAt: string
}

export interface LoginEventEntry {
  id: number
  userId: number
  customerName: string
  customerEmail: string
  customerPhone: string
  eventType: 'LOGIN' | 'REGISTER' | 'SIGNUP' | 'LOGOUT' | string
  createdAt: string
}

export interface ActivityEventEntry {
  id: number
  actorType: 'CUSTOMER' | 'GUEST' | 'ADMIN' | 'SYSTEM' | string
  userId: number | null
  actorName: string
  actorEmail: string
  eventType: string
  summary: string
  createdAt: string
}

export interface StockLedgerItem extends Product {
  unitsSold: number
  onlineUnitsSold?: number
  offlineUnitsSold?: number
  salesRevenue: number
  inActiveCarts: number
  remainingStock: number
}

export interface SmtpConfigView {
  host: string
  port: number
  user: string
  hasPassword: boolean
  from: string
  configured: boolean
}

export interface ExcelSyncStatus {
  excelPath: string
  watcherActive: boolean
  lastSyncedAt: string
  lastCreatedCount: number
  lastUpdatedCount: number
  totalSyncedRows: number
  googleSheetUrl: string
  googleSheetStatus?: 'CONNECTED' | 'RESTRICTED' | 'ERROR' | 'IDLE' | string
  syncedSheets?: string[]
  diagnosticNote?: string
  catalogVersion?: number
  lastError: string
}

export interface EmailLogEntry {
  id: number
  orderId: number | null
  recipient: string
  subject: string
  status: 'SENT' | 'FAILED' | string
  providerResponse: string
  createdAt: string
}

export interface DoctorProfile {
  id: number
  name: string
  qualification: string
  specialty: string
  experienceYears: number
  languages: string
  timings: string
  fee: number
  mode: string
  location: string
}

export interface DoctorConsultationEntry {
  id: number
  bookingNumber: string
  doctorId: number
  doctorName: string
  specialty: string
  patientName: string
  patientPhone: string
  patientAge: string
  consultMode: 'ONLINE_CALL' | 'CLINIC_VISIT' | string
  preferredSlot: string
  symptoms: string
  status: 'BOOKED' | 'COMPLETED' | 'CANCELLED' | string
  createdAt: string
}

export type ThemePresetId =
  | 'clinical_navy'
  | 'medical_teal'
  | 'royal_indigo'
  | 'warm_burgundy'
  | 'ayurveda_sage'
  | 'midnight_slate'
  | 'custom'

export interface StoreGallerySlide {
  id: string
  src: string
  title: string
  focusPos: string
}

export interface BillTemplateConfig {
  sampleBillImageUrl: string
  stampImageUrl: string
  billStyle: 'CASH_MEMO_RULED' | 'THERMAL_RECEIPT' | 'GST_TAX_INVOICE'
  paperTint: 'white' | 'ivory' | 'pink_memo'
  headerTitle: string
  showBatchAndExpiry: boolean
  showGstBreakdown: boolean
  showMrpSavings: boolean
  showDoctorLine: boolean
  footerNote: string
  signatoryLabel: string
}

export interface SiteConfig {
  themePreset: ThemePresetId
  colorMode: 'light' | 'dark'
  primaryColor: string
  primaryHoverColor: string
  accentColor: string
  canvasColor: string
  surfaceColor: string
  tintColor: string
  ribbonBgColor: string
  departmentBarBgColor: string
  showDepartmentBar: boolean
  allowCustomerThemeToggle: boolean
  cardDensity: 'compact' | 'comfortable' | 'spacious'
  buttonRadius: 'sharp' | 'rounded' | 'pill'
  searchBarSize: 'compact' | 'medium' | 'wide'

  pharmacyNameEn: string
  pharmacyNameTa: string
  tagline: string
  customLogoUrl: string
  phoneDisplay: string
  whatsappNumber: string
  upiId?: string
  addressShort: string
  addressFull: string
  storeHours: string
  gstin: string
  drugLicenseNo: string
  mapsUrl: string
  googleRating: string
  googleReviewCount: number
  showGoogleRating: boolean
  footerCredit: string

  showTopRibbon: boolean
  ribbonBadgeText: string
  ribbonCallLabel: string
  showPhoneInTopRibbon: boolean
  announcementBarText: string
  cartButtonLabel: string
  searchPlaceholder: string
  heroHeadline: string
  heroSubtext: string
  heroBannerUrl: string
  showDoctorsModule: boolean
  showQuickRxHeroBtn: boolean
  showStoreGalleryNav: boolean
  showAdminNavLink: boolean

  showQuickPickRoll: boolean
  quickPickTitle: string
  autoScrollQuickPick: boolean
  showDiscountBadges: boolean
  showBuyNowButton: boolean
  prescriptionBadgeLabel: string
  showStoreShowcase: boolean
  showcaseAutoSlideMs: number
  gallerySlides: StoreGallerySlide[]
  showFloatingCartDock: boolean
  showChatbot: boolean
  chatbotWelcomeText: string

  acceptingOnlineOrders: boolean
  orderPausedMessage: string
  enableStorePickup: boolean
  enableHomeDelivery: boolean
  enableCodPayment: boolean
  enableOnlineSlot: boolean
  freeDeliveryMinAmount: number
  deliveryFeeAmount: number
  expressPincodesCsv: string
  enforceRxAtCheckout: boolean
  billTemplate?: BillTemplateConfig
}

export interface AdminCustomerRow extends CustomerUser {
  ordersCount: number
  totalSpent: number
}

export interface AdminDashboardData {
  stats: {
    totalProducts: number
    totalRemainingStock: number
    totalUnitsSold: number
    lowStockProducts: number
    outOfStockProducts: number
    totalCustomers: number
    todayLoginsCount: number
    paidOrdersCount: number
    onlineOrdersCount?: number
    offlineOrdersCount?: number
    totalOrdersAttempts?: number
    uniquePaidBuyers: number
    paidRevenue: number
    onlineRevenue?: number
    offlineRevenue?: number
    todayOrdersCount: number
    todayBuyersCount: number
    todayRevenue: number
    todayUnitsSold: number
    activeCartsCount: number
    activeCartUnits: number
    activeCartValue: number
    pendingPrescriptionsCount?: number
    nearExpiryCount?: number
    expiredCount?: number
    openSosCount?: number
    codPendingCount?: number
    codPendingRevenue?: number
  }
  siteConfig?: SiteConfig
  doctorsDirectory?: DoctorProfile[]
  heroBannerUrl?: string
  drugLicenseNo?: string
  prescriptions?: PrescriptionEntry[]
  sosRequests?: SosRequestEntry[]
  visitorSessions?: VisitorSessionEntry[]
  doseSchedules?: DoseScheduleEntry[]
  doseReminderLogs?: DoseReminderLogEntry[]
  whatsappConfig?: WhatsAppConfigView
  consultations?: DoctorConsultationEntry[]
  scheduleRegister?: ScheduleAuditEntry[]
  refillCandidates?: RefillCandidate[]
  categoryBreakdown?: CategoryBreakdownItem[]
  dailyBreakdown: DailySalesPoint[]
  orders: Order[]
  activeCarts: ActiveCartSession[]
  loginEvents: LoginEventEntry[]
  activityEvents?: ActivityEventEntry[]
  customers: AdminCustomerRow[]
  stockLedger: StockLedgerItem[]
  excelSync: ExcelSyncStatus
  smtp: SmtpConfigView
  emailLogs: EmailLogEntry[]
}

export interface ChatResponse {
  reply: string
  products: Product[]
  suggestions: string[]
  action?: {
    type: 'route' | 'tel'
    label: string
    target: string
  }
}
