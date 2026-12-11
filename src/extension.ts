import * as vscode from 'vscode';
import { NewsStore } from './newsStore';
import { NewsItemView, WebviewInMessage, WebviewOutMessage, WebviewPayload } from './types';
import { buildHtml, buildPanelHintHtml } from './webview';

const VIEW_ID = 'hotNews.sidebar';

type DisplayMode = 'sidebar' | 'panel';

let extensionContext: vscode.ExtensionContext;
let store: NewsStore;
let sidebar: SidebarProvider | undefined;
let panel: PanelProvider | undefined;
let output: vscode.OutputChannel;
let statusBar: vscode.StatusBarItem;

/** 当前配置的展示位置：侧边栏或编辑器面板。 */
function displayMode(): DisplayMode {
  return vscode.workspace.getConfiguration('hotNews').get<string>('displayMode', 'sidebar') ===
    'panel'
    ? 'panel'
    : 'sidebar';
}

/** 命令作用于当前打开的视图：面板优先，否则侧边栏。 */
function activeHost(): SidebarProvider | PanelProvider | undefined {
  if (panel && panel.isOpen) {
    return panel;
  }
  return sidebar;
}

/* ------------------------------------------------------------------ */
/* 数据加载                                                            */
/* ------------------------------------------------------------------ */

async function loadPayload(
  date: string | undefined,
  mode: DisplayMode,
  focusId?: string
): Promise<WebviewPayload> {
  const index = await store.index();
  const dates = await store.dates();
  const target = date && dates.includes(date) ? date : dates[0];

  if (!target) {
    throw new Error('news/index.json 的 days 字段为空，没有可展示的新闻数据。');
  }

  const day = await store.day(target);
  const items: NewsItemView[] = [];
  let latestCategories: Record<string, unknown> | undefined;

  for (const category of index.categories) {
    // 热搜：从所选日期向前合并 7 天的真实快照，按热度排序后取前 30 条
    if (category.id === 'hotsearch') {
      const merged: NewsItemView[] = [];
      const seen = new Set<string>();
      const start = Math.max(dates.indexOf(target), 0);

      for (const snapshotDate of dates.slice(start, start + 7)) {
        const snapshot = await store.day(snapshotDate);
        const list = snapshot?.categories?.['hotsearch'];
        if (!Array.isArray(list)) {
          continue;
        }
        list.forEach((item, itemIndex) => {
          const title = typeof item?.title === 'string' ? item.title.trim() : '';
          if (!title || seen.has(title)) {
            return;
          }
          seen.add(title);
          merged.push({
            ...item,
            id: `${snapshotDate}|hotsearch|${itemIndex}`,
            categoryId: category.id,
            categoryName: category.name,
            date: snapshotDate,
          });
        });
      }

      merged
        .sort((a, b) => (b.heat ?? 0) - (a.heat ?? 0))
        .slice(0, 30)
        // 排序、截断之后再生成 id，保证按 id 能重新定位到同一条
        .forEach((item, rank) => {
          item.id = `${target}|hotsearch|${rank}`;
          items.push(item);
        });
      continue;
    }

    let list = day?.categories?.[category.id];
    let sourceDate = target;

    // “近一月回顾”是滚动内容：历史日期没有自己的月度数据时，回退到最新一天
    if (category.id === 'monthly' && (!Array.isArray(list) || list.length === 0)) {
      if (!latestCategories) {
        latestCategories = (await store.day(dates[0]))?.categories ?? {};
      }
      list = latestCategories?.[category.id] as typeof list;
      // 内容来自最新一天，日期也如实标注，避免把最新内容记成历史日期
      sourceDate = dates[0];
    }

    if (!Array.isArray(list)) {
      continue;
    }
    list.forEach((item, i) => {
      if (!item || typeof item.title !== 'string' || !item.title.trim()) {
        return;
      }
      items.push({
        ...item,
        id: `${target}|${category.id}|${i}`,
        categoryId: category.id,
        categoryName: category.name,
        date: sourceDate,
      });
    });
  }

  const config = vscode.workspace.getConfiguration('hotNews');
  return {
    mode,
    categories: index.categories,
    date: target,
    dates,
    updatedAt: day?.updatedAt ?? index.updatedAt,
    headline: day?.headline,
    total: items.length,
    items,
    settings: {
      defaultCategory: config.get<string>('defaultCategory', 'all'),
      summaryLines: config.get<number>('summaryLines', 2),
    },
    focusId,
  };
}

async function findItemById(id: string): Promise<NewsItemView | undefined> {
  const date = id.split('|')[0];
  const payload = await loadPayload(date, 'sidebar');
  return payload.items.find((item) => item.id === id);
}

async function copyItem(
  id: string,
  titleOnly = false,
  notify: (message: string) => void = (message) => broadcast({ type: 'toast', message })
): Promise<void> {
  const item = await findItemById(id);
  if (!item) {
    notify('未找到该新闻，请刷新后重试');
    return;
  }

  const meta = `—— ${item.categoryName}${item.source ? ` · ${item.source}` : ''} ${item.date}${
    item.time ? ` ${item.time}` : ''
  }`;
  const highlights = item.highlights?.length
    ? `【十条重要新闻】\n${item.highlights
        .map((h, i) => `${i + 1}. ${h.title}${h.detail ? `：${h.detail}` : ''}`)
        .join('\n')}`
    : '';
  const pointItems = item.pointItems?.length
    ? `【20 条相关新闻要点】\n${item.pointItems
        .map((p, i) => `${i + 1}. ${p.text}`)
        .join('\n')}`
    : '';
  const points = item.points?.length ? item.points.map((point, i) => `${i + 1}. ${point}`).join('\n') : '';
  const table = item.table?.columns?.length
    ? [
        item.table.caption ?? '',
        item.table.columns.join('\t'),
        ...item.table.rows.map((row) => item.table!.columns.map((_, i) => row[i] ?? '').join('\t')),
      ]
        .filter(Boolean)
        .join('\n')
    : '';
  const text = titleOnly
    ? item.title
    : [item.title, highlights, item.summary, pointItems, points, table, meta, item.url]
        .filter(Boolean)
        .join('\n\n');

  await vscode.env.clipboard.writeText(text);
  notify(titleOnly ? '标题已复制' : '全文已复制到剪贴板');
}

function broadcast(message: WebviewOutMessage): void {
  void sidebar?.post(message);
}

/** 打开设置页并过滤到本扩展的配置项，用户在设置页修改后自动保存。 */
async function openSettings(): Promise<void> {
  await vscode.commands.executeCommand('workbench.action.openSettings', 'hotNews');
}

/* ------------------------------------------------------------------ */
/* 错误处理                                                            */
/* ------------------------------------------------------------------ */

let lastError = { message: '', at: 0 };

function reportError(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  output.appendLine(`[${new Date().toLocaleString()}] ${message}`);

  const now = Date.now();
  if (lastError.message === message && now - lastError.at < 5000) {
    return;
  }
  lastError = { message, at: now };

  void vscode.window.showErrorMessage(`热点新闻：${message}`, '打开数据文件').then((pick) => {
    if (pick === '打开数据文件') {
      void openDataFile();
    }
  });
}

/* ------------------------------------------------------------------ */
/* 侧边栏 Webview View                                                 */
/* ------------------------------------------------------------------ */

class SidebarProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private date?: string;
  private pending: WebviewOutMessage[] = [];
  /** 请求序号：只应用最新一次 push 的结果，避免异步返回乱序覆盖界面。 */
  private requestId = 0;

  constructor(private readonly context: vscode.ExtensionContext) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'media')],
    };
    this.applyDisplayMode();

    view.webview.onDidReceiveMessage((message: WebviewInMessage) => {
      void this.onMessage(message);
    });
    view.onDidDispose(() => {
      this.view = undefined;
      // 关闭视图后再次打开，默认回到最新日期
      this.date = undefined;
    });
    // 面板被关闭后，再次点击活动栏图标可重新打开面板。
    view.onDidChangeVisibility?.(() => {
      if (view.visible && displayMode() === 'panel' && !panel?.isOpen) {
        panel?.open();
      }
    });

    if (displayMode() === 'panel') {
      panel?.open();
    }
  }

  /** 按当前配置渲染侧边栏：正常内容，或“已切换到面板”的提示。 */
  applyDisplayMode(): void {
    if (!this.view) {
      return;
    }
    this.view.webview.html =
      displayMode() === 'panel'
        ? buildPanelHintHtml(this.view.webview)
        : buildHtml(this.view.webview, this.context.extensionUri, 'sidebar', '今日热点');
  }

  private async onMessage(message: WebviewInMessage): Promise<void> {
    switch (message.type) {
      case 'ready':
        await this.push();
        break;
      case 'refresh':
        store.invalidate();
        await this.push();
        broadcast({ type: 'toast', message: '数据已刷新' });
        void refreshStatusBar();
        break;
      case 'selectDate':
        this.date = message.date;
        await this.push();
        break;
      case 'copyItem':
        await copyItem(message.id, message.titleOnly);
        break;
      case 'openPanel':
        panel?.open();
        break;
      case 'openSettings':
        await openSettings();
        break;
      default:
        break;
    }
  }

  async push(focusId?: string): Promise<void> {
    if (!this.view) {
      return;
    }
    const requestId = ++this.requestId;
    try {
      const payload = await loadPayload(this.date, 'sidebar', focusId);
      if (requestId !== this.requestId || !this.view) {
        return;
      }
      this.date = payload.date;
      await this.view.webview.postMessage({ type: 'data', payload } satisfies WebviewOutMessage);
      await this.flushPending();
    } catch (error) {
      if (requestId !== this.requestId) {
        return;
      }
      reportError(error);
      await this.post({
        type: 'error',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async post(message: WebviewOutMessage): Promise<void> {
    if (!this.view) {
      this.pending.push(message);
      return;
    }
    await this.view.webview.postMessage(message);
  }

  private async flushPending(): Promise<void> {
    if (!this.pending.length || !this.view) {
      return;
    }
    const queue = this.pending;
    this.pending = [];
    for (const message of queue) {
      await this.view.webview.postMessage(message);
    }
  }

  async selectCategory(categoryId: string): Promise<void> {
    await this.post({ type: 'setCategory', category: categoryId });
    await vscode.commands.executeCommand(`${VIEW_ID}.focus`);
  }

  async setQuery(query: string): Promise<void> {
    await this.post({ type: 'setQuery', query });
    await vscode.commands.executeCommand(`${VIEW_ID}.focus`);
  }

  /** 跳转到指定日期（历史新闻），并聚焦侧边栏。 */
  async openDate(date: string): Promise<void> {
    this.date = date;
    await this.push();
    await vscode.commands.executeCommand(`${VIEW_ID}.focus`);
  }

  get currentDate(): string | undefined {
    return this.date;
  }

  refresh(): void {
    void this.push();
  }
}

/* ------------------------------------------------------------------ */
/* 编辑器面板 Webview Panel                                            */
/* ------------------------------------------------------------------ */

class PanelProvider {
  private panel?: vscode.WebviewPanel;
  private date?: string;
  private requestId = 0;

  constructor(private readonly context: vscode.ExtensionContext) {}

  get isOpen(): boolean {
    return this.panel !== undefined;
  }

  get currentDate(): string | undefined {
    return this.date;
  }

  /** 打开或聚焦面板（编辑器中的独立标签页）。 */
  open(): void {
    if (this.panel) {
      this.panel.reveal();
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      'hotNews.panel',
      '热点新闻',
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'media')],
      }
    );
    this.panel = panel;
    panel.webview.html = buildHtml(panel.webview, this.context.extensionUri, 'panel', '热点头条');
    panel.webview.onDidReceiveMessage((message: WebviewInMessage) => {
      void this.onMessage(message);
    });
    panel.onDidDispose(() => {
      this.panel = undefined;
      this.date = undefined;
    });
  }

  dispose(): void {
    this.panel?.dispose();
    this.panel = undefined;
    this.date = undefined;
  }

  private async onMessage(message: WebviewInMessage): Promise<void> {
    switch (message.type) {
      case 'ready':
        await this.push();
        break;
      case 'refresh':
        store.invalidate();
        await this.push();
        await this.post({ type: 'toast', message: '数据已刷新' });
        void refreshStatusBar();
        break;
      case 'selectDate':
        this.date = message.date;
        await this.push();
        break;
      case 'copyItem':
        await copyItem(message.id, message.titleOnly, (text) => {
          void this.post({ type: 'toast', message: text });
        });
        break;
      case 'openSettings':
        await openSettings();
        break;
      default:
        break;
    }
  }

  async push(focusId?: string): Promise<void> {
    if (!this.panel) {
      return;
    }
    const requestId = ++this.requestId;
    try {
      const payload = await loadPayload(this.date, 'panel', focusId);
      if (requestId !== this.requestId || !this.panel) {
        return;
      }
      this.date = payload.date;
      await this.panel.webview.postMessage({ type: 'data', payload } satisfies WebviewOutMessage);
    } catch (error) {
      if (requestId !== this.requestId) {
        return;
      }
      reportError(error);
      await this.post({
        type: 'error',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async post(message: WebviewOutMessage): Promise<void> {
    if (this.panel) {
      await this.panel.webview.postMessage(message);
    }
  }

  async selectCategory(categoryId: string): Promise<void> {
    await this.post({ type: 'setCategory', category: categoryId });
    this.panel?.reveal();
  }

  async setQuery(query: string): Promise<void> {
    await this.post({ type: 'setQuery', query });
    this.panel?.reveal();
  }

  async openDate(date: string): Promise<void> {
    this.date = date;
    await this.push();
    this.panel?.reveal();
  }
}

/* ------------------------------------------------------------------ */
/* 命令                                                                */
/* ------------------------------------------------------------------ */

async function pickCategory(): Promise<void> {
  try {
    const host = activeHost();
    const payload = await loadPayload(host?.currentDate, 'sidebar');
    const counts = new Map<string, number>();
    for (const item of payload.items) {
      counts.set(item.categoryId, (counts.get(item.categoryId) ?? 0) + 1);
    }

    const picks: Array<vscode.QuickPickItem & { id: string }> = [
      {
        id: 'all',
        label: '$(list-unordered) 全部分类',
        description: `${payload.total} 条`,
        detail: '显示当天所有分类的新闻',
      },
      ...payload.categories.map((category) => ({
        id: category.id,
        label: `${category.emoji ?? '📌'} ${category.name}`,
        description: `${counts.get(category.id) ?? 0} 条`,
        detail: category.description,
      })),
    ];

    const picked = await vscode.window.showQuickPick(picks, {
      placeHolder: `选择新闻分类（数据日期 ${payload.date}）`,
      matchOnDescription: true,
      matchOnDetail: true,
    });

    if (!picked) {
      return;
    }
    await host?.selectCategory(picked.id);
  } catch (error) {
    reportError(error);
  }
}

function relativeDateLabel(date: string, latest: string): string {
  const diff = Math.round(
    (Date.parse(`${latest}T00:00:00`) - Date.parse(`${date}T00:00:00`)) / 86400000
  );
  if (!Number.isFinite(diff) || diff <= 0) {
    return '最新';
  }
  if (diff === 1) {
    return '昨天';
  }
  if (diff === 2) {
    return '前天';
  }
  return `${diff} 天前`;
}

/** 日期跳转：默认最新，可查看任一天的历史新闻。 */
async function pickDate(): Promise<void> {
  try {
    const host = activeHost();
    const payload = await loadPayload(host?.currentDate, 'sidebar');
    const latest = payload.dates[0];
    if (!latest) {
      return;
    }

    const picks: Array<vscode.QuickPickItem & { date: string }> = payload.dates.map((date) => ({
      date,
      label: `$(calendar) ${date} · ${relativeDateLabel(date, latest)}`,
      description: date === latest ? '默认展示' : '历史新闻',
      detail: date === latest ? '打开插件时默认看到最新一天' : '历史数据已保留，可随时回看',
    }));

    const picked = await vscode.window.showQuickPick(picks, {
      placeHolder: `选择要查看的新闻日期（共 ${payload.dates.length} 天，默认最新）`,
      matchOnDescription: true,
      matchOnDetail: true,
    });
    if (!picked) {
      return;
    }

    await host?.openDate(picked.date);
  } catch (error) {
    reportError(error);
  }
}

async function searchNews(): Promise<void> {
  const query = await vscode.window.showInputBox({
    title: '搜索热点新闻',
    prompt: '按标题、摘要、来源或标签搜索当天的新闻',
    placeHolder: '例如：芯片 / 利率 / 联赛',
    value: '',
  });
  if (query === undefined) {
    return;
  }

  await activeHost()?.setQuery(query);

  if (query.trim()) {
    void vscode.window.setStatusBarMessage(`热点新闻：正在搜索“${query}”`, 2500);
  }
}

async function openDataFile(): Promise<void> {
  try {
    const dates = await store.dates();

    const picks: Array<vscode.QuickPickItem & { date?: string; isIndex?: boolean }> = [
      {
        label: '$(json) index.json',
        description: '分类定义与日期索引',
        isIndex: true,
      },
      ...dates.map((date) => ({
        label: `$(calendar) ${date}.json`,
        description: '当日新闻内容',
        date,
      })),
    ];

    const picked = await vscode.window.showQuickPick(picks, {
      placeHolder: '选择要打开的新闻数据文件',
    });
    if (!picked) {
      return;
    }

    // 远程模式下只按需拉取所选文件，避免一次请求全部日期触发 API 限额。
    const uri = picked.isIndex
      ? await store.indexPath()
      : picked.date
        ? await store.dayFileUri(picked.date)
        : undefined;
    if (!uri) {
      return;
    }

    const document = await vscode.workspace.openTextDocument(uri);
    await vscode.window.showTextDocument(document, { preview: false });
  } catch (error) {
    reportError(error);
  }
}

async function showAbout(): Promise<void> {
  try {
    const { index, date, day } = await store.latest();
    const total = day
      ? Object.values(day.categories).reduce((sum, list) => sum + (Array.isArray(list) ? list.length : 0), 0)
      : 0;
    const detail = [
      `新闻数据日期：${date ?? '无'}`,
      `分类数量：${index.categories.length} 类`,
      `当日条数：${total} 条`,
      `可用日期：${index.days.length} 天`,
      `数据目录：${(await store.dataRoot()).fsPath}`,
      '',
      '数据来源优先级：remoteRepoNewsURL（GitHub 远程仓库）→ localDataPath（本地目录）→ 插件内置数据。',
    ].join('\n');

    const pick = await vscode.window.showInformationMessage(
      `每日热点新闻 v${extensionVersion()} · ${index.categories.length} 分类 · ${total} 条`,
      { modal: true, detail },
      '打开数据文件'
    );
    if (pick === '打开数据文件') {
      await openDataFile();
    }
  } catch (error) {
    reportError(error);
  }
}

function extensionVersion(): string {
  return extensionContext.extension.packageJSON?.version ?? '1.0.0';
}

async function refreshStatusBar(): Promise<void> {
  const config = vscode.workspace.getConfiguration('hotNews');
  if (!config.get<boolean>('showStatusBar', true)) {
    statusBar.hide();
    return;
  }
  try {
    const payload = await loadPayload(undefined, 'sidebar');
    statusBar.text = `$(rss) 热点 ${payload.total}`;
    statusBar.tooltip = `每日热点新闻 · ${payload.date} · ${payload.categories.length} 个分类，点击查看`;
    statusBar.show();
  } catch {
    statusBar.hide();
  }
}

/* ------------------------------------------------------------------ */
/* 生命周期                                                            */
/* ------------------------------------------------------------------ */

export function activate(context: vscode.ExtensionContext): void {
  extensionContext = context;
  store = new NewsStore(context);
  output = vscode.window.createOutputChannel('热点新闻');
  context.subscriptions.push(output);

  statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusBar.command = 'hotNews.focus';
  context.subscriptions.push(statusBar);

  sidebar = new SidebarProvider(context);
  panel = new PanelProvider(context);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(VIEW_ID, sidebar, {
      webviewOptions: { retainContextWhenHidden: true },
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('hotNews.selectDate', () => pickDate()),
    vscode.commands.registerCommand('hotNews.selectCategory', () => pickCategory()),
    vscode.commands.registerCommand('hotNews.search', () => searchNews()),
    vscode.commands.registerCommand('hotNews.focus', () => {
      if (displayMode() === 'panel') {
        panel?.open();
      } else {
        void vscode.commands.executeCommand(`${VIEW_ID}.focus`);
      }
    }),
    vscode.commands.registerCommand('hotNews.refresh', async () => {
      const host = activeHost();
      store.invalidate();
      await host?.push();
      await host?.post({ type: 'toast', message: '数据已刷新' });
      void refreshStatusBar();
      void vscode.window.setStatusBarMessage('热点新闻：数据已刷新', 2000);
    }),
    vscode.commands.registerCommand('hotNews.openDataFile', () => openDataFile()),
    vscode.commands.registerCommand('hotNews.about', () => showAbout())
  );

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (!event.affectsConfiguration('hotNews')) {
        return;
      }
      store.invalidate();
      if (displayMode() === 'panel') {
        sidebar?.applyDisplayMode();
        panel?.open();
        void panel?.push();
      } else {
        panel?.dispose();
        sidebar?.applyDisplayMode();
      }
      void refreshStatusBar();
    })
  );

  void refreshStatusBar();
}

export function deactivate(): void {
  sidebar = undefined;
  panel = undefined;
}
