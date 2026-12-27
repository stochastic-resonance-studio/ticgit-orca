// Bridge shim for Orca: the copied front end posts through `window.__ticgitPost` with a JSON
// string; forward it to the plugin worker (src/orca/worker.ts) with `orca.plugin.request`.
// Worker-to-page messages arrive as `ticgit.out` posts (or `ticgit.chunk` parts of a message too
// big for one post) and are re-dispatched as window `message` events, exactly as in the
// JetBrains and VS Code builds.
(function () {
  function send(msg) {
    orca.plugin.request('ticgit.in', msg).catch(function (e) { console.error('[ticgit] ' + (e && e.message)); });
  }
  window.__ticgitPost = function (json) { send(JSON.parse(json)); };

  function deliver(m) {
    if (m && m.command === '__reload') return location.reload();
    if (m && m.command === '__confirm') return showConfirm(m);
    window.dispatchEvent(new MessageEvent('message', { data: m }));
  }

  orca.plugin.on('ticgit.out', deliver);
  // Orca drops posts past 200 per 10 s without telling the host, so a chunk can be lost. Give up on
  // a message 10 s after its last chunk (Orca's rate window) and ask for the state again, at most 3
  // times in a row so that a state that never gets through does not loop (ticket `783a5e`). It asks
  // with `resend`, as the host answers a `refresh` only when the state changed (ticket `ceb11b`).
  var CHUNK_TIMEOUT_MS = 10000;
  var MAX_RESENDS = 3;
  var parts = {};
  var resends = 0;
  function abandon(id) {
    delete parts[id];
    if (resends >= MAX_RESENDS) return;
    resends++;
    send({ command: 'resend' });
  }
  orca.plugin.on('ticgit.chunk', function (c) {
    var p = (parts[c.id] = parts[c.id] || { got: 0, list: [], timer: 0 });
    clearTimeout(p.timer);
    p.list[c.i] = c.part;
    if (++p.got < c.n) {
      p.timer = setTimeout(function () { abandon(c.id); }, CHUNK_TIMEOUT_MS);
      return;
    }
    delete parts[c.id];
    resends = 0;
    deliver(JSON.parse(p.list.join('')));
  });

  // A modal confirm drawn in the page: Orca frames have no native one.
  function showConfirm(m) {
    var backdrop = document.createElement('div');
    backdrop.className = 'orca-confirm-backdrop';
    var box = document.createElement('div');
    box.className = 'orca-confirm';
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    box.textContent = m.message;
    var actions = document.createElement('div');
    actions.className = 'orca-confirm-actions';
    function button(label, yes, primary) {
      var b = document.createElement('button');
      b.className = 'tbtn' + (primary ? ' primary' : '');
      b.textContent = label;
      b.addEventListener('click', function () { close(yes); });
      actions.appendChild(b);
      return b;
    }
    function close(yes) {
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
      orca.plugin.request('ticgit.confirmed', { id: m.id, yes: yes }).catch(function () {});
    }
    function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); close(false); } }
    var cancel = button('Cancel', false, false);
    button(m.acceptLabel, true, true);
    box.appendChild(actions);
    backdrop.appendChild(box);
    document.body.appendChild(backdrop);
    document.addEventListener('keydown', onKey, true);
    cancel.focus(); // the safe answer has focus, as in a native destructive confirm
  }

  // Focus fallback for live refresh: the host reloads when the page regains focus.
  window.addEventListener('focus', function () { send({ command: 'focus' }); });
  // The page's message listener is live once ticgit.js has run; ask for state.
  send({ command: 'ready' });
})();
