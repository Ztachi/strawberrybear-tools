// 当前发行版未提供类型声明，限定本模块实际调用的公开接口。
declare module 'gifenc' {
  export function quantize(rgba: Uint8Array, colors: number): number[][]
  export function applyPalette(rgba: Uint8Array, palette: number[][]): Uint8Array
  export function GIFEncoder(): {
    writeFrame(
      index: Uint8Array,
      width: number,
      height: number,
      options: {
        palette: number[][]
        delay: number
        transparent: boolean
        transparentIndex: number
        dispose: number
      }
    ): void
    finish(): void
    bytesView(): Uint8Array<ArrayBuffer>
  }
}
