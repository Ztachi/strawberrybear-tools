<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Clip } from '@/model'
import Stage from './components/Stage.vue'
import MotionPanel from './components/MotionPanel.vue'
import LayersPanel from './components/LayersPanel.vue'
import { useEditorI18n } from './messages'
import { createEdit, getDuration, span } from './timeline'
import type { Layer } from './timeline'

const props = defineProps<{
  clip: Clip
  clips: Clip[]
  width: number
  height: number
  limit?: number
}>()
const { t } = useEditorI18n()
const edit = computed(() => props.clip.edit)
const sources = computed(() => props.clips.filter((item) => item.id !== props.clip.id))
const duration = computed(() => Math.max(0.001, getDuration(props.clip, props.clips)))
const at = ref(0),
  playing = ref(false)
const tab = ref('frame')
const selected = ref<Layer>()
const tabs = [
  { value: 'frame', icon: 'mdi-crop' },
  { value: 'layers', icon: 'mdi-layers-outline' },
  { value: 'effects', icon: 'mdi-tune-variant' },
  { value: 'mix', icon: 'mdi-view-split-vertical' },
]
const grades = ['brightness', 'contrast', 'saturation'] as const
const filters = ['original', 'mono', 'sepia', 'vivid', 'cool'] as const
const choices = (values: string[]) =>
  values.map((value) => ({ title: t('editor.' + value), value }))

watch(
  edit,
  () => {
    selected.value = edit.value.layers.at(-1)
    playing.value = false
    at.value = 0
  },
  { immediate: true }
)

/** @param value 成片中的相对进度 */
function seek(value: number): void {
  playing.value = false
  at.value = value
}

/** @param layer 预览区点选的图层 */
function select(layer: Layer): void {
  selected.value = layer
  tab.value = 'layers'
}

/** @param from 拼接片段原位置 @param offset 位移 */
function move(from: number, offset: number): void {
  const items = edit.value.append
  const [item] = items.splice(from, 1)
  items.splice(from + offset, 0, item)
}

/** @param id 追加素材，定位到刚加入的片段中点以显示效果 */
function append(id: string): void {
  const item = sources.value.find((c) => c.id === id)
  if (!item) return
  edit.value.append.push(id)
  const { speed, playback } = edit.value
  const distance = span(item) / speed / 2 / duration.value
  seek(playback === 'reverse' ? distance : (playback === 'bounce' ? 0.5 : 1) - distance)
}

/** @description 同步复位取景和播放参数，保留其他图层与拼接关系 */
function resetFrame(): void {
  const { crop, fit, mirror, speed, playback } = createEdit()
  Object.assign(edit.value, { crop, fit, mirror, speed, playback })
}
</script>
<template>
  <section class="gif-editor">
    <Stage
      v-model:at="at"
      v-model:playing="playing"
      :clip="clip"
      :clips="clips"
      :width="width"
      :height="height"
      :limit="limit"
      :duration="duration"
      :selected="selected"
      :tab="tab"
      @select="select"
      @focus="tab = $event"
    />
    <v-tabs v-model="tab" density="comfortable" grow color="primary" class="edit-tabs">
      <v-tab v-for="item in tabs" :key="item.value" :value="item.value">
        <v-icon class="tool-icon" :icon="item.icon" size="17" />
        {{ t('editor.' + item.value) }}
      </v-tab>
    </v-tabs>
    <div class="controls">
      <template v-if="tab === 'frame'">
        <div class="tools">
          <v-btn-toggle
            v-model="edit.fit"
            color="primary"
            variant="outlined"
            density="compact"
            mandatory
            divided
            :aria-label="t('editor.fit')"
          >
            <v-btn
              v-for="option in ['cover', 'contain']"
              :key="option"
              :value="option"
              size="small"
            >
              {{ t('editor.' + option) }}
            </v-btn>
          </v-btn-toggle>
          <v-btn
            icon="mdi-flip-horizontal"
            :variant="edit.mirror ? 'tonal' : 'text'"
            color="primary"
            size="small"
            :title="t('editor.mirror')"
            :aria-label="t('editor.mirror')"
            :aria-pressed="edit.mirror"
            @click="edit.mirror = !edit.mirror"
          />
          <v-spacer />
          <v-btn
            variant="text"
            color="secondary"
            size="small"
            prepend-icon="mdi-restore"
            @click="resetFrame"
          >
            {{ t('editor.reset') }}
          </v-btn>
        </div>
        <div class="tools">
          <v-btn-toggle
            v-model="edit.playback"
            color="primary"
            variant="outlined"
            density="compact"
            mandatory
            divided
            :aria-label="t('editor.mode')"
          >
            <v-btn
              v-for="option in ['forward', 'reverse', 'bounce']"
              :key="option"
              :value="option"
              size="small"
            >
              {{ t('editor.' + option) }}
            </v-btn>
          </v-btn-toggle>
          <div class="metric speed">
            <label>{{ t('editor.speed') }}</label>
            <v-slider
              v-model="edit.speed"
              :aria-label="t('editor.speed')"
              :min="0.25"
              :max="4"
              :step="0.05"
            />
            <span>{{ edit.speed }}×</span>
          </div>
        </div>
        <MotionPanel
          :track="edit.crop"
          kind="frame"
          :at="at"
          :duration="duration"
          @pause="playing = false"
          @seek="seek"
        />
      </template>
      <LayersPanel
        v-else-if="tab === 'layers'"
        v-model:selected="selected"
        :layers="edit.layers"
        :at="at"
        :duration="duration"
        @seek="seek"
        @pause="playing = false"
      />
      <template v-else-if="tab === 'effects'">
        <div class="tools">
          <v-btn
            v-for="option in filters"
            :key="option"
            size="small"
            color="primary"
            :variant="edit.look.filter === option ? 'flat' : 'tonal'"
            :aria-pressed="edit.look.filter === option"
            @click="edit.look.filter = option"
          >
            {{ t('editor.' + option) }}
          </v-btn>
          <v-spacer />
          <v-btn
            variant="text"
            color="secondary"
            size="small"
            prepend-icon="mdi-restore"
            @click="edit.look = createEdit().look"
          >
            {{ t('editor.reset') }}
          </v-btn>
        </div>
        <div v-for="option in grades" :key="option" class="metric">
          <label>{{ t('editor.' + option) }}</label>
          <v-slider
            v-model="edit.look[option]"
            :aria-label="t('editor.' + option)"
            :max="200"
            :step="1"
            :disabled="option === 'saturation' && edit.look.filter === 'mono'"
          />
          <span>{{ edit.look[option] }}%</span>
        </div>
      </template>
      <template v-else-if="sources.length">
        <div class="tools">
          <v-menu>
            <template #activator="{ props: trigger }">
              <v-btn
                v-bind="trigger"
                variant="tonal"
                size="small"
                prepend-icon="mdi-plus"
                color="primary"
              >
                {{ t('editor.append') }}
              </v-btn>
            </template>
            <v-list density="compact" max-height="280" max-width="280">
              <v-list-item
                v-for="item in sources"
                :key="item.id"
                :prepend-avatar="item.poster"
                :title="item.name"
                @click="append(item.id)"
              />
            </v-list>
          </v-menu>
          <span class="helper">{{ t('editor.primary') }} · {{ clip.name }}</span>
        </div>
        <div v-for="(id, index) in edit.append" :key="index" class="entry">
          <span>{{ index + 2 }} · {{ sources.find((c) => c.id === id)?.name }}</span>
          <v-btn
            variant="text"
            icon="mdi-arrow-up"
            size="small"
            :disabled="index === 0"
            :title="t('editor.prev')"
            :aria-label="t('editor.prev')"
            @click="move(index, -1)"
          />
          <v-btn
            variant="text"
            icon="mdi-arrow-down"
            size="small"
            :disabled="index === edit.append.length - 1"
            :title="t('editor.next')"
            :aria-label="t('editor.next')"
            @click="move(index, 1)"
          />
          <v-btn
            variant="text"
            icon="mdi-close"
            size="small"
            :title="t('editor.remove')"
            :aria-label="t('editor.remove')"
            @click="edit.append.splice(index, 1)"
          />
        </div>
        <v-divider />
        <div class="control-grid">
          <v-select
            :model-value="edit.secondary || null"
            :items="sources"
            item-title="name"
            item-value="id"
            :label="t('editor.secondary')"
            clearable
            @update:model-value="edit.secondary = $event || ''"
          />
          <v-select
            v-if="edit.secondary"
            v-model="edit.layout"
            :items="choices(['side', 'stack', 'inset'])"
            :label="t('editor.layout')"
          />
        </div>
        <MotionPanel
          v-if="edit.secondary && edit.layout === 'inset'"
          :track="edit.inset"
          kind="inset"
          :at="at"
          :duration="duration"
          @pause="playing = false"
          @seek="seek"
        />
        <p class="helper">
          {{ t('editor.mixHint') }}
        </p>
      </template>
      <p v-else class="helper">
        {{ t('editor.addClip') }}
      </p>
    </div>
  </section>
</template>
<style scoped>
.gif-editor {
  container-type: inline-size;
  min-width: 0;
}
.edit-tabs {
  margin-top: 14px;
  border-bottom: 1px solid #dfe8e5;
}
.edit-tabs :deep(.v-tab) {
  font-size: 14px;
  letter-spacing: 0;
  min-width: 0;
  padding: 0 6px;
}
.tool-icon {
  margin-right: 6px;
}
.controls {
  display: flex;
  flex-direction: column;
  gap: 13px;
  padding: 16px 0 0;
  min-width: 0;
}
.tools,
.entry {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.entry {
  flex-wrap: nowrap;
  padding: 2px 6px 2px 12px;
  font-size: 13px;
  border-radius: 10px;
  background: #f5f8f7;
}
.entry span {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.speed {
  flex: 1 1 180px;
}
.controls :deep(.helper) {
  font-size: 13px;
  color: #58726c;
  overflow-wrap: anywhere;
}
.controls :deep(.control-grid) {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px 20px;
}
.controls :deep(.metric) {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: #42655e;
  font-variant-numeric: tabular-nums;
}
.controls :deep(.metric label) {
  min-width: 55px;
}
.controls :deep(.metric span) {
  min-width: 38px;
  text-align: right;
}
.controls :deep(.metric .v-input) {
  min-width: 40px;
}
.controls :deep(.v-btn) {
  text-transform: none;
  letter-spacing: normal;
}
@container (max-width:480px) {
  .tool-icon {
    display: none;
  }
  .edit-tabs :deep(.v-tab) {
    font-size: 12px;
    padding: 0 3px;
  }
  .controls :deep(.control-grid) {
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
  }
  .controls :deep(.v-btn--size-small) {
    padding-inline: 9px;
  }
}
</style>
