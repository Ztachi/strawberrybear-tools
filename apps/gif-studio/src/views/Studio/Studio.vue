<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStorage } from '@vueuse/core'
import { applyStyle, createEdit, getDuration } from '@/editor'
import { inspect } from '@/media'
import { dimensions, normalize, outputDuration, presets } from '@/presets'
import type { Project } from '@/model'
import { useConversion } from '@/composables/useConversion'
import { readProject, saveProject, useProject } from '@/composables/useProject'
import VideoList from './components/VideoList.vue'
import SettingsPanel from './components/SettingsPanel.vue'
import ResultsPanel from './components/ResultsPanel.vue'
const Editor = defineAsyncComponent(() => import('@/editor/Editor.vue'))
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
const pro = ref(false)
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
const size = computed(() => dimensions(output.value, clip.value || { width: 1, height: 1 }))
const button = computed(() =>
  count.value > 1
    ? t('out.many', { n: count.value })
    : t('out.one', { format: { gif: 'GIF', webp: 'WebP', webm: 'WebM' }[output.value.format] })
)
const busy = computed(() => !!active.value || reading.value || packing.value)
const results = ref<HTMLElement>()
const styleDialog = ref(false),
  styleIds = ref<string[]>([])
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
        if (!focus.value) focus.value = id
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
  if (outputs.value.length) results.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}
function styleTargets() {
  styleIds.value = clips.value.filter((c) => c.id !== focus.value).map((c) => c.id)
  styleDialog.value = true
}
function restyle() {
  if (!clip.value) return
  for (const c of clips.value)
    if (styleIds.value.includes(c.id)) c.edit = applyStyle(clip.value.edit, c.edit)
  styleDialog.value = false
  notify(t('pack.done'))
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
    focus.value = clips.value[0]?.id || ''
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
    if (!active.value && outputs.value.length) reset()
  },
  { deep: true }
)
</script>
<template>
  <v-app>
    <header class="topbar">
      <div class="shell bar">
        <div class="brand">
          <v-icon>mdi-movie-open-play-outline</v-icon>
          <h1>{{ t('app.title') }}</h1>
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
      <section v-if="pro" class="packbar" :inert="busy">
        <v-text-field
          v-model="project.name"
          :label="t('pack.name')"
          maxlength="60"
          density="compact"
        />
        <small v-if="status && !pending" :class="{ 'text-error': status === 'pack.saveError' }">{{
          t(status)
        }}</small>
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
      </section>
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
      <div class="workspace">
        <div class="panel left" :inert="busy">
          <VideoList
            v-model="project"
            v-model:active="focus"
            v-model:selected="selected"
            :pro="pro"
            :reading="reading"
            @files="add"
            @pick="picker?.click()"
            @warn="notify(t($event))"
          />
          <div v-if="pro && clip" class="editor">
            <Editor
              :key="clip.id"
              :clip="clip"
              :clips="clips"
              v-bind="size"
              :limit="outputDuration(getDuration(clip, clips), output)"
            />
            <v-btn
              v-if="clips.length > 1"
              color="primary"
              variant="tonal"
              prepend-icon="mdi-format-paint"
              class="mt-3"
              @click="styleTargets"
            >
              {{ t('pack.apply') }}
            </v-btn>
          </div>
        </div>
        <aside class="panel right">
          <div :inert="busy">
            <SettingsPanel v-model="project.output" v-model:extra="project.targets" :pro="pro" />
          </div>
          <div v-if="active" class="action" aria-live="polite">
            <div class="d-flex justify-space-between mb-2">
              <span>{{ t('out.doing', { a: current, b: total }) }}</span
              >{{ progress }}%
            </div>
            <v-progress-linear color="primary" :model-value="progress" rounded height="6" />
            <v-btn block variant="tonal" class="mt-3" @click="cancel">
              {{ t('out.cancel') }}
            </v-btn>
          </div>
          <v-btn
            v-else
            block
            size="large"
            class="action"
            color="primary"
            :disabled="busy || !count"
            prepend-icon="mdi-swap-horizontal"
            @click="convert"
          >
            {{ button }}
          </v-btn>
          <p class="privacy">
            <v-icon size="16"> mdi-shield-lock-outline </v-icon>{{ t('app.private') }}
          </p>
        </aside>
      </div>
      <div ref="results">
        <p v-if="message" class="mt-3" role="status">
          {{ t(message) }}
        </p>
        <ResultsPanel
          v-if="outputs.length && !active"
          :outputs="outputs"
          :packing="packing"
          :busy="busy"
          @save="saveAll(project.name)"
          @retry="run([$event], clips, cover)"
        />
      </div>
    </main>
    <v-dialog v-model="styleDialog">
      <v-card :title="t('pack.select')">
        <v-card-text>
          <p class="mb-3">
            {{ t('pack.style') }}
          </p>
          <v-checkbox-btn
            v-for="item in clips.filter((c) => c.id !== focus)"
            :key="item.id"
            v-model="styleIds"
            color="primary"
            :label="item.name"
            :value="item.id"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer /><v-btn @click="styleDialog = false">
            {{ t('app.cancel') }} </v-btn
          ><v-btn color="primary" variant="flat" :disabled="!styleIds.length" @click="restyle">
            {{ t('pack.apply') }}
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
h1, h2, p { margin: 0; }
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
  width: min(1110px, 92%);
  margin-inline: auto;
}
.topbar {
  background: white;
  border-bottom: 1px solid var(--line);
}
.bar,
.brand,
.modes,
.packbar,
.draft {
  display: flex;
  align-items: center;
}
.bar {
  min-height: 76px;
  justify-content: space-between;
  gap: 18px;
}
.brand {
  gap: 12px;
}
.brand i {
  color: white;
  background: var(--accent);
  width: 39px;
  height: 39px;
  border-radius: 12px;
  font-size: 25px;
}
h1 {
  font-size: 21px;
  letter-spacing: -0.5px;
}
h2 {
  font-size: 17px;
  font-weight: 650;
}
.modes {
  padding: 4px;
  border-radius: 13px;
  background: #edf3f1;
  gap: 4px;
}
.modes button {
  padding: 8px 21px;
  border-radius: 9px;
  font-size: 14px;
  color: var(--muted);
  font-weight: 550;
}
.modes button[aria-pressed='true'] {
  background: white;
  color: var(--accent);
  box-shadow: 0 1px 4px #15282017;
}
.language {
  color: var(--muted);
}
main.shell {
  margin-top: clamp(24px, 6vh, 70px);
  margin-bottom: 64px;
}
.workspace {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: 20px;
  align-items: start;
}
.panel {
  background: white;
  border: 1px solid var(--line);
  box-shadow: 0 4px 12px #20383204;
  border-radius: 20px;
  padding: 24px;
  min-width: 0;
}
.left {
  padding: 20px;
}
.right {
  min-height: 382px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  position: sticky;
  top: 16px;
}
.action {
  flex: none;
  margin-top: 22px;
}
.privacy {
  margin-top: 14px;
  display: flex;
  gap: 5px;
  justify-content: center;
  align-items: center;
  font-size: 12px;
  color: var(--muted);
}
.packbar,
.draft {
  margin-bottom: 20px;
  gap: 12px;
  flex-wrap: wrap;
}
.draft {
  border-radius: 12px;
  padding: 12px;
  background: #e3f1ec;
  font-size: 14px;
}
.packbar .v-input {
  max-width: 260px;
}
.packbar small {
  color: var(--muted);
}
.editor {
  margin-top: 18px;
  padding-top: 18px;
  border-top: 1px solid var(--line);
}
@media (max-width: 900px) {
  .workspace {
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }
  .right {
    min-height: auto;
    position: static;
  }
  .shell {
    max-width: 710px;
  }
  .bar {
    min-height: 66px;
  }
  main.shell {
    margin-top: 22px;
  }
  .panel {
    padding: 18px;
  }
  .left {
    padding: 14px;
  }
}
@media (max-width: 600px) {
  .bar {
    flex-wrap: wrap;
    gap: 13px;
    padding: 14px 0;
  }
  .modes {
    order: 3;
    width: 100%;
  }
  .modes button {
    flex: 1;
    padding: 8px;
  }
  .brand {
    gap: 8px;
  }
  .brand i {
    width: 34px;
    height: 34px;
    font-size: 21px;
  }
  h1 {
    font-size: 19px;
  }
  main.shell {
    margin-top: 16px;
  }
  .packbar .v-input {
    max-width: calc(100% - 110px);
  }
  .packbar small {
    order: 3;
    width: 100%;
  }
}
</style>
