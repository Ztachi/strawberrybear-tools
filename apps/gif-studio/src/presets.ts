import type { Clip, Preset } from './model'

/** @param id 模板标识 @param options 目标参数 @return 独立的输出规则 */
function preset(id: string, options: Partial<Preset>): Preset {
  return {
    id,
    format: 'gif',
    width: 480,
    height: 0,
    fps: 12,
    quality: 85,
    kb: 0,
    seconds: 0,
    ...options,
  }
}

// 通用模板不限制时长。国内平台的聊天表情采用建议值，不代替商店投稿规则。
export const presets: Preset[] = [
  preset('hd', {}),
  preset('small', { width: 240, fps: 10, quality: 70 }),
  preset('webp', { format: 'webp', width: 512, fps: 16 }),
  preset('webm', { format: 'webm', width: 720, fps: 24 }),
  preset('wechat', { width: 240, height: 240, seconds: 5, kb: 1000 }),
  preset('qq', { width: 240, height: 240, seconds: 5, kb: 1000 }),
  preset('red', { width: 320, height: 320, seconds: 5, kb: 1500 }),
  preset('discord', { width: 128, height: 128, seconds: 3, kb: 255 }),
  preset('slack', { width: 128, height: 128, seconds: 5, fps: 10, kb: 127, frames: 50 }),
  preset('whatsapp', { format: 'webp', width: 512, height: 512, seconds: 10, kb: 500, fps: 15 }),
  preset('telegram', { format: 'webm', width: 512, seconds: 3, kb: 256, fps: 24 }),
]

/** @param value 输入值 @param min 下限 @param max 上限 @return 合法数字 */
export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, Number(value) || 0))
}

/** @param p 待保存或导入的模板 @return 规范化后的参数 */
export function normalize(p: Preset): Preset {
  return {
    id: String(p.id),
    name: p.name ? String(p.name).slice(0, 60) : undefined,
    format: ['gif', 'webp', 'webm'].includes(p.format) ? p.format : 'gif',
    width: Math.round(clamp(p.width, 16, 1920)),
    height: p.height ? Math.round(clamp(p.height, 16, 1920)) : 0,
    fps: Math.round(clamp(p.fps, 1, 60)),
    quality: Math.round(clamp(p.quality, 1, 100)),
    kb: Math.round(clamp(p.kb, 0, 102400)),
    seconds: clamp(p.seconds, 0, 3600),
    frames: p.frames ? Math.round(clamp(p.frames, 1, 10000)) : undefined,
  }
}

/** @param p 模板 @param clip 源素材 @return 长边等比缩放或给定画布尺寸 */
export function dimensions(p: Preset, clip: Pick<Clip, 'width' | 'height'>) {
  const { width, height } = normalize(p)
  if (height) return { width, height }
  const scale = width / Math.max(clip.width, clip.height)
  return {
    width: Math.max(1, Math.round(clip.width * scale)),
    height: Math.max(1, Math.round(clip.height * scale)),
  }
}

/** @param clip 原视频 @param start 起点 @param end 终点 @return 短视频不足时保留可用区间 */
export function trim(clip: Pick<Clip, 'duration'>, start: number, end: number) {
  const from = start >= clip.duration ? 0 : clamp(start, 0, clip.duration)
  return { start: from, end: clamp(end, Math.min(clip.duration, from + 0.05), clip.duration) }
}

/** @param duration 合成长度 @param p 当前目标 @return 有效导出时长，不改写原始截取范围 */
export function outputDuration(duration: number, p: Preset) {
  return Math.min(duration, p.seconds || Infinity, p.frames ? p.frames / p.fps : Infinity)
}

/** @param value 文件名 @return 可以安全放进压缩包的名称 */
export function filename(value: string) {
  return (
    value
      .replace(/[<>:"/\\|?*]/g, '_')
      .replace(/^[. ]+|[. ]+$/g, '')
      .slice(0, 80) || 'GIF'
  )
}
