import * as crypto from 'node:crypto';
import * as vscode from 'vscode';

export type WebviewMode = 'sidebar' | 'panel';

/**
 * 生成 Webview 的 HTML 骨架。
 * 样式与脚本都以外部资源方式加载，遵守严格的 CSP（nonce 校验）。
 */
export function buildHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  mode: WebviewMode,
  title: string
): string {
  const nonce = crypto.randomBytes(16).toString('base64');
  const media = (...segments: string[]) =>
    webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'media', ...segments));
  const styleUri = media('webview.css');
  const scriptUri = media('webview.js');

  const csp = [
    "default-src 'none'",
    `img-src ${webview.cspSource} data:`,
    `font-src ${webview.cspSource}`,
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${nonce}'`,
  ].join('; ');

  return /* html */ `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <link rel="stylesheet" href="${styleUri}" />
</head>
<body data-mode="${mode}">
  <div id="app">
    <header class="topbar">
      <div class="title-block">
        <h1 class="app-title">${mode === 'panel' ? '热点头条' : '今日热点'}</h1>
        <div class="meta"><span id="date-label">加载中…</span><span class="dot">·</span><span id="meta-label"></span></div>
      </div>
      <div class="topbar-actions">
        <select id="date-select" class="date-select" title="切换日期" hidden></select>
        <button id="btn-latest" class="latest-btn" title="回到最新新闻" hidden>最新</button>
        <button id="btn-settings" class="icon-btn" title="打开设置" aria-label="打开设置">⚙</button>
        <button id="btn-refresh" class="icon-btn" title="刷新数据" aria-label="刷新数据">⟳</button>
      </div>
    </header>

    <p id="headline" class="headline" hidden></p>

    <div class="search-row">
      <input id="search" class="search" type="search" placeholder="搜索标题、摘要或来源…" aria-label="搜索新闻" />
      <kbd class="search-hint">/</kbd>
    </div>

    <nav id="categories" class="chips" aria-label="新闻分类"></nav>

    <main class="content">
      <section id="list" class="list" aria-live="polite"></section>
      <aside id="detail" class="detail" hidden></aside>
    </main>

    <footer class="footer">
      <span id="footer-label" class="footer-label"></span>
      <span class="footer-tip">数据随插件版本更新 · 离线可读</span>
    </footer>
  </div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
}

/**
 * 配置为面板模式时，侧边栏只显示提示与「打开面板」按钮，
 * 避免同一份数据同时出现在侧边栏和面板里。
 */
export function buildPanelHintHtml(webview: vscode.Webview): string {
  const nonce = crypto.randomBytes(16).toString('base64');
  const csp = [
    "default-src 'none'",
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${nonce}'`,
  ].join('; ');

  return /* html */ `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>今日热点</title>
  <style>
    body {
      font-family: var(--vscode-font-family);
      color: var(--vscode-foreground);
      padding: 16px;
      line-height: 1.6;
    }
    p { opacity: .8; }
    button {
      font-family: inherit;
      color: var(--vscode-button-foreground);
      background: var(--vscode-button-background);
      border: none;
      border-radius: 2px;
      padding: 6px 12px;
      cursor: pointer;
    }
    button:hover { background: var(--vscode-button-hoverBackground); }
  </style>
</head>
<body>
  <p>新闻已在编辑器面板中打开。</p>
  <p>面板关闭后，可点击下面的按钮或在活动栏再次点击图标重新打开。</p>
  <button id="open-panel">打开面板</button>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    document.getElementById('open-panel').addEventListener('click', () => {
      vscode.postMessage({ type: 'openPanel' });
    });
  </script>
</body>
</html>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
