import { expect, it } from 'vitest'
import { advancePlayback } from './playback'
import type { Photo } from './timeline'
const photos: Photo[] = [{id:'a',name:'a',url:'a',duration:1.5,transition:.3},{id:'b',name:'b',url:'b',duration:1.5,transition:.3},{id:'c',name:'c',url:'c',duration:1.5}]
it('stops at the incoming photo start while it is loading, then preserves its full interval', () => {
  const ready = new Set([photos[0]])
  expect(advancePlayback(photos,ready,1.1,.2)).toBe(1.2)
  // Waiting for 5 seconds worth of frames cannot consume the second photo.
  for(let i=0;i<50;i++) expect(advancePlayback(photos,ready,1.2,.1)).toBe(1.2)
  ready.add(photos[1]);ready.add(photos[2])
  expect(advancePlayback(photos,ready,1.2,.1)).toBeCloseTo(1.3)
  expect(advancePlayback(photos,ready,1.2,1.5)).toBe(2.7)
})
it('waits at time zero when the first photo is not ready', () => {
  expect(advancePlayback(photos,new Set(),0,3)).toBe(0)
})
it('does not shorten any photo when transitions are off', () => {
  const cuts=photos.map(photo=>({...photo,transition:0}))
  const ready=new Set([cuts[0]])
  expect(advancePlayback(cuts,ready,1.4,.5)).toBe(1.5)
  expect(advancePlayback(cuts,ready,1.5,1)).toBe(1.5)
  ready.add(cuts[1]);ready.add(cuts[2])
  expect(advancePlayback(cuts,ready,1.5,1.5)).toBe(3)
})
it('invalidates preparation after settings change and clamps the final time', () => {
  const changed=photos.map(photo=>({...photo}))
  expect(advancePlayback(changed,new Set(photos),0,1)).toBe(0)
  expect(advancePlayback(photos,new Set(photos),0,100)).toBe(3.9)
})
