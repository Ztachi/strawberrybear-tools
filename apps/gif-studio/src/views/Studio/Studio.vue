<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStorage } from '@vueuse/core'
import { createEdit } from '@/editor'
import { inspect } from '@/media'
import { normalize, presets } from '@/presets'
import type { Project } from '@/model'
import { useConversion } from '@/composables/useConversion'
import { readProject, saveProject, useProject } from '@/composables/useProject'
import { usePreferences } from '@/composables/preferences'
import VideoList from './components/VideoList.vue'
import SettingsPanel from './components/SettingsPanel.vue'
import ResultsPanel from './components/ResultsPanel.vue'
const ClipEditorDialog = defineAsyncComponent(() => import('./components/ClipEditorDialog.vue'))
const { t, locale } = useI18n()
const language = useStorage('gif-studio-locale', 'zh-CN')
watch(
  language,
  (lang) => {
    locale.value = lang
  },
  { immediate: true }
)
const project = ref<Project>({
  clips: [],
  name: t('pack.title'),
  output: { ...presets[0] },
  targets: [],
  cover: '',
})
const { settings, pro } = usePreferences(project)
const help = ref(false)
const renaming = ref(false)
const packName = ref('')
const picker = ref<HTMLInputElement>(),
  importer = ref<HTMLInputElement>()
const reading = ref(false),
  selected = ref<string[]>([]),
  focus = ref('')
const snack = ref(''),
  showSnack = ref(false)
const { pending, status, resume, discard } = useProject(project, pro)
const {
  outputs,
  start,
  run,
  active,
  reset,
  current,
  total,
  progress,
  message,
  cancel,
  packing,
  saveAll,
} = useConversion()
const clips = computed(() => project.value.clips)
const clip = computed(() => clips.value.find((c) => c.id === focus.value))
const chosen = computed(() =>
  pro.value ? clips.value.filter((c) => selected.value.includes(c.id)) : clips.value
)
const output = computed(() => normalize(project.value.output))
const targets = computed(() =>
  pro.value ? [output.value, ...project.value.targets] : [output.value]
)
const count = computed(() => chosen.value.length * targets.value.length)
const cover = computed(() =>
  pro.value
    ? (chosen.value.find((c) => c.id === project.value.cover) || chosen.value[0])?.id || ''
    : ''
)
const button = computed(() =>
  count.value > 1
    ? t('out.many', { n: count.value })
    : t('out.one', { format: { gif: 'GIF', webp: 'WebP', webm: 'WebM' }[output.value.format] })
)
const busy = computed(() => !!active.value || reading.value || packing.value)
const results = ref(false)
const confirm = ref<'discard' | 'load' | 'import'>()
const archiveFile = ref<File>()

/** @param text 需要展示的提示 */
function notify(text: string) {
  snack.value = text
  showSnack.value = true
}
/** @param files 用户选择的视频，读取失败不影响其他片段 */
async function add(files: FileList) {
  if (busy.value) return
  reading.value = true
  const list = Array.from(files)
  if (picker.value) picker.value.value = ''
  try {
    for (const file of list) {
      try {
        const info = await inspect(file)
        const id = crypto.randomUUID()
        clips.value.push({
          id,
          name: file.name.replace(/\.[^.]+$/, '') || file.name,
          file,
          ...info,
          start: 0,
          end: info.duration,
          edit: createEdit(),
        })
        selected.value.push(id)
      } catch {
        notify(t('app.bad', { name: file.name }))
      }
    }
  } finally {
    reading.value = false
  }
}
async function convert() {
  if (busy.value || !count.value) return
  await start(chosen.value, clips.value, targets.value, cover.value)
  results.value = outputs.value.length > 0
  if (!results.value && message.value) notify(t(message.value))
}
function rename() {
  packName.value = project.value.name
  renaming.value = true
}
function commitName() {
  if (!packName.value.trim()) return
  project.value.name = packName.value.trim()
  renaming.value = false
}
async function backup() {
  reading.value = true
  try {
    await saveProject(project.value)
    notify(t('pack.backup'))
  } catch {
    notify(t('out.packError'))
  } finally {
    reading.value = false
  }
}
/** 确认替换后才恢复项目，并清除上一批次的临时成品。 */
async function open() {
  const request = confirm.value
  confirm.value = undefined
  if (request === 'discard') {
    discard()
    return
  }
  reading.value = true
  try {
    if (request === 'load') resume()
    else if (archiveFile.value) {
      project.value = await readProject(archiveFile.value)
      discard()
    }
    focus.value = ''
    selected.value = clips.value.map((c) => c.id)
    reset()
  } catch {
    notify(t('pack.error'))
  } finally {
    archiveFile.value = undefined
    reading.value = false
  }
}
/** @param action 使用本机草稿或打开项目文件 */
function requestOpen(action: 'load' | 'import') {
  if (action === 'import') {
    archiveFile.value = importer.value?.files?.[0]
    if (!archiveFile.value) return
    importer.value!.value = ''
  }
  confirm.value = action
  if (!clips.value.length && !(action === 'import' && pending.value)) void open()
}
// 任何素材、样式、模板变更都让旧结果失效，避免被当作当前成品保存。
watch(
  [
    clips,
    () => project.value.output,
    () => project.value.targets,
    selected,
    () => project.value.cover,
  ],
  () => {
    if (!active.value && outputs.value.length) {
      results.value = false
      reset()
    }
  },
  { deep: true }
)
</script>
<template>
  <v-app>
    <header class="topbar">
      <div class="shell bar">
        <div class="brand">
          <v-icon>mdi-sticker-emoji</v-icon>
          <div>
            <h1>{{ t('app.title') }}</h1>
            <small>{{ t('app.subtitle') }}</small>
          </div>
        </div>
        <div class="modes">
          <button
            v-for="mode in [false, true]"
            :key="String(mode)"
            :aria-pressed="mode === pro"
            :disabled="busy"
            @click="pro = mode"
          >
            {{ t(mode ? 'app.pro' : 'app.simple') }}
          </button>
        </div>
        <div class="header-tools">
          <v-btn
            variant="text"
            icon="mdi-help-circle-outline"
            size="small"
            :aria-label="t('app.guide')"
            @click="help = true"
          />
          <v-btn
            class="language"
            variant="text"
            size="small"
            prepend-icon="mdi-translate"
            @click="language = language === 'zh-CN' ? 'en-US' : 'zh-CN'"
          >
            {{ t('app.language') }}
          </v-btn>
        </div>
      </div>
    </header>
    <main class="shell">
      <input
        ref="picker"
        hidden
        type="file"
        multiple
        accept="video/*,.mov,.mkv,.m4v,.avi"
        @change="add(picker!.files!)"
      />
      <input
        ref="importer"
        hidden
        type="file"
        accept=".zip,application/zip"
        @change="requestOpen('import')"
      />
      <section class="workspace">
        <div v-if="pro" class="packbar" :inert="busy">
          <button class="pack-name" :title="t('app.editPack')" @click="rename">
            <b class="text-truncate">{{ project.name }}</b
            ><v-icon size="15"> mdi-pencil-outline </v-icon>
          </button>
          <small
            v-if="status && !pending && clips.length"
            :class="{ 'text-error': status === 'pack.saveError' }"
          >
            {{ t(status) }}
          </small>
          <v-spacer />
          <v-menu>
            <template #activator="{ props }">
              <v-btn v-bind="props" color="primary" variant="tonal" append-icon="mdi-chevron-down">
                {{ t('pack.project') }}
              </v-btn>
            </template>
            <v-list density="compact">
              <v-list-item
                prepend-icon="mdi-folder-open-outline"
                :title="t('pack.import')"
                @click="importer?.click()"
              />
              <v-list-item
                :disabled="!clips.length"
                prepend-icon="mdi-content-save-outline"
                :title="t('pack.export')"
                @click="backup"
              />
            </v-list>
          </v-menu>
        </div>
        <div v-if="pro && pending" class="draft mb-4" :inert="busy">
          <span>{{ t(clips.length ? 'pack.pending' : 'pack.restore') }}</span
          ><v-spacer />
          <v-btn variant="text" size="small" @click="confirm = 'discard'">
            {{ t('pack.discard') }}
          </v-btn>
          <v-btn variant="tonal" color="primary" size="small" @click="requestOpen('load')">
            {{ t('pack.resume') }}
          </v-btn>
        </div>
        <div :inert="busy">
          <VideoList
            v-model="project"
            v-model:selected="selected"
            :pro="pro"
            :reading="reading"
            @edit="focus = $event"
            @files="add"
            @pick="picker?.click()"
            @warn="notify(t($event))"
          />
        </div>
        <div class="bar-bottom">
          <SettingsPanel v-model="settings" :inert="busy" @notice="notify" />
          <div v-if="active" class="running" aria-live="polite">
            <div>
              <span>{{ t('out.doing', { a: current, b: total }) }} · {{ progress }}%</span>
              <v-progress-linear color="primary" :model-value="progress" rounded height="6" />
            </div>
            <v-btn
              color="primary"
              icon="mdi-stop"
              variant="tonal"
              :aria-label="t('out.cancel')"
              @click="cancel"
            />
          </div>
          <div v-else class="output-actions">
            <v-btn
              v-if="outputs.length"
              color="primary"
              variant="tonal"
              :disabled="busy"
              @click="results = true"
            >
              {{ t('out.show', { n: outputs.length }) }}
            </v-btn>
            <v-btn
              size="large"
              class="action"
              color="primary"
              :disabled="busy || !count"
              prepend-icon="mdi-swap-horizontal"
              @click="convert"
            >
              {{ button }}
            </v-btn>
          </div>
        </div>
      </section>
      <p class="privacy">
        <v-icon size="16"> mdi-shield-lock-outline </v-icon>{{ t('app.private') }}
      </p>
    </main>
    <ResultsPanel
      v-model="results"
      :outputs="outputs"
      :packing="packing"
      :busy="busy"
      :message="message"
      @save="saveAll(project.name)"
      @retry="run([$event], clips, cover)"
    />
    <ClipEditorDialog
      v-if="pro && clip"
      :key="clip.id"
      :clip="clip"
      :clips="clips"
      :output="output"
      @close="focus = ''"
      @notice="notify"
    />
    <v-dialog v-model="help" scrollable>
      <v-card :title="t('app.guide')">
        <v-card-text>
          <p v-for="key in ['help', 'tips', 'limit', 'wa']" :key="key" class="mb-3">
            {{ t('preset.' + key) }}
          </p>
        </v-card-text>
        <v-card-actions>
          <v-spacer /><v-btn color="primary" @click="help = false">
            {{
              t('app.close')
            }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
    <v-dialog v-model="renaming" max-width="420">
      <v-card :title="t('app.editPack')">
        <v-card-text>
          <v-text-field
            v-model="packName"
            autofocus
            maxlength="60"
            :label="t('pack.name')"
            @keydown.enter="commitName"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="renaming = false">
            {{ t('app.cancel') }}
          </v-btn>
          <v-btn variant="flat" color="primary" :disabled="!packName.trim()" @click="commitName">
            {{
              t('app.ok')
            }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
    <v-dialog :model-value="!!confirm" @update:model-value="confirm = undefined">
      <v-card :text="t(confirm === 'discard' ? 'pack.discardAsk' : 'pack.replace')">
        <v-card-actions>
          <v-spacer /><v-btn @click="confirm = undefined">
            {{ t('app.cancel') }} </v-btn
          ><v-btn color="primary" @click="open">
            {{ t('app.confirm') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
    <v-snackbar v-model="showSnack">
      {{ snack }}
    </v-snackbar>
  </v-app>
</template>
<style>
:root {
  --accent: #086556;
  --muted: #61746f;
  --line: #dfe8e5;
  color-scheme: light;
}
html {
  overflow-y: auto;
}
body,
.v-application {
  font-family:
    system-ui,
    -apple-system,
    'PingFang SC',
    'Microsoft YaHei',
    sans-serif;
  color: #192e2a;
}
.v-btn {
  text-transform: none;
  letter-spacing: 0;
  font-weight: 600;
}
h1,
h2,
p {
  margin: 0;
}
:where(button:not(.v-btn, .v-tab, .v-list-item, .v-chip)) {
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  padding: 0;
}
button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}
.shell {
  width: min(1050px, 93%);
  margin-inline: auto;
}
.topbar {
  background: #fff;
  border-bottom: 1px solid var(--line);
}
.bar,
.brand,
.header-tools,
.modes,
.packbar,
.draft,
.pack-name,
.output-actions,
.bar-bottom,
.running,
.privacy {
  display: flex;
  align-items: center;
}
.bar {
  min-height: 78px;
  gap: 16px;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
}
.brand {
  gap: 11px;
}
.brand i {
  background: var(--accent);
  color: white;
  width: 42px;
  height: 42px;
  border-radius: 13px;
  font-size: 28px;
}
.brand small {
  display: block;
  font-size: 12px;
  color: var(--muted);
  line-height: 1.35;
  margin-top: 2px;
}
h1 {
  font-size: 20px;
  line-height: 1.25;
  letter-spacing: -0.35px;
}
h2 {
  font-weight: 650;
  font-size: 17px;
}
.header-tools {
  justify-content: flex-end;
  color: var(--muted);
  gap: 4px;
}
.modes {
  padding: 4px;
  background: #edf3f1;
  border-radius: 13px;
  gap: 4px;
}
.modes button {
  padding: 8px 21px;
  font-size: 14px;
  color: var(--muted);
  font-weight: 550;
  border-radius: 9px;
}
.modes button[aria-pressed='true'] {
  background: white;
  color: var(--accent);
  box-shadow: 0 1px 5px #15282014;
}
main.shell {
  width: min(900px, 93%);
  margin-top: clamp(24px, 8dvh, 88px);
  margin-bottom: 12px;
}
.workspace {
  background: white;
  border-radius: 22px;
  border: 1px solid var(--line);
  box-shadow: 0 5px 20px #20463805;
  padding: 22px;
  min-width: 0;
}
.bar-bottom {
  margin-top: 20px;
  gap: 16px;
}
.bar-bottom > .settings {
  min-width: 0;
}
.output-actions,
.running {
  gap: 10px;
}
.output-actions .v-btn {
  height: 44px;
}
.action {
  padding-inline: 24px;
  min-width: 164px;
}
.running {
  font-size: 13px;
  color: var(--accent);
}
.running > div {
  min-width: 150px;
}
.running .v-progress-linear {
  margin-top: 5px;
}
.privacy {
  justify-content: center;
  margin-top: 16px;
  gap: 6px;
  font-size: 13px;
  color: var(--muted);
}
.packbar,
.draft {
  margin-bottom: 15px;
  gap: 12px;
  flex-wrap: wrap;
}
.packbar {
  border-bottom: 1px solid var(--line);
  padding-bottom: 13px;
}
.pack-name {
  gap: 8px;
  max-width: 55%;
  font-size: 16px;
}
.pack-name i {
  color: var(--muted);
}
.draft {
  padding: 8px 10px;
  background: #eff8f4;
  border-radius: 12px;
  font-size: 13px;
}
.packbar small {
  font-size: 12px;
  color: var(--muted);
}
.v-dialog .v-card-title {
  white-space: normal;
  line-height: 1.4;
}
@media (max-width: 790px) {
  .bar-bottom {
    flex-direction: column;
    align-items: stretch;
    gap: 15px;
    margin-top: 15px;
  }
  .bar-bottom .settings {
    flex: 0 0 auto;
  }
  .running > div {
    flex: 1;
  }
  .output-actions .v-btn {
    flex: 1;
    min-width: 0;
    padding-inline: 10px;
  }
  .bar {
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
    padding: 12px 0;
  }
  .modes {
    order: 3;
    width: 100%;
  }
  .modes button {
    flex: 1;
    padding: 7px;
  }
  .workspace {
    padding: 14px;
    border-radius: 18px;
  }
  main.shell {
    margin-top: 18px;
  }
  .privacy {
    font-size: 12px;
    margin-top: 12px;
  }
  .brand i {
    width: 37px;
    height: 37px;
    font-size: 25px;
    border-radius: 11px;
  }
  .brand {
    gap: 8px;
  }
  h1 {
    font-size: 18px;
  }
  .language {
    padding-inline: 5px;
  }
  .packbar {
    gap: 6px;
    padding-bottom: 9px;
    margin-bottom: 10px;
  }
  .packbar small {
    order: 3;
    width: 100%;
  }
  .pack-name {
    max-width: calc(100% - 110px);
  }
  .draft {
    gap: 4px;
  }
  .draft span {
    flex-basis: 100%;
  }
}
@media (max-width: 600px) {
  .v-dialog:not(.v-dialog--fullscreen) > .v-overlay__content {
    width: calc(100% - 24px);
    margin: 12px;
    max-height: calc(100dvh - 24px);
  }
}
@media (max-height: 680px) {
  main.shell {
    margin-top: 10px;
  }
  .bar {
    min-height: 55px;
    padding: 8px 0;
    gap: 7px;
  }
  .privacy {
    margin-top: 7px;
  }
  .workspace {
    padding: 12px;
  }
  .packbar small:not(.text-error) {
    display: none;
  }
}
@media (max-height: 500px) and (orientation: landscape) {
  .modes {
    order: 0;
    width: auto;
  }
  .modes button {
    padding-inline: 10px;
    white-space: nowrap;
  }
  .header-tools {
    order: 1;
  }
  .bar-bottom {
    flex-direction: row;
    margin-top: 10px;
    align-items: center;
  }
  .bar-bottom .settings {
    flex: 1;
  }
  .bar-bottom .output-actions .v-btn {
    font-size: 13px;
  }
  .privacy {
    margin-top: 4px;
  }
}
</style>
