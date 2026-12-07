import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronIcon, InfoCircleIcon, SearchIcon } from './Icons'
import { formatRupees } from '../lib/api'
import type { Product } from '../types'

function damp(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-dt * rate))
}

function project3D(
  x: number,
  y: number,
  z: number,
  cx: number,
  cy: number,
  yaw: number,
  pitch: number,
  focal = 580,
  camZ = 720,
) {
  const cry = Math.cos(yaw)
  const sry = Math.sin(yaw)
  const crx = Math.cos(pitch)
  const srx = Math.sin(pitch)

  const x1 = x * cry + z * sry
  const z1 = -x * sry + z * cry
  const y2 = y * crx - z1 * srx
  const z2 = y * srx + z1 * crx
  const denom = Math.max(160, z2 + camZ)
  const k = focal / denom

  return {
    x: cx + x1 * k,
    y: cy + y2 * k,
    scale: k / (focal / camZ),
    z: z2,
  }
}

const HELIX_COUNT = 28
const HELIX_PAIRS = Array.from({ length: HELIX_COUNT }, (_, i) => {
  const t = (i / (HELIX_COUNT - 1) - 0.5) * 560
  const angle = i * 0.46
  const radius = 152
  return {
    a: { x: t, y: Math.sin(angle) * radius, z: Math.cos(angle) * radius },
    b: { x: t, y: Math.sin(angle + Math.PI) * radius, z: Math.cos(angle + Math.PI) * radius },
  }
})

function buildGyroRing(radius: number, count: number, tiltX: number, tiltZ: number) {
  const pts: Array<{ x: number; y: number; z: number }> = []
  const cx = Math.cos(tiltX)
  const sx = Math.sin(tiltX)
  const cz = Math.cos(tiltZ)
  const sz = Math.sin(tiltZ)

  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2
    const rx = Math.cos(a) * radius
    const rz = Math.sin(a) * radius
    const y1 = -rz * sx
    const z1 = rz * cx
    const x2 = rx * cz - y1 * sz
    const y2 = rx * sz + y1 * cz
    pts.push({ x: x2, y: y2, z: z1 })
  }
  return pts
}

const OUTER_GYRO = buildGyroRing(350, 50, 0.52, -0.24)
const INNER_GYRO = buildGyroRing(255, 42, -0.64, 0.34)

interface Props {
  products: Product[]
  search: string
  onSearchChange: (val: string) => void
  searchInputRef: React.RefObject<HTMLInputElement | null>
  onAddProduct: (p: Product) => void
  onInspectProduct: (p: Product) => void
  getQuantityInCart: (id: number) => number
  onChangeQty: (id: number, qty: number) => void
}

export function Pharmacy3DStage({
  products,
  search,
  onSearchChange,
  searchInputRef,
  onAddProduct,
  onInspectProduct,
  getQuantityInCart,
  onChangeQty,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const stageProducts = useMemo(() => products.slice(0, 8), [products])
  const count = stageProducts.length
  const stageVisible = !search.trim() && count > 0

  const [orbitAngle, setOrbitAngle] = useState<number>(0)
  const [hoveredStage, setHoveredStage] = useState<boolean>(false)
  const [viewportW, setViewportW] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  )

  const targetOffsetRef = useRef<number>(0)
  const continuousDegRef = useRef<number>(0)
  const hoveredRef = useRef<boolean>(false)
  hoveredRef.current = hoveredStage

  useEffect(() => {
    const onResize = () => setViewportW(window.innerWidth)
    window.addEventListener('resize', onResize, { passive: true })
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Start High-DPI 60fps 3D Molecular Canvas + Orbit Loop whenever stage is mounted
  useEffect(() => {
    if (!stageVisible) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let width = 0
    let height = 0
    let rafId = 0
    let lastTime = performance.now()
    let baseYaw = 0.25
    let ptrX = 0
    let ptrY = 0
    let smoothX = 0
    let smoothY = 0
    let smoothOffsetDeg = targetOffsetRef.current

    const resize = () => {
      const rect = canvas.parentElement?.getBoundingClientRect()
      width = rect && rect.width > 0 ? rect.width : window.innerWidth
      height = rect && rect.height > 0 ? rect.height : 360
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    resize()
    window.addEventListener('resize', resize, { passive: true })

    const onPointerMove = (e: PointerEvent) => {
      if (!width || !height) return
      ptrX = (e.clientX / width - 0.5) * 2
      ptrY = (e.clientY / height - 0.5) * 2
    }
    window.addEventListener('pointermove', onPointerMove, { passive: true })

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000))
      lastTime = now

      baseYaw += dt * 0.34
      if (!hoveredRef.current) {
        continuousDegRef.current = (continuousDegRef.current + dt * 16.5) % 360
      }

      smoothOffsetDeg = damp(smoothOffsetDeg, targetOffsetRef.current, 7.5, dt)
      setOrbitAngle(continuousDegRef.current + smoothOffsetDeg)

      smoothX = damp(smoothX, ptrX, 4.0, dt)
      smoothY = damp(smoothY, ptrY, 4.0, dt)

      ctx.clearRect(0, 0, width, height)

      const cx = width * 0.5
      const cy = height * 0.48
      const rad = ctx.createRadialGradient(cx, cy, 18, cx, cy, Math.max(width, height) * 0.58)
      rad.addColorStop(0, 'rgba(56, 189, 248, 0.22)')
      rad.addColorStop(0.45, 'rgba(37, 99, 235, 0.11)')
      rad.addColorStop(1, 'rgba(8, 16, 36, 0)')
      ctx.fillStyle = rad
      ctx.fillRect(0, 0, width, height)

      const yaw = baseYaw + smoothX * 0.35
      const pitch = -0.16 + smoothY * 0.18
      const scale = width < 640 ? 0.68 : 1

      const drawRing = (pts: Array<{ x: number; y: number; z: number }>, stroke: string) => {
        ctx.beginPath()
        pts.forEach((p, idx) => {
          const pr = project3D(p.x * scale, p.y * scale, p.z * scale, cx, cy, yaw, pitch)
          if (idx === 0) ctx.moveTo(pr.x, pr.y)
          else ctx.lineTo(pr.x, pr.y)
        })
        ctx.closePath()
        ctx.strokeStyle = stroke
        ctx.lineWidth = 1.2
        ctx.stroke()
      }

      drawRing(OUTER_GYRO, 'rgba(96, 165, 250, 0.26)')
      drawRing(INNER_GYRO, 'rgba(251, 113, 133, 0.20)')

      const projectedNodes: Array<{ x: number; y: number; z: number; s: number; ruby: boolean }> = []

      for (let i = 0; i < HELIX_PAIRS.length; i += 1) {
        const pair = HELIX_PAIRS[i]
        const pa = project3D(
          pair.a.x * scale,
          pair.a.y * scale,
          pair.a.z * scale,
          cx,
          cy,
          yaw * 0.72,
          pitch,
        )
        const pb = project3D(
          pair.b.x * scale,
          pair.b.y * scale,
          pair.b.z * scale,
          cx,
          cy,
          yaw * 0.72,
          pitch,
        )

        if (i % 2 === 0) {
          ctx.beginPath()
          ctx.moveTo(pa.x, pa.y)
          ctx.lineTo(pb.x, pb.y)
          ctx.strokeStyle = 'rgba(148, 197, 255, 0.18)'
          ctx.lineWidth = 1
          ctx.stroke()
        }

        projectedNodes.push({ x: pa.x, y: pa.y, z: pa.z, s: pa.scale, ruby: false })
        projectedNodes.push({ x: pb.x, y: pb.y, z: pb.z, s: pb.scale, ruby: i % 4 === 0 })
      }

      projectedNodes.sort((n1, n2) => n2.z - n1.z)

      for (const n of projectedNodes) {
        const r = Math.max(2, 4 * n.s)
        const alpha = Math.min(0.9, Math.max(0.2, 0.68 * n.s))
        ctx.beginPath()
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2)
        ctx.fillStyle = n.ruby
          ? `rgba(251, 113, 133, ${alpha})`
          : `rgba(96, 165, 250, ${alpha})`
        ctx.fill()
      }

      rafId = window.requestAnimationFrame(frame)
    }

    rafId = window.requestAnimationFrame(frame)
    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', onPointerMove)
    }
  }, [stageVisible])

  const nudgeOrbit = (dir: -1 | 1) => {
    const step = count > 0 ? 360 / count : 45
    targetOffsetRef.current += dir * step
  }

  const focusPedestalIndex = (idx: number, isAlreadyFront: boolean, item: Product) => {
    if (isAlreadyFront) {
      onInspectProduct(item)
      return
    }
    const currentDeg = (idx * 360) / count + orbitAngle
    const normalized = (((currentDeg % 360) + 540) % 360) - 180
    targetOffsetRef.current -= normalized
  }

  const frontProduct = useMemo(() => {
    if (count === 0) return null
    let best = stageProducts[0]
    let bestCos = -2
    stageProducts.forEach((p, idx) => {
      const deg = (idx * 360) / count + orbitAngle
      const c = Math.cos((deg * Math.PI) / 180)
      if (c > bestCos) {
        bestCos = c
        best = p
      }
    })
    return best
  }, [stageProducts, count, orbitAngle])

  const orbitRadiusX = viewportW < 540 ? 128 : viewportW < 900 ? 220 : 335
  const orbitRadiusZ = viewportW < 540 ? 95 : 175

  return (
    <section className="spatial-hero-wrap">
      <div className="container">
        <div className="top-search-shell" role="search">
          <SearchIcon size={20} />
          <input
            ref={searchInputRef}
            type="search"
            aria-label="Search medicines"
            placeholder="Search medicines, tablets, syrups... (Press /)"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
          />
          {search && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onSearchChange('')}
            >
              Clear
            </button>
          )}
        </div>

        {stageVisible && (
          <div
            className="spatial-3d-stage"
            onMouseEnter={() => setHoveredStage(true)}
            onMouseLeave={() => setHoveredStage(false)}
          >
            <canvas ref={canvasRef} className="spatial-3d-canvas" aria-hidden="true" />

            <div className="occluded-wordmark" aria-hidden="true">
              VIMSCARE
            </div>

            <div className="orbit-3d-viewport">
              {stageProducts.map((item, idx) => {
                const deg = (idx * 360) / count + orbitAngle
                const rad = (deg * Math.PI) / 180
                const x = Math.sin(rad) * orbitRadiusX
                const z = Math.cos(rad) * orbitRadiusZ
                const depthNorm = (z + orbitRadiusZ) / (2 * orbitRadiusZ)
                const scale = 0.62 + depthNorm * 0.46
                const opacity = 0.34 + depthNorm * 0.66
                const zIndex = Math.round(10 + depthNorm * 20)
                const isFront = frontProduct?.id === item.id

                return (
                  <div
                    key={item.id}
                    className={`orbit-3d-card ${isFront ? 'is-front' : ''}`}
                    style={{
                      transform: `translate3d(${x.toFixed(1)}px, ${(-depthNorm * 8).toFixed(1)}px, 0px) scale(${scale.toFixed(3)})`,
                      opacity,
                      zIndex,
                    }}
                  >
                    <button
                      type="button"
                      className="orbit-pedestal-btn"
                      onClick={() => focusPedestalIndex(idx, isFront, item)}
                      aria-label={isFront ? `Inspect ${item.name}` : `Focus ${item.name}`}
                    >
                      <img src={item.imageUrl} alt={item.name} className="orbit-med-img" />
                    </button>
                  </div>
                )
              })}
            </div>

            {frontProduct && (
              <div className="spatial-spotlight-bar">
                <button
                  type="button"
                  className="spatial-orbit-arrow"
                  onClick={() => nudgeOrbit(1)}
                  aria-label="Rotate left"
                >
                  <ChevronIcon dir="left" size={17} />
                </button>

                <div className="spotlight-center-meta">
                  <div className="spotlight-name-group">
                    <strong>{frontProduct.name}</strong>
                    <span className="spotlight-price">{formatRupees(frontProduct.price)}</span>
                  </div>

                  <div className="spotlight-actions">
                    <button
                      type="button"
                      className="spotlight-info-btn"
                      onClick={() => onInspectProduct(frontProduct)}
                      aria-label={`Details for ${frontProduct.name}`}
                    >
                      <InfoCircleIcon size={16} />
                    </button>
                    {getQuantityInCart(frontProduct.id) > 0 ? (
                      <div className="qty-stepper qty-spotlight">
                        <button
                          type="button"
                          onClick={() =>
                            onChangeQty(
                              frontProduct.id,
                              getQuantityInCart(frontProduct.id) - 1,
                            )
                          }
                          aria-label="Decrease quantity"
                        >
                          -
                        </button>
                        <span>{getQuantityInCart(frontProduct.id)}</span>
                        <button
                          type="button"
                          onClick={() =>
                            onChangeQty(
                              frontProduct.id,
                              getQuantityInCart(frontProduct.id) + 1,
                            )
                          }
                          aria-label="Increase quantity"
                        >
                          +
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn-spotlight-add"
                        onClick={() => onAddProduct(frontProduct)}
                      >
                        + Add
                      </button>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  className="spatial-orbit-arrow"
                  onClick={() => nudgeOrbit(-1)}
                  aria-label="Rotate right"
                >
                  <ChevronIcon dir="right" size={17} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
