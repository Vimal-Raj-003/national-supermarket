// RFC 4180 compliant CSV parser and serializer for Super Admin bulk medicine import/export

export function parseCsvText(csvText) {
  const cleaned = String(csvText || '').replace(/^\uFEFF/, '')
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i]
    const next = cleaned[i + 1]

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"'
        i += 1
      } else if (ch === '"') {
        inQuotes = false
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field.trim())
      field = ''
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim())
      rows.push(row)
      row = []
      field = ''
      i += 1
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim())
      rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim())
    rows.push(row)
  }

  const nonEmptyRows = rows.filter((r) => r.some((cell) => cell !== ''))
  if (nonEmptyRows.length < 2) {
    return { headers: [], records: [] }
  }

  const headers = nonEmptyRows[0].map((h) =>
    h
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, ''),
  )

  const records = nonEmptyRows.slice(1).map((cells, idx) => {
    const obj = { __rowNumber: idx + 2 }
    headers.forEach((key, colIdx) => {
      if (key) obj[key] = cells[colIdx] ?? ''
    })
    return obj
  })

  return { headers, records }
}

function escapeCsvValue(val) {
  const str = String(val ?? '')
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export const CSV_COLUMNS = [
  'sku',
  'name',
  'generic_name',
  'category',
  'dosage_form',
  'pack_size',
  'price',
  'mrp',
  'stock',
  'manufacturer',
  'prescription_required',
  'featured',
  'image_url',
  'description',
  'usage_notes',
]

export function serializeProductsToCsv(products) {
  const headerLine = CSV_COLUMNS.join(',')
  const lines = products.map((p) =>
    [
      p.sku,
      p.name,
      p.genericName,
      p.category,
      p.dosageForm,
      p.packSize,
      p.price,
      p.mrp,
      p.stock,
      p.manufacturer,
      p.prescriptionRequired ? 'yes' : 'no',
      p.featured ? 'yes' : 'no',
      p.hasCustomImage ? p.imageUrl : '',
      p.description,
      p.usageNotes,
    ]
      .map(escapeCsvValue)
      .join(','),
  )
  return [headerLine, ...lines].join('\r\n')
}
