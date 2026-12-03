import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { clamp, dragLayout, layoutOf, type Layout } from './photoLayout'
import { composeFrame, frameLayers, makeLayer } from './renderFrame'
import { layersAt, type Photo } from './timeline'

type Cached = { photo?: Photo; image: HTMLImageElement; ready: Promise<void>; cancel: () => void; canvas?: HTMLCanvasElement }
type Props = { photos: Photo[]; time: number; editPhoto?: Photo; disabled: boolean; onLayout: (layout: Layout) => void; onPrepared?: (photos: ReadonlySet<Photo>) => void }
export default function PhotoPreview({ photos, time, editPhoto, disabled, onLayout, onPrepared }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const cache = useRef(new Map<string, Cached>())
  const [error, setError] = useState('')
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const dimensions = useRef({ width: 1, height: 1 })
  const preparedCallback = useRef(onPrepared)
  preparedCallback.current = onPrepared
  const layoutRef = useRef(editPhoto ? layoutOf(editPhoto) : undefined)
  layoutRef.current = editPhoto ? layoutOf(editPhoto) : undefined
  useEffect(() => { pointers.current.clear() }, [editPhoto?.id, disabled])
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const visible = editPhoto ? [editPhoto] : layersAt(photos, time).map(layer => layer.photo)
  const firstId = visible[0]?.id
  const secondId = visible[1]?.id
  const nextIndex = photos.findIndex(photo => photo.id === (secondId ?? firstId)) + 1
  const nextId = editPhoto ? undefined : photos[nextIndex]?.id
  // Loading depends on the photos needed, never on each animation timestamp.
  useEffect(() => {
    let active = true
    const ids = [firstId, secondId, nextId].filter((id): id is string => !!id)
    const needed = photos.filter(photo => ids.includes(photo.id))
    for (const [id, item] of cache.current) if (!ids.includes(id)) {
      item.cancel(); item.image.src = ''
      if (item.canvas) item.canvas.width = item.canvas.height = 1
      cache.current.delete(id)
    }
    setError('')
    setLoading(needed.some(photo => (photo.id === firstId || photo.id === secondId) && !cache.current.get(photo.id)?.canvas))
    for (const photo of needed) {
      let item = cache.current.get(photo.id)
      if (!item) {
        const image = new Image()
        let cancel = () => {}
        const ready = new Promise<void>((resolve, reject) => {
          const finish = (error?: Error) => {
            clearTimeout(timer); image.onload = image.onerror = null
            if (error) reject(error); else resolve()
          }
          const timer = setTimeout(() => finish(new Error('読み込みがタイムアウトしました')), 15000)
          cancel = () => finish(new Error('読み込みを中止しました'))
          image.onload = () => finish()
          image.onerror = () => finish(new Error('写真を読み込めませんでした'))
          image.src = photo.url
        })
        item = { image, ready, cancel }
        cache.current.set(photo.id, item)
      }
      const entry = item
      void entry.ready.then(() => {
        if (!active || cache.current.get(photo.id) !== entry) return
        if (entry.photo !== photo || !entry.canvas) {
          if (entry.canvas) entry.canvas.width = entry.canvas.height = 1
          entry.canvas = makeLayer(entry.image, photo, 540, 960); entry.photo = photo
        }
        setRevision(value => value + 1)
        setLoading(needed.some(p => (p.id === firstId || p.id === secondId) && !cache.current.get(p.id)?.canvas))
      }).catch(() => {
        if (active && (photo.id === firstId || photo.id === secondId)) {
          setLoading(false); setError('写真を読み込めませんでした。読み込みを再試行してください。')
          // A later replay may retry instead of reusing a rejected promise forever.
          cache.current.delete(photo.id); entry.image.src = ''
          if (entry.canvas) entry.canvas.width = entry.canvas.height = 1
        }
      })
    }
    return () => { active = false }
  }, [photos, firstId, secondId, nextId, attempt])
  useLayoutEffect(() => {
    preparedCallback.current?.(new Set(photos.filter(photo => {
      const entry = cache.current.get(photo.id)
      return entry?.photo === photo && !!entry.canvas
    })))
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const relevant = editPhoto ? [editPhoto] : layersAt(photos, time).map(layer => layer.photo)
    if (relevant.some(photo => !cache.current.get(photo.id)?.canvas)) {
      // Do not leave the previous photo onscreen as if the timeline were frozen.
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 540, 960)
      return
    }
    if (editPhoto) {
      const item = cache.current.get(editPhoto.id)!
      dimensions.current = { width: item.image.naturalWidth, height: item.image.naturalHeight }
      composeFrame(ctx, [{ canvas: item.canvas!, opacity: 1, blend: 1 }], 540, 960)
    } else composeFrame(ctx, frameLayers(photos, time, new Map([...cache.current].map(([id, item]) => [id, item.canvas!]))), 540, 960)
  }, [photos, time, editPhoto, revision])
  useEffect(() => () => {
    cache.current.forEach(item => { item.cancel(); item.image.src = ''; if (item.canvas) item.canvas.width = item.canvas.height = 1 })
    cache.current.clear()
    preparedCallback.current?.(new Set())
  }, [])
  function move(id: number, x: number, y: number) {
    const layout = layoutRef.current, previous = pointers.current.get(id)
    if (!layout || !previous || !canvas.current || disabled || layout.fit !== 'cover') return
    const before = [...pointers.current.values()]
    pointers.current.set(id, { x, y })
    const after = [...pointers.current.values()]
    const box = canvas.current.getBoundingClientRect()
    if (after.length === 2) {
      const distance = (v: {x:number;y:number}[]) => Math.hypot(v[0].x-v[1].x,v[0].y-v[1].y)
      const old = distance(before)
      if (old > 1) { const next = { ...layout, zoom: clamp(layout.zoom * distance(after) / old, 1, 4) }; layoutRef.current = next; onLayout(next) }
    } else { const next = dragLayout(layout, dimensions.current.width, dimensions.current.height, box.width, box.height, x - previous.x, y - previous.y); layoutRef.current = next; onLayout(next) }
  }
  const interactive = !!editPhoto && layoutOf(editPhoto).fit === 'cover' && !disabled
  return <><canvas ref={canvas} width={540} height={960} className={interactive ? 'frame-canvas interactive' : 'frame-canvas'} role="img" aria-label={editPhoto ? `位置調整：${editPhoto.name}` : 'リールのプレビュー'} onPointerDown={e => { if (!interactive || pointers.current.size >= 2 || !cache.current.get(editPhoto!.id)?.canvas) return; pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); e.currentTarget.setPointerCapture(e.pointerId) }} onPointerMove={e => move(e.pointerId, e.clientX, e.clientY)} onPointerUp={e => pointers.current.delete(e.pointerId)} onPointerCancel={() => pointers.current.clear()} onLostPointerCapture={e => pointers.current.delete(e.pointerId)}/>{loading && !error && <p role="status" className="preview-loading">プレビューを読み込み中…</p>}{error && <p role="alert" className="preview-error">{error}<button onClick={() => setAttempt(value => value + 1)}>読み込みを再試行</button></p>}</>
}
