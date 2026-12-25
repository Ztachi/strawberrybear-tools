<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRafFn } from '@vueuse/core'
import type { Clip } from '@/model'
import { createRenderer } from '../renderer'
import type { HitArea } from '../renderer'
import { clamp, poseAt, updatePose } from '../timeline'
import type { Layer, Motion } from '../timeline'
import { useEditorI18n } from '../messages'

const props = defineProps<{
  clip: Clip
  clips: Clip[]
  width: number
  height: number
  limit?: number
  duration: number
  selected: Layer | undefined
  tab: string
}>()
const emit = defineEmits<{ select: [layer: Layer]; focus: [name: 'frame' | 'mix'] }>()
const at = defineModel<number>('at', { required: true })
const playing = defineModel<boolean>('playing', { required: true })
const { t } = useEditorI18n()
const stage = ref<HTMLCanvasElement>()
const error = ref(false)
const waiting = ref(true)
const size = computed(() => {
  const scale = 640 / Math.max(1, props.width, props.height)
  return {
    width: Math.max(1, Math.round(props.width * scale)),
    height: Math.max(1, Math.round(props.height * scale)),
  }
})
const selection = ref<HitArea['box'] & { angle: number }>()
let hits: HitArea[] = []
let travel = { dx: 0, dy: 0 }
let lastTick = 0
/** @param value 手动定位的相对时间 */
function seek(value: number){
  playing.value = false
  at.value = value
}
const playbackEnd = computed(() => Math.min(1, (props.limit || props.duration) / props.duration))

// 播放与拖动只改变时间指针。慢设备取帧期间合并请求，始终保留最新进度。
const { pause, resume } = useRafFn(
  ({ timestamp }) => {
    if (!lastTick) lastTick = timestamp
    const elapsed = timestamp - lastTick
    if (elapsed < 1000 / 24) return
    lastTick = timestamp
    at.value = (at.value + elapsed / (1000 * props.duration)) % playbackEnd.value
  },
  { immediate: false }
)
watch(playing, (value) => {
  lastTick = 0
  if (value) {
    if (at.value >= playbackEnd.value) at.value = 0
    resume()
  } else pause()
})

watch(
  [() => props.clip, () => props.clips, () => props.clip.edit.secondary, size, stage],
  (_current, _before, onCleanup) => {
    const element = stage.value
    if (!element) return
    const ctx = element.getContext('2d')
    if (!ctx) return
    const { width, height } = size.value
    const { clip, clips } = props
    waiting.value = true
    error.value = false
    hits = []
    selection.value = undefined
    let active = true,
      pending = false,
      dirty = false,
      task = 0
    let renderer: Awaited<ReturnType<typeof createRenderer>> | undefined
    const paint = async (): Promise<void> => {
      pending = true
      dirty = false
      try {
        renderer ??= await createRenderer(clip, clips, width, height)
        if (!active) {
          renderer.close()
          return
        }
        const output = await renderer.render(at.value * props.duration)
        if (!active) return
        ctx.clearRect(0, 0, width, height)
        ctx.drawImage(output, 0, 0)
        hits = [...renderer.hits]
        travel = { ...renderer.travel }
        const hit = hits.find((area) => area.layer === props.selected)
        selection.value = hit ? { ...hit.box, angle: hit.angle } : undefined
        error.value = false
      } catch {
        if (active) {
          error.value = true
          playing.value = false
        }
      } finally {
        if (active) {
          pending = false
          waiting.value = false
          if (dirty) schedule()
        }
      }
    }
    const schedule = (): void => {
      dirty = true
      if (pending) return
      cancelAnimationFrame(task)
      task = requestAnimationFrame(paint)
    }
    const stop = watch(
      () => [clip.edit, clips.map((c) => [c.id, c.start, c.end]), at.value, props.selected],
      schedule,
      { deep: true, immediate: true }
    )
    onCleanup(() => {
      active = false
      stop()
      cancelAnimationFrame(task)
      renderer?.close()
    })
  },
  { immediate: true, flush: 'post' }
)

let drag:
  | {
      track: Motion
      x: number
      y: number
      originX: number
      originY: number
      scaleX: number
      scaleY: number
      id: number
    }
  | undefined

/** @param event 鼠标或触控事件 @return 相对于画面的归一化坐标 */
function point(event: PointerEvent) {
  const { left, top, width, height } = (event.currentTarget as HTMLElement).getBoundingClientRect()
  return { x: (event.clientX - left) / width, y: (event.clientY - top) / height }
}

/** @param event 优先选中最上方图层，将指针逆向旋转到图层坐标以检测边界 */
function startDrag(event: PointerEvent): void {
  if (event.button !== 0 || drag || waiting.value || error.value) return
  const { x, y } = point(event)
  const { width, height } = size.value
  const { edit } = props.clip
  const hit = [...hits].reverse().find(({ box, angle }) => {
    const dx = x * width - box.x,
      dy = y * height - box.y
    const cos = Math.cos(angle),
      sin = Math.sin(angle)
    return (
      Math.abs(dx * cos + dy * sin) <= box.width / 2 + 5 &&
      Math.abs(dy * cos - dx * sin) <= box.height / 2 + 5
    )
  })
  const second = props.clips.find((c) => c.id === edit.secondary)
  const inset = poseAt(edit.inset, at.value)
  const scale = second ? Math.min(width / second.width, height / second.height) * inset.size : 0
  const onVideo =
    second &&
    edit.layout === 'inset' &&
    Math.abs(x - inset.x) * width <= (second.width * scale) / 2 &&
    Math.abs(y - inset.y) * height <= (second.height * scale) / 2
  const track = hit?.layer ?? (onVideo ? edit.inset : edit.crop)
  const current = poseAt(track, at.value)
  playing.value = false
  if (hit) emit('select', hit.layer)
  else emit('focus', onVideo ? 'mix' : 'frame')
  // 取景栏移动的是源画面被裁掉的部分。无裁剪余量时忽略对应轴的拖动。
  const scaleX = track === edit.crop ? (Math.abs(travel.dx) > 1 ? width / travel.dx : 0) : 1
  const scaleY = track === edit.crop ? (Math.abs(travel.dy) > 1 ? height / travel.dy : 0) : 1
  drag = {
    track,
    x,
    y,
    originX: current.x,
    originY: current.y,
    scaleX,
    scaleY,
    id: event.pointerId,
  }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

/** @param event 按下时的姿态作为基准，指针移动和画面位移始终一致 */
function move(event: PointerEvent): void {
  if (!drag || event.pointerId !== drag.id) return
  const { x, y } = point(event)
  if (!drag.scaleX && !drag.scaleY) return
  const nextX = drag.originX + (x - drag.x) * drag.scaleX
  const nextY = drag.originY + (y - drag.y) * drag.scaleY
  updatePose(drag.track, at.value, { x: clamp(nextX), y: clamp(nextY) })
}

/** @param event 触点离开后释放拖动状态 */
function endDrag(event: PointerEvent): void {
  if (drag?.id === event.pointerId) drag = undefined
}
</script>
<template>
  <div class="stage">
    <div class="preview">
      <div v-show="!error" class="surface" :style="{ '--ratio': size.width / size.height }">
        <canvas
          ref="stage"
          :width="size.width"
          :height="size.height"
          :aria-label="t('editor.preview')"
          :title="t('editor.dragHint')"
          @pointerdown="startDrag"
          @pointermove="move"
          @lostpointercapture="endDrag"
        />
        <div
          v-if="selection && !playing && tab === 'layers'"
          class="selection"
          :style="{
            left: (selection.x / size.width) * 100 + '%',
            top: (selection.y / size.height) * 100 + '%',
            width: (selection.width / size.width) * 100 + '%',
            height: (selection.height / size.height) * 100 + '%',
            transform: 'translate(-50%, -50%) rotate(' + selection.angle + 'rad)',
          }"
        />
      </div>
      <v-progress-circular v-if="waiting" indeterminate class="loading" color="primary" />
      <span v-if="error">{{ t('editor.error') }}</span>
    </div>
    <div class="transport">
      <v-btn
        :icon="playing ? 'mdi-pause' : 'mdi-play'"
        :aria-label="t(playing ? 'editor.pause' : 'editor.play')"
        color="primary"
        size="small"
        :disabled="error || waiting"
        @click="playing = !playing"
      />
      <v-slider
        :model-value="at"
        :max="1"
        :aria-label="t('editor.progress')"
        @update:model-value="seek"
      />
      <span
        >{{ (at * duration).toFixed(2) }} / {{ t('editor.time', { s: duration.toFixed(2) }) }}</span
      >
    </div>
    <div v-if="limit && duration - limit > 0.001" class="trim-note">
      <v-icon icon="mdi-content-cut" size="14" />
      {{ t('editor.cut', { s: Number(limit.toFixed(2)) }) }}
    </div>
  </div>
</template>
<style scoped>
.stage {
  min-width: 0;
  min-height: 0;
  display: grid;
  grid-template: minmax(0, 1fr) auto auto / minmax(0, 1fr);
}
.preview {
  container-type: size;
  display: grid;
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  place-items: center;
  position: relative;
  min-height: 0;
  padding: 10px;
  border-radius: 14px;
  background-color: #eaf1ef;
  background-image: radial-gradient(#cedbd7 1px, transparent 1px);
  background-size: 14px 14px;
  overflow: hidden;
}
.surface {
  position: relative;
  max-width: 100%;
  /* 取可用宽度和高度中的较小限制，竖片与横片都完整显示。 */
  width: min(100%, calc(100cqh * var(--ratio)));
  aspect-ratio: var(--ratio);
  background: repeating-conic-gradient(#e6ebe9 0 25%, #fff 0 50%) 0/16px 16px;
  box-shadow: 0 2px 10px #21302f10;
  overflow: hidden;
}
.surface canvas {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
  cursor: move;
}
.selection {
  pointer-events: none;
  position: absolute;
  outline: 1.5px dashed #fff;
  box-shadow: 0 0 0 2px #086556;
  outline-offset: 1px;
}
.loading {
  position: absolute;
}
.transport {
  display: flex;
  gap: 10px;
  align-items: center;
  padding-top: 10px;
  font-variant-numeric: tabular-nums;
  font-size: 12px;
}
.transport :deep(.v-input) {
  min-width: 0;
}
.transport span {
  white-space: nowrap;
  color: #42655e;
}
.trim-note {
  font-size: 12px;
  color: #855b27;
  padding: 6px 0 0 3px;
}
@container editor (max-width: 720px) {
  .preview {
    padding: 5px;
    border-radius: 10px;
  }
  .transport {
    padding-top: 5px;
    gap: 6px;
  }
  .trim-note {
    padding-top: 1px;
  }
}
</style>
