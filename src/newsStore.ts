import * as path from 'node:path';
import * as vscode from 'vscode';
import { parseRemoteRepoUrl, RemoteNewsClient } from './remoteNews';
import { DayFile, NewsIndex } from './types';

const decoder = new TextDecoder('utf-8');

/** 文件不存在（含测试替身抛出的 ENOENT），其它错误应继续向上抛出。 */
function isFileNotFound(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'FileNotFound' || code === 'ENOENT') {
    return true;
  }
  return (
    typeof vscode.FileSystemError === 'function' &&
    error instanceof vscode.FileSystemError &&
    error.code === 'FileNotFound'
  );
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * 新闻数据仓库。
 *
 * 数据来源按优先级：
 * 1. `hotNews.remoteRepoNewsURL`：通过 GitHub API 拉取 action 更新好的远程数据；
 * 2. `hotNews.localDataPath`：本地新闻目录；
 * 3. 插件安装包内自带的 `news` 目录（离线可用）。
 */
export class NewsStore {
  private indexCache: NewsIndex | undefined;
  private readonly dayCache = new Map<string, DayFile>();
  private rootCache: vscode.Uri | undefined;
  private remote: RemoteNewsClient | undefined;
  private remoteRoot: vscode.Uri | undefined;
  private remoteWarningShown = false;

  constructor(private readonly context: vscode.ExtensionContext) {}

  private get config(): vscode.WorkspaceConfiguration {
    return vscode.workspace.getConfiguration('hotNews');
  }

  /** 当前生效的数据根目录（其下应有 index.json 与 data/）。 */
  async dataRoot(): Promise<vscode.Uri> {
    return this.resolveRoot();
  }

  private async resolveRoot(): Promise<vscode.Uri> {
    if (this.rootCache) {
      return this.rootCache;
    }

    const remoteUrl = this.config.get<string>('remoteRepoNewsURL', '').trim();
    if (remoteUrl) {
      const root = await this.tryRemote(remoteUrl);
      if (root) {
        this.rootCache = root;
        this.remoteRoot = root;
        return root;
      }
    }

    this.rootCache = this.localRoot();
    return this.rootCache;
  }

  private localRoot(): vscode.Uri {
    const configured = this.config.get<string>('localDataPath', '').trim();
    if (configured) {
      const folders = vscode.workspace.workspaceFolders;
      const resolved =
        path.isAbsolute(configured) || !folders?.length
          ? configured
          : path.join(folders[0].uri.fsPath, configured);
      return vscode.Uri.file(resolved);
    }

    return vscode.Uri.joinPath(this.context.extensionUri, 'news');
  }

  private async tryRemote(url: string): Promise<vscode.Uri | undefined> {
    const repo = parseRemoteRepoUrl(url);
    if (!repo) {
      this.warn(`remoteRepoNewsURL 不是有效的 GitHub 仓库地址：${url}`);
      return undefined;
    }

    const cacheRoot = vscode.Uri.joinPath(
      this.context.globalStorageUri,
      'remote',
      `${repo.owner}-${repo.repo}-${repo.branch.replace(/[^\w.-]+/g, '_')}`,
      ...repo.path.split('/').filter(Boolean)
    );
    const token = this.config.get<string>('githubToken', '').trim();
    const windowDays = this.config.get<number>('cacheWindowDays', 30);
    const client = new RemoteNewsClient(cacheRoot, repo, token, windowDays);

    try {
      if (!(await client.syncIndex())) {
        this.warn(`远程仓库中未找到 ${repo.path ? `${repo.path}/` : ''}index.json`);
        return undefined;
      }
      this.remote = client;
      return cacheRoot;
    } catch (error) {
      this.warn(describeError(error));
      return undefined;
    }
  }

  private warn(message: string): void {
    if (this.remoteWarningShown) {
      return;
    }
    this.remoteWarningShown = true;
    void vscode.window.showWarningMessage(`热点新闻：${message}，已改用本地或内置数据。`);
  }

  invalidate(): void {
    this.indexCache = undefined;
    this.dayCache.clear();
    this.rootCache = undefined;
    this.remote = undefined;
    this.remoteRoot = undefined;
    this.remoteWarningShown = false;
  }

  private async readJson<T>(uri: vscode.Uri): Promise<T | undefined> {
    let bytes: Uint8Array;
    try {
      bytes = await vscode.workspace.fs.readFile(uri);
    } catch (error) {
      // 文件不存在是可接受的（调用方会给出默认值），其它错误必须暴露出来。
      if (isFileNotFound(error)) {
        return undefined;
      }
      throw new Error(`无法读取新闻数据：${uri.fsPath}（${describeError(error)}）`);
    }

    try {
      return JSON.parse(decoder.decode(bytes)) as T;
    } catch (error) {
      throw new Error(`新闻数据不是合法的 JSON：${uri.fsPath}（${describeError(error)}）`);
    }
  }

  async index(force = false): Promise<NewsIndex> {
    if (!force && this.indexCache) {
      return this.indexCache;
    }

    const root = await this.resolveRoot();
    const uri = vscode.Uri.joinPath(root, 'index.json');
    const data = await this.readJson<NewsIndex>(uri);
    if (!data || !Array.isArray(data.categories) || !Array.isArray(data.days)) {
      throw new Error(
        `无法读取新闻索引：${uri.fsPath}。请确认文件中包含 categories 与 days 字段。`
      );
    }

    this.dayCache.clear();
    this.indexCache = data;
    return data;
  }

  /** 按日期读取一天的数据（带缓存）。 */
  async day(date: string): Promise<DayFile | undefined> {
    const cached = this.dayCache.get(date);
    if (cached) {
      return cached;
    }

    const index = await this.index();
    const entry = index.days.find((d) => d.date === date);
    if (!entry) {
      return undefined;
    }

    const root = await this.resolveRoot();
    await this.syncRemoteDay(root, entry.file);

    const data = await this.readJson<DayFile>(vscode.Uri.joinPath(root, entry.file));
    if (data) {
      this.dayCache.set(date, data);
    }
    return data;
  }

  private async syncRemoteDay(root: vscode.Uri, file: string): Promise<void> {
    if (!this.remote || !this.remoteRoot || root.toString() !== this.remoteRoot.toString()) {
      return;
    }
    try {
      await this.remote.syncDay(file);
    } catch (error) {
      this.warn(describeError(error));
    }
  }

  /** 所有可用日期，按时间倒序（最新在前）。 */
  async dates(): Promise<string[]> {
    const index = await this.index();
    return [...new Set(index.days.map((d) => d.date))].sort((a, b) =>
      b.localeCompare(a)
    );
  }

  async latest(): Promise<{ index: NewsIndex; date?: string; day?: DayFile }> {
    const index = await this.index();
    const dates = await this.dates();
    const date = dates[0];
    const day = date ? await this.day(date) : undefined;
    return { index, date, day };
  }

  /** 某一天数据文件的绝对路径（优先使用 index 中登记的相对路径）。 */
  async dayFileUri(date: string): Promise<vscode.Uri | undefined> {
    const index = await this.index();
    const entry = index.days.find((d) => d.date === date);
    if (!entry) {
      return undefined;
    }

    const root = await this.resolveRoot();
    await this.syncRemoteDay(root, entry.file);
    return vscode.Uri.joinPath(root, entry.file);
  }

  async indexPath(): Promise<vscode.Uri> {
    const root = await this.resolveRoot();
    return vscode.Uri.joinPath(root, 'index.json');
  }
}
