import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import XLSX from 'xlsx'
import { db, getSetting, mapProductRow, setSetting } from './db.mjs'

const EXCEL_FILENAME = 'supermarket-inventory.xlsx'
let lastSyncedHash = ''
let lastGoogleContentHash = ''

let catalogVersion = 1
let lastCatalogEvent = {
  version: 1,
  source: 'startup',
  message: 'Initial catalog ready',
  syncedAt: new Date().toISOString(),
}
const sseClients = new Set()

export function bumpCatalogVersion(source = 'update', message = 'Catalog updated') {
  catalogVersion += 1
  lastCatalogEvent = {
    version: catalogVersion,
    source,
    message,
    syncedAt: new Date().toISOString(),
  }
  const payload = `data: ${JSON.stringify(lastCatalogEvent)}\n\n`
  for (const client of sseClients) {
    try {
      client.write(payload)
    } catch {
      sseClients.delete(client)
    }
  }
  return lastCatalogEvent
}

export function getCatalogVersionState() {
  return {
    version: catalogVersion,
    lastEvent: lastCatalogEvent,
  }
}

export function subscribeCatalogEvents(req, res) {
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache, no-transform')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  if (typeof res.flushHeaders === 'function') res.flushHeaders()

  res.write(`data: ${JSON.stringify(lastCatalogEvent)}\n\n`)
  sseClients.add(res)

  const keepAlive = setInterval(() => {
    try {
      res.write(': keepalive\n\n')
    } catch {
      clearInterval(keepAlive)
      sseClients.delete(res)
    }
  }, 18000)

  req.on('close', () => {
    clearInterval(keepAlive)
    sseClients.delete(res)
  })
}

let syncState = {
  excelPath: '',
  watcherActive: false,
  lastSyncedAt: '',
  lastCreatedCount: 0,
  lastUpdatedCount: 0,
  totalSyncedRows: 0,
  googleSheetUrl: '',
  googleSheetStatus: 'IDLE',
  syncedSheets: [],
  diagnosticNote: '',
  lastError: '',
}

function normalizeHeaderKey(key) {
  return String(key || '')
    .trim()
    .toLowerCase()
    .replace(/%/g, 'percent')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
}

function parseFlexibleNumber(val, fallback = NaN) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback
  const raw = String(val ?? '').trim()
  if (!raw) return fallback
  const cleaned = raw
    .replace(/inr|rs\.?|rupees?/gi, '')
    .replace(/[₹$,%\s]/g, '')
    .replace(/\/-$/g, '')
    .trim()
  if (!cleaned) return fallback
  const n = Number(cleaned)
  return Number.isFinite(n) ? n : fallback
}

function toBoolInt(val, fallback = 0) {
  if (typeof val === 'boolean') return val ? 1 : 0
  const s = String(val ?? '').trim().toLowerCase()
  if (!s) return fallback
  return s === '1' || s === 'true' || s === 'yes' || s === 'rx' || s === 'y' ? 1 : 0
}

function parseStockFromRecord(rec, existing) {
  const fallbackStock = existing ? Number(existing.stock ?? 50) : 50
  const rawStatus = String(
    rec.status ?? rec.availability ?? rec.stock_status ?? '',
  )
    .trim()
    .toLowerCase()
  const rawStockCell = String(
    rec.stock ?? rec.qty ?? rec.quantity ?? rec.balance ?? rec.packs ?? '',
  ).trim()
  const lowerStockCell = rawStockCell.toLowerCase()

  const outKeywords = [
    'out of stock',
    'out_of_stock',
    'outofstock',
    'out',
    'no stock',
    'nostock',
    'sold out',
    'soldout',
    'nil',
    'none',
    'empty',
    'unavailable',
  ]

  if (
    outKeywords.some((kw) => lowerStockCell === kw || rawStatus === kw) ||
    rawStatus.includes('out of stock') ||
    lowerStockCell.includes('out of stock')
  ) {
    return 0
  }

  const addDelta = parseFlexibleNumber(rec.add_stock ?? rec.restock ?? '', NaN)
  if (Number.isFinite(addDelta) && addDelta !== 0) {
    return Math.max(0, Math.floor((existing ? Number(existing.stock ?? 0) : 0) + addDelta))
  }

  // Relative "+10" or "-5" string entered directly in Stock cell on an existing medicine
  if (existing && /^[+-]\s*\d+$/.test(rawStockCell)) {
    const rel = Number(rawStockCell.replace(/\s+/g, ''))
    if (Number.isFinite(rel)) {
      return Math.max(0, Math.floor(Number(existing.stock ?? 0) + rel))
    }
  }

  const parsedStock = parseFlexibleNumber(rawStockCell, fallbackStock)
  return parsedStock >= 0 ? Math.floor(parsedStock) : fallbackStock
}

const KNOWN_HEADER_KEYS = new Set([
  'sku',
  'code',
  'id',
  's_no',
  'sl_no',
  'sr_no',
  'medicine_name',
  'medicine',
  'medicines',
  'name',
  'product_name',
  'product',
  'products',
  'item_name',
  'item',
  'drug_name',
  'drug',
  'tablet',
  'capsule',
  'brand',
  'brand_name',
  'title',
  'particulars',
  'selling_price',
  'sale_price',
  'offer_price',
  'price',
  'rate',
  'mrp',
  'amount',
  'cost',
  'rs',
  'inr',
  'gst_percent',
  'gst',
  'tax',
  'stock',
  'qty',
  'quantity',
  'balance',
  'packs',
  'status',
  'availability',
  'stock_status',
  'add_stock',
  'restock',
  'pack_size',
  'pack',
  'packing',
  'category',
  'dosage_form',
  'type',
  'form',
  'batch_number',
  'batch_no',
  'batch',
  'expiry_date',
  'expiry',
  'exp_date',
  'exp',
  'drug_schedule',
  'schedule',
])

export function getExcelFilePath(rootDir) {
  return path.join(rootDir, EXCEL_FILENAME)
}

export function getExcelSyncStatus() {
  const savedUrl = getSetting('google_sheet_url', syncState.googleSheetUrl)
  return {
    ...syncState,
    googleSheetUrl: savedUrl,
    googleSheetStatus: savedUrl ? syncState.googleSheetStatus : 'IDLE',
    catalogVersion,
  }
}

export function exportDatabaseToExcelFile(rootDir) {
  try {
    const filePath = getExcelFilePath(rootDir)
    const rows = db.prepare('SELECT * FROM products ORDER BY id ASC').all()
    const sheetData = rows.map((r) => ({
      SKU: r.sku || `VCP-${r.id}`,
      Medicine_Name: r.name,
      Pack_Size: r.pack_size,
      Selling_Price: Number(r.price),
      MRP: Number(r.mrp),
      GST_Percent: r.gst_percent !== undefined ? Number(r.gst_percent) : 12,
      Stock: Number(r.stock),
      Batch_Number: r.batch_number || '',
      Expiry_Date: r.expiry_date || '',
      Drug_Schedule: r.drug_schedule || (r.prescription_required ? 'H' : 'OTC'),
      Status: Number(r.stock) > 0 ? 'In Stock' : 'Out of Stock',
      Category: r.category,
      Dosage_Form: r.dosage_form,
      Rx_Required: r.prescription_required ? 'Yes' : 'No',
      Composition: r.generic_name || '',
      Manufacturer: r.manufacturer || '',
      Image_URL: r.image_url || '',
      Description: r.description || '',
    }))

    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.json_to_sheet(sheetData)
    ws['!cols'] = [
      { wch: 16 },
      { wch: 28 },
      { wch: 22 },
      { wch: 14 },
      { wch: 12 },
      { wch: 12 },
      { wch: 10 },
      { wch: 20 },
      { wch: 16 },
      { wch: 12 },
      { wch: 28 },
      { wch: 20 },
      { wch: 28 },
      { wch: 32 },
    ]
    XLSX.utils.book_append_sheet(wb, ws, 'Medicines')
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
    fs.writeFileSync(filePath, buf)
    lastSyncedHash = crypto.createHash('sha256').update(buf).digest('hex')
    syncState.excelPath = filePath
    syncState.totalSyncedRows = rows.length
  } catch (err) {
    syncState.lastError = err?.message || ''
  }
}

function computeWorkbookContentHash(wb) {
  const payload = wb.SheetNames.map((sheetName) => ({
    sheetName,
    rows: XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: '' }),
  }))
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex')
}

function extractSheetRecords(sheet, sheetName) {
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })
  const nonEmptyRows = matrix.filter(
    (row) => Array.isArray(row) && row.some((cell) => String(cell ?? '').trim() !== ''),
  )
  if (nonEmptyRows.length === 0) {
    return { records: [], hasExplicitPackCol: false, headerOnly: false }
  }

  const firstRow = nonEmptyRows[0]
  const normalizedFirstRow = firstRow.map((c) => normalizeHeaderKey(c))
  const hasHeaderRow = normalizedFirstRow.some((k) => KNOWN_HEADER_KEYS.has(k))

  if (hasHeaderRow) {
    if (nonEmptyRows.length === 1) {
      return { records: [], hasExplicitPackCol: false, headerOnly: true, sheetName }
    }
    const headers = normalizedFirstRow.map((k, idx) => k || `col_${idx}`)
    const hasExplicitPackCol = headers.some((h) =>
      ['pack_size', 'pack', 'packing', 'strip', 'size'].includes(h),
    )
    const records = nonEmptyRows.slice(1).map((row) => {
      const rec = { __rawRow: row }
      headers.forEach((h, idx) => {
        rec[h] = row[idx] ?? ''
      })
      return rec
    })
    return { records, hasExplicitPackCol, headerOnly: false }
  }

  // Headerless quick-entry sheet: Col A = Medicine Name, Col B = Price, Col C = Stock or Pack
  const records = nonEmptyRows.map((row) => {
    const colA = String(row[0] ?? '').trim()
    const colB = row[1] ?? ''
    const colC = row[2] ?? ''
    const rec = {
      medicine_name: colA,
      selling_price: colB,
      __rawRow: row,
    }
    const numC = parseFlexibleNumber(colC, NaN)
    if (Number.isFinite(numC)) rec.stock = numC
    else if (String(colC).trim()) rec.pack_size = String(colC).trim()
    return rec
  })
  return { records, hasExplicitPackCol: false, headerOnly: false }
}

export function importWorkbookBufferToDb(buffer, options = {}) {
  const wb = XLSX.read(buffer, { type: 'buffer' })
  if (!wb.SheetNames || wb.SheetNames.length === 0) {
    throw new Error('Spreadsheet contains no tabs/sheets.')
  }

  const contentHash = computeWorkbookContentHash(wb)
  if (options.skipIfHashMatches && options.previousHash && contentHash === options.previousHash) {
    return { unchanged: true, contentHash }
  }

  let createdCount = 0
  let updatedCount = 0
  const errors = []
  const syncedSheets = []
  const headerOnlySheets = []
  const now = new Date().toISOString()

  const findBySku = db.prepare('SELECT * FROM products WHERE sku = ?')
  const findByNameAndPack = db.prepare(
    'SELECT * FROM products WHERE LOWER(name) = LOWER(?) AND LOWER(pack_size) = LOWER(?)',
  )
  const findByNameOnly = db.prepare('SELECT * FROM products WHERE LOWER(name) = LOWER(?) ORDER BY id ASC')

  const insertStmt = db.prepare(`
    INSERT INTO products (
      sku, name, generic_name, category, dosage_form, pack_size,
      price, mrp, gst_percent, stock, batch_number, expiry_date, drug_schedule,
      manufacturer, prescription_required, featured,
      image_url, description, usage_notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  const updateStmt = db.prepare(`
    UPDATE products
    SET sku = ?, name = ?, generic_name = ?, category = ?, dosage_form = ?,
        pack_size = ?, price = ?, mrp = ?, gst_percent = ?, stock = ?,
        batch_number = ?, expiry_date = ?, drug_schedule = ?,
        manufacturer = ?, prescription_required = ?, featured = ?, image_url = ?,
        description = ?, usage_notes = ?, updated_at = ?
    WHERE id = ?
  `)

  db.exec('BEGIN IMMEDIATE')
  try {
    for (const sheetName of wb.SheetNames) {
      const sheet = wb.Sheets[sheetName]
      if (!sheet) continue
      const { records, hasExplicitPackCol, headerOnly } = extractSheetRecords(sheet, sheetName)
      if (headerOnly) {
        headerOnlySheets.push(sheetName)
        continue
      }
      if (records.length === 0) continue

      let sheetTouched = 0
      records.forEach((rec, idx) => {
        let name = String(
          rec.medicine_name ||
            rec.medicine ||
            rec.medicines ||
            rec.name ||
            rec.product_name ||
            rec.product ||
            rec.products ||
            rec.item_name ||
            rec.item ||
            rec.drug_name ||
            rec.drug ||
            rec.tablet ||
            rec.capsule ||
            rec.brand_name ||
            rec.brand ||
            rec.title ||
            rec.particulars ||
            '',
        ).trim()

        // Fallback: if custom header was used in Col A, pick first non-numeric cell
        if (!name && Array.isArray(rec.__rawRow)) {
          const candidate = rec.__rawRow.find((cell) => {
            const s = String(cell ?? '').trim()
            return s.length >= 2 && !Number.isFinite(Number(s))
          })
          if (candidate) name = String(candidate).trim()
        }

        if (!name) return

        const skuInput = String(rec.sku || rec.code || '').trim()
        const rawPack = String(
          rec.pack_size || rec.pack || rec.packing || rec.strip || rec.size || '',
        ).trim()

        const existing =
          (skuInput ? findBySku.get(skuInput) : null) ||
          (hasExplicitPackCol && rawPack
            ? findByNameAndPack.get(name, rawPack)
            : findByNameOnly.get(name) ||
              findByNameAndPack.get(name, rawPack || 'Strip of 10 Tablets'))

        const parsedPrice = parseFlexibleNumber(
          rec.selling_price ??
            rec.sale_price ??
            rec.offer_price ??
            rec.price ??
            rec.rate ??
            rec.unit_price ??
            rec.amount ??
            rec.cost ??
            rec.rs ??
            rec.inr ??
            '',
          NaN,
        )
        const parsedMrp = parseFlexibleNumber(
          rec.mrp ?? rec.max_retail_price ?? rec.list_price ?? '',
          NaN,
        )

        // Allow quick medicine testing even before Price column is filled
        let price = parsedPrice
        if (!Number.isFinite(price) || price <= 0) {
          if (Number.isFinite(parsedMrp) && parsedMrp > 0) {
            price = parsedMrp
          } else if (existing && Number(existing.price) > 0) {
            price = Number(existing.price)
          } else {
            price = 10
          }
        }

        const mrp =
          Number.isFinite(parsedMrp) && parsedMrp >= price
            ? parsedMrp
            : existing && Number(existing.mrp) >= price
              ? Number(existing.mrp)
              : price

        const parsedGst = parseFlexibleNumber(
          rec.gst_percent ?? rec.gst ?? rec.tax ?? rec.tax_percent ?? '',
          existing ? Number(existing.gst_percent ?? 12) : 12,
        )
        const gstPercent = parsedGst >= 0 && parsedGst <= 28 ? parsedGst : 12

        const stock = parseStockFromRecord(rec, existing)

        const packSize = rawPack || existing?.pack_size || 'Strip of 10 Tablets'
        const category =
          String(rec.category || rec.group || existing?.category || 'Fever & Pain').trim() ||
          'Fever & Pain'
        const dosageForm =
          String(rec.dosage_form || rec.type || rec.form || existing?.dosage_form || 'Tablet').trim() ||
          'Tablet'
        const genericName = String(
          rec.composition || rec.generic_name || rec.salt || existing?.generic_name || '',
        ).trim()
        const manufacturer = String(rec.manufacturer || existing?.manufacturer || '').trim()
        const batchNumber = String(
          rec.batch_number || rec.batch_no || rec.batch || existing?.batch_number || `NP26X${100 + idx}`,
        ).trim()
        const expiryDate = String(
          rec.expiry_date || rec.expiry || rec.exp_date || rec.exp || existing?.expiry_date || '2027-12-31',
        ).trim()
        const rawSchedule = String(
          rec.drug_schedule || rec.schedule || existing?.drug_schedule || '',
        )
          .trim()
          .toUpperCase()
        const rx = toBoolInt(
          rec.rx_required ?? rec.prescription_required ?? rec.rx,
          rawSchedule === 'H' || rawSchedule === 'H1'
            ? 1
            : existing
              ? Number(existing.prescription_required)
              : 0,
        )
        const drugSchedule =
          rawSchedule === 'H1' || rawSchedule === 'H'
            ? rawSchedule
            : rx === 1
              ? 'H'
              : 'OTC'
        const featured = toBoolInt(rec.featured ?? 'yes', existing ? Number(existing.featured) : 1)
        const imageUrl = String(rec.image_url || rec.image || existing?.image_url || '').trim()
        const description = String(rec.description || existing?.description || '').trim()
        const usageNotes = String(rec.usage_notes || existing?.usage_notes || '').trim()

        try {
          if (existing) {
            updateStmt.run(
              skuInput || existing.sku,
              name,
              genericName,
              category,
              dosageForm,
              packSize,
              Math.round(price * 100) / 100,
              Math.round(mrp * 100) / 100,
              gstPercent,
              stock,
              batchNumber,
              expiryDate,
              drugSchedule,
              manufacturer,
              rx,
              featured,
              imageUrl,
              description,
              usageNotes,
              now,
              existing.id,
            )
            updatedCount += 1
            sheetTouched += 1
          } else {
            const finalSku =
              skuInput ||
              `VCP-XLS-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`
            insertStmt.run(
              finalSku,
              name,
              genericName,
              category,
              dosageForm,
              packSize,
              Math.round(price * 100) / 100,
              Math.round(mrp * 100) / 100,
              gstPercent,
              stock,
              batchNumber,
              expiryDate,
              drugSchedule,
              manufacturer,
              rx,
              featured,
              imageUrl,
              description,
              usageNotes,
              now,
              now,
            )
            createdCount += 1
            sheetTouched += 1
          }
        } catch (rowErr) {
          errors.push(`${sheetName} Row ${idx + 2}: ${rowErr?.message || 'Skipped'}`)
        }
      })

      if (sheetTouched > 0) syncedSheets.push(sheetName)
    }
    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }

  let diagnosticNote = ''
  if (createdCount === 0 && updatedCount === 0) {
    if (headerOnlySheets.length > 0) {
      diagnosticNote = `Found column headers in tab "${headerOnlySheets.join(', ')}", but Row 2+ has no medicine entries yet. Add a medicine row below the header!`
    } else {
      diagnosticNote =
        'Sheet is currently empty. Type "Medicine" and "Price" in Row 1 and add medicine names in Row 2+.'
    }
  } else if (syncedSheets.length > 0) {
    diagnosticNote = `Synced tabs: ${syncedSheets.join(', ')}`
  }

  syncState.lastSyncedAt = now
  syncState.lastCreatedCount = createdCount
  syncState.lastUpdatedCount = updatedCount
  syncState.syncedSheets = syncedSheets
  syncState.diagnosticNote = diagnosticNote
  syncState.totalSyncedRows = Number(
    db.prepare('SELECT COUNT(*) AS c FROM products').get()?.c || 0,
  )
  syncState.lastError = ''

  return {
    unchanged: false,
    contentHash,
    createdCount,
    updatedCount,
    skippedCount: errors.length,
    syncedSheets,
    diagnosticNote,
    errors,
    products: db.prepare('SELECT * FROM products ORDER BY id DESC').all().map(mapProductRow),
  }
}

export function toGoogleSheetExportUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim()
  if (!trimmed) return ''

  // Published-to-web URL (/spreadsheets/d/e/2PACX-.../pubhtml or /pub)
  const pubMatch = trimmed.match(/\/spreadsheets\/d\/e\/([a-zA-Z0-9-_]+)/)
  if (pubMatch) {
    return `https://docs.google.com/spreadsheets/d/e/${pubMatch[1]}/pub?output=xlsx`
  }

  // Standard Google Sheet URL (/spreadsheets/d/<ID>/edit?gid=...#gid=...)
  const docMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/)
  if (docMatch) {
    return `https://docs.google.com/spreadsheets/d/${docMatch[1]}/export?format=xlsx`
  }

  return trimmed
}

function isRestrictedOrHtmlResponse(res, buf) {
  const finalUrl = String(res.url || '').toLowerCase()
  const contentType = String(res.headers.get('content-type') || '').toLowerCase()
  const head = buf.subarray(0, 300).toString('utf8').trim().toLowerCase()

  if (
    finalUrl.includes('accounts.google.com') ||
    finalUrl.includes('servicelogin') ||
    contentType.includes('text/html') ||
    head.startsWith('<!doctype html') ||
    head.startsWith('<html')
  ) {
    return true
  }
  return false
}

const RESTRICTED_HELP_MSG =
  'Google Sheet is Restricted (Private). Open your Google Sheet -> click "Share" (top-right) -> change General Access from "Restricted" to "Anyone with the link" -> it will auto-sync within 3 seconds!'

export async function syncFromGoogleSheetUrl(rawUrl, options = {}) {
  const cleanUrl = String(rawUrl || '').trim()
  const exportUrl = toGoogleSheetExportUrl(cleanUrl)
  if (!exportUrl || !/^https?:\/\//i.test(exportUrl)) {
    throw new Error('Paste a valid Google Sheets link (https://docs.google.com/spreadsheets/d/...).')
  }

  // Save valid Google Sheet URL immediately so the 3-second watcher auto-connects once shared
  if (cleanUrl.includes('docs.google.com/spreadsheets')) {
    setSetting('google_sheet_url', cleanUrl)
    syncState.googleSheetUrl = cleanUrl
  }

  const res = await fetch(exportUrl, {
    headers: {
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      Pragma: 'no-cache',
    },
  })

  const arrayBuf = await res.arrayBuffer()
  const buf = Buffer.from(arrayBuf)

  if (res.status === 401 || res.status === 403 || isRestrictedOrHtmlResponse(res, buf)) {
    syncState.googleSheetStatus = 'RESTRICTED'
    syncState.lastError = RESTRICTED_HELP_MSG
    throw new Error(RESTRICTED_HELP_MSG)
  }

  if (!res.ok) {
    const msg = `Unable to open Google Sheet (HTTP ${res.status}). Check the link and ensure Share access is "Anyone with the link".`
    syncState.googleSheetStatus = 'ERROR'
    syncState.lastError = msg
    throw new Error(msg)
  }

  const result = importWorkbookBufferToDb(buf, {
    skipIfHashMatches: Boolean(options.onlyIfChanged),
    previousHash: lastGoogleContentHash,
  })

  syncState.googleSheetStatus = 'CONNECTED'
  syncState.lastError = ''

  if (!result.unchanged && result.contentHash) {
    lastGoogleContentHash = result.contentHash
  }

  setSetting('google_sheet_url', cleanUrl)
  syncState.googleSheetUrl = cleanUrl
  return result
}

export function clearGoogleSheetConnection() {
  setSetting('google_sheet_url', '')
  lastGoogleContentHash = ''
  syncState.googleSheetUrl = ''
  syncState.googleSheetStatus = 'IDLE'
  syncState.lastError = ''
  syncState.diagnosticNote = ''
  syncState.syncedSheets = []
}

export function startLiveExcelWatcher(rootDir) {
  const excelPath = getExcelFilePath(rootDir)
  syncState.excelPath = excelPath

  // SQLite is the authoritative live inventory (tracking online + offline sales deductions).
  // Export current SQLite stock to Excel on startup so stale Excel files never overwrite sold stock.
  exportDatabaseToExcelFile(rootDir)

  syncState.watcherActive = true

  // 1. Poll local medicines-inventory.xlsx every 2 seconds for instant Ctrl+S Excel sync
  setInterval(() => {
    try {
      if (!fs.existsSync(excelPath)) return
      const buf = fs.readFileSync(excelPath)
      if (!buf || buf.length < 32) return
      const hash = crypto.createHash('sha256').update(buf).digest('hex')
      if (hash !== lastSyncedHash) {
        lastSyncedHash = hash
        const res = importWorkbookBufferToDb(buf)
        console.log(
          `[Excel Auto-Sync] Synced ${EXCEL_FILENAME}: +${res.createdCount} added, ${res.updatedCount} updated`,
        )
        bumpCatalogVersion(
          'excel',
          `Excel synced: +${res.createdCount} added, ${res.updatedCount} updated`,
        )
      }
    } catch {
      // Excel temporary save lock; next 2s tick picks up cleanly
    }
  }, 2000)

  // 2. Poll connected Google Sheet every 3 seconds (across ALL tabs/pages) and push live SSE trigger
  let pollingGoogle = false
  setInterval(async () => {
    if (pollingGoogle) return
    const gUrl = getSetting('google_sheet_url', '').trim()
    if (!gUrl) return
    pollingGoogle = true
    try {
      const res = await syncFromGoogleSheetUrl(gUrl, { onlyIfChanged: true })
      if (!res.unchanged) {
        exportDatabaseToExcelFile(rootDir)
        console.log(
          `[Google Sheet Auto-Sync] Synced (${res.syncedSheets?.join(', ') || 'sheet'}): +${res.createdCount} added, ${res.updatedCount} updated`,
        )
        bumpCatalogVersion(
          'google_sheet',
          `Google Sheet live update: +${res.createdCount} added, ${res.updatedCount} updated`,
        )
      }
    } catch {
      // Status/error already recorded in syncState for Super Admin diagnostic view
    } finally {
      pollingGoogle = false
    }
  }, 3000)
}
