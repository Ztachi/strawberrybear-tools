import { onScopeDispose, ref, shallowRef } from 'vue'
import { createRenderer, getDuration } from '@/editor'
import { encode } from '@/media'
import type { Clip, Preset } from '@/model'
import { dimensions, filename, normalize, outputDuration } from '@/presets'
import { archive, saveFile } from './files'

/** 每个文件可独立预览、重试或保存。 */
export interface Output {
  clip: Clip
  target: Preset
  path: string
  name: string
  blob?: Blob
  url?: string
  cover?: Blob
  error?: string
  reduced?: boolean
  fps: number
}

/** @param blob 本机文件 @return 可读体积 */
export function sizeOf(blob: Blob) {
  return blob.size < 1048576
    ? Math.max(1, Math.ceil(blob.size / 1024)) + ' KB'
    : (blob.size / 1048576).toFixed(2) + ' MB'
}

/** @param source 已完成合成的第一帧 @param size 正方形图标边长 @return 本地 PNG */
function thumbnail(source: HTMLCanvasElement, size: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const scale = Math.min(size / source.width, size / source.height)
  const w = source.width * scale,
    h = source.height * scale
  canvas.getContext('2d')!.drawImage(source, (size - w) / 2, (size - h) / 2, w, h)
  return new Promise<Blob | undefined>((resolve) =>
    canvas.toBlob((file) => resolve(file ?? undefined), 'image/png')
  )
}

/** @return 当前页面的转换队列和临时文件生命周期 */
export function useConversion() {
  const outputs = ref<Output[]>([])
  const active = shallowRef<AbortController>()
  const current = ref(0),
    total = ref(0),
    progress = ref(0),
    packing = ref(false)
  const message = ref('')
  const cancel = () => active.value?.abort()
  function reset() {
    for (const row of outputs.value) if (row.url) URL.revokeObjectURL(row.url)
    outputs.value = []
    message.value = ''
  }
  onScopeDispose(() => {
    cancel()
    reset()
  })

  /** @param row 转换目标 @param clips 全部可用素材 @param signal 取消信号 @param cover 是否制作套装封面 @return 单个结果 */
  async function convert(row: Output, clips: Clip[], signal: AbortSignal, cover: boolean) {
    const { clip, target } = row
    const { width, height } = dimensions(target, clip)
    const duration = outputDuration(getDuration(clip, clips), target)
    const renderer = await createRenderer(clip, clips, width, height)
    try {
      if (cover)
        row.cover = await thumbnail(await renderer.render(0), target.id === 'whatsapp' ? 96 : 240)
      // 首次按请求质量编码，只在超限时降低画质与帧率，保留用户选择的画面和时长。
      for (let attempt = 0; attempt < 3; attempt++) {
        signal.throwIfAborted()
        const ratio = row.blob ? Math.min(0.85, (target.kb * 1024) / row.blob.size) : 1
        const fps = Math.max(1, Math.floor(row.fps * Math.sqrt(ratio)))
        const quality = Math.max(
          1,
          Math.floor(target.quality * Math.pow(0.65, attempt) * Math.sqrt(ratio))
        )
        const blob = await encode({
          format: target.format,
          width,
          height,
          duration,
          fps,
          quality,
          signal,
          render: renderer.render,
          onProgress: (r) => {
            progress.value = Math.round(100 * r)
          },
        })
        signal.throwIfAborted()
        if (!row.blob || blob.size < row.blob.size) {
          row.blob = blob
          row.fps = fps
          row.reduced = attempt > 0
        }
        if (!target.kb || row.blob.size <= target.kb * 1024) break
      }
      row.url = URL.createObjectURL(row.blob!)
    } finally {
      renderer.close()
    }
  }

  /** @param jobs 本轮待处理任务 @param clips 所有片段 @param cover 封面片段标识 @return 所有任务结算 */
  async function run(jobs: Output[], clips: Clip[], cover: string) {
    if (active.value || !jobs.length) return
    const controller = new AbortController()
    active.value = controller
    total.value = jobs.length
    message.value = ''
    try {
      for (const [i, row] of jobs.entries()) {
        current.value = i + 1
        progress.value = 0
        row.error = undefined
        try {
          await convert(
            row,
            clips,
            controller.signal,
            cover === row.clip.id ||
              (!cover && row.target.id === 'whatsapp' && row.clip.id === jobs[0].clip.id)
          )
        } catch (e) {
          row.blob = undefined
          if (controller.signal.aborted) {
            message.value = 'out.stopped'
            break
          }
          const code = (e as { code?: string }).code
          row.error =
            code === 'vp9' ? 'preset.unavailable' : code === 'memory' ? 'out.memory' : 'out.error'
          message.value = 'out.partial'
        }
      }
    } finally {
      active.value = undefined
      outputs.value = outputs.value.filter((row) => row.url || row.error)
    }
  }

  /** @param selected 要导出的片段 @param clips 所有素材 @param targets 目标模板 @param cover 封面标识 */
  function start(selected: Clip[], clips: Clip[], targets: Preset[], cover: string) {
    reset()
    outputs.value = targets.flatMap((item, j) => {
      const target = normalize(item)
      const path = targets.length > 1 ? j + 1 + '-' + filename(target.name || target.id) + '/' : ''
      return selected.map((clip, i) => ({
        target,
        clip,
        path,
        fps: target.fps,
        name:
          (selected.length > 1 ? String(i + 1).padStart(2, '0') + '-' : '') +
          filename(clip.name) +
          '.' +
          target.format,
      }))
    })
    return run(outputs.value, clips, cover)
  }

  /** @param name 表情包名称 @return 不含原片的成品压缩包 */
  async function saveAll(name: string) {
    packing.value = true
    try {
      const files: Record<string, Blob> = {}
      for (const row of outputs.value)
        if (row.blob && row.url) {
          files[row.path + row.name] = row.blob
          if (row.cover)
            files[row.path + (row.target.id === 'whatsapp' ? 'tray.png' : 'cover.png')] = row.cover
        }
      saveFile(await archive(files), filename(name) + '.zip')
    } catch {
      message.value = 'out.packError'
    } finally {
      packing.value = false
    }
  }
  return {
    outputs,
    start,
    run,
    active,
    reset,
    current,
    total,
    progress,
    message,
    cancel,
    packing,
    saveAll,
  }
}
