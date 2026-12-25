<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useObjectUrl } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import type { Clip } from '@/model'
import { trim } from '@/presets'
const props = defineProps<{ clip: Clip; batch: boolean; limit: number }>()
const emit = defineEmits<{ close: []; apply: [start: number, end: number, reset: boolean] }>()
const { t } = useI18n()
const video = ref<HTMLVideoElement>()
const src = useObjectUrl(() => props.clip.file)
const failed = ref(false)
const range = ref([
  props.clip.start,
  Math.min(props.clip.end, props.clip.start + (props.limit || Infinity)),
])
const selected = computed(() => trim(props.clip, Number(range.value[0]), Number(range.value[1])))
watch(
  () => [...range.value],
  (next, prev) => {
    if (!video.value || failed.value) return
    video.value.pause()
    video.value.currentTime = next[0] !== prev[0] ? selected.value.start : selected.value.end
  }
)
/** 播放只在标记区间内循环。 */
function loop() {
  const el = video.value
  if (
    el &&
    !el.paused &&
    (el.currentTime >= selected.value.end || el.currentTime < selected.value.start)
  )
    el.currentTime = selected.value.start
}
</script>
<template>
  <v-dialog :model-value="true" @update:model-value="emit('close')">
    <v-card>
      <v-card-title>{{ t(batch ? 'cut.batch' : 'cut.label') }}</v-card-title>
      <v-card-text>
        <video
          v-if="!failed"
          ref="video"
          controls
          muted
          playsinline
          :src="src"
          :poster="clip.poster"
          @loadedmetadata="video!.currentTime = selected.start"
          @error="failed = true"
          @play="loop"
          @timeupdate="loop"
        />
        <p v-else>
          {{ t('cut.unplayable') }}
        </p>
        <v-range-slider
          v-model="range"
          color="primary"
          :min="0"
          :max="clip.duration"
          :step="0.01"
          hide-details
          class="my-3"
        />
        <div class="d-flex ga-3">
          <v-text-field
            v-model.number="range[0]"
            type="number"
            min="0"
            :max="clip.duration"
            step="0.1"
            :label="t('cut.from')"
          />
          <v-text-field
            v-model.number="range[1]"
            type="number"
            min="0"
            :max="clip.duration"
            step="0.1"
            :label="t('cut.to')"
          />
        </div>
        <div class="text-medium-emphasis mt-2 text-body-2">
          <p v-if="limit">
            {{ t('cut.limit', { s: limit }) }}
          </p>
          <p v-if="batch">
            {{ t('cut.short') }}
          </p>
        </div>
      </v-card-text>
      <v-card-actions class="flex-wrap">
        <v-btn @click="emit('apply', 0, clip.duration, true)">
          {{ t('cut.original') }}
        </v-btn>
        <v-spacer />
        <v-btn @click="emit('close')">
          {{ t('app.cancel') }}
        </v-btn>
        <v-btn
          color="primary"
          variant="flat"
          :disabled="range[0] < 0 || range[0] >= range[1] || range[0] >= clip.duration"
          @click="emit('apply', selected.start, selected.end, false)"
        >
          {{ t(batch ? 'cut.apply' : 'app.ok') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
<style scoped>
video {
  width: 100%;
  max-height: 42vh;
  display: block;
  border-radius: 12px;
  background: #13201f;
}
</style>
