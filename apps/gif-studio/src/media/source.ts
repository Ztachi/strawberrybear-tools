import { VideoError } from './errors'

interface Dimensions {
  width: number
  height: number
  duration: number
}

interface Source extends Dimensions {
  frame(seconds: number): Promise<HTMLVideoElement | HTMLCanvasElement | OffscreenCanvas>
  close(): void
}

/**
 * @param video 本地视频
 * @param event 当前需要等待的读片事件
 * @return 首帧可用或定位完成后兑现，释放视频时立即结束等待
 */
function waitFor(video: HTMLVideoElement, event: 'loadeddata' | 'seeked'): Promise<void> {
  return new Promise((resolve, reject) => {
    const listeners = new AbortController()
    const options = { signal: listeners.signal }
    const timer = window.setTimeout(() => finish(false), 12000)
    const finish = (ready: boolean): void => {
      window.clearTimeout(timer)
      listeners.abort()
      if (ready) resolve()
      else reject(new VideoError('decode', video.error))
    }
    video.addEventListener(event, () => finish(true), options)
    video.addEventListener('error', () => finish(false), options)
    video.addEventListener('emptied', () => finish(false), options)
  })
}

/**
 * @param file 本地文件
 * @return 复用浏览器内置播放器的帧读取器
 */
async function nativeSource(file: File): Promise<Source> {
  const video = document.createElement('video')
  const url = URL.createObjectURL(file)
  const close = (): void => {
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
  }

  try {
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    const ready = waitFor(video, 'loadeddata')
    video.src = url
    await ready
    const { videoWidth: width, videoHeight: height, duration } = video
    // 部分录屏没有写入总时长，交给容器解析器重算。
    if (!width || !height || !Number.isFinite(duration) || duration <= 0) {
      throw new VideoError('decode')
    }
    return {
      width,
      height,
      duration,
      async frame(seconds) {
        // 精确落在结束边界可能得到空白帧，回退至最后一毫秒。
        const at = Math.max(0, Math.min(seconds, duration - 0.001))
        if (Math.abs(at - video.currentTime) > 0.0001) {
          const ready = waitFor(video, 'seeked')
          video.currentTime = at
          await ready
        }
        return video
      },
      close,
    }
  } catch (error) {
    close()
    throw error
  }
}

/**
 * @param file 原生播放器无法解析的本地文件
 * @return 以首个有效视频帧作为时间原点的兼容读取器
 */
async function compatibleSource(file: File): Promise<Source> {
  const { Input, BlobSource, ALL_FORMATS, CanvasSink } = await import('mediabunny')
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track) throw new VideoError('decode')
    // 仅为缺少原生解码能力的 HEVC 素材加载随应用打包的解码器。
    if ((await track.getCodec()) === 'hevc' && !(await track.canDecode())) {
      const { registerHevcDecoder } = await import('@hevcjs/mediabunny-plugin')
      await registerHevcDecoder()
    }
    if (!(await track.canDecode())) throw new VideoError('decode')
    const width = await track.getDisplayWidth()
    const height = await track.getDisplayHeight()
    const offset = await track.getFirstTimestamp()
    const duration = (await track.computeDuration()) - offset
    if (!width || !height || !Number.isFinite(duration) || duration <= 0) {
      throw new VideoError('decode')
    }
    const sink = new CanvasSink(track, { poolSize: 1, alpha: true })
    return {
      width,
      height,
      duration,
      async frame(seconds) {
        const at = Math.max(0, Math.min(seconds, duration - 0.001))
        const result = await sink.getCanvas(offset + at)
        if (!result) throw new VideoError('decode')
        return result.canvas
      },
      close: () => input.dispose(),
    }
  } catch (error) {
    input.dispose()
    throw new VideoError('decode', error)
  }
}

/**
 * @param file 待解码的本地视频
 * @return 同一读取器的帧按顺序使用，下次取帧会更新画面，用完必须调用 close
 */
export async function openSource(file: File): Promise<Source> {
  if (!file.size) throw new VideoError('decode')
  try {
    return await nativeSource(file)
  } catch {
    return compatibleSource(file)
  }
}

/**
 * @param file 待导入的本地视频
 * @return 经旋转修正的显示尺寸、秒数和可随草稿保存的小封面
 */
export async function inspect(file: File): Promise<Dimensions & { poster: string }> {
  const source = await openSource(file)
  try {
    const { width, height, duration } = source
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 320 / Math.max(width, height))
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new VideoError('memory')
    context.drawImage(await source.frame(0), 0, 0, canvas.width, canvas.height)
    return { width, height, duration, poster: canvas.toDataURL('image/jpeg', 0.8) }
  } finally {
    source.close()
  }
}
