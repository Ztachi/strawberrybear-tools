import { openSource } from '@/media'
import type { Clip } from '@/model'
import { clamp, getDuration, locate, playbackAt, poseAt, sequence, span } from './timeline'
import type { Edit, Layer, Pose } from './timeline'

type Reader = Awaited<ReturnType<typeof openSource>>
type DecodedFrame = Awaited<ReturnType<Reader['frame']>>
type Context = CanvasRenderingContext2D
type Rect = { x: number; y: number; width: number; height: number }

/** 每帧的命中区域与导出共用文字测量和变换。 */
export type HitArea = { layer: Layer; box: Rect; angle: number }

/**
 * @return 单路解码器。拼接切换时释放上个视频，拖动文字时复用当前帧。
 */
function videoTrack() {
  let current: File | undefined
  let reader: Reader | undefined
  let last: DecodedFrame | undefined
  let timestamp = -1
  let closed = false
  return {
    async frame(clip: Clip, time: number): Promise<DecodedFrame> {
      if (current !== clip.file || !reader) {
        reader?.close()
        reader = undefined
        last = undefined
        current = clip.file
        reader = await openSource(current)
        if (closed) {
          reader.close()
          throw new Error('视频已关闭')
        }
      }
      if (!last || timestamp !== time) {
        last = await reader.frame(time)
        timestamp = time
      }
      return last
    },
    close(): void {
      closed = true
      reader?.close()
      last = undefined
    },
  }
}

/** @param edit 当前画面设置 @return 对视频应用的滤镜参数 */
function grade(edit: Edit) {
  const { filter, brightness, contrast, saturation } = edit.look
  const b = brightness / 100
  const c = (contrast / 100) * (filter === 'vivid' ? 1.12 : 1)
  const s = filter === 'mono' ? 0 : (saturation / 100) * (filter === 'vivid' ? 1.45 : 1)
  const tone = filter === 'sepia' ? 0.8 : filter === 'cool' ? 0.38 : 0
  const cool = filter === 'cool'
  const css =
    b === 1 && c === 1 && s === 1 && !tone
      ? 'none'
      : `brightness(${b}) contrast(${c}) saturate(${s}) sepia(${tone}) ${cool ? 'hue-rotate(170deg)' : ''}`
  return { css, b, c, s, tone, cool }
}

/**
 * 旧版浏览器没有画布滤镜，按相同顺序逐像素处理。文字和贴纸在此之后绘制以保留原色。
 * @param ctx 视频画布
 * @param settings 颜色参数
 */
function colorFallback(ctx: Context, settings: ReturnType<typeof grade>): void {
  const { width, height } = ctx.canvas
  const { b, c, s, tone, cool } = settings
  const image = ctx.getImageData(0, 0, width, height)
  const pixels = image.data
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i] * b * c + 127.5 * (1 - c)
    const g = pixels[i + 1] * b * c + 127.5 * (1 - c)
    const blue = pixels[i + 2] * b * c + 127.5 * (1 - c)
    const luma = (0.213 * r + 0.715 * g + 0.072 * blue) * (1 - s)
    const red = r * s + luma,
      green = g * s + luma,
      b2 = blue * s + luma
    const warmR = red * (1 - tone) + (0.393 * red + 0.769 * green + 0.189 * b2) * tone
    const warmG = green * (1 - tone) + (0.349 * red + 0.686 * green + 0.168 * b2) * tone
    const warmB = b2 * (1 - tone) + (0.272 * red + 0.534 * green + 0.131 * b2) * tone
    pixels[i] = cool ? 0.031 * warmR + 1.295 * warmG - 0.326 * warmB : warmR
    pixels[i + 1] = cool ? 0.448 * warmR + 0.455 * warmG + 0.097 * warmB : warmG
    pixels[i + 2] = cool ? 0.287 * warmR + 1.543 * warmG - 0.83 * warmB : warmB
  }
  ctx.putImageData(image, 0, 0)
}

/**
 * 对分屏和主画面分别剪裁，缩放后仅平移多出的区域，避免挤压变形。
 * @param ctx 画布
 * @param frame 已解码的帧
 * @param source 旋转校正后的源尺寸
 * @param box 目标矩形
 * @param edit 编辑配置
 * @param pose 主画面的裁剪姿态
 * @return 横纵取景值从 0 改为 1 时，画面对应的像素位移
 */
function paintVideo(
  ctx: Context,
  frame: DecodedFrame,
  source: Clip,
  box: Rect,
  edit: Edit,
  pose?: Pose
): { dx: number; dy: number } {
  const scale =
    (edit.fit === 'contain' ? Math.min : Math.max)(
      box.width / source.width,
      box.height / source.height
    ) * (pose?.size ?? 1)
  const w = source.width * scale,
    h = source.height * scale
  const x = (box.width - w) * (pose?.x ?? 0.5),
    y = (box.height - h) * (pose?.y ?? 0.5)
  ctx.save()
  ctx.translate(box.x, box.y)
  ctx.beginPath()
  ctx.rect(0, 0, box.width, box.height)
  ctx.clip()
  if (pose && edit.mirror) {
    ctx.translate(box.width, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(frame, x, y, w, h)
  ctx.restore()
  return { dx: (box.width - w) * (pose && edit.mirror ? -1 : 1), dy: box.height - h }
}

/** @param layer 图层内容 @param ctx 绘图环境 @param at 成片进度 @param image 已解码的贴纸 @return 画面中的实际可拖动范围 */
function paintLayer(layer: Layer, ctx: Context, at: number, image?: HTMLImageElement): HitArea {
  const { width, height } = ctx.canvas
  const pose = poseAt(layer, at)
  const size = Math.min(width, height) * pose.size
  const angle = (pose.angle * Math.PI) / 180
  const x = width * pose.x,
    y = height * pose.y
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.globalAlpha = pose.opacity
  let w = size,
    h = size
  if (image) {
    const factor = size / Math.max(image.naturalWidth, image.naturalHeight)
    w = image.naturalWidth * factor
    h = image.naturalHeight * factor
    ctx.drawImage(image, -w / 2, -h / 2, w, h)
  } else {
    const { style, content } = layer
    const text = layer.kind === 'text'
    ctx.font = `${text && style.bold ? 'bold' : 'normal'} ${size}px ${style.font}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    ctx.lineWidth = Math.max(0.1, (size * style.thickness) / 100)
    ctx.strokeStyle = style.outline
    const lines = content.split('\n')
    const step = size * 1.2
    const limit = width * 0.92
    w = Math.min(limit, Math.max(...lines.map((line) => ctx.measureText(line).width), size * 0.5))
    h = step * lines.length
    if (text && style.backdrop && content) {
      ctx.fillStyle = 'rgba(0,0,0,.65)'
      ctx.fillRect(-w / 2 - size * 0.16, -h / 2, w + size * 0.32, h)
    }
    ctx.fillStyle = style.color
    for (const [i, line] of lines.entries()) {
      const dy = (i - (lines.length - 1) / 2) * step
      if (text && style.thickness) ctx.strokeText(line, 0, dy, limit)
      ctx.fillText(line, 0, dy, limit)
    }
  }
  ctx.restore()
  return { layer, box: { x, y, width: w, height: h }, angle }
}

/**
 * @param clip 主片段，预览时直接读取其当前编辑参数
 * @param clips 可选的拼接或同屏素材
 * @param width 输出画布宽度
 * @param height 输出画布高度
 * @return 逐帧合成器，使用方顺序取帧，结束后调用 close 释放两路解码器
 */
export async function createRenderer(clip: Clip, clips: Clip[], width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建画布')
  const main = videoTrack()
  const extra = videoTrack()
  const images = new Map<string, HTMLImageElement>()
  const hits: HitArea[] = []
  const travel = { dx: 0, dy: 0 }
  const canFilter = typeof ctx.filter === 'string'
  let closed = false
  return {
    hits,
    travel,
    async render(seconds: number): Promise<HTMLCanvasElement> {
      if (closed) throw new Error('画布已关闭')
      const { edit } = clip
      const at = clamp(seconds / Math.max(0.001, getDuration(clip, clips)))
      const ratio = playbackAt(edit, at)
      const list = sequence(clip, clips)
      const { source, time } = locate(list, ratio)
      const second = clips.find((item) => item.id === edit.secondary)
      const primary = { x: 0, y: 0, width, height }
      const secondary = { ...primary }
      const inset = poseAt(edit.inset, at)
      if (second) {
        if (edit.layout === 'side') {
          primary.width = secondary.x = Math.round(width / 2)
          secondary.width = width - primary.width
        } else if (edit.layout === 'stack') {
          primary.height = secondary.y = Math.round(height / 2)
          secondary.height = height - primary.height
        } else {
          const scale = Math.min(width / second.width, height / second.height) * inset.size
          secondary.width = second.width * scale
          secondary.height = second.height * scale
          secondary.x = width * inset.x - secondary.width / 2
          secondary.y = height * inset.y - secondary.height / 2
        }
      }
      // 同屏片段按自身速度循环，倒放时与主轨方向保持一致。
      const length = list.reduce((sum, item) => sum + span(item), 0)
      const [frame, other] = await Promise.all([
        main.frame(source, time),
        second
          ? extra.frame(second, second.start + ((ratio * length) % Math.max(0.001, span(second))))
          : null,
      ])
      if (closed) throw new Error('画布已关闭')
      ctx.clearRect(0, 0, width, height)
      const settings = grade(edit)
      if (canFilter) ctx.filter = settings.css
      Object.assign(travel, paintVideo(ctx, frame, source, primary, edit, poseAt(edit.crop, at)))
      if (second && other) paintVideo(ctx, other, second, secondary, edit)
      if (canFilter) ctx.filter = 'none'
      else if (settings.css !== 'none') colorFallback(ctx, settings)
      hits.length = 0
      const layers = edit.layers.filter((l) => l.start <= at && at <= l.end)
      for (const key of images.keys())
        if (!layers.some((l) => l.content === key)) images.delete(key)
      for (const layer of layers) {
        let image: HTMLImageElement | undefined
        if (layer.kind === 'image') {
          // 仅解码本机导入时生成的 PNG，避免项目数据引用外部地址。
          if (!layer.content.startsWith('data:image/png;base64,')) continue
          image = images.get(layer.content)
          if (!image) {
            image = new Image()
            image.src = layer.content
            await image.decode()
            images.set(layer.content, image)
          }
        }
        hits.push(paintLayer(layer, ctx, at, image))
      }
      return canvas
    },
    close(): void {
      closed = true
      main.close()
      extra.close()
      images.clear()
      hits.length = 0
      canvas.width = canvas.height = 0
    },
  }
}
