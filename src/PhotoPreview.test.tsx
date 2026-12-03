import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import PhotoPreview from './PhotoPreview'
import { composeFrame, makeLayer } from './renderFrame'
import type { Photo } from './timeline'
vi.mock('./renderFrame', async importOriginal => {
  const actual = await importOriginal<typeof import('./renderFrame')>()
  return { ...actual, composeFrame: vi.fn(), makeLayer: vi.fn(() => document.createElement('canvas')) }
})
class TestImage {
  static images: TestImage[] = []
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  naturalWidth = 900; naturalHeight = 1600
  src = ''
  // Model an onload-ready image with an unresolved decode(), as on affected devices.
  decode = vi.fn(() => TestImage.images.indexOf(this) === 0 ? Promise.resolve() : new Promise<void>(() => {}))
  constructor() { TestImage.images.push(this) }
}
const photos: Photo[] = [{id:'a',name:'a',url:'blob:a',duration:1.5,transition:.3},{id:'b',name:'b',url:'blob:b',duration:1.5}]
beforeEach(() => {
  TestImage.images=[]; vi.stubGlobal('Image', TestImage)
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({fillRect:vi.fn()} as unknown as CanvasRenderingContext2D)
})
afterEach(() => { cleanup();vi.restoreAllMocks();vi.clearAllMocks();vi.unstubAllGlobals() })
it('switches images during continuous time updates even while the next image is loading', async () => {
  const view=render(<PhotoPreview photos={photos} time={0} disabled={false} onLayout={vi.fn()}/> )
  await act(async()=>TestImage.images[0].onload?.())
  expect(composeFrame).toHaveBeenCalled()
  const firstCanvas=vi.mocked(makeLayer).mock.results[0].value
  for(let frame=36;frame<=41;frame++) view.rerender(<PhotoPreview photos={photos} time={frame/30} disabled={false} onLayout={vi.fn()}/> )
  expect(TestImage.images).toHaveLength(2)
  await act(async()=>TestImage.images[1].onload?.())
  await waitFor(()=>expect(vi.mocked(composeFrame).mock.lastCall?.[1]).toHaveLength(2))
  expect(vi.mocked(composeFrame).mock.lastCall?.[1][0].canvas).toBe(firstCanvas)
  view.rerender(<PhotoPreview photos={photos} time={1.8} disabled={false} onLayout={vi.fn()}/> )
  expect(vi.mocked(composeFrame).mock.lastCall?.[1]).toHaveLength(1)
  expect(vi.mocked(composeFrame).mock.lastCall?.[1][0].canvas).not.toBe(firstCanvas)
  expect(TestImage.images.every(image=>image.decode.mock.calls.length===0)).toBe(true)
})
it('reports a load error and clears the old image rather than silently freezing', async () => {
  const view=render(<PhotoPreview photos={photos} time={0} disabled={false} onLayout={vi.fn()}/> )
  await act(async()=>TestImage.images[0].onload?.())
  view.rerender(<PhotoPreview photos={photos} time={1.8} disabled={false} onLayout={vi.fn()}/> )
  await act(async()=>TestImage.images[1].onerror?.())
  expect(view.getByRole('alert').textContent).toContain('写真を読み込めませんでした')
  fireEvent.click(view.getByRole('button', { name: '読み込みを再試行' }))
  await act(async()=>TestImage.images.at(-1)?.onload?.())
  expect(view.queryByRole('alert')).toBeNull()
  expect(vi.mocked(composeFrame).mock.lastCall?.[1]).toHaveLength(1)
})
it('reports only prepared photo versions so playback can wait for late images', async () => {
  const onPrepared=vi.fn()
  const view=render(<PhotoPreview photos={photos} time={0} disabled={false} onPrepared={onPrepared} onLayout={vi.fn()}/> )
  expect(onPrepared.mock.lastCall?.[0].size).toBe(0)
  await act(async()=>TestImage.images[0].onload?.())
  expect(onPrepared.mock.lastCall?.[0].has(photos[0])).toBe(true)
  expect(onPrepared.mock.lastCall?.[0].has(photos[1])).toBe(false)
  view.rerender(<PhotoPreview photos={photos} time={1.2} disabled={false} onPrepared={onPrepared} onLayout={vi.fn()}/> )
  await act(async()=>TestImage.images[1].onload?.())
  expect(onPrepared.mock.lastCall?.[0].has(photos[1])).toBe(true)
})
