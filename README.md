# 每日热点新闻（Daily Hot News）

在 VS Code 里刷当天的热点新闻：**18 个板块、纯文字、离线可读**，每板块 **10 条真实新闻**、摘要 **200–400 字**并保留原文链接；另有 **30 条真实热搜（合并最近 7 天）**、全球股市行情表与近一月真实要闻回顾。

新闻数据默认随插件包一起分发（放在仓库的 `news/` 目录），安装后**不需要联网**。也可以配置 `hotNews.remoteRepoNewsURL`，通过 GitHub API 读取远程仓库中由 GitHub Actions 更新好的数据；未配置远程地址时不会发起任何网络请求。维护者每天运行抓取脚本更新数据并发布新版本，用户升级插件即可看到最新内容。

> 本仓库 fork 自 [500T-HardDisk/daily-hot-news](https://github.com/500T-HardDisk/daily-hot-news)，现由 fireinrain 维护。感谢原作者的贡献，详见文末「致谢」。

> ✅ 数据说明：当前 `news/data/` 内容来自公开 RSS / 频道页的真实新闻，保留原文标题、摘要与链接；热搜来自今日头条热榜，行情表来自腾讯行情、东方财富与新浪财经。抓取失败或正文不足 200 字的条目会被丢弃，不用模板补写。所有时间统一按北京时间（UTC+8）展示。

---

## ✨ 功能

- **18 个板块**：**热搜**、科技、人工智能、财经、全球股市、**AI 与股市**、黄金行情、国际、全球局势、社会、体育、娱乐、健康、教育、汽车、游戏、文化、**近一月回顾**
- **每板块 10 条真实新闻**：标题、200–400 字摘要、来源与原文链接，全部来自公开 RSS / 频道页
- **热搜（真实数据）**：每日抓取今日头条热榜 30 条，保留标题、热度、排名与原文链接；运行时合并最近 7 天快照、按标题去重并按热度取前 30 条
- **AI 与股市**：10 条 AI 公司与资本市场真实新闻
- **长文阅读**：侧边栏展开后显示 200–400 字摘要、来源与原文链接；不再使用 1000 字模板
- **全球股市**：美股 / 港股 / A股 / 韩股行情表，数据来自公开行情接口
- **黄金行情**：现货、期货、国内金价与美元、实际利率对照，并拆解当日涨跌原因
- **侧边栏或编辑器面板**：活动栏「热点新闻」图标 → 「今日热点」视图，分类标签 + 关键词搜索；可通过 `hotNews.displayMode` 改为在独立的编辑器面板中展示
- **就地展开**：点击任意新闻即可展开全文、表格与要点，再次点击收起
- **一键复制**：展开区保留「复制全文」，复制标题、摘要、要点与表格
- **日期切换**：默认展示最新一天；顶部下拉可跳转任意历史日期，另有「最新」按钮一键返回
- **历史永久保留**：`news/data/` 下的旧文件不会被删除，每次发布都包含全部历史新闻
- **状态栏入口**：状态栏显示 `📰 热点 N`，一键打开
- **设置按钮**：Webview 顶部的齿轮按钮可直接打开本扩展的设置
- **可选远程数据**：配置 `hotNews.remoteRepoNewsURL` 后，通过 GitHub API 读取 action 更新好的远程仓库数据；本地缓存按可配置的时间窗口做 LRU 淘汰
- **默认离线**：未配置远程地址时，数据来自插件自带 JSON，不发起网络请求
- **主题自适应**：颜色全部使用 VS Code 主题变量，自动适配明暗主题

## 🚀 使用

1. 安装插件后，点击左侧活动栏的 **热点新闻** 图标（报纸图标）。
2. 在「今日热点」中按分类浏览，或在搜索框输入关键词。
3. 点击任意新闻即可**就地展开**全文、表格与要点；展开区提供「复制全文」。
4. 查看历史新闻：顶部日期下拉框选择日期，或点击「最新」按钮返回最新一天。
5. 点击顶部齿轮按钮（⚙）可直接打开本扩展的设置；修改后 VS Code 会自动保存。

### 🗓 历史新闻与日期跳转

- **默认最新**：每次打开侧边栏，都展示 `news/index.json` 中最新日期，不会停留在上次查看的历史日期。
- **日期下拉**：列出全部可用日期，最新标为「最新」，前一天标为「昨天」，更早显示星期几。
- **回到最新**：查看历史日期时，标题栏会出现「最新」按钮，一键跳回。
- **命令跳转**：`热点新闻: 跳转到指定日期`，以 QuickPick 显示「最新 / 昨天 / N 天前」及历史提示。
- **永久保留**：`news/data/` 下的历史文件不会自动清理，每次发布都会全部打包；`news:validate` 会检查数据目录中未登记的文件。

### 命令（`Ctrl/Cmd + Shift + P`）

| 命令 | 说明 |
| --- | --- |
| `热点新闻: 跳转到指定日期` | QuickPick 选择日期，查看保留的历史新闻 |
| `热点新闻: 选择新闻分类` | QuickPick 快速跳转到某个分类 |
| `热点新闻: 搜索热点新闻` | 输入关键词并在侧边栏过滤 |
| `热点新闻: 刷新新闻数据` | 清除缓存并重新读取数据文件 |
| `热点新闻: 打开新闻数据文件` | 直接打开 `index.json` 或某天的数据文件 |
| `热点新闻: 关于与数据统计` | 查看数据日期、分类数、条数与数据目录 |

### 设置项

| 设置 | 默认值 | 说明 |
| --- | --- | --- |
| `hotNews.defaultCategory` | `all` | 打开时默认选中的分类 id |
| `hotNews.summaryLines` | `2` | 列表中摘要显示行数（`0` 为隐藏） |
| `hotNews.localDataPath` | 空 | 指向本地 `news` 目录，便于维护时实时预览 |
| `hotNews.showStatusBar` | `true` | 是否显示状态栏入口 |
| `hotNews.displayMode` | `sidebar` | 点击活动栏图标时在 `sidebar`（侧边栏）或 `panel`（编辑器面板）展示 |
| `hotNews.remoteRepoNewsURL` | 空 | 远程新闻仓库地址，支持 `https://github.com/owner/repo`、`https://github.com/owner/repo/tree/main/news` 或 `owner/repo` |
| `hotNews.githubToken` | 空 | 可选 GitHub API Token，仅在远程请求遇到 API 限额时需要 |
| `hotNews.cacheWindowDays` | `30` | 远程数据缓存时间窗口（天），超窗且最久未使用的文件按 LRU 淘汰；`0` 为不限制 |

### 数据来源与缓存

数据读取优先级：

1. `hotNews.remoteRepoNewsURL`：通过 GitHub Contents API 读取远程仓库中的 `index.json` 与 `data/*.json`
2. `hotNews.localDataPath`：本地新闻目录
3. 插件内置的 `news` 目录

远程数据缓存在扩展的 `globalStorage` 目录中：

- 只按需下载单日文件，不会一次请求全部日期。
- `index.json` 的 sha 变化时，会自动清空旧的数据缓存。
- 超过 `hotNews.cacheWindowDays` 且最久未访问的缓存文件会被 LRU 淘汰。
- 远程请求失败（网络错误、仓库不存在或 API 限额）时会降级到本地/内置数据并给出提示；遇到限额可配置 `hotNews.githubToken`。

---

## 📁 数据结构

```
news/
├── index.json              # 分类定义 + 日期索引
└── data/
    ├── 2026-11-02.json     # 某一天的新闻
    └── 2026-11-01.json
```

### `news/index.json`

```json
{
  "version": 1,
  "updatedAt": "2026-11-02T07:55:00Z",
  "categories": [
    { "id": "tech", "name": "科技", "emoji": "💻", "description": "芯片、终端与通信" }
  ],
  "days": [
    { "date": "2026-11-02", "file": "data/2026-11-02.json", "counts": { "tech": 3 } }
  ]
}
```

> 分类数量必须 **≥ 10**；`id` 只能使用小写字母、数字与连字符，且需与数据文件中的键名一致。
>
> `updatedAt` 使用 UTC ISO 时间（以 `Z` 结尾）；插件界面统一换算为北京时间展示。

### `news/data/YYYY-MM-DD.json`

```json
{
  "date": "2026-11-02",
  "updatedAt": "2026-11-02T07:55:00Z",
  "headline": "今日看点一句话概述",
  "categories": {
    "tech": [
      {
        "time": "07:10",
        "title": "新闻标题",
        "summary": "200–400 字原文摘要，保留来源与原文链接；不足 200 字的条目不会入库。",
        "source": "来源名称",
        "tags": ["芯片", "端侧"],
        "points": ["热点一：一句话要点。", "热点二：一句话要点。"],
        "highlights": [
          { "title": "要闻标题", "detail": "一句话说明", "market": "US", "stage": "listed", "ticker": "NVDA" }
        ],
        "pointItems": [
          { "text": "要点内容，建议 40 至 80 字。", "market": "US", "stage": "pre-ipo", "ticker": "" }
        ],
        "table": {
          "caption": "表格标题（可选）",
          "columns": ["市场", "指数", "收盘", "涨跌幅", "要点"],
          "rows": [["美股", "标普500", "6,842.31", "+0.58%", "科技股领涨"]]
        },
        "url": "https://example.com/optional"
      }
    ]
  }
}
```

字段说明：

- `title`：必填，纯文字。
- `summary`：必填，200–400 字；侧边栏展开显示正文，复制全文时一并复制。
- `points`：可选，热点罗列；真实 RSS 模式下默认不生成。
- `highlights` / `pointItems`：旧版 AI 股市结构，可选；真实 RSS 模式下不再生成。
- `table`：可选，结构化表格，详情页以可横向滚动的表格展示；`rows` 每行列数需与 `columns` 一致。
- `source` / `time` / `tags` / `url`：可选，`url` 仅用于复制，插件不会自动联网打开。
- `heat` / `rank`：热搜专用，分别为热度值与原始排名；插件用 `heat` 合并排序最近 7 天快照。
- 只有 `title` 非空的条目会被展示。

### 固定格式（全球股市 / 黄金）

为保证每天更新后展示一致，以下结构不要改动：

- `stocks`（全球股市）：必须包含 `table`，表头固定为 `市场 / 指数 / 最新 / 涨跌幅 / 说明`，行首必须覆盖 `美股`、`港股`、`A股`、`韩股`。
- `aistocks`（AI 与股市）：与其他板块一致，固定 10 条真实新闻。
- `monthly`（近一月回顾）：固定 10 条真实要闻，由中新网归档页抓取；历史日期可留空数组，插件会回退到最新一天。
- `gold`（黄金行情）：保留行情表（`品种 / 最新价 / 日涨跌 / 说明`）。
- `geopolitics`（全球局势）：10 条真实国际局势新闻。
- `hotsearch`（热搜）：每日快照固定 30 条，必须有 `title`、`source`、`url`、`heat`、`rank`；历史日期可留空数组。插件会自动合并最近 7 天快照，按热度取前 30 条。

`npm run news:validate` 会校验：非热搜板块各 10 条、摘要 200–400 字、原文链接、热搜 30 条结构。`--strict` 模式下警告也会失败。

---

## 🔄 每天更新流程（维护者）

```bash
# 1. 生成当天数据（公开 RSS / 频道页，10 条/板块，摘要 200–400 字）
npm run news:fetch
#   或指定日期
node scripts/fetch-news.mjs --date=2026-11-03

# 2. 抓取真实热搜（今日头条热榜，不需要 API Key）
npm run news:hotsearch

# 3. 数据已自动写入 news/data/2026-11-03.json 并同步 index.json
#    真实 RSS 模式不再手工补写；抓取不足 10 条会直接失败，不会用模板凑数
#    不要删除 news/data 下的旧日期文件，历史新闻会永久保留

# 4. 校验数据格式
npm run news:validate          # 严格模式：node scripts/validate-news.mjs --strict

# 5. 检查数据新鲜度
npm run news:freshness

# 6. 提交并发布新版本
git add news
git commit -m "news: 2026-11-03"
git push

# 7. 提升版本号、打标签并推送
npm version patch --no-git-tag-version
npm run compile
git commit -am "release: v1.0.x"
git tag v1.0.x
git push origin main --tags   # 触发 release-vsix.yml，自动打包并上传 VSIX

# 可选：手动打包 / 发布到 VS Code Marketplace
npx vsce package           # 生成 .vsix
npx vsce publish           # 发布到 VS Code Marketplace
```

> 也可以直接把整理好的 JSON 手动覆盖到 `news/data/` 并更新 `news/index.json`，插件只依赖文件本身，不关心数据来源。

本地预览技巧：在插件设置中把 `hotNews.localDataPath` 指向仓库里的 `news` 目录，然后在 VS Code 中修改 JSON 并执行「刷新新闻数据」即可看到效果，无需重新打包。

### GitHub Actions

- `.github/workflows/validate-news.yml`：推送修改 `news/` 时自动校验数据格式与新鲜度。
- `.github/workflows/daily-update.yml`：每天多次抓取新闻与热搜、校验测试、提升补丁版本并提交数据。
- `.github/workflows/daily-news-reminder.yml`：每天北京时间 09:00 检查最新数据日期，落后超过 1 天会自动创建提醒 Issue。
- `.github/workflows/release-vsix.yml`：推送 `v*` 标签时编译、测试、打包 VSIX，并创建 GitHub Release 上传 `.vsix`；也支持手动触发只生成构建产物。

---

## 🛠 本地开发

```bash
npm install
npm run compile      # 编译 TypeScript 到 out/
npm run watch        # 监听编译
```

在 VS Code 中按 `F5` 启动「运行扩展」，即可打开扩展开发宿主窗口调试。

```bash
npm test                 # 数据校验 + Webview 冒烟测试 + 宿主逻辑测试
```

- `scripts/validate-news.mjs`：校验数据格式（分类数、字段、日期一致性）
- `scripts/test-webview.mjs`：用 jsdom 验证列表、分类、搜索、详情与复制消息
- `scripts/test-host.cjs`：用 vscode API 模拟器验证激活、数据下发与命令

```bash
node scripts/make-icon.mjs   # 重新生成 icon.png
```

## 📦 发布

### GitHub Release（推荐，自动）

推送 `v*` 标签（例如 `v1.0.2`）会触发 `release-vsix.yml`：编译 → 校验 → 测试 → 打包 VSIX → 创建 GitHub Release 并上传 `.vsix`。也可以在 Actions 页面手动触发，只生成构建产物。

### VS Code Marketplace（可选，手动）

1. 注册 [Azure DevOps](https://dev.azure.com) 并创建 Personal Access Token（Marketplace → Manage 权限）。
2. 在 [Marketplace 管理页](https://marketplace.visualstudio.com/manage) 创建 publisher。
3. 修改 `package.json` 中的 `publisher`、`repository`、`bugs`、`homepage` 为你的真实信息（本项目已配置为 `fireinrain` / `https://github.com/fireinrain/daily-hot-news`）。
4. 登录并发布：

```bash
npx vsce login fireinrain
npx vsce publish
```

发布前检查清单：

- [ ] `displayName`、`description`、`README.md`、`CHANGELOG.md`、`LICENSE` 完整
- [ ] `icon.png` 为 128×128 PNG
- [ ] `news/index.json` 中至少 18 个分类、每板块 10 条真实新闻、摘要 200–400 字（热搜 30 条除外），且最新日期为当天/昨天
- [ ] `npm run news:validate -- --strict` 通过
- [ ] `out/extension.js` 已编译（`vsce` 会自动执行 `npm run vscode:prepublish`）

## 🔒 隐私

- 插件不收集任何数据，不包含遥测。
- 默认不发任何网络请求；仅当配置了 `hotNews.remoteRepoNewsURL` 时，才会访问 GitHub API 获取新闻数据（可选配置 `hotNews.githubToken`）。
- 所有新闻内容随插件包分发或来自你配置的远程仓库，来源与版权由维护者负责；请在转载时注明来源。

## 🙏 致谢

本项目 fork 自 [500T-HardDisk/daily-hot-news](https://github.com/500T-HardDisk/daily-hot-news)，感谢原作者 **500TSSD** 以及所有为上游项目做出贡献的人。上游的新闻数据结构、抓取脚本与 VS Code 扩展框架是本项目的重要基础。

同时感谢以下公开数据来源：

- 今日头条热榜（热搜）
- 各公开 RSS / 频道页（新闻正文）
- 腾讯行情、东方财富、新浪财经（股市与黄金行情）

## 📄 License

MIT
