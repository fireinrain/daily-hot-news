import * as vscode from 'vscode';

const decoder = new TextDecoder('utf-8');

/** 解析后的远程新闻仓库信息。 */
export interface RemoteRepo {
  owner: string;
  repo: string;
  branch: string;
  /** 仓库内新闻目录（含 index.json 与 data/）。 */
  path: string;
}

/**
 * 解析 remoteRepoNewsURL，支持：
 * - https://github.com/owner/repo
 * - https://github.com/owner/repo/tree/main/news
 * - owner/repo
 *
 * 未指定分支时使用 main，未指定目录时使用 news。
 */
export function parseRemoteRepoUrl(value: string): RemoteRepo | undefined {
  const trimmed = value.trim().replace(/\.git$/, '');
  if (!trimmed) {
    return undefined;
  }

  const shorthand = /^([\w.-]+)\/([\w.-]+)$/.exec(trimmed);
  if (shorthand) {
    return { owner: shorthand[1], repo: shorthand[2], branch: 'main', path: 'news' };
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return undefined;
  }
  if (url.hostname !== 'github.com') {
    return undefined;
  }

  const segments = url.pathname
    .split('/')
    .filter(Boolean)
    .map((segment) => decodeURIComponent(segment));
  const [owner, repo, mode, branch, ...rest] = segments;
  if (!owner || !repo) {
    return undefined;
  }
  if (mode === 'tree' && branch) {
    return { owner, repo, branch, path: rest.join('/') };
  }
  return { owner, repo, branch: 'main', path: 'news' };
}

interface GitHubContent {
  content?: string;
  encoding?: string;
  sha?: string;
}

interface RemoteManifest {
  indexSha?: string;
  /** 相对路径 -> 最近访问时间（毫秒），用于按时间窗口做 LRU 淘汰。 */
  files?: Record<string, number>;
}

/**
 * 选出超过时间窗口、最久未使用的缓存文件（最久未使用的在前）。
 * 窗口为 0 或负数表示不淘汰。
 */
export function selectExpiredFiles(
  files: Record<string, number>,
  windowDays: number,
  now = Date.now()
): string[] {
  if (!windowDays || windowDays <= 0) {
    return [];
  }
  const cutoff = now - windowDays * 86400000;
  return Object.entries(files)
    .filter(([, lastAccess]) => lastAccess < cutoff)
    .sort((a, b) => a[1] - b[1])
    .map(([file]) => file);
}

/**
 * 通过 GitHub Contents API 读取远程仓库中的新闻数据，
 * 并缓存到扩展的 globalStorage 目录，后续读取走本地文件系统。
 */
export class RemoteNewsClient {
  private manifestCache?: RemoteManifest;

  constructor(
    private readonly cacheRoot: vscode.Uri,
    private readonly repo: RemoteRepo,
    private readonly token: string,
    /** 缓存保留天数，0 表示不限制。 */
    private readonly windowDays: number
  ) {}

  private fileUri(relativePath: string): vscode.Uri {
    return vscode.Uri.joinPath(this.cacheRoot, ...relativePath.split('/'));
  }

  private async ensureParent(relativePath: string): Promise<void> {
    const parts = relativePath.split('/').slice(0, -1);
    if (parts.length) {
      await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(this.cacheRoot, ...parts));
    }
  }

  private async fetchFile(
    relativePath: string
  ): Promise<{ content: Uint8Array; sha: string } | undefined> {
    const apiPath = [this.repo.path, relativePath].filter(Boolean).join('/');
    const url =
      `https://api.github.com/repos/${encodeURIComponent(this.repo.owner)}/` +
      `${encodeURIComponent(this.repo.repo)}/contents/${apiPath}` +
      `?ref=${encodeURIComponent(this.repo.branch)}`;

    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'daily-hot-news-vscode',
    };
    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    let response: Response;
    try {
      response = await fetch(url, { headers });
    } catch (error) {
      throw new Error(`无法连接 GitHub：${describeError(error)}`);
    }

    if (response.status === 404) {
      return undefined;
    }

    if (response.status === 403 || response.status === 429) {
      if (response.headers.get('x-ratelimit-remaining') === '0') {
        const reset = response.headers.get('x-ratelimit-reset');
        const when = reset ? `，${new Date(Number(reset) * 1000).toLocaleString()} 重置` : '';
        throw new Error(`GitHub API 请求次数已达上限${when}，请配置 hotNews.githubToken 后重试`);
      }
      throw new Error(`GitHub API 拒绝请求（HTTP ${response.status}），请检查仓库地址或 token 权限`);
    }

    if (!response.ok) {
      throw new Error(`GitHub API 请求失败（HTTP ${response.status}）`);
    }

    const data = (await response.json()) as GitHubContent;
    if (!data.content || data.encoding !== 'base64') {
      return undefined;
    }
    return {
      content: Buffer.from(data.content.replace(/\n/g, ''), 'base64'),
      sha: data.sha ?? '',
    };
  }

  private async readManifest(): Promise<RemoteManifest> {
    if (this.manifestCache) {
      return this.manifestCache;
    }
    try {
      const bytes = await vscode.workspace.fs.readFile(
        vscode.Uri.joinPath(this.cacheRoot, 'manifest.json')
      );
      this.manifestCache = JSON.parse(decoder.decode(bytes)) as RemoteManifest;
    } catch {
      this.manifestCache = {};
    }
    return this.manifestCache;
  }

  private async writeManifest(manifest: RemoteManifest): Promise<void> {
    this.manifestCache = manifest;
    await vscode.workspace.fs.writeFile(
      vscode.Uri.joinPath(this.cacheRoot, 'manifest.json'),
      Buffer.from(JSON.stringify(manifest))
    );
  }

  /** 拉取 index.json；index 变化时清空旧的数据缓存。 */
  async syncIndex(): Promise<boolean> {
    const index = await this.fetchFile('index.json');
    if (!index) {
      return false;
    }

    await vscode.workspace.fs.createDirectory(this.cacheRoot);
    const manifest = await this.readManifest();
    if (manifest.indexSha && manifest.indexSha !== index.sha) {
      try {
        await vscode.workspace.fs.delete(vscode.Uri.joinPath(this.cacheRoot, 'data'), {
          recursive: true,
          useTrash: false,
        });
      } catch {
        // 缓存不存在，忽略。
      }
      manifest.files = {};
    }

    await vscode.workspace.fs.writeFile(this.fileUri('index.json'), index.content);
    manifest.indexSha = index.sha;
    // 启动时按时间窗口淘汰最久未使用的缓存。
    await this.prune(manifest);
    await this.writeManifest(manifest);
    return true;
  }

  /** 按需拉取单日数据文件，已缓存则直接复用。 */
  async syncDay(relativePath: string): Promise<boolean> {
    const target = this.fileUri(relativePath);
    try {
      await vscode.workspace.fs.stat(target);
      await this.touch(relativePath);
      return true;
    } catch {
      // 尚未缓存。
    }

    const file = await this.fetchFile(relativePath);
    if (!file) {
      return false;
    }
    await vscode.workspace.fs.createDirectory(this.cacheRoot);
    await this.ensureParent(relativePath);
    await vscode.workspace.fs.writeFile(target, file.content);
    await this.touch(relativePath);
    return true;
  }

  /** 记录一次访问，并按时间窗口淘汰最久未使用的缓存文件。 */
  private async touch(relativePath: string): Promise<void> {
    const manifest = await this.readManifest();
    manifest.files = manifest.files ?? {};
    manifest.files[relativePath] = Date.now();
    await this.prune(manifest);
    await this.writeManifest(manifest);
  }

  private async prune(manifest: RemoteManifest): Promise<void> {
    if (!manifest.files) {
      return;
    }
    for (const file of selectExpiredFiles(manifest.files, this.windowDays)) {
      delete manifest.files[file];
      try {
        await vscode.workspace.fs.delete(this.fileUri(file), {
          recursive: false,
          useTrash: false,
        });
      } catch {
        // 文件已不存在，忽略。
      }
    }
  }
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
