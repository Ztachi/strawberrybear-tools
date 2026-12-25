<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { type Output, sizeOf } from '@/composables/useConversion'

const open = defineModel<boolean>({ required: true })
const props = defineProps<{ outputs: Output[]; packing: boolean; busy: boolean; message?: string }>()
const emit = defineEmits<{ save: []; retry: [row: Output] }>()
const { t } = useI18n()

// 单张直接预览，批量点开后仍留在同一弹窗，避免手机叠加两层滚动区。
const selected = ref<Output>()
const preview = computed(() => props.outputs.length === 1 ? props.outputs[0] : selected.value)
const rows = computed(() => preview.value ? [preview.value] : props.outputs)
const canPack = computed(() =>
  !selected.value && props.outputs.some((row) => row.url && (props.outputs.length > 1 || row.cover))
)
</script>

<template>
  <v-dialog
    v-model="open"
    scrollable
    max-width="680"
    :aria-label="t('out.finished')"
    @after-leave="selected = undefined"
  >
    <v-card class="results">
      <header class="d-flex align-center">
        <v-btn
          v-if="selected"
          icon="mdi-arrow-left"
          variant="text"
          :aria-label="t('out.finished')"
          @click="selected = undefined"
        />
        <h2>{{ selected ? t('app.preview') : t('out.finished') }}</h2>
        <v-spacer />
        <v-btn icon="mdi-close" variant="text" :aria-label="t('app.close')" @click="open = false" />
      </header>
      <v-progress-linear v-if="busy" indeterminate color="primary" />
      <v-card-text :key="selected?.url" class="content">
        <v-alert v-if="message" type="warning" variant="tonal" density="compact" class="mb-3">
          {{ t(message) }}
        </v-alert>
        <div v-if="preview?.url" class="preview">
          <video
            v-if="preview.target.format === 'webm'"
            :src="preview.url"
            autoplay
            playsinline
            muted
            loop
            controls
          />
          <img v-else :src="preview.url" :alt="preview.name" />
        </div>
        <div v-for="row in rows" :key="row.path + row.name" class="result">
          <button
            v-if="!preview"
            class="sample"
            :disabled="!row.url"
            :aria-label="t('app.preview') + ' ' + row.name"
            @click="selected = row"
          >
            <video
              v-if="row.url && row.target.format === 'webm'"
              :src="row.url"
              muted
              playsinline
            />
            <img v-else :src="row.url || row.clip.poster" alt="" />
            <v-icon v-if="row.url" size="16" icon="mdi-magnify-plus-outline" />
          </button>
          <div class="detail">
            <v-tooltip :text="row.name" location="top">
              <template #activator="{ props: tip }">
                <b v-bind="tip" class="d-block text-truncate">{{ row.name }}</b>
              </template>
            </v-tooltip>
            <small v-if="row.error" class="text-error">{{ t(row.error) }}</small>
            <small v-else-if="row.url && row.blob">
              {{ row.target.name || t('preset.' + row.target.id) }} · {{ sizeOf(row.blob) }} ·
              {{ row.fps }} fps
              <span v-if="row.target.kb && row.blob.size > row.target.kb * 1024" class="text-error">
                {{ t('out.over') }}
              </span>
              <span v-else-if="row.reduced">{{ t('out.adjust') }}</span>
            </small>
          </div>
          <v-btn
            v-if="row.url && !preview"
            variant="tonal"
            color="primary"
            :href="row.url"
            :download="row.name"
            :aria-label="t('out.save') + ' ' + row.name"
            :title="t('out.save')"
            icon="mdi-download"
          />
          <v-btn
            v-else-if="row.error"
            variant="text"
            color="primary"
            :disabled="busy || packing"
            @click="emit('retry', row)"
          >
            {{ t('out.retry') }}
          </v-btn>
        </div>
      </v-card-text>
      <v-card-actions v-if="preview?.url || canPack" class="actions">
        <v-btn
          v-if="canPack"
          color="primary"
          :variant="preview ? 'tonal' : 'flat'"
          prepend-icon="mdi-folder-zip-outline"
          :disabled="busy"
          :loading="packing"
          @click="emit('save')"
        >
          {{ t('out.zip') }}
        </v-btn>
        <v-btn
          v-if="preview?.url"
          color="primary"
          variant="flat"
          prepend-icon="mdi-download"
          :href="preview.url"
          :download="preview.name"
        >
          {{ t('out.save') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.results {
  --gutter: clamp(14px, 4vw, 24px);
  max-height: 90dvh;
  overflow: hidden;
}
header {
  flex-shrink: 0;
  padding: 8px 8px 8px var(--gutter);
}
h2 {
  font-size: 1.125rem;
}
.content {
  min-height: 0;
  padding: 0 var(--gutter) 8px;
  overscroll-behavior: contain;
}
.result {
  display: flex;
  align-items: center;
  gap: clamp(8px, 2vw, 14px);
  padding: 12px 0;
}
.result + .result,
.actions {
  border-top: 1px solid var(--line);
}
.sample,
.preview {
  position: relative;
  border-radius: 12px;
  overflow: hidden;
  background: rgba(var(--v-theme-primary), 0.055);
}
.sample {
  flex: none;
  width: 56px;
  height: 56px;
}
.sample i {
  position: absolute;
  bottom: 0;
  right: 0;
  padding: 10px;
  background: rgba(var(--v-theme-on-surface), 0.7);
  color: rgb(var(--v-theme-surface));
  border-radius: 5px;
}
.preview {
  height: min(46dvh, 380px);
}
img,
video {
  display: block;
  height: 100%;
  width: 100%;
  object-fit: contain;
}
.detail {
  min-width: 0;
  flex: 1;
  font-size: 0.875rem;
  overflow-wrap: anywhere;
}
small {
  color: var(--muted);
}
small span {
  margin-inline-start: 6px;
}
.actions {
  flex-shrink: 0;
  flex-wrap: wrap;
  padding: 12px var(--gutter) max(14px, env(safe-area-inset-bottom));
}
.actions .v-btn {
  min-height: 44px;
}
@media (max-width: 600px) {
  .actions .v-btn {
    flex: 1 1 auto;
  }
  .preview {
    height: min(42dvh, 80vw);
  }
}
</style>
