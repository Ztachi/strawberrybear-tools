<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Preset } from '@/model'
import { normalize, presets } from '@/presets'
import { defaults, readPreferences, serialize, type Preferences } from '@/composables/preferences'
import { saveFile } from '@/composables/files'

const model = defineModel<Preferences>({ required: true })
const emit = defineEmits<{ notice: [message: string] }>()
const { t } = useI18n()
const fileInput = ref<HTMLInputElement>()
const dialog = ref(false)
const draft = ref<Preferences>(defaults())
const output = computed(() => draft.value.output)
const saving = ref(false)
const deleting = ref(false)
const name = ref('')
const notice = ref('')
const formats = { gif: 'GIF', webp: 'WebP', webm: 'WebM' }
const quick = computed(() => [...model.value.templates, ...presets])
const all = computed(() => [...draft.value.templates, ...presets])
const title = (p: Preset) => p.name || t('preset.' + p.id)
const current = computed(() => model.value.output)
const selected = computed(() => quick.value.find((p) => p.id === current.value.id))
const custom = computed(() => draft.value.templates.some((p) => p.id === output.value.id))
const duplicate = computed(() =>
  all.value.some((p) => title(p).toLowerCase() === name.value.trim().toLowerCase())
)
const changed = computed(
  () =>
    !selected.value ||
    JSON.stringify(normalize(selected.value)) !== JSON.stringify(normalize(current.value))
)
const summary = computed(() => {
  const { format, width, height, fps, seconds, kb } = current.value
  const parts = [formats[format], height ? width + ' × ' + height : width + ' px', fps + ' fps']
  if (seconds) parts.push(t('preset.max', { n: seconds }))
  if (kb) parts.push(kb + ' KB')
  if (model.value.pro && model.value.targets.length)
    parts.push(t('preset.multi', { n: model.value.targets.length }))
  return parts.join(' · ')
})
const valid = computed(() => {
  const p = output.value
  const checked = normalize(p)
  return (['width', 'height', 'fps', 'seconds', 'quality', 'kb'] as const).every(
    (key) => String(p[key]) !== '' && Number(p[key]) === checked[key]
  )
})

/** @param id 快速切换主模板时保留其他不同的导出目标 */
function choose(id: string) {
  const settings = dialog.value ? draft.value : model.value
  const preset = [...settings.templates, ...presets].find((p) => p.id === id)
  if (!preset) return
  const next = {
    ...settings,
    output: { ...preset },
    targets: settings.targets.filter((p) => p.id !== id),
  }
  if (dialog.value) draft.value = next
  else model.value = next
}

/** 弹窗只操作副本，取消或按返回键时保留原设置。 */
function open() {
  draft.value = {
    ...model.value,
    output: { ...current.value },
    targets: model.value.targets.map(normalize),
    templates: model.value.templates.map(normalize),
  }
  notice.value = ''
  dialog.value = true
}
function apply() {
  if (!valid.value) return
  model.value = draft.value
  dialog.value = false
}
function reset() {
  draft.value = { ...draft.value, output: defaults().output, targets: [] }
  notice.value = 'preset.resetNote'
}
function store() {
  if (!name.value.trim() || duplicate.value || !valid.value) return
  const p = { ...normalize(output.value), id: crypto.randomUUID(), name: name.value.trim() }
  draft.value.templates.unshift(p)
  choose(p.id)
  saving.value = false
  name.value = ''
  apply()
  emit('notice', t('preset.saved'))
}
function remove() {
  const id = output.value.id
  draft.value.templates = draft.value.templates.filter((item) => item.id !== id)
  choose(presets[0].id)
  deleting.value = false
}
function exportSettings() {
  const data = serialize(draft.value)
  saveFile(new Blob([data], { type: 'application/json' }), 'sticker-studio.json')
}
/** 只读本机的配置 JSON。导入内容在点击应用前不写入本机。 */
async function importSettings() {
  const input = fileInput.value
  const file = input?.files?.[0]
  if (!input || !file) return
  input.value = ''
  try {
    if (file.size > 2 * 1024 * 1024) throw Error('配置文件过大')
    draft.value = readPreferences(await file.text(), draft.value.templates)
    notice.value = 'preset.configReady'
  } catch {
    notice.value = 'preset.invalid'
  }
}
</script>
<template>
  <div class="settings">
    <v-menu max-height="360" location="bottom start" :offset="6">
      <template #activator="{ props }">
        <button class="quick" v-bind="props" :aria-label="t('preset.choose')" :title="summary">
          <span class="mark"><v-icon size="23">mdi-sticker-emoji</v-icon></span>
          <span class="summary">
            <b
              >{{ changed ? t('preset.custom') : title(current)

              }}<v-icon size="17">mdi-chevron-down</v-icon></b
            >
            <small>{{ summary }}</small>
          </span>
        </button>
      </template>
      <v-list density="compact" rounded="lg" min-width="234">
        <v-list-item
          v-for="p in quick"
          :key="p.id"
          :title="title(p)"
          :active="!changed && current.id === p.id"
          color="primary"
          @click="choose(p.id)"
        >
          <template #append>
            <small class="tag">{{ formats[p.format] }}</small>
          </template>
        </v-list-item>
      </v-list>
    </v-menu>
    <v-btn variant="outlined" class="settings-btn" prepend-icon="mdi-tune-variant" @click="open">
      {{
        t('preset.title')
      }}
    </v-btn>
  </div>

  <v-dialog v-model="dialog" max-width="550" scrollable class="settings-dialog">
    <v-card>
      <div class="heading">
        <h2>{{ t('preset.title') }}</h2>
        <v-spacer />
        <v-btn
          color="primary"
          size="small"
          variant="text"
          prepend-icon="mdi-restore"
          @click="reset"
        >
          {{ t('preset.reset') }}
        </v-btn>
        <v-btn
          icon="mdi-close"
          size="small"
          variant="text"
          :aria-label="t('app.close')"
          @click="dialog = false"
        />
      </div>
      <v-divider />
      <v-card-text>
        <div class="controls">
          <div class="fields">
            <v-select
              :label="t('preset.choose')"
              :model-value="output.id"
              :items="all"
              :item-title="title"
              item-value="id"
              @update:model-value="choose"
            >
              <template #selection>
                {{ title(output) }}
              </template>
            </v-select>
            <v-btn
              v-if="custom"
              icon="mdi-trash-can-outline"
              variant="text"
              :aria-label="t('preset.delete')"
              @click="deleting = true"
            />
          </div>
          <small v-if="['wechat', 'qq', 'red'].includes(output.id)">{{
            t('preset.suggest')
          }}</small>
          <small v-if="output.id === 'whatsapp'">{{ t('preset.wa') }}</small>
          <v-select
            v-if="draft.pro"
            v-model="draft.targets"
            multiple
            chips
            closable-chips
            return-object
            :items="all.filter((p) => p.id !== output.id)"
            :item-title="title"
            item-value="id"
            :label="t('preset.also')"
            clearable
          />
          <v-btn-toggle
            v-model="output.format"
            color="primary"
            variant="outlined"
            mandatory
            divided
            :aria-label="t('preset.format')"
            class="formats"
          >
            <v-btn v-for="(label, id) in formats" :key="id" :value="id">
              {{ label }}
            </v-btn>
          </v-btn-toggle>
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
          <v-switch
            :model-value="output.height === 0"
            color="primary"
            density="compact"
            hide-details
            :label="t('preset.auto')"
            @update:model-value="output.height = $event ? 0 : output.width || 480"
          />
          <v-slider
            v-model="output.quality"
            :label="t('preset.quality')"
            :step="1"
            :min="1"
            :max="100"
          >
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
          <small :class="{ 'text-error': !valid }">{{
            t(valid ? 'preset.unlimited' : 'preset.valid')
          }}</small>
          <div class="transfer">
            <input
              ref="fileInput"
              hidden
              type="file"
              accept="application/json,.json"
              @change="importSettings"
            />
            <v-btn
              variant="text"
              size="small"
              prepend-icon="mdi-import"
              @click="fileInput?.click()"
            >
              {{ t('preset.import') }}
            </v-btn>
            <v-btn
              variant="text"
              size="small"
              prepend-icon="mdi-export"
              :disabled="!valid"
              @click="exportSettings"
            >
              {{ t('preset.export') }}
            </v-btn>
          </div>
          <p
            v-if="notice"
            role="status"
            :class="notice === 'preset.invalid' ? 'text-error' : 'text-primary'"
          >
            {{ t(notice) }}
          </p>
        </div>
      </v-card-text>
      <v-divider />
      <v-card-actions class="footer">
        <v-btn
          variant="text"
          color="primary"
          prepend-icon="mdi-bookmark-plus-outline"
          :disabled="!valid"
          @click="saving = true"
        >
          {{ t('preset.save') }}
        </v-btn>
        <v-spacer />
        <v-btn color="primary" variant="flat" :disabled="!valid" @click="apply">
          {{
            t('preset.use')
          }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
  <v-dialog v-model="saving" max-width="380">
    <v-card :title="t('preset.save')">
      <v-card-text>
        <v-text-field
          v-model="name"
          autofocus
          maxlength="40"
          :label="t('preset.name')"
          :error-messages="duplicate ? t('preset.exists') : ''"
          @keydown.enter="store"
        />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="saving = false">
          {{ t('app.cancel') }}
        </v-btn>
        <v-btn variant="flat" color="primary" :disabled="!name.trim() || duplicate" @click="store">
          {{ t('app.ok') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
  <v-dialog v-model="deleting" max-width="380">
    <v-card :text="t('preset.removeAsk', { name: output.name })">
      <v-card-actions>
        <v-spacer />
        <v-btn @click="deleting = false">
          {{ t('app.cancel') }}
        </v-btn>
        <v-btn color="error" @click="remove">
          {{ t('preset.delete') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
<style scoped>
.settings,
.quick,
.heading,
.fields,
.transfer {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.settings,
.quick {
  flex: 1;
}
.quick {
  text-align: start;
}
.mark {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  flex: none;
  background: #eaf6f1;
  border-radius: 12px;
  color: var(--accent);
}
.summary {
  min-width: 0;
}
.summary b,
.summary small {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.summary b {
  font-size: 15px;
  font-weight: 650;
}
.summary small,
.controls small,
.tag {
  color: var(--muted);
  font-size: 13px;
}
.summary small {
  margin-top: 2px;
}
.summary .v-icon {
  margin-left: 4px;
  color: var(--muted);
}
.settings-btn {
  height: 44px;
  border-color: var(--line);
}
.settings-btn:hover {
  border-color: var(--accent);
}
.heading {
  padding: 14px 16px 14px 24px;
  gap: 4px;
  flex: none;
}
.controls {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 15px;
}
.controls small {
  margin-top: -8px;
}
.fields .v-input {
  flex: 1;
  min-width: 0;
}
.formats {
  width: 100%;
}
.formats .v-btn {
  flex: 1;
}
.footer {
  padding: 12px 20px;
}
.transfer {
  gap: 2px;
  margin-inline: -10px;
}
.controls p {
  font-size: 13px;
}
@media (max-width: 600px) {
  .quick,
  .settings,
  .fields {
    gap: 8px;
  }
  .settings-btn {
    padding-inline: 10px;
    font-size: 13px;
    height: 40px;
  }
  .mark {
    width: 38px;
    height: 38px;
  }
  .summary small {
    font-size: 12px;
    white-space: normal;
    line-height: 1.4;
  }
  .heading {
    padding: 10px 10px 10px 16px;
  }
  .settings-dialog .v-card-text {
    padding: 17px 16px 10px;
  }
  .footer {
    padding: 10px 12px;
  }
  .controls {
    gap: 12px;
  }
  .fields :deep(.v-field) {
    --v-field-padding-start: 9px;
    --v-field-padding-end: 8px;
  }
  .fields :deep(.v-field__suffix) {
    font-size: 12px;
  }
}
</style>
