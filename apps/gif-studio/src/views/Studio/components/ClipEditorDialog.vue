<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import Editor from '@/editor/Editor.vue'
import { getDuration, applyStyle } from '@/editor'
import type { Clip, Preset } from '@/model'
import { dimensions, outputDuration } from '@/presets'

const props = defineProps<{ clip: Clip; clips: Clip[]; output: Preset }>()
const emit = defineEmits<{ close: []; notice: [message: string] }>()
const { t } = useI18n()
const narrow = useMediaQuery('(max-width: 780px), (max-height: 520px)')
const size = computed(() => dimensions(props.output, props.clip))
const limit = computed(() => outputDuration(getDuration(props.clip, props.clips), props.output))
const otherClips = computed(() => props.clips.filter((c) => c.id !== props.clip.id))
const selecting = ref(false)
const ids = ref<string[]>([])
// 实时修改进入本机自动草稿。主动取消时还原本次编辑之前的内容。
const original = JSON.stringify(props.clip.edit)
function cancel() {
  const { clip } = props
  clip.edit = JSON.parse(original)
  emit('close')
}
function select() {
  ids.value = otherClips.value.map((c) => c.id)
  selecting.value = true
}
function apply() {
  for (const item of otherClips.value)
    if (ids.value.includes(item.id)) item.edit = applyStyle(props.clip.edit, item.edit)
  emit('notice', t('pack.done'))
  emit('close')
}
</script>
<template>
  <v-dialog
    :model-value="true"
    :fullscreen="narrow"
    :max-width="narrow ? 'none' : 1080"
    :aria-label="t('app.editTitle')"
    @update:model-value="emit('close')"
  >
    <v-card class="edit-shell" :rounded="narrow ? 0 : 'xl'">
      <header>
        <h2>{{ t('app.editTitle') }}</h2>
        <span class="text-truncate" :title="clip.name">{{ clip.name }}</span>
        <v-spacer />
        <v-btn
          variant="text"
          icon="mdi-close"
          size="small"
          :aria-label="t('app.close')"
          @click="emit('close')"
        />
      </header>
      <section class="edit-body">
        <Editor :clip="clip" :clips="clips" v-bind="size" :limit="limit" />
      </section>
      <footer>
        <v-btn
          v-if="otherClips.length"
          color="primary"
          variant="tonal"
          size="small"
          prepend-icon="mdi-format-paint"
          @click="select"
        >
          {{ t('pack.apply') }}
        </v-btn>
        <v-spacer />
        <v-btn variant="text" @click="cancel">
          {{ t('app.cancel') }}
        </v-btn>
        <v-btn variant="flat" color="primary" @click="emit('close')">
          {{ t('app.done') }}
        </v-btn>
      </footer>
    </v-card>
  </v-dialog>
  <v-dialog v-model="selecting" scrollable>
    <v-card :title="t('pack.select')">
      <v-card-text>
        <p class="mb-3">
          {{ t('pack.style') }}
        </p>
        <v-checkbox-btn
          v-for="item in otherClips"
          :key="item.id"
          v-model="ids"
          color="primary"
          :label="item.name"
          :value="item.id"
        />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="selecting = false">
          {{ t('app.cancel') }}
        </v-btn>
        <v-btn color="primary" variant="flat" :disabled="!ids.length" @click="apply">
          {{
            t('pack.apply')
          }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
<style scoped>
.edit-shell {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
header,
footer {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 22px;
}
header h2 {
  flex: none;
}
header span {
  font-size: 13px;
  color: var(--muted);
}
.edit-body {
  min-height: 0;
  overflow: hidden;
  padding: 0 22px;
}
footer {
  border-top: 1px solid var(--line);
  margin-top: 10px;
}
@media (max-width: 780px), (max-height: 520px) {
  .edit-shell {
    height: 100dvh;
    max-height: 100dvh;
  }
  header,
  footer {
    padding: 8px 12px;
    gap: 3px;
  }
  header {
    padding-top: max(8px, env(safe-area-inset-top));
    gap: 10px;
  }
  .edit-body {
    padding: 0 12px;
    flex: 1;
    display: flex;
    flex-direction: column;
  }
  .edit-body :deep(.gif-editor) {
    flex: 1;
    min-height: 0;
  }
  footer {
    padding-bottom: max(8px, env(safe-area-inset-bottom));
  }
  footer .v-btn {
    padding-inline: 10px;
    min-width: 48px;
  }
}
</style>
