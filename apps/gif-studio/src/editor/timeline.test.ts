import { expect, it } from 'vitest'
import type { Clip } from '@/model'
import {
  applyStyle,
  createEdit,
  createLayer,
  getDuration,
  linkedIds,
  locate,
  playbackAt,
  poseAt,
  sequence,
  updatePose,
  validEdit,
} from './timeline'

/** @param id 素材标识 @param start 起点 @param end 终点 @return 仅供时间轴计算的片段 */
function clip(id: string, start: number, end: number): Clip {
  return {
    id,
    name: id,
    start,
    end,
    edit: createEdit(),
    duration: end,
    width: 100,
    height: 100,
    poster: '',
    file: new File([], id),
  }
}

it('拼接按截取时间定位，同屏不延长主轨，交叉引用不递归', () => {
  const a = clip('a', 2, 4),
    b = clip('b', 5, 9)
  const clips = [a, b]
  a.edit.append = ['b']
  a.edit.secondary = 'b'
  b.edit.append = ['a']
  expect(linkedIds(a.edit)).toEqual(['b'])
  expect(getDuration(a, clips)).toBe(6)
  expect(locate(sequence(a, clips), 1 / 3)).toMatchObject({ source: b, time: 5 })
  a.edit.playback = 'reverse'
  expect(locate(sequence(a, clips), playbackAt(a.edit, 0)).time).toBeCloseTo(8.999)
  a.edit.playback = 'bounce'
  a.edit.speed = 2
  expect(getDuration(a, clips)).toBe(6)
  expect(playbackAt(a.edit, 0.25)).toBe(playbackAt(a.edit, 0.75))
})

it('关键帧按时间插值，同一时刻的重复修改不产生重复帧', () => {
  const edit = createEdit()
  updatePose(edit.crop, 0.8, { size: 3 }, true)
  updatePose(edit.crop, 0.2, { size: 1 })
  expect(poseAt(edit.crop, 0.5).size).toBeCloseTo(2)
  updatePose(edit.crop, 0.2, { x: 0.2 })
  expect(edit.crop.keys).toHaveLength(2)
  expect(validEdit(edit)).toBe(true)
  edit.crop.keys.reverse()
  expect(validEdit(edit)).toBe(false)
})

it('套用滤镜和文字样式，保留目标的字幕内容、位置与出入点', () => {
  const from = createEdit(),
    to = createEdit()
  from.look.filter = 'vivid'
  from.layers.push(createLayer('text', '样例'))
  from.layers[0].style.color = '#ff0000'
  const target = createLayer('text', '自己的字幕')
  target.pose.x = 0.3
  target.start = 0.5
  to.layers.push(target)
  const result = applyStyle(from, to)
  expect(validEdit(result)).toBe(true)
  expect(result.look.filter).toBe('vivid')
  expect(result.layers[0]).toMatchObject({
    content: '自己的字幕',
    pose: { x: 0.3 },
    start: 0.5,
    style: { color: '#ff0000' },
  })
  expect(target.style.color).toBe('#ffffff')
  result.layers.push(createLayer('image', '外部地址'))
  expect(validEdit(result)).toBe(false)
})
