<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { type Output, sizeOf } from '@/composables/useConversion'
defineProps<{ outputs: Output[]; packing: boolean; busy: boolean }>()
const emit = defineEmits<{ save: []; retry: [row: Output] }>()
const { t } = useI18n()
const preview = ref<Output>()
</script>
<template>
  <section class="panel results">
    <div class="d-flex align-center mb-2">
      <h2>{{ t('out.finished') }}</h2>
      <v-spacer />
      <v-btn
        v-if="outputs.some((o) => o.url) && (outputs.length > 1 || outputs.some((o) => o.cover))"
        color="primary"
        prepend-icon="mdi-folder-zip-outline"
        :disabled="busy"
        :loading="packing"
        @click="emit('save')"
      >
        {{ t('out.zip') }}
      </v-btn>
    </div>
    <div v-for="(row, i) in outputs" :key="i" class="result">
      <button
        class="sample"
        :disabled="!row.url"
        :aria-label="t('app.preview')"
        @click="preview = row"
      >
        <video v-if="row.url && row.target.format === 'webm'" :src="row.url" muted playsinline />
        <img v-else :src="row.url || row.clip.poster" alt="" />
        <v-icon v-if="row.url" size="16"> mdi-magnify-plus-outline </v-icon>
      </button>
      <div class="detail">
        <b :title="row.name">{{ row.name }}</b>
        <small v-if="row.error" class="text-error">{{ t(row.error) }}</small>
        <small v-else-if="row.url && row.blob">
          {{ row.target.name || t('preset.' + row.target.id) }} · {{ sizeOf(row.blob) }} ·
          {{ row.fps }} fps
          <span v-if="row.target.kb && row.blob.size > row.target.kb * 1024" class="text-error">{{
            t('out.over')
          }}</span>
          <span v-else-if="row.reduced">{{ t('out.adjust') }}</span>
        </small>
      </div>
      <v-btn
        v-if="row.url"
        variant="tonal"
        color="primary"
        :href="row.url"
        :download="row.name"
        size="small"
        prepend-icon="mdi-download"
      >
        {{ t('out.save') }}
      </v-btn>
      <v-btn
        v-else-if="row.error"
        variant="text"
        color="primary"
        :disabled="busy"
        @click="emit('retry', row)"
      >
        {{ t('out.retry') }}
      </v-btn>
    </div>
  </section>
  <v-dialog :model-value="!!preview" @update:model-value="preview = undefined">
    <v-card v-if="preview">
      <v-card-text class="text-center">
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
      </v-card-text>
      <v-card-actions>
        <v-spacer /><v-btn @click="preview = undefined">
          {{ t('app.close') }} </v-btn
        ><v-btn color="primary" variant="flat" :href="preview.url" :download="preview.name">
          {{ t('out.save') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
<style scoped>
.results {
  margin-top: 18px;
}
.result {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 0;
  border-bottom: 1px solid var(--line);
}
.result:last-child {
  border: 0;
  padding-bottom: 0;
}
.sample {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 62px;
  height: 58px;
  border-radius: 9px;
  background: #f0f5f3;
  overflow: hidden;
}
.sample i {
  position: absolute;
  bottom: 0;
  right: 0;
  padding: 10px;
  background: #122722a6;
  color: white;
  border-radius: 5px;
}
.sample img,
.sample video {
  height: 100%;
  width: 100%;
  object-fit: contain;
}
.detail {
  min-width: 0;
  flex: 1;
  font-size: 14px;
}
b {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
small {
  color: var(--muted);
}
small span {
  margin-inline: 6px;
}
.v-card-text img,
.v-card-text video {
  max-width: 100%;
  max-height: 65vh;
}
@media (max-width: 600px) {
  .result {
    gap: 8px;
  }
  .result .v-btn {
    padding: 0 8px;
  }
}
</style>
