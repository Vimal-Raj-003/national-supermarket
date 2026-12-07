import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const WIN_OCR_SCRIPT = path.join(__dirname, 'winOcr.ps1')

const STOP_TOKENS = new Set([
  'tablet',
  'tablets',
  'tab',
  'strip',
  'capsule',
  'capsules',
  'cap',
  'bottle',
  'syrup',
  'gel',
  'soap',
  'bar',
  'pack',
  'box',
  'daily',
  'morning',
  'night',
  'after',
  'before',
  'food',
  'days',
  'doctor',
  'clinic',
  'hospital',
  'patient',
  'date',
  'name',
  'prescription',
  'plus',
  'care',
  'gentle',
  'pure',
  'original',
])

function runLocalWindowsOcr(absFilePath) {
  if (process.platform !== 'win32' || !fs.existsSync(WIN_OCR_SCRIPT)) return ''
  try {
    const out = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', WIN_OCR_SCRIPT, absFilePath],
      { encoding: 'utf8', timeout: 8000 },
    )
    return String(out || '').trim()
  } catch {
    return ''
  }
}

async function tryGeminiVisionOcr(buffer, mimeType, catalogSummary) {
  const apiKey = String(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim()
  if (!apiKey) return null
  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`
    const prompt = `Read this grocery shopping list image carefully. Match listed items to the closest SKUs from this supermarket catalog JSON: ${JSON.stringify(catalogSummary)}. Return strict JSON only: {"extractedText":"full text seen","doctorName":"","matches":[{"sku":"SKU","quantity":1,"dosageHint":"1 Pack / Standard Weight"}]}`
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: mimeType || 'image/jpeg',
                  data: buffer.toString('base64'),
                },
              },
            ],
          },
        ],
      }),
    })
    if (!res.ok) return null
    const data = await res.json()
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || ''
    const jsonMatch = rawText.match(/\{[\s\S]*\}/)
    if (!jsonMatch) return null
    return JSON.parse(jsonMatch[0])
  } catch {
    return null
  }
}

function extractDosageScheduleFromLine(line) {
  const m = line.match(/\b([01]\s*-\s*[01]\s*-\s*[01])\b/)
  if (m) {
    const parts = m[1].replace(/\s+/g, '').split('-')
    const labels = []
    if (parts[0] === '1') labels.push('Morning')
    if (parts[1] === '1') labels.push('Afternoon')
    if (parts[2] === '1') labels.push('Night')
    return `${m[1].replace(/\s+/g, '')} (${labels.join(' & ') || 'As directed'})`
  }
  if (/empty stomach|before breakfast|morning/i.test(line)) return '1-0-0 (Morning empty stomach)'
  if (/night|bedtime|hs\b/i.test(line)) return '0-0-1 (Night after food)'
  if (/bd\b|twice/i.test(line)) return '1-0-1 (Morning & Night)'
  return 'Matched Grocery Item'
}

export async function scanPrescriptionAndMatchCatalog({
  absFilePath,
  buffer,
  mimeType,
  originalName = '',
  manualHint = '',
  products = [],
}) {
  const catalogMini = products.map((p) => ({
    id: p.id,
    sku: p.sku,
    name: p.name,
    genericName: p.genericName,
  }))

  // 1. Try Gemini Vision if key configured
  const geminiOut = await tryGeminiVisionOcr(buffer, mimeType, catalogMini)
  if (geminiOut && Array.isArray(geminiOut.matches) && geminiOut.matches.length > 0) {
    const bySku = new Map(products.map((p) => [p.sku, p]))
    const matched = []
    for (const m of geminiOut.matches) {
      const prod = bySku.get(m.sku)
      if (prod && prod.stock > 0 && !prod.isExpired) {
        matched.push({
          product: prod,
          quantity: Math.max(1, Math.min(5, Number(m.quantity || 1))),
          dosageHint: String(m.dosageHint || 'Matched Grocery Item'),
          confidence: 'AI Vision Verified',
        })
      }
    }
    if (matched.length > 0) {
      return {
        engine: 'GEMINI_VISION_OCR',
        extractedText: String(geminiOut.extractedText || ''),
        doctorName: String(geminiOut.doctorName || ''),
        matchedItems: matched,
      }
    }
  }

  // 2. Local Windows Native WinRT OCR + Filename / Hint Text Analysis
  const ocrText = absFilePath ? runLocalWindowsOcr(absFilePath) : ''
  const combinedSource = [ocrText, manualHint, originalName.replace(/[-_.]/g, ' ')]
    .filter(Boolean)
    .join('\n')
  const lines = combinedSource
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  const fullLower = combinedSource.toLowerCase()

  let doctorName = ''
  const docMatch = combinedSource.match(/(?:Dr\.?|Doctor)\s+([A-Za-z][A-Za-z.\s]{2,28})/i)
  if (docMatch) {
    doctorName = docMatch[1].trim()
  }

  const matched = []
  const seenIds = new Set()

  for (const prod of products) {
    if (prod.stock <= 0 || prod.isExpired) continue
    const brandTokens = String(prod.name || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 4 && !STOP_TOKENS.has(t))

    const saltTokens = String(prod.genericName || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 5 && !STOP_TOKENS.has(t))

    const primaryBrand = brandTokens[0] || ''
    let hitLine = ''

    if (primaryBrand && fullLower.includes(primaryBrand)) {
      hitLine = lines.find((l) => l.toLowerCase().includes(primaryBrand)) || combinedSource
    } else if (saltTokens.some((st) => fullLower.includes(st))) {
      const hitSalt = saltTokens.find((st) => fullLower.includes(st))
      hitLine = lines.find((l) => l.toLowerCase().includes(hitSalt)) || combinedSource
    }

    if (hitLine && !seenIds.has(prod.id)) {
      seenIds.add(prod.id)
      const qtyMatch = hitLine.match(/(?:qty|strips?|packs?|x)\s*[:=-]?\s*(\d+)/i)
      const qty = qtyMatch ? Math.max(1, Math.min(4, Math.ceil(Number(qtyMatch[1]) / 10))) : 1
      matched.push({
        product: prod,
        quantity: qty,
        dosageHint: extractDosageScheduleFromLine(hitLine),
        confidence: ocrText ? 'OCR Image Scan Match' : 'Keyword Match',
      })
    }
  }

  return {
    engine: ocrText ? 'WINDOWS_NATIVE_OCR' : 'SMART_TEXT_MATCHER',
    extractedText: ocrText || manualHint || '',
    doctorName,
    matchedItems: matched.slice(0, 8),
  }
}
