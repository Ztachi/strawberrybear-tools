import type { Edit } from './editor'

/** 时间统一使用秒，同一份视频可关联多个独立片段。 */
export interface Clip {
  id: string
  file: File
  name: string
  poster: string
  width: number
  height: number
  duration: number
  start: number
  end: number
  edit: Edit
}

/** 导出规则。尺寸中的零表示按另一边等比缩放，限制中的零表示不限。 */
export interface Preset {
  id: string
  name?: string
  format: 'gif' | 'webp' | 'webm'
  width: number
  height: number
  fps: number
  quality: number
  seconds: number
  kb: number
  frames?: number
}

/** 项目可以备份至本机，不包含任何临时预览地址。 */
export interface Project {
  name: string
  clips: Clip[]
  cover: string
  output: Preset
  targets: Preset[]
}
