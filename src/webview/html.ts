export interface PageAssets {
  /** `webview.cspSource` */
  cspSource: string;
  nonce: string;
  cssUris: string[];
  scriptUris: string[];
  /** Contents of media/ticgit.body.html */
  body: string;
}

/**
 * The webview document. Scripts are external and nonce-gated; no state is
 * embedded, the host pushes it by message once the page posts `ready`.
 */
export function pageHtml(a: PageAssets): string {
  const csp = [
    "default-src 'none'",
    `style-src ${a.cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${a.nonce}'`,
    `font-src ${a.cspSource}`,
    `img-src ${a.cspSource} data:`,
  ].join("; ");
  const links = a.cssUris.map((u) => `<link rel="stylesheet" href="${u}">`).join("\n");
  const scripts = a.scriptUris.map((u) => `<script nonce="${a.nonce}" src="${u}"></script>`).join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
${links}
</head>
<body>
${a.body}
${scripts}
</body>
</html>`;
}
