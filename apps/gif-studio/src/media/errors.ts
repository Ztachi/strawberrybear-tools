const messages = {
  invalid: '请输入有效的转换尺寸、帧率、时长和画质。',
  decode: '无法读取视频，请确认文件完整，或改用 H.264 编码的 MP4 视频。',
  encode: '无法完成编码，请降低尺寸或帧率后重试。',
  memory: '画面数据量过大，请缩短片段或降低尺寸、帧率。',
  vp9: '当前浏览器无法编码 VP9 视频，请换用支持 VP9 编码的浏览器。',
}

/** 页面可根据错误码翻译提示，原始异常仅供本地诊断。 */
export class VideoError extends Error {
  /** 区分读片、编码、参数、资源和平台能力问题。 */
  readonly code: keyof typeof messages

  /**
   * @param code 媒体错误码
   * @param cause 原始错误
   * @return 带中文提示的媒体异常
   */
  constructor(code: keyof typeof messages, cause?: unknown) {
    super(messages[code], { cause })
    this.name = 'VideoError'
    this.code = code
  }
}
