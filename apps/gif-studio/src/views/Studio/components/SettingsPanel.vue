<script setup lang="ts">
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStorage } from '@vueuse/core'
import { normalize, presets } from '@/presets'
import type { Preset } from '@/model'
const output = defineModel<Preset>({ required: true })
const extra = defineModel<Preset[]>('extra', { required: true })
defineProps<{ pro: boolean }>()
const { t } = useI18n()
const saved = useStorage<Preset[]>('gif-studio-presets', [])
const saving = ref(false),
  open = ref(false),
  name = ref(''),
  help = ref(false)
const all = computed(() => [...presets, ...saved.value])
const formats = [
  { title: 'GIF', value: 'gif' },
  { title: 'WebP', value: 'webp' },
  { title: 'WebM', value: 'webm' },
]
const choices = computed(() =>
  all.value.map((p) => ({ title: p.name || t('preset.' + p.id), value: p.id }))
)
const selected = computed(() => all.value.find((p) => p.id === output.value.id))
const summary = computed(() => {
  const { format, width, height, fps } = normalize(output.value)
  return [
    formats.find((f) => f.value === format)?.title,
    height ? width + ' × ' + height : width + ' px · ' + t('preset.ratio'),
    fps + ' fps',
  ].join('  ·  ')
})
const changed = computed(
  () =>
    selected.value &&
    Object.keys(normalize(selected.value)).some(
      (key) => selected.value![key as keyof Preset] !== output.value[key as keyof Preset]
    )
)
/** @param id 模板标识 */
function choose(id: string) {
  const p = all.value.find((item) => item.id === id)
  if (!p) return
  output.value = { ...p }
  extra.value = extra.value.filter((e) => e.id !== id)
}
function store() {
  if (!name.value.trim()) return
  const p = { ...normalize(output.value), id: crypto.randomUUID(), name: name.value.trim() }
  saved.value.push(p)
  choose(p.id)
  name.value = ''
  saving.value = false
}
function remove() {
  saved.value = saved.value.filter((s) => s.id !== output.value.id)
  choose(presets[0].id)
}
</script>
<template>
  <div class="options">
    <div class="d-flex align-center justify-space-between">
      <h2>{{ t('preset.title') }}</h2>
      <v-btn
        variant="text"
        icon="mdi-help-circle-outline"
        size="small"
        :aria-label="t('app.guide')"
        @click="help = true"
      />
    </div>
    <v-select
      :label="t('preset.choose')"
      :model-value="output.id"
      :items="choices"
      @update:model-value="choose"
    >
      <template #selection>
        {{ output.name || choices.find((o) => o.value === output.id)?.title || t('preset.custom')


        }}{{ changed ? ' · ' + t('preset.changes') : '' }}
      </template>
    </v-select>
    <div class="info">
      <div>{{ summary }}</div>
      <span v-if="output.seconds > 0">{{ t('preset.max', { n: output.seconds }) }}</span>
      <span v-if="output.kb > 0">{{ t('preset.weight', { n: output.kb }) }}</span>
      <p v-if="['wechat', 'qq', 'red'].includes(output.id)">
        {{ t('preset.suggest') }}
      </p>
      <p v-if="output.id === 'whatsapp'">
        {{ t('preset.wa') }}
      </p>
    </div>
    <v-select
      v-if="pro"
      v-model="extra"
      multiple
      chips
      closable-chips
      return-object
      :items="all.filter((p) => p.id !== output.id)"
      :item-title="(p: Preset) => p.name || t('preset.' + p.id)"
      item-value="id"
      :label="t('preset.also')"
      clearable
    />
    <v-divider />
    <button class="more" :aria-expanded="open" @click="open = !open">
      <v-icon size="18"> mdi-tune-variant </v-icon>{{ t('preset.more') }}<v-spacer /><v-icon>
        {{
          open ? 'mdi-chevron-up' : 'mdi-chevron-down'
        }}
      </v-icon>
    </button>
    <div v-if="open" class="controls">
      <v-select v-model="output.format" :items="formats" :label="t('preset.format')" />
      <v-switch
        :model-value="output.height === 0"
        color="primary"
        density="compact"
        hide-details
        :label="t('preset.auto')"
        @update:model-value="output.height = $event ? 0 : output.width"
      />
      <div class="fields">
        <v-text-field
          v-model.number="output.width"
          :label="t(output.height !== 0 ? 'preset.width' : 'preset.edge')"
          type="number"
          min="16"
          max="1920"
          suffix="px"
        />
        <v-text-field
          v-if="output.height !== 0"
          v-model.number="output.height"
          :label="t('preset.height')"
          type="number"
          min="16"
          max="1920"
          suffix="px"
        />
        <v-text-field
          v-model.number="output.fps"
          :label="t('preset.fps')"
          type="number"
          min="1"
          max="60"
          suffix="fps"
        />
      </div>
      <v-slider v-model="output.quality" :label="t('preset.quality')" :step="1" :min="1" :max="100">
        <template #append>
          {{ output.quality }}
        </template>
      </v-slider>
      <div class="fields">
        <v-text-field
          v-model.number="output.seconds"
          :label="t('preset.seconds')"
          type="number"
          min="0"
          max="3600"
          step=".1"
        />
        <v-text-field
          v-model.number="output.kb"
          :label="t('preset.size')"
          type="number"
          min="0"
          max="102400"
        />
      </div>
      <small>{{ t('preset.unlimited') }}</small>
      <div class="d-flex align-center">
        <v-btn
          variant="text"
          color="primary"
          prepend-icon="mdi-bookmark-plus-outline"
          @click="saving = true"
        >
          {{ t('preset.save') }}
        </v-btn>
        <v-spacer />
        <v-btn
          v-if="selected?.name"
          variant="text"
          icon="mdi-trash-can-outline"
          size="small"
          :aria-label="t('preset.delete')"
          @click="remove"
        />
      </div>
    </div>
    <slot />
  </div>
  <v-dialog v-model="saving">
    <v-card :title="t('preset.save')">
      <v-card-text>
        <v-text-field
          v-model="name"
          autofocus
          :label="t('preset.name')"
          maxlength="40"
          @keydown.enter="store"
        />
      </v-card-text>
      <v-card-actions>
        <v-spacer /><v-btn @click="saving = false">
          {{ t('app.cancel') }} </v-btn
        ><v-btn variant="flat" color="primary" :disabled="!name.trim()" @click="store">
          {{ t('app.ok') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
  <v-dialog v-model="help">
    <v-card :title="t('app.guide')">
      <v-card-text>
        <p v-for="key in ['help', 'tips', 'limit', 'wa']" :key="key" class="mb-2">
          {{ t('preset.' + key) }}
        </p>
      </v-card-text>
      <v-card-actions>
        <v-spacer /><v-btn color="primary" @click="help = false">
          {{ t('app.close') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
<style scoped>
.options,
.controls {
  display: grid;
  gap: 17px;
  grid-template-columns: minmax(0, 1fr);
}
.controls {
  gap: 14px;
}
.fields {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.fields > * {
  flex: 1 1 105px;
  min-width: 0;
}
.info,
small {
  color: var(--muted);
  font-size: 13px;
  line-height: 1.7;
}
.info {
  margin-top: -6px;
}
.info span {
  margin-right: 13px;
}
.more {
  display: flex;
  gap: 9px;
  align-items: center;
  font-weight: 550;
  font-size: 14px;
  min-height: 32px;
}
</style>
