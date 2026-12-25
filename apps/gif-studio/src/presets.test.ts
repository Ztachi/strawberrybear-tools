import { expect, it } from 'vitest'
import { dimensions, outputDuration, presets, trim } from './presets'

it('不同目标分别截取，不改动原片，短视频不补帧', () => {
  const telegram = presets.find((p) => p.id === 'telegram')!
  expect(outputDuration(12, telegram)).toBe(3)
  expect(outputDuration(1.5, telegram)).toBe(1.5)
  expect(outputDuration(12, presets[0])).toBe(12)
  expect(dimensions(telegram, { width: 720, height: 1280 })).toEqual({ width: 288, height: 512 })
  expect(trim({ duration: 2 }, 3, 6)).toEqual({ start: 0, end: 2 })
})
