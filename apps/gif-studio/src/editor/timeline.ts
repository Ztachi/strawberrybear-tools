import type { Clip } from '@/model'

/** 位置和透明度为 0~1，尺寸相对于画布短边，角度按顺时针计算。 */
export interface Pose {
  x: number
  y: number
  size: number
  angle: number
  opacity: number
}

/** 时间按整个成片归一化，改变速度、分辨率或裁剪时保留相对节奏。 */
export interface Motion {
  pose: Pose
  keys: (Pose & { at: number })[]
}

/** 可独立复用的文字样式。 */
export interface Caption {
  color: string
  outline: string
  thickness: number
  bold: boolean
  font: 'sans-serif' | 'serif' | 'monospace'
  backdrop: boolean
}

/** 文字、表情符号和本地静态图片共享动画和出入点。 */
export interface Layer extends Motion {
  kind: 'text' | 'emoji' | 'image'
  content: string
  start: number
  end: number
  style: Caption
}

/** 项目保存时仅记录剪辑参数和关联片段的标识，避免嵌套视频与循环引用。 */
export interface Edit {
  fit: 'cover' | 'contain'
  crop: Motion
  mirror: boolean
  speed: number
  playback: 'forward' | 'reverse' | 'bounce'
  look: {
    filter: 'original' | 'mono' | 'sepia' | 'vivid' | 'cool'
    brightness: number
    contrast: number
    saturation: number
  }
  append: string[]
  secondary: string
  layout: 'side' | 'stack' | 'inset'
  inset: Motion
  layers: Layer[]
}

/** @param size 初始缩放或短边占比 @param x 横向中心 @param y 纵向中心 @return 独立动画参数 */
function motion(size: number, x = 0.5, y = 0.5): Motion {
  return { pose: { x, y, size, angle: 0, opacity: 1 }, keys: [] }
}

/** @return 默认等比居中裁切，不共享可变对象 */
export function createEdit(): Edit {
  return {
    fit: 'cover',
    crop: motion(1),
    mirror: false,
    speed: 1,
    playback: 'forward',
    look: { filter: 'original', brightness: 100, contrast: 100, saturation: 100 },
    append: [],
    secondary: '',
    layout: 'side',
    inset: motion(0.36, 0.77, 0.25),
    layers: [],
  }
}

/** @param kind 图层类型 @param content 字幕、表情或本地图片数据 @return 全时段显示的图层 */
export function createLayer(kind: Layer['kind'], content: string): Layer {
  const isText = kind === 'text'
  return {
    kind,
    content,
    start: 0,
    end: 1,
    ...motion(isText ? 0.1 : 0.26, 0.5, isText ? 0.82 : 0.5),
    style: {
      color: '#ffffff',
      outline: '#111827',
      thickness: 8,
      bold: true,
      font: 'sans-serif',
      backdrop: false,
    },
  }
}

/** @param edit 编辑配置 @return 当前拼接与同屏素材的唯一标识 */
export function linkedIds(edit: Edit): string[] {
  return [...new Set([...edit.append, edit.secondary].filter(Boolean))]
}

/**
 * 按字幕顺序套用样式，超出的字幕沿用最后一种样式。贴纸及目标片段自身的运动保持不变。
 * @param from 样式来源
 * @param to 待应用片段
 * @return 独立可编辑的配置
 */
export function applyStyle(from: Edit, to: Edit): Edit {
  const result: Edit = JSON.parse(JSON.stringify(to))
  result.look = { ...from.look }
  const text = from.layers.filter((l) => l.kind === 'text')
  if (text.length)
    result.layers
      .filter((l) => l.kind === 'text')
      .forEach((l, i) => {
        const source = text[Math.min(i, text.length - 1)]
        l.style = { ...source.style }
        l.pose.size = source.pose.size
      })
  return result
}

/** @param value 数值 @param max 上界 @param min 下界 @return 约束后的值 */
export function clamp(value: number, max = 1, min = 0): number {
  return Math.max(min, Math.min(max, value))
}

/** @param clip 片段 @return 裁剪后的秒数 */
export function span(clip: Clip): number {
  return Math.max(0, clip.end - clip.start)
}

/** @param clip 主片段 @param clips 素材列表 @return 主片段和追加片段，不展开子片段的合成以避免循环 */
export function sequence(clip: Clip, clips: Clip[]): Clip[] {
  const lookup = new Map(clips.map((c) => [c.id, c]))
  return [
    clip,
    ...clip.edit.append.map((id) => lookup.get(id)).filter((item): item is Clip => !!item),
  ]
}

/** @param clip 主片段 @param clips 素材列表 @return 变速和往返后的总秒数 */
export function getDuration(clip: Clip, clips: Clip[]): number {
  const length = sequence(clip, clips).reduce((sum, c) => sum + span(c), 0)
  return (length * (clip.edit.playback === 'bounce' ? 2 : 1)) / clip.edit.speed
}

/** @param edit 编辑配置 @param ratio 成片进度 @return 正放、倒放或往返后的源进度 */
export function playbackAt(edit: Edit, ratio: number): number {
  if (edit.playback === 'bounce') return 1 - Math.abs(1 - 2 * ratio)
  return edit.playback === 'reverse' ? 1 - ratio : ratio
}

/** @param items 已展开的片段 @param ratio 源进度 @return 当前片段与对应的原视频时间，避免请求媒体结束点 */
export function locate(items: Clip[], ratio: number): { source: Clip; time: number } {
  let remaining = items.reduce((sum, c) => sum + span(c), 0) * clamp(ratio)
  for (const [index, source] of items.entries()) {
    if (remaining < span(source) || index === items.length - 1) {
      return { source, time: source.start + clamp(remaining, span(source) - 0.001) }
    }
    remaining -= span(source)
  }
  throw new Error('没有可用的视频片段')
}

/** @param track 带关键帧的轨道 @param at 成片进度 @return 相邻关键帧之间的线性插值 */
export function poseAt(track: Motion, at: number): Pose {
  const { keys, pose } = track
  if (!keys.length) return pose
  const after = keys.findIndex((k) => k.at >= at)
  if (after === -1) return keys[keys.length - 1]
  const b = keys[after]
  if (after === 0) return b
  const a = keys[after - 1]
  const t = (at - a.at) / (b.at - a.at)
  const lerp = (key: keyof Pose): number => a[key] + (b[key] - a[key]) * t
  return {
    x: lerp('x'),
    y: lerp('y'),
    angle: lerp('angle'),
    opacity: lerp('opacity'),
    size: lerp('size'),
  }
}

/** @param track 轨道 @param at 归一化进度 @return 对应关键帧下标 */
export function keyIndex(track: Motion, at: number): number {
  return track.keys.findIndex((k) => Math.abs(k.at - at) < 0.00001)
}

/** @param track 轨道 @param at 归一化进度 @param changes 要修改的姿态分量 @param force 是否显式添加关键帧 */
export function updatePose(track: Motion, at: number, changes: Partial<Pose>, force = false): void {
  if (!track.keys.length && !force) {
    Object.assign(track.pose, changes)
    return
  }
  const existing = keyIndex(track, at)
  if (existing >= 0) Object.assign(track.keys[existing], changes)
  else {
    track.keys.push({ ...poseAt(track, at), ...changes, at })
    track.keys.sort((a, b) => a.at - b.at)
  }
}

/** @param edit 反序列化后的编辑配置 @return 所有轨道和图层均可安全预览时为真 */
export function validEdit(edit: Edit): boolean {
  const within = (value: number, min = 0, max = 1): boolean =>
    Number.isFinite(value) && value >= min && value <= max
  const track = (motion: Motion, zoom = false): boolean => {
    const pose = (point: Pose): boolean =>
      !!point &&
      within(point.x) &&
      within(point.y) &&
      within(point.opacity) &&
      within(point.size, zoom ? 1 : 0.03, zoom ? 4 : 1) &&
      within(point.angle, -180, 180)
    return (
      !!motion &&
      pose(motion.pose) &&
      Array.isArray(motion.keys) &&
      motion.keys.every(
        (key, i) => pose(key) && within(key.at) && (!i || motion.keys[i - 1].at < key.at)
      )
    )
  }
  const color = (value: string): boolean =>
    typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)
  return (
    !!edit &&
    within(edit.speed, 0.25, 4) &&
    track(edit.crop, true) &&
    track(edit.inset) &&
    typeof edit.mirror === 'boolean' &&
    ['cover', 'contain'].includes(edit.fit) &&
    ['forward', 'reverse', 'bounce'].includes(edit.playback) &&
    ['inset', 'side', 'stack'].includes(edit.layout) &&
    typeof edit.secondary === 'string' &&
    Array.isArray(edit.append) &&
    edit.append.every((id) => typeof id === 'string' && !!id) &&
    !!edit.look &&
    ['original', 'mono', 'sepia', 'vivid', 'cool'].includes(edit.look.filter) &&
    [edit.look.contrast, edit.look.brightness, edit.look.saturation].every((v) =>
      within(v, 0, 200)
    ) &&
    Array.isArray(edit.layers) &&
    edit.layers.every((layer) => {
      if (!track(layer) || !within(layer.start) || !within(layer.end) || layer.end <= layer.start)
        return false
      const { kind, content, style } = layer
      return (
        ['text', 'emoji', 'image'].includes(kind) &&
        typeof content === 'string' &&
        (kind === 'image' ? content.startsWith('data:image/png;base64,') : content.length <= 500) &&
        !!style &&
        color(style.color) &&
        color(style.outline) &&
        within(style.thickness, 0, 30) &&
        ['sans-serif', 'serif', 'monospace'].includes(style.font) &&
        typeof style.backdrop === 'boolean' &&
        typeof style.bold === 'boolean'
      )
    })
  )
}
