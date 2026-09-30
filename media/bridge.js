// Bridge shim: the copied front end posts through `window.__ticgitPost` with a
// JSON string; forward it to the extension host via the VS Code webview API.
// Host-to-page messages (`state`, `detail`) arrive as ordinary window
// `message` events, exactly as in the JetBrains build.
(function () {
  var vscode = acquireVsCodeApi();
  window.__ticgitPost = function (json) { vscode.postMessage(JSON.parse(json)); };
  // The page's message listener is live once ticgit.js has run; ask for state.
  vscode.postMessage({ command: 'ready' });
})();
