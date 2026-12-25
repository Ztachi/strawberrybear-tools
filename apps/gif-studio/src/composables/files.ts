/** @param blob 本机生成的文件 @param name 建议文件名 */
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

/** @param files 压缩包内的相对路径和已编码文件 @return 本机生成的 ZIP */
export async function archive(files: Record<string, Blob>) {
  const { zipSync } = await import('fflate')
  const data: Record<string, Uint8Array> = {}
  for (const [name, blob] of Object.entries(files))
    data[name] = new Uint8Array(await blob.arrayBuffer())
  return new Blob([zipSync(data, { level: 0 }) as Uint8Array<ArrayBuffer>], {
    type: 'application/zip',
  })
}
