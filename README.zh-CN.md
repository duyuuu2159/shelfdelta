> **维护地址已变更。** [查看新版源码和文档](https://github.com/duyuuu2159/duyu-offline/blob/main/apps/shelfdelta/README.zh-CN.md) · 本仓库保留原有版本与提交记录。

# ShelfDelta

[English](README.md) · [示例快照](examples/) · [MIT 许可](LICENSE)

**哪个目录增长最多？** 它未必是现在最大的目录。ShelfDelta 对比两份本地快照，用色块面积分别表示**当前占用、增长量或缩减量**。点进目录，就能看到具体是哪些文件发生了变化。不上传、不在后台扫描，也不自动清理。

![ShelfDelta 桌面版：虚构剪辑工程 Island Cut 的矩形树图和目录明细](docs/desktop-zh.png)

**指定启动语言。** 对照两次快照时，可约定大家用同一语言查看“增长”和“当前占用”。链接不会读取某个目录或携带本机文件名。 在浏览器地址栏给文件名加 `?lang=zh-CN`（例如 `shelfdelta.html?lang=zh-CN`）或 `?lang=en`。不带参数时沿用原来的选择方式，打开后仍可切换。

## 先用示例看看

保留与 [index.html](index.html) 同级的 `src/` 目录，用现代浏览器双击打开页面即可。无需安装、联网或启动服务器。界面默认跟随浏览器语言，右上角可切换中英文；手动选择会保存在本机浏览器中，刷新后仍生效。这里只保存语言偏好，不保存目录快照或工程数据。

启动时显示的是虚构的影片剪辑工程 **Island Cut**，不是你的磁盘。试试这三个视角：

1. **占用**：最大的目录是 `Footage`，目前有 12 GiB。
2. **增长**：排第一的变成了 `Render cache`。点进去，能看到 `Sequence 02` 新增了 5.75 GiB。
3. **缩减**：同一目录下，`Sequence 01` 少了 1 GiB。只看净增的 4.75 GiB，就会错过这部分变化。

点文件查看精确字节数，点路径栏返回上一级。搜索范围是当前目录及其子目录，空格分隔的关键词必须全部出现在文件相对路径中，不分大小写。回到「总览」试着搜索 `day sunset`。小色块可能合并为「其他」，数值为零的项目仍保留在明细中。顶部数字始终统计整个工程。

<details>
<summary>查看手机界面</summary>

<img src="docs/mobile-zh.png" width="320" alt="ShelfDelta 手机端中文界面">

</details>

## 比较自己的目录

1. 点「选择目录 → 作为当前目录打开」，选择一个可信、非空的目录。即使浏览器提示“上传”，ShelfDelta 也只在本机处理。
2. 点「导出 → 当前快照 · JSON」。把快照存到**被测目录以外**，免得下次扫描把快照本身算进去。
3. 等目录有变化，再次将它作为当前目录打开。点「导入 → 添加或更换基线」，选择旧快照。如果最初的页面还开着，直接点「选择目录 → 与当前快照比较」并重新选择目录即可。
4. 想保留前后两份数据，点「导出 → 完整工程 · JSON」。以后用「导入 → 打开快照或工程」恢复数据。页面不会自动保存，请在刷新或关闭前导出。

浏览器不能选目录时，可用下面的命令行工具扫描，再导入 JSON。已有两份快照时，先打开较旧的一份，再点「导入 → 对比更新的快照」。

## 命令行

在项目目录下使用 Node.js 20 或更高版本，不必安装依赖。安装包提供的命令名是 `shelfdelta`，以下示例直接从源码运行。

```sh
node tools/shelf.cjs compare examples/before.json examples/after.json
node tools/shelf.cjs compare examples/before.json examples/after.json --format project -o edit.local.json
node tools/shelf.cjs inspect edit.local.json --format svg --metric growth --lang zh -o growth.svg
node tools/shelf.cjs inspect edit.local.json --format csv -o files.csv
```

第一条命令比较示例的[基线快照](examples/before.json)和[当前快照](examples/after.json)。文件数由 212 变为 220，其中**新增 20 个、移除 12 个、大小变动 34 个**。

| 基线（字节） | 当前（字节） | 增长（字节） | 缩减（字节） | 净变化（字节） |
| ---: | ---: | ---: | ---: | ---: |
| 29,139,927,040 | 32,904,314,880 | 8,596,226,048 | 4,831,838,208 | +3,764,387,840 |

比较自己的目录时，把 `./my-folder` 换成实际路径。先执行第一条，**等目录发生变化后**再执行后两条：

```sh
node tools/shelf.cjs scan "./my-folder" -o before.local.json
node tools/shelf.cjs scan "./my-folder" -o after.local.json
node tools/shelf.cjs compare before.local.json after.local.json --mask --format project -o share.local.json
```

- `scan` 生成单份快照。请选择内容稳定的子目录，不接受磁盘根目录。遇到符号链接、特殊文件或遍历错误，命令会停止，不会跳过后继续统计。
- `compare` 接收两份独立快照，旧的在前。`inspect` 接收一份快照或工程。默认输出 JSON 摘要到标准输出。`-o` 指定已有目录中的**新文件**；输入不合法或目标已存在时，错误写入标准错误流，退出码为 2。
- 仅 `--format svg` 接受 `--metric size|growth|released` 和 `--lang en|zh`，默认分别为 `size` 和 `en`。增长和缩减（`released`）需要两份快照。命令行报告覆盖根目录；网页报告覆盖当前打开的目录，忽略搜索条件。

## 数据格式与隐私

扫描只使用目录名、文件相对路径和逻辑长度，**不读取所扫描文件的正文**。导入时会读取所选 JSON。ShelfDelta 不删除被扫描的文件。普通导出可能包含原始名称和路径。界面语言偏好只保存在浏览器本地存储；快照和工程数据只保留在页面内存中，导出后才会写入用户选择的位置。

| 导出项 | 内容与用途 |
| --- | --- |
| 当前快照 | 单份 UTF-8 JSON 清单，留作下次比较的基线。 |
| 完整工程 | `shelfdelta/project` 版本 1，含 `before`（快照或 `null`）与 `after`（快照）。 |
| 别名工程 | 替换标签和路径各段名称。目录结构、哪些名称相同、每个文件的精确大小仍然可见。 |
| 全部文件 · CSV | 含已移除路径。长度留空表示文件不存在，`0` 表示空文件。类似公式的路径会加前导单引号。 |
| 目录报告 · SVG | 1440 × 860 的静态矢量图。 |
| 命令行摘要 | `shelfdelta/summary`，含总计和根目录下的一级明细。要在网页中重新打开比较结果，请用 `--format project`，不要用默认摘要。 |

最小快照示例：

```json
{"format":"shelfdelta/snapshot","version":1,"label":"Edit","files":[{"path":"Audio/intro.wav","bytes":4096}]}
```

**比较时请对两份原始快照一起生成别名。** 使用「别名工程」或 `compare --mask --format project`。分别对两次扫描使用 `--mask`，同一名称可能得到不同别名，导致误判。别名不保证匿名，分享或提交到仓库前请检查导出内容。

## 统计口径与限制

- 比较时按相对路径精确匹配，**区分大小写**。重命名记为先移除再新增；大小相同不能证明内容相同。逐个文件统计正差值之和为增长，负差值绝对值之和为缩减。净变化 = 增长 − 缩减。
- 逻辑长度不等于实际占盘，也不代表可安全清理的空间。硬链接按路径分别计数，空目录不写入快照。浏览器扫描仅覆盖目录选择器提供的文件。
- 每份快照最多 10 万个文件、12.5 万个子目录，所有相对路径合计最多 800 万个 UTF-16 代码单元。路径必须唯一，用 `/` 分隔，每条最长 1,024 个代码单元、最多 64 段，每段最长 255 个。不能有空段、`.`、`..`、反斜杠、冒号或控制字符。文件长度和总字节数必须是非负安全整数。单个快照或工程 JSON 文件上限为 64 MiB。

## 构建与测试

```sh
npm test
npm run portable
npm pack --dry-run
```

生成的 `dist/shelfdelta.html` 已内嵌样式、脚本、示例和 MIT 许可，可以单独复制使用。构建器拒绝覆盖已有文件。需要另存一份时，可指定新文件名：`node tools/inline.cjs dist/another.html`。

GitHub Actions（`.github/workflows/test.yml`）在 Windows 和 Ubuntu 上使用 Node 20、22、24 运行核心与命令行测试、单文件构建、SVG 导出和打包预检。可选浏览器测试需要让 Node 能加载 `playwright-core`，将 `BROWSER_EXE` 指向 Chromium 或 Edge 可执行文件，再运行 `npm run browser`。`STUDIO_PATH` 默认为 `index.html`，可改为 `dist/shelfdelta.html` 测试单文件版。请为 `QA_OUT` 设置专用输出目录，默认为 `.qa/browser`。
