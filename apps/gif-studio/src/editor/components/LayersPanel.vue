<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Layer } from '../timeline'
import { clamp, createLayer } from '../timeline'
import { useEditorI18n } from '../messages'
import MotionPanel from './MotionPanel.vue'

const props = defineProps<{ layers: Layer[]; at: number; duration: number }>()
const selected = defineModel<Layer | undefined>('selected', { required: true })
const emit = defineEmits<{ seek: [value: number]; pause: [] }>()
const { t } = useEditorI18n()
const layers = computed(() => props.layers)
const selectedIndex = computed(() => (selected.value ? layers.value.indexOf(selected.value) : -1))
const imageInput = ref<HTMLInputElement>()
const imageError = ref(false)
const loading = ref(false)
const stickers = [
  '😆',
  '🥹',
  '🤔',
  '😎',
  '🤯',
  '🥳',
  '😴',
  '😅',
  '😘',
  '😡',
  '🤩',
  '😂',
  '❤️',
  '✨',
  '💯',
  '🔥',
  '👏',
  '👍',
  '👀',
  '🎉',
  '💤',
  '🌈',
  '💡',
  '💬',
]
const fonts = computed(() => [
  { title: t('editor.sans'), value: 'sans-serif' },
  { title: t('editor.serif'), value: 'serif' },
  { title: t('editor.monoFont'), value: 'monospace' },
])

/** @param layer 选择轨道，移到该图层可见的时段 */
function choose(layer: Layer | undefined): void {
  emit('pause')
  selected.value = layer
  if (layer && (props.at < layer.start || props.at > layer.end)) emit('seek', layer.start)
}

/** @param kind 新增类型 @param content 字幕、表情或本机图片 */
function add(kind: Layer['kind'], content: string): void {
  layers.value.push(createLayer(kind, content))
  choose(layers.value.at(-1))
}

/** @param by 移动层数，正值使图层更靠近前景 */
function reorder(by: number): void {
  const index = selectedIndex.value
  const [item] = layers.value.splice(index, 1)
  layers.value.splice(index + by, 0, item)
}

/** @description 删除后自动选中相邻轨道 */
function remove(): void {
  const index = selectedIndex.value
  layers.value.splice(index, 1)
  choose(layers.value[Math.min(index, layers.value.length - 1)])
}

/** @param value 改动的出入点，保证至少显示一个最小时间单位 */
function setRange(value: number[]): void {
  const item = selected.value
  if (!item) return
  const step = Math.min(1, 0.01 / props.duration)
  item.start = clamp(value[0], 1 - step)
  item.end = clamp(value[1], 1, item.start + step)
  choose(item)
}

/** @description 将静态贴纸缩小并转为独立 PNG，保证离线恢复时没有外部依赖 */
async function readImage(): Promise<void> {
  const input = imageInput.value
  const file = input?.files?.[0]
  if (!input || !file) return
  const target = layers.value
  input.value = ''
  imageError.value = false
  loading.value = true
  const url = URL.createObjectURL(file)
  try {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
      throw new Error('不支持的图片格式')
    const image = new Image()
    image.src = url
    await image.decode()
    if (target !== layers.value) return
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 768 / Math.max(image.naturalWidth, image.naturalHeight))
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('无法创建贴纸画布')
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    add('image', canvas.toDataURL('image/png'))
  } catch {
    imageError.value = true
  } finally {
    loading.value = false
    URL.revokeObjectURL(url)
  }
}
</script>
<template>
  <div class="layer-actions">
    <v-btn
      size="small"
      variant="tonal"
      color="primary"
      prepend-icon="mdi-format-text"
      @click="add('text', t('editor.sample'))"
    >
      {{ t('editor.addText') }}
    </v-btn>
    <v-menu>
      <template #activator="{ props: trigger }">
        <v-btn
          v-bind="trigger"
          size="small"
          variant="tonal"
          color="primary"
          prepend-icon="mdi-emoticon-outline"
        >
          {{ t('editor.addEmoji') }}
        </v-btn>
      </template>
      <v-card class="emoji-grid">
        <v-btn
          v-for="emoji in stickers"
          :key="emoji"
          variant="text"
          size="small"
          icon
          @click="add('emoji', emoji)"
        >
          <span class="text-h6">{{ emoji }}</span>
        </v-btn>
      </v-card>
    </v-menu>
    <input
      ref="imageInput"
      hidden
      accept="image/png,image/jpeg,image/webp"
      type="file"
      @change="readImage"
    />
    <v-btn
      size="small"
      :loading="loading"
      variant="tonal"
      color="primary"
      prepend-icon="mdi-image-plus-outline"
      @click="imageInput?.click()"
    >
      {{ t('editor.addImage') }}
    </v-btn>
  </div>
  <v-alert
    v-if="imageError"
    type="error"
    density="compact"
    variant="tonal"
    closable
    @click:close="imageError = false"
  >
    {{ t('editor.badImage') }}
  </v-alert>
  <p v-if="!layers.length" class="helper">
    {{ t('editor.empty') }}
  </p>
  <div v-else class="timeline" :aria-label="t('editor.timeline')">
    <button
      v-for="(item, i) in layers"
      :key="i"
      type="button"
      class="track"
      :class="{ active: item === selected }"
      @click="choose(item)"
    >
      <span class="track-label">{{
        item.kind === 'image' ? t('editor.image') : item.content || t('editor.text')
      }}</span>
      <span class="ruler">
        <span
          class="bar"
          :style="{ left: item.start * 100 + '%', width: (item.end - item.start) * 100 + '%' }"
        />
        <i v-for="key in item.keys" :key="key.at" :style="{ left: key.at * 100 + '%' }" />
        <span class="cursor" :style="{ left: at * 100 + '%' }" />
      </span>
    </button>
  </div>
  <template v-if="selected">
    <div class="layer-head">
      <b>{{ t('editor.' + selected.kind) }}</b>
      <v-spacer />
      <v-btn
        :disabled="selectedIndex === layers.length - 1"
        variant="text"
        icon="mdi-arrange-bring-forward"
        :title="t('editor.raise')"
        :aria-label="t('editor.raise')"
        size="small"
        @click="reorder(1)"
      />
      <v-btn
        :disabled="selectedIndex <= 0"
        variant="text"
        icon="mdi-arrange-send-backward"
        :title="t('editor.lower')"
        :aria-label="t('editor.lower')"
        size="small"
        @click="reorder(-1)"
      />
      <v-btn
        variant="text"
        icon="mdi-delete-outline"
        color="error"
        :title="t('editor.remove')"
        :aria-label="t('editor.remove')"
        size="small"
        @click="remove"
      />
    </div>
    <template v-if="selected.kind === 'text'">
      <v-textarea
        v-model="selected.content"
        :label="t('editor.content')"
        :maxlength="500"
        :rows="1"
        :max-rows="4"
        auto-grow
        density="compact"
        variant="outlined"
        color="primary"
        hide-details
      />
      <div class="style-row">
        <v-select
          v-model="selected.style.font"
          class="font"
          :items="fonts"
          :label="t('editor.font')"
          density="compact"
        />
        <label
          v-for="part in ['color', 'outline'] as const"
          :key="part"
          :title="t('editor.' + part)"
        >
          <input v-model="selected.style[part]" type="color" :aria-label="t('editor.' + part)" />
        </label>
        <v-btn
          :variant="selected.style.bold ? 'tonal' : 'text'"
          icon="mdi-format-bold"
          color="primary"
          size="small"
          :title="t('editor.bold')"
          :aria-label="t('editor.bold')"
          :aria-pressed="selected.style.bold"
          @click="selected.style.bold = !selected.style.bold"
        />
        <v-btn
          :variant="selected.style.backdrop ? 'tonal' : 'text'"
          icon="mdi-format-color-highlight"
          color="primary"
          size="small"
          :title="t('editor.backdrop')"
          :aria-label="t('editor.backdrop')"
          :aria-pressed="selected.style.backdrop"
          @click="selected.style.backdrop = !selected.style.backdrop"
        />
        <div class="metric stroke">
          <label>{{ t('editor.thickness') }}</label>
          <v-slider
            v-model="selected.style.thickness"
            :aria-label="t('editor.thickness')"
            :step="1"
            :max="30"
          />
          <span>{{ selected.style.thickness }}%</span>
        </div>
      </div>
    </template>
    <div class="range">
      <label>{{ t('editor.visible') }}</label>
      <v-range-slider
        :model-value="[selected.start, selected.end]"
        color="primary"
        :thumb-size="15"
        :max="1"
        hide-details
        strict
        :aria-label="t('editor.visible')"
        @update:model-value="setRange"
      />
      <span>{{
        t('editor.range', {
          start: (selected.start * duration).toFixed(2),
          end: (selected.end * duration).toFixed(2),
        })
      }}</span>
    </div>
    <MotionPanel
      :track="selected"
      kind="layer"
      :at="at"
      :duration="duration"
      @pause="emit('pause')"
      @seek="emit('seek', $event)"
    />
  </template>
</template>
<style scoped>
.emoji-grid {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 4px;
  padding: 12px;
}
.layer-actions,
.layer-head,
.range,
.style-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.layer-actions,
.style-row {
  flex-wrap: wrap;
}
.layer-head {
  font-size: 14px;
}
.font {
  flex: 1 1 105px;
  max-width: 180px;
}
.style-row label {
  display: grid;
  align-items: center;
}
input[type='color'] {
  width: 32px;
  height: 32px;
  cursor: pointer;
  border: 1px solid #ccdcd6;
  padding: 3px;
  border-radius: 8px;
  background: #fff;
}
input[type='color']::-webkit-color-swatch-wrapper {
  padding: 0;
}
input[type='color']::-webkit-color-swatch {
  border: 0;
  border-radius: 4px;
}
.stroke {
  flex: 1 1 155px;
}
.range {
  font-size: 12px;
  color: #42655e;
  font-variant-numeric: tabular-nums;
}
.range label,
.range span {
  white-space: nowrap;
}
.range :deep(.v-input) {
  min-width: 48px;
}
.timeline {
  display: flex;
  flex-direction: column-reverse;
  max-height: 148px;
  overflow: auto;
  background: #f5f8f7;
  padding: 2px 6px;
  border-radius: 9px;
}
.track {
  display: grid;
  grid-template-columns: minmax(40px, 25%) auto;
  align-items: center;
  gap: 10px;
  min-height: 32px;
  font-size: 12px;
  text-align: start;
  border-radius: 6px;
}
.track-label {
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow: hidden;
}
.ruler {
  position: relative;
  background: #e6efec;
  height: 20px;
  border-radius: 5px;
}
.bar,
.cursor,
.ruler i {
  position: absolute;
  display: block;
  top: 0;
}
.bar {
  height: 100%;
  border-radius: 5px;
  background: #bed9d2;
  min-width: 1px;
}
.cursor {
  height: calc(100% + 6px);
  top: -3px;
  border-left: 2px solid #eb8556;
}
.ruler i {
  top: 6px;
  width: 8px;
  height: 8px;
  background: #fff;
  transform: translateX(-50%) rotate(45deg);
}
.active {
  font-weight: 600;
  color: #086556;
}
.active .bar {
  background: #139882;
}
</style>
