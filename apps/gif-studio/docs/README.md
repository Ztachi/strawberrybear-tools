# 表情包工坊 · 视频转 GIF

[使用与本地开发](../README.md) · [更新日志](../CHANGELOG.md) · [仓库开发规范](../../../docs/README.md#规范)

## 应用边界

- 英文名称为 Sticker Studio，工程目录和 Pages 项目标识为 `gif-studio`，包名为 `@strawberrybear/gif-studio`。
- Vue 3、TypeScript 和 Vuetify 4 负责界面。vue-i18n 从 `src/i18n/` 静态加载中英文，编辑器词表在 `src/editor/messages.ts`，默认和回退语言为简体中文。新增语言时同步注册消息、切换入口和 Vuetify 语言包。
- `src/model.ts` 定义项目、片段和模板。`src/presets.ts` 统一计算输出尺寸和时长。切换模式和切换模板都应保留已编辑的源片段。
- `src/media/` 优先使用浏览器原生视频解码，失败时按需加载 Mediabunny，部分 HEVC 素材需要额外的本地解码模块。具体支持范围取决于素材编码和设备能力。
- `src/editor/` 负责时间映射和画面合成。`src/composables/useConversion.ts` 按模板、片段生成转换任务。编码 Worker 按输出格式加载 gifenc、wasm-webp 或 Mediabunny。
- `src/composables/useProject.ts` 用 Dexie 在 IndexedDB 保存专业模式草稿。完整项目用 fflate 归档原片和编辑参数，重复片段共享一份原片。成品压缩包只含导出文件、封面等成品。

## 验收

在仓库根目录运行 `pnpm type-check`、`pnpm lint` 和 `pnpm --filter @strawberrybear/gif-studio test`。PR 的 `build` 检查在本应用变动时运行单测。另用生产构建在桌面和移动浏览器验收以下场景。

- 在简单模式导入两段视频，批量截取后单独调整一段。在专业编辑弹窗添加字幕，检查关闭弹窗后选段仍然保留。打开输出参数弹窗修改设置，转换后在成品弹窗核对画面。
- 选择模板、修改参数并添加多个导出目标，刷新后核对上次选择。重置输出后自定义模板仍应可选。在新浏览器导入配置 JSON，核对输出选项、多个目标和自定义模板，检查配置不含原片。
- 同一批次选择多个模板，核对文件数量、顺序、尺寸、时长和超限标识。取消或单项失败后仍可保存已完成文件。
- 保存完整项目，在另一浏览器导入并检查原片、图层和片段关联。模拟存储不足，检查失败提示和上次成功保存的草稿。
- 检查网络请求，确保转换、保存或恢复时没有上传原片、帧、字幕或项目文件。检查中英文切换和手机窄屏操作。

## 发布与回退

1. PR 内提交应用版本和同版本的中文更新日志。[发布工作流](../../../.github/workflows/release-gif-studio.yml) 在 `main` 收到本应用非文档变更或手动触发时并行部署 Pages、发布 GitHub Release。工作流不向受保护分支推送提交。
2. 本地使用 Wrangler CLI，运行 `npx wrangler login` 登录，再通过 `npx wrangler pages project list` 核对项目。流水线使用仓库密钥 `CLOUDFLARE_ACCOUNT_ID` 和 `CLOUDFLARE_API_TOKEN`，需要 Pages 写权限。生产分支为 `production`，仅在查询确认项目不存在时创建。核对部署返回的实际地址、`gif-studio@v<版本>` 和 `gif-studio-dist.zip`。
3. 首次上架需在 Pages 绑定拟用子域 `gif.ztachi.com` 并核对 DNS。确认 HTTPS 和真实文件转换成功后，在官网后台新建或更新 `gif-studio` 在线工具，配置“进入工具”链接并发布。验证官网工具列表、详情页、工具子域和返回官网的完整路径。
4. 发生故障时，可先取消官网工具发布。独立子域仍可访问，需在 Pages 回退到可用的上一生产部署。首发无旧版时发布修复版本。回退前核对本机草稿格式兼容性。
