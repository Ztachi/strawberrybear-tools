import { ref, shallowRef, watch, type Ref } from 'vue'
import { useDebounceFn, useEventListener } from '@vueuse/core'
import { linkedIds, validEdit } from '@/editor'
import { inspect } from '@/media'
import type { Clip, Project } from '@/model'
import { filename, normalize, trim } from '@/presets'
import { archive, saveFile } from './files'

/** 项目中的重复片段只保存一份原视频。 */
type Snapshot = Omit<Project, 'clips'> & {
  version: 1
  assets: File[]
  clips: (Omit<Clip, 'file'> & { asset: number })[]
}

/** @param project 当前项目 @return 可直接写入 IndexedDB 的快照 */
function capture(project: Project): Snapshot {
  const assets: File[] = []
  const clips = project.clips.map(({ file, ...clip }) => {
    let asset = assets.indexOf(file)
    if (asset < 0) asset = assets.push(file) - 1
    return { ...clip, asset }
  })
  return { ...JSON.parse(JSON.stringify({ ...project, clips })), version: 1, assets }
}

/** @param data 已解包的项目 @return 恢复原片引用的完整工程 */
function restore(data: Snapshot): Project {
  if (data.version !== 1 || !data.clips.length) throw Error('项目版本不匹配')
  const ids = new Set(data.clips.map((c) => c.id))
  if (ids.size !== data.clips.length) throw Error('片段编号重复')
  const clips = data.clips.map(({ asset, ...clip }) => {
    if (
      !data.assets[asset] ||
      !clip.duration ||
      !clip.width ||
      !clip.height ||
      typeof clip.name !== 'string' ||
      !validEdit(clip.edit) ||
      linkedIds(clip.edit).some((id) => !ids.has(id))
    )
      throw Error('项目缺少必要素材')
    return { ...clip, ...trim(clip, clip.start, clip.end), file: data.assets[asset] }
  })
  return {
    name: String(data.name),
    cover: data.cover,
    output: normalize(data.output),
    targets: data.targets.map(normalize),
    clips,
  }
}

/** @param project 完整工程 @return 本机保存结果 */
export async function saveProject(project: Project) {
  const { assets, ...metadata } = capture(project)
  const files: Record<string, Blob> = {}
  const sources = assets.map((file, i) => {
    files['videos/' + i] = file
    return { name: file.name, type: file.type, lastModified: file.lastModified }
  })
  const clips = metadata.clips.map((clip) => ({ ...clip, poster: '' }))
  files['project.json'] = new Blob([JSON.stringify({ ...metadata, clips, sources })])
  saveFile(await archive(files), filename(project.name) + '.gifstudio.zip')
}

/** @param file 用户选取的本工具项目包 @return 检验完成后才替换当前项目 */
export async function readProject(file: File) {
  const { unzipSync, strFromU8 } = await import('fflate')
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (entry) => entry.compression === 0 && /^(project\.json|videos\/\d+)$/.test(entry.name),
  })
  const data = JSON.parse(strFromU8(files['project.json'])) as Snapshot & {
    sources: { name: string; type: string; lastModified: number }[]
  }
  if (data.version !== 1) throw Error('项目版本不匹配')
  data.assets = []
  for (const [i, source] of data.sources.entries()) {
    const bytes = files['videos/' + i]
    if (!bytes) throw Error('项目视频缺失')
    const video = new File([bytes as Uint8Array<ArrayBuffer>], source.name, source)
    const meta = await inspect(video)
    data.assets.push(video)
    for (const clip of data.clips) if (clip.asset === i) Object.assign(clip, meta)
  }
  return restore(data)
}

/** @return 仅使用当前浏览器的草稿库 */
async function draftTable() {
  const { Dexie } = await import('dexie')
  const db = new Dexie('gif-studio')
  db.version(1).stores({ drafts: '' })
  return db.table<Snapshot, string>('drafts')
}
let table: ReturnType<typeof draftTable> | undefined

/** @param project 当前项目 @param pro 专业模式 @return 自动保存与草稿恢复操作 */
export function useProject(project: Ref<Project>, pro: Ref<boolean>) {
  const pending = shallowRef<Snapshot>()
  const status = ref('')
  const ready = ref(false)
  const save = async () => {
    if (!ready.value || pending.value || !table) return
    try {
      const db = await table
      if (project.value.clips.length) await db.put(capture(project.value), 'current')
      else await db.delete('current')
      status.value = 'pack.saved'
    } catch {
      status.value = 'pack.saveError'
    }
  }
  const later = useDebounceFn(save, 550)
  const changed = () => {
    if (!ready.value || pending.value) return
    status.value = 'pack.saving'
    void later()
  }
  watch(
    pro,
    async (enabled) => {
      if (!enabled || ready.value) return
      try {
        table ??= draftTable()
        pending.value = await (await table).get('current')
        ready.value = true
        if (!pending.value) changed()
      } catch {
        status.value = 'pack.saveError'
      }
    },
    { immediate: true }
  )
  watch(
    project,
    () => {
      if (pro.value) changed()
    },
    { deep: true }
  )
  useEventListener(document, 'visibilitychange', () => {
    if (document.hidden && status.value === 'pack.saving') void save()
  })
  function resume() {
    if (!pending.value) return
    project.value = restore(pending.value)
    pending.value = undefined
    changed()
  }
  function discard() {
    pending.value = undefined
    changed()
  }
  return { pending, status, resume, discard }
}
