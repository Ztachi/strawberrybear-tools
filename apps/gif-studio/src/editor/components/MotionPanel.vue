<script setup lang="ts">
import { computed } from 'vue'
import { keyIndex, poseAt, updatePose } from '../timeline'
import type { Motion, Pose } from '../timeline'
import { useEditorI18n } from '../messages'

const props = defineProps<{
  track: Motion
  kind: 'frame' | 'inset' | 'layer'
  at: number
  duration: number
}>()
const emit = defineEmits<{ seek: [value: number]; pause: [] }>()
const { t } = useEditorI18n()
const current = computed(() => poseAt(props.track, props.at))
const frame = computed(() => keyIndex(props.track, props.at))
const sliders = computed(() => {
  const zoom = props.kind === 'frame'
  const fields: { key: keyof Pose; min: number; max: number }[] = [
    { key: 'size', min: zoom ? 100 : 3, max: zoom ? 400 : 100 },
    { key: 'x', min: 0, max: 100 },
    { key: 'y', min: 0, max: 100 },
  ]
  if (props.kind === 'layer')
    fields.push({ key: 'angle', min: -180, max: 180 }, { key: 'opacity', min: 0, max: 100 })
  return fields
})

/** @param key 修改的分量 @param value 滑块值 */
function change(key: keyof Pose, value: number): void {
  emit('pause')
  updatePose(props.track, props.at, { [key]: key === 'angle' ? value : value / 100 })
}

/** @description 有关键帧后自动记录姿态，删除最后一帧时保留当前画面 */
function toggle(): void {
  emit('pause')
  const { track, at } = props
  if (frame.value < 0) updatePose(track, at, {}, true)
  else {
    if (track.keys.length === 1) {
      const { x, y, angle, size, opacity } = current.value
      track.pose = { x, y, angle, size, opacity }
    }
    track.keys.splice(frame.value, 1)
  }
}
</script>
<template>
  <div class="key-controls">
    <v-btn
      variant="tonal"
      color="primary"
      size="small"
      :prepend-icon="frame < 0 ? 'mdi-rhombus-outline' : 'mdi-rhombus'"
      @click="toggle"
    >
      {{ t(frame < 0 ? 'editor.key' : 'editor.unkey') }}
    </v-btn>
    <div v-if="track.keys.length" class="key-list" :aria-label="t('editor.keys')">
      <v-chip
        v-for="(key, i) in track.keys"
        :key="key.at"
        size="small"
        :variant="i === frame ? 'flat' : 'outlined'"
        color="primary"
        :aria-label="t('editor.jump', { s: (key.at * duration).toFixed(2) })"
        @click="emit('seek', key.at)"
      >
        {{ t('editor.time', { s: (key.at * duration).toFixed(2) }) }}
      </v-chip>
    </div>
  </div>
  <div class="control-grid">
    <div v-for="{ key, min, max } in sliders" :key="key" class="metric">
      <label>{{ t('editor.' + (key === 'size' && kind === 'frame' ? 'zoom' : key)) }}</label>
      <v-slider
        :model-value="Math.round(current[key] * (key === 'angle' ? 1 : 100))"
        :min="min"
        :max="max"
        :step="1"
        :aria-label="t('editor.' + (key === 'size' && kind === 'frame' ? 'zoom' : key))"
        @update:model-value="change(key, $event)"
      />
      <span
        >{{ Math.round(current[key] * (key === 'angle' ? 1 : 100))


        }}{{ key === 'angle' ? '°' : '%' }}</span
      >
    </div>
  </div>
</template>
<style scoped>
.key-controls,
.key-list {
  display: flex;
  gap: 8px;
  align-items: center;
  min-width: 0;
}
.key-list {
  overflow-x: auto;
  padding: 3px 0;
}
</style>
