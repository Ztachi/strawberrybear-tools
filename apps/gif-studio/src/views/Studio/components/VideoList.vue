<script setup lang="ts">
import { ref, computed } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { createEdit, getDuration, linkedIds } from '@/editor'
import type { Project, Clip } from '@/model'
import { normalize, outputDuration, trim } from '@/presets'
import TrimDialog from './TrimDialog.vue'
defineProps<{ pro: boolean; reading: boolean }>()
const project = defineModel<Project>({ required: true })
const selected = defineModel<string[]>('selected', { required: true })
const emit = defineEmits<{
  edit: [id: string]
  pick: []
  warn: [key: string]
  files: [files: FileList]
}>()
const { t } = useI18n()
const clips = computed(() => project.value.clips)
const drag = ref(false)
const touch = useMediaQuery('(pointer: coarse)')
const trimming = ref<Clip>()
const renaming = ref<Clip>(),
  name = ref('')
const batch = ref(false),
  clearing = ref(false)
const target = computed(() => normalize(project.value.output))
const limit = computed(() => outputDuration(Infinity, target.value))
const original = JSON.stringify(createEdit())
const hasEdits = (c: Clip) => JSON.stringify(c.edit) !== original
/** @param e 本机拖拽事件 */
function drop(e: DragEvent) {
  drag.value = false
  if (e.dataTransfer?.files.length) emit('files', e.dataTransfer.files)
}
/** @param c 片段 @return 合成时间或原素材截取区间 */
function range(c: Clip) {
  const length = outputDuration(getDuration(c, clips.value), target.value)
  if (hasEdits(c)) return t('pack.edited') + ' · ' + Number(length.toFixed(2)) + ' s'
  return t('cut.range', { a: Number(c.start.toFixed(2)), b: Number((c.start + length).toFixed(2)) })
}
/** @param c 当前片段，留空时编辑整个批次 */
function cut(c?: Clip) {
  batch.value = !c
  trimming.value = c || clips.value.reduce((a, b) => (a.duration >= b.duration ? a : b))
}
/** @param start 起点 @param end 终点 @param reset 恢复每个视频本身的完整长度 */
function apply(start: number, end: number, reset: boolean) {
  for (const c of clips.value)
    if (batch.value || c.id === trimming.value?.id)
      Object.assign(c, reset ? { start: 0, end: c.duration } : trim(c, start, end))
  trimming.value = undefined
}
/** @param index 要删除的片段下标 */
function remove(index: number) {
  const id = clips.value[index].id
  if (clips.value.some((c) => linkedIds(c.edit).includes(id))) return emit('warn', 'app.referenced')
  clips.value.splice(index, 1)
  selected.value = selected.value.filter((i) => i !== id)
  if (project.value.cover === id) project.value.cover = ''
}
/** @param clip 复制的视频片段 @param index 在原片后插入的位置 */
function duplicate(clip: Clip, index: number) {
  const copy = {
    ...clip,
    id: crypto.randomUUID(),
    edit: JSON.parse(JSON.stringify(clip.edit)),
    name: clip.name + ' (2)',
  }
  clips.value.splice(index + 1, 0, copy)
  selected.value.push(copy.id)
}
/** @param index 原位置 @param offset 移动方向 */
function move(index: number, offset: number) {
  const [item] = clips.value.splice(index, 1)
  clips.value.splice(index + offset, 0, item)
}
/** @param clip 要改名的片段 */
function rename(clip: Clip) {
  name.value = clip.name
  renaming.value = clip
}
function commitName() {
  if (renaming.value && name.value.trim()) renaming.value.name = name.value.trim()
  renaming.value = undefined
}
function clear() {
  project.value.clips = []
  project.value.cover = ''
  selected.value = []
  clearing.value = false
}
</script>
<template>
  <section
    class="library"
    :class="{ drag }"
    @drop.prevent="drop"
    @dragover.prevent="drag = true"
    @dragleave.self="drag = false"
  >
    <div v-if="!clips.length" class="drop" @click="emit('pick')">
      <div class="art" aria-hidden="true">
        <i class="rear"><v-icon>mdi-play</v-icon></i>
        <i class="middle"><v-icon>mdi-image-outline</v-icon></i>
        <i class="front"><v-icon>mdi-emoticon-happy-outline</v-icon></i>
      </div>
      <h2>{{ t(reading ? 'app.read' : touch ? 'app.mobile' : 'app.drop') }}</h2>
      <p>{{ t('app.hint') }}</p>
      <v-btn
        color="primary"
        size="large"
        :loading="reading"
        prepend-icon="mdi-plus"
        @click.stop="emit('pick')"
      >
        {{ t('app.pick') }}
      </v-btn>
    </div>
    <template v-else>
      <div class="list-top">
        <h2>
          {{ t('app.list') }} <span>{{ clips.length }}</span>
        </h2>
        <v-spacer />
        <v-btn
          v-if="clips.length > 1"
          variant="text"
          density="comfortable"
          size="small"
          @click="cut()"
        >
          {{ t('cut.batch') }}
        </v-btn>
        <v-btn
          variant="tonal"
          density="comfortable"
          color="primary"
          size="small"
          prepend-icon="mdi-plus"
          :loading="reading"
          @click="emit('pick')"
        >
          {{ t('app.add') }}
        </v-btn>
      </div>
      <div class="rows">
        <div v-for="(clip, i) in clips" :key="clip.id" class="row">
          <v-checkbox-btn
            v-if="pro"
            v-model="selected"
            :value="clip.id"
            color="primary"
            density="compact"
            :aria-label="clip.name"
          />
          <button class="entry" :title="clip.name" @click="pro ? emit('edit', clip.id) : cut(clip)">
            <img :src="clip.poster" alt="" />
            <span
              ><b>{{ clip.name }}</b>
              <small
                ><v-icon
                  v-if="pro && project.cover === clip.id"
                  :title="t('pack.coverTag')"
                  color="primary"
                  >mdi-star</v-icon
                >{{ range(clip) }}</small
              ></span
            >
          </button>
          <v-btn
            variant="text"
            size="small"
            color="primary"
            :prepend-icon="pro ? 'mdi-pencil-outline' : 'mdi-content-cut'"
            @click="pro ? emit('edit', clip.id) : cut(clip)"
          >
            {{ t(pro ? 'app.edit' : 'cut.label') }}
          </v-btn>
          <v-menu v-if="pro">
            <template #activator="{ props: menu }">
              <v-btn
                v-bind="menu"
                variant="text"
                size="small"
                icon="mdi-dots-horizontal"
                :aria-label="t('app.more')"
              />
            </template>
            <v-list density="compact">
              <v-list-item
                prepend-icon="mdi-content-cut"
                :title="t('cut.label')"
                @click="cut(clip)"
              />
              <v-list-item
                prepend-icon="mdi-content-copy"
                :title="t('pack.duplicate')"
                @click="duplicate(clip, i)"
              />
              <v-list-item
                prepend-icon="mdi-pencil-outline"
                :title="t('pack.rename')"
                @click="rename(clip)"
              />
              <v-list-item
                prepend-icon="mdi-star-outline"
                :title="t('pack.cover')"
                @click="project.cover = clip.id"
              />
              <v-list-item
                prepend-icon="mdi-arrow-up"
                :disabled="i === 0"
                :title="t('pack.up')"
                @click="move(i, -1)"
              />
              <v-list-item
                prepend-icon="mdi-arrow-down"
                :disabled="i === clips.length - 1"
                :title="t('pack.down')"
                @click="move(i, 1)"
              />
              <v-list-item
                prepend-icon="mdi-trash-can-outline"
                :title="t('app.remove')"
                @click="remove(i)"
              />
            </v-list>
          </v-menu>
          <v-btn
            v-else
            variant="text"
            size="small"
            icon="mdi-close"
            :aria-label="t('app.remove')"
            @click="remove(i)"
          />
        </div>
      </div>
      <div v-if="clips.length > 1" class="d-flex mt-2 align-center">
        <v-checkbox-btn
          v-if="pro"
          color="primary"
          density="compact"
          :model-value="selected.length === clips.length"
          :indeterminate="!!selected.length && selected.length !== clips.length"
          :label="t('app.all')"
          @update:model-value="selected = $event ? clips.map((c) => c.id) : []"
        />
        <v-spacer />
        <v-btn size="small" variant="text" @click="clearing = true">
          {{ t('app.clear') }}
        </v-btn>
      </div>
    </template>
  </section>
  <TrimDialog
    v-if="trimming"
    :clip="trimming"
    :batch="batch"
    :limit="Number.isFinite(limit) ? limit : 0"
    @close="trimming = undefined"
    @apply="apply"
  />
  <v-dialog :model-value="!!renaming" @update:model-value="renaming = undefined">
    <v-card :title="t('pack.rename')">
      <v-card-text>
        <v-text-field v-model="name" maxlength="60" autofocus :label="t('pack.file')" />
      </v-card-text>
      <v-card-actions>
        <v-spacer /><v-btn @click="renaming = undefined">
          {{ t('app.cancel') }} </v-btn
        ><v-btn color="primary" :disabled="!name.trim()" @click="commitName">
          {{ t('app.ok') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
  <v-dialog v-model="clearing">
    <v-card :text="t('app.clearAsk')">
      <v-card-actions>
        <v-spacer /><v-btn @click="clearing = false">
          {{ t('app.cancel') }} </v-btn
        ><v-btn color="error" @click="clear">
          {{ t('app.clear') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
<style scoped>
.library {
  min-width: 0;
}
.drop {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  background: linear-gradient(155deg, #f8fcfb, #f2faf7);
  border: 1.5px dashed #98bfb4;
  border-radius: 14px;
  min-height: clamp(260px, 42dvh, 375px);
  text-align: center;
  transition:
    background 0.18s,
    border-color 0.18s;
}
.drop:hover,
.drag .drop {
  background: #ebf7f3;
  border-color: var(--accent);
}
.drag > * {
  pointer-events: none;
}
.drag {
  outline: 2px solid var(--accent);
  border-radius: 14px;
}
.drop p {
  font-size: 14px;
  color: var(--muted);
  margin: 8px 0 21px;
}
.drop h2 {
  font-size: 21px;
}
.drop .v-btn {
  padding: 0 27px;
}
.art {
  width: 148px;
  height: 100px;
  position: relative;
  margin-bottom: 13px;
}
.art i {
  position: absolute;
  display: grid;
  place-items: center;
  border-radius: 14px;
  width: 67px;
  height: 76px;
  font-style: normal;
  font-size: 25px;
  box-shadow: 0 6px 16px #18463812;
  border: 3px solid #ffffffec;
}
.art .rear {
  top: 12px;
  left: -4px;
  transform: rotate(-17deg);
  background: #ffdf94;
  color: #974e13;
}
.art .middle {
  top: 7px;
  right: -5px;
  transform: rotate(16deg);
  background: #b9bcfa;
  color: #494f92;
}
.art .front {
  left: 38px;
  top: 0;
  width: 76px;
  height: 84px;
  background: linear-gradient(150deg, #45b395, #086556);
  color: white;
  transform: rotate(-4deg);
}
.front .v-icon {
  color: white;
  font-size: 51px;
}
.rows {
  max-height: clamp(100px, calc(100dvh - 455px), 440px);
  overscroll-behavior: contain;
  overflow: auto;
}
.row,
.list-top,
.entry {
  display: flex;
  align-items: center;
  gap: 8px;
}
.row {
  padding: 10px 4px;
  border-top: 1px solid #eef1ef;
}
.row :deep(.v-checkbox-btn) {
  flex: 0 0 auto;
}
.row:hover {
  background: #f6fbf9;
}
.row :deep(.v-selection-control) {
  flex: 0 0 auto;
}
.row .v-btn {
  min-height: 34px;
}
.list-top .v-btn {
  min-height: 32px;
}
.entry {
  min-width: 0;
  flex: 1;
  text-align: left;
  gap: 14px;
}
.entry span {
  min-width: 0;
}
.entry img {
  width: 76px;
  height: 54px;
  object-fit: cover;
  border-radius: 8px;
  background: #e7eeec;
}
.entry b,
.entry small {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.entry b {
  font-size: 15px;
  font-weight: 600;
}
.entry small {
  font-size: 13px;
  color: var(--muted);
  margin-top: 4px;
}
.list-top {
  margin-bottom: 18px;
}
.list-top span {
  color: var(--accent);
  font-weight: 500;
  font-size: 15px;
}
@media (max-width: 600px) {
  .drop {
    min-height: clamp(208px, 34dvh, 285px);
  }
  .row,
  .list-top {
    gap: 1px;
  }
  .row {
    padding: 8px 0;
  }
  .entry {
    gap: 7px;
  }
  .entry img {
    width: 44px;
    height: 44px;
  }
  .entry b,
  .entry small {
    font-size: 12px;
  }
  .list-top .v-btn,
  .row .v-btn {
    padding-inline: 6px;
  }
  .list-top h2 {
    font-size: 15px;
  }
  .art {
    transform: scale(0.86);
    margin-bottom: 1px;
  }
  .drop h2 {
    font-size: 19px;
  }
}

@media (max-width: 600px) {
  .list-top {
    margin-bottom: 9px;
  }
  .drop p {
    font-size: 13px;
    margin: 5px 0 15px;
  }
  .rows {
    max-height: clamp(100px, calc(100dvh - 488px), 370px);
  }
  .art {
    height: 87px;
    margin-bottom: 10px;
  }
}
@media (max-height: 680px) {
  .art {
    height: 66px;
    transform: scale(0.7);
    margin-bottom: 15px;
  }
  .drop {
    min-height: 210px;
  }
  .drop p {
    margin-bottom: 12px;
  }
}
@media (max-height: 500px) and (orientation: landscape) {
  .art {
    display: none;
  }
  .drop {
    min-height: 122px;
  }
  .drop p {
    margin: 2px 0 6px;
  }
  .drop h2 {
    font-size: 16px;
  }
}
</style>
