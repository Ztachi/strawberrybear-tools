import type { WebPAnimationFrame } from 'wasm-webp'
import type { FrameRequest, FrameResult } from './index'
import { VideoError } from './errors'

type Encoder = (frame: FrameRequest) => Promise<Blob | undefined>

/**
 * @param settings 本次任务的固定输出规格
 * @return 逐帧编码函数，只加载用户选中的格式
 */
async function createEncoder(settings: FrameRequest): Promise<Encoder> {
  const { format, width, height, quality, fps } = settings
  if (format === 'gif') {
    const { GIFEncoder, quantize, applyPalette } = await import('gifenc')
    const gif = GIFEncoder()
    const colors = Math.round(8 + quality * 2.47)
    return async ({ pixels, start, end, last }) => {
      const rgba = new Uint8Array(pixels)
      const palette = quantize(rgba, colors)
      const indices = applyPalette(rgba, palette)
      // 单独预留透明索引，避免黑色主体也被调色板误判为透明。
      const transparentIndex = palette.length
      let transparent = false
      for (let i = 0; i < indices.length; i++) {
        if (rgba[i * 4 + 3] < 128) {
          transparent = true
          indices[i] = transparentIndex
        }
      }
      if (transparent) palette.push([0, 0, 0])
      // GIF 以百分之一秒计时，按累计时间取整，避免每帧舍入导致长片段漂移。
      const delay = (Math.round(end * 100) - Math.round(start * 100)) * 10
      gif.writeFrame(indices, width, height, {
        palette,
        delay,
        transparent,
        transparentIndex,
        dispose: 2,
      })
      if (!last) return
      gif.finish()
      return new Blob([gif.bytesView()], { type: 'image/gif' })
    }
  }

  if (format === 'webp') {
    const { encodeAnimation } = await import('wasm-webp')
    const frames: WebPAnimationFrame[] = []
    return async ({ pixels, start, end, last }) => {
      const duration = Math.round(end * 1000) - Math.round(start * 1000)
      frames.push({ data: new Uint8Array(pixels), duration, config: { quality, lossless: 0 } })
      if (!last) return
      const bytes = await encodeAnimation(width, height, true, frames)
      if (!bytes?.length) throw new VideoError('encode')
      return new Blob([new Uint8Array(bytes)], { type: 'image/webp' })
    }
  }

  const { Output, BufferTarget, WebMOutputFormat, VideoSampleSource, VideoSample, canEncodeVideo } =
    await import('mediabunny')
  // 将画质映射到每像素码率，使相同画质随分辨率、帧率等比变化。
  const bitrate = Math.max(24000, Math.round(width * height * fps * (0.025 + (quality / 200) ** 2)))
  if (!(await canEncodeVideo('vp9', { width, height, frameRate: fps, bitrate }))) {
    throw new VideoError('vp9')
  }
  const output = new Output({ format: new WebMOutputFormat(), target: new BufferTarget() })
  const track = new VideoSampleSource({ codec: 'vp9', bitrate, alpha: 'keep' })
  output.addVideoTrack(track, { frameRate: fps })
  await output.start()
  return async ({ pixels, start, end, last }) => {
    const sample = new VideoSample(pixels, {
      format: 'RGBA',
      codedWidth: width,
      codedHeight: height,
      timestamp: start,
      duration: end - start,
    })
    try {
      await track.add(sample)
    } finally {
      sample.close()
    }
    if (!last) return
    await output.finalize()
    const bytes = output.target.buffer
    if (!bytes?.byteLength) throw new VideoError('encode')
    return new Blob([bytes], { type: 'video/webm' })
  }
}

let encoder: Encoder | undefined
self.onmessage = async ({ data }: MessageEvent<FrameRequest>) => {
  try {
    encoder ??= await createEncoder(data)
    const blob = await encoder(data)
    self.postMessage({ blob } satisfies FrameResult)
  } catch (cause) {
    const error = cause instanceof VideoError ? cause.code : 'encode'
    self.postMessage({ error } satisfies FrameResult)
  }
}
