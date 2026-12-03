import { timeline, totalDuration, type Photo } from './timeline'

// A photo's configured interval must not elapse before its frame is ready.
export function advancePlayback(photos: Photo[], prepared: ReadonlySet<Photo>, time: number, delta: number) {
  const target = Math.min(totalDuration(photos), time + Math.max(0, delta))
  const missing = timeline(photos).find(segment => segment.end > time && segment.start <= target && !prepared.has(segment.photo))
  return missing ? Math.max(time, Math.min(target, missing.start)) : target
}
