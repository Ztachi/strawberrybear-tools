import { VideoError } from './errors'

export { VideoError }
export { inspect, openSource } from './source'

interface OutputSettings {
  format: 'gif' | 'webp' | 'webm'
  width: number
  height: number
  fps: number
  quality: number
  duration: number
}

interface EncodeOptions extends OutputSettings {
  signal: AbortSignal
  render: (seconds: number) => Promise<HTMLCanvasElement>
  onProgress: (ratio: number) => void
}

/** 只跨线程传递本次渲染产生的像素，原视频始终留在本机。 */
export interface FrameRequest extends OutputSettings {
  /** RGBA 像素缓冲区，发送后归工作线程。 */
  pixels: ArrayBuffer
  /** 当前帧起止，单位秒。 */
  start: number
  end: number
  /** 最后一帧需等待文件封装完成。 */
  last: boolean
}

/** 每次收到回执后才继续渲染，避免主线程无限堆积待编码画面。 */
export interface FrameResult {
  /** 仅最后一次返回成品。 */
  blob?: Blob
  /** 工作者异常使用可翻译的错误码。 */
  error?: VideoError['code']
}

/**
 * @param worker 当前任务独占的编码线程
 * @param frame 当前帧像素和输出参数
 * @param signal 取消信号
 * @return 中间帧只返回回执，最后一帧返回成品
 */
async function writeFrame(
  worker: Worker,
  frame: FrameRequest,
  signal: AbortSignal
): Promise<Blob | undefined> {
  const listeners = new AbortController()
  const options = { signal: listeners.signal }
  try {
    return await new Promise<Blob | undefined>((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), options)
      worker.addEventListener('error', () => reject(new VideoError('encode')), options)
      worker.addEventListener(
        'message',
        ({ data }: MessageEvent<FrameResult>) => {
          if (data.error) reject(new VideoError(data.error))
          else resolve(data.blob)
        },
        options
      )
      worker.postMessage(frame, [frame.pixels])
    })
  } finally {
    listeners.abort()
  }
}

/**
 * @param options 单个成品的输出规格、时间轴绘制函数、取消和进度回调
 * @return 含全部帧、无音轨的本地成品
 */
export async function encode(options: EncodeOptions): Promise<Blob> {
  const { render, onProgress, signal, ...settings } = options
  const { width, height, duration, fps, quality, format } = settings
  signal.throwIfAborted()
  if (
    ![width, height].every(Number.isInteger) ||
    ![width, height, duration, fps, quality].every((n) => Number.isFinite(n) && n > 0) ||
    quality > 100
  ) {
    throw new VideoError('invalid')
  }
  const count = Math.max(1, Math.round(duration * fps))
  // wasm-webp 会保留整批原始帧，提前拒绝明显会造成内存压力的组合。
  if (format === 'webp' && count * width * height * 4 > 256 * 1024 * 1024) {
    throw new VideoError('memory')
  }
  const worker = new Worker(new URL('./encode.worker.ts', import.meta.url), { type: 'module' })
  try {
    onProgress(0)
    for (let index = 0; index < count; index++) {
      signal.throwIfAborted()
      const start = index / fps
      const last = index === count - 1
      const end = last ? duration : (index + 1) / fps
      const canvas = await render(start)
      signal.throwIfAborted()
      const context = canvas.getContext('2d')
      if (!context) throw new VideoError('memory')
      // 调用方会重复使用同一画布，须在下一次 render 前完成快照。
      const pixels = context.getImageData(0, 0, width, height).data.buffer
      const blob = await writeFrame(worker, { ...settings, start, end, last, pixels }, signal)
      onProgress((index + 1) / count)
      if (blob?.size) return blob
    }
    throw new VideoError('encode')
  } finally {
    // 包括中途取消和失败时的 WASM 内存、视频编码器及暂存帧。
    worker.terminate()
  }
}
