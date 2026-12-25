import { computed, watch, type Ref } from 'vue'
import { useStorage } from '@vueuse/core'
import type { Preset, Project } from '@/model'
import { normalize, presets } from '@/presets'

/** 只记录输出选项。原片、图层及编辑状态由项目单独保存。 */
export interface Preferences {
  output: Preset
  targets: Preset[]
  templates: Preset[]
  pro: boolean
}

export const defaults = (): Preferences => ({
  output: { ...presets[0] },
  targets: [],
  templates: [],
  pro: false,
})

/** @param input 选中的输出设置 @return 可单独分发的配置文件 */
export function serialize(input: Preferences) {
  return JSON.stringify(
    {
      kind: 'gif-studio-preferences',
      version: 1,
      pro: input.pro,
      output: normalize(input.output),
      targets: input.targets.map(normalize),
      templates: input.templates.map(normalize),
    },
    null,
    2
  )
}

/** @param item 外部数据 @return 校验通过后提取允许的输出字段 */
function parsePreset(item: Preset): Preset {
  if (
    !item ||
    typeof item.id !== 'string' ||
    !item.id ||
    item.id.length > 80 ||
    (item.name !== undefined &&
      (typeof item.name !== 'string' || !item.name.trim() || item.name.length > 60)) ||
    (!item.name && !presets.some((p) => p.id === item.id))
  )
    throw Error('模板信息不完整')
  const checked = normalize(item)
  for (const key of Object.keys(checked) as (keyof Preset)[]) {
    if (checked[key] !== item[key]) throw Error('参数超出允许范围')
  }
  return checked
}

/** @param raw 用户选择的 JSON @param existing 已保存在本机的模板 @return 合并后的配置；全部校验成功后才应用 */
export function readPreferences(raw: string, existing: Preset[]): Preferences {
  const data = JSON.parse(raw)
  if (
    data?.kind !== 'gif-studio-preferences' ||
    data.version !== 1 ||
    typeof data.pro !== 'boolean' ||
    !Array.isArray(data.templates) ||
    !Array.isArray(data.targets)
  )
    throw Error('无法识别配置')
  const output = parsePreset(data.output)
  const targets: Preset[] = data.targets.map(parsePreset)
  const incoming: Preset[] = data.templates.map(parsePreset)
  const templates = existing.map(normalize)
  if (
    new Set([output, ...targets].map((p) => p.id)).size !== targets.length + 1 ||
    new Set(incoming.map((p) => p.id)).size !== incoming.length
  )
    throw Error('存在重复的模板')
  for (const item of incoming) {
    if (!item.name || presets.some((p) => p.id === item.id)) throw Error('无效的自定义模板')
    const prior = templates.find((p) => p.id === item.id)
    if (prior) {
      if (JSON.stringify(prior) !== JSON.stringify(item)) throw Error('本机存在同编号的其他模板')
    } else templates.push(item)
  }
  return { output, targets, templates, pro: data.pro }
}

/** @param project 正在编辑的项目 @return 上次使用的模式、参数及用户保存的模板 */
export function usePreferences(project: Ref<Project>) {
  const storageOptions = { listenToStorageChanges: false }
  const templates = useStorage<Preset[]>('gif-studio-presets', [], undefined, storageOptions)
  const pro = useStorage('gif-studio-pro', false, undefined, storageOptions)
  const last = useStorage(
    'gif-studio-output',
    { output: defaults().output, targets: [] as Preset[] },
    undefined,
    storageOptions
  )
  project.value.output = normalize(last.value.output)
  project.value.targets = last.value.targets.map(normalize)
  watch(
    [() => project.value.output, () => project.value.targets],
    ([output, targets]) => {
      last.value = { output: normalize(output), targets: targets.map(normalize) }
    },
    { deep: true }
  )

  const settings = computed<Preferences>({
    get: () => ({
      pro: pro.value,
      output: project.value.output,
      targets: project.value.targets,
      templates: templates.value,
    }),
    set: (value) => {
      templates.value = value.templates.map(normalize)
      project.value.output = normalize(value.output)
      project.value.targets = value.targets.map(normalize)
      pro.value = value.pro
    },
  })
  return { settings, pro }
}
