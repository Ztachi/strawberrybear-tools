# 视频转 GIF · 表情包工坊

选择一个或多个视频，直接转成 GIF，或选择平台模板后批量导出。视频解码、画面合成、编码和打包都在当前浏览器内完成，无需登录，素材不会上传。

## 使用

1. **简单模式**下，每个视频单独转换。可以统一截取，也可以为单个视频修改起止时间。模板限制时长时，从选段开头截取。
2. 在**输出设置**中调整尺寸、帧率、画质和目标大小，或选择微信、QQ、小红书、Discord、Slack、WhatsApp、Telegram 模板。微信、QQ 和小红书采用建议值，实际能否添加以对应平台为准。
3. 在**专业模式**中复制片段、编排字幕与贴纸，或拼接视频、制作分屏和画中画。选好封面和顺序后，可以按多个模板导出。
4. 转换完成后，单独保存文件或打包保存 ZIP。超过目标大小的结果会标出，失败的项目可单独重试。WebM 为无声视频，需要浏览器支持 VP9 编码。

长批次请保持页面在前台。专业模式会把草稿保存在当前浏览器，清理站点数据可能使其丢失。要换设备或备份，请保存完整项目。**完整项目（`.gifstudio.zip`）包含原片**，分享表情时请选择成品文件或成品 ZIP。

## 本地开发

在仓库根目录使用 Node.js 24 和 pnpm 10 运行以下命令。

```bash
pnpm install --frozen-lockfile
pnpm --filter @strawberrybear/gif-studio dev
```

生产构建输出到 `apps/gif-studio/dist/`。

```bash
pnpm --filter @strawberrybear/gif-studio build
pnpm --filter @strawberrybear/gif-studio preview
```

[开发、验收与发布](docs/README.md) · [更新日志](CHANGELOG.md)
