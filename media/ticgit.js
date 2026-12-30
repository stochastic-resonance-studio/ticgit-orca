(function () {
  function post(msg) { if (window.__ticgitPost) window.__ticgitPost(JSON.stringify(msg)); }
  var copyAnchor = null; // the id badge last copied, awaiting the host's 'copied' ack
  function showCopyToast(anchor) {
    var tip = document.getElementById('copyToast');
    if (!tip) { tip = document.createElement('div'); tip.id = 'copyToast'; tip.className = 'copy-toast'; document.body.appendChild(tip); }
    tip.textContent = 'copied ✓';
    var r = anchor.getBoundingClientRect();
    tip.style.left = Math.round(r.left) + 'px';
    tip.style.top = Math.round(r.bottom + 6) + 'px';
    tip.classList.add('show');
    if (tip._t) clearTimeout(tip._t);
    tip._t = setTimeout(function () { tip.classList.remove('show'); }, 1200);
  }
  // --- copy-id:begin ---
  // Copies the id or title behind a `.copyid` badge and remembers the badge for the 'copied' toast.
  // Ticket `00aa36`: the detail's id badge (`.copyid-click`) copies on a single click; the
  // badges inside rows and cards stay double-click so a single click still opens the ticket.
  function copyIdFrom(badge) {
    var text = badge && badge.getAttribute('data-copy');
    if (!text) return false;
    copyAnchor = badge;
    // The host names the kind when the copy fails.
    post({ command: 'copyId', text: text, kind: badge.getAttribute('data-copy-kind') || 'id' });
    return true;
  }
  function copiesOnClick(badge) { return !!(badge.classList && badge.classList.contains('copyid-click')); }
  function onCopyIdClick(target, clickCount) {
    var n = target && target.closest && target.closest('.copyid');
    if (!n) return false;
    // The 2nd click of a double-click must not copy (and toast) again.
    if (copiesOnClick(n) && !(clickCount > 1)) copyIdFrom(n);
    return true; // swallow every click on a badge so the row/card doesn't open mid-copy
  }
  // --- copy-id:end ---
  function el(id) { return document.getElementById(id); }
  // One sprite of <symbol>s sits at the top of the body (ticket `909ec8`). Icons are decorative, so
  // every button keeps its own aria-label or text, and they take the theme colour via currentColor.
  function ic(n) { return '<svg class="ic" aria-hidden="true"><use href="#ic-' + n + '"></use></svg>'; }
  // The block between the markdown markers is evaluated on its own by test/page.markdown.test.ts.
  // --- markdown:begin ---
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) {
    return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  // Inline markdown: escape first (so a description cannot inject HTML), protect code
  // spans with placeholders (their text is never formatted further, and backticks inside
  // bold survive), then bold, italic, strikethrough and links. Links are styled but never
  // get an href: descriptions can come from imports, so they are untrusted (ticket `c5af65`).
  // The url in the title is already escaped.
  function mdInline(t) {
    var codes = [];
    t = esc(t).replace(/`([^`]+)`/g, function (_, c) {
      return '\u0001' + (codes.push(c) - 1) + '\u0001';
    });
    // Link urls are set aside too, so a `_` or `*` in a url is never read as emphasis (ticket `c5af65`).
    var urls = [];
    t = t.replace(/\]\(([^)\s]+)\)/g, function (_, u) { return '](\u0002' + (urls.push(u) - 1) + '\u0002)'; });
    t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    t = t.replace(/__([^_]+)__/g, '<strong>$1</strong>');
    t = t.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    t = t.replace(/(^|\s)_([^_]+)_(?=\s|$|[.,;:!?])/g, '$1<em>$2</em>');
    t = t.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    t = t.replace(/\[([^\]]+)\]\(\u0002(\d+)\u0002\)/g, function (_, txt, n) {
      return '<a class="md-link" title="' + urls[+n] + '">' + txt + '</a>';
    });
    return t.replace(/\u0001(\d+)\u0001/g, function (_, n) { return '<code>' + codes[+n] + '</code>'; });
  }
  // Block-level markdown to HTML: fenced code, hr, ATX headings (level + 2, capped at h6),
  // blockquotes (recursive), lists and paragraphs with <br> soft breaks.
  function mdish(src) {
    var lines = String(src).replace(/\r\n?/g, '\n').split('\n');
    var out = [], i = 0;
    var UL = /^\s*[-*+]\s+/, OL = /^\s*\d+[.)]\s+/, QUOTE = /^\s*>\s?/, HEAD = /^\s*(#{1,6})\s+(.*)$/;
    var HR = /^\s*([-*_])(\s*\1){2,}\s*$/, FENCE = /^\s*```+/;
    function list(tag, re) {
      var items = [];
      while (i < lines.length && re.test(lines[i])) { items.push(lines[i].replace(re, '')); i++; }
      out.push('<' + tag + '>' + items.map(function (x) { return '<li>' + mdInline(x) + '</li>'; }).join('') + '</' + tag + '>');
    }
    while (i < lines.length) {
      var ln = lines[i];
      if (FENCE.test(ln)) {
        var buf = []; i++;
        while (i < lines.length && !/^\s*```+\s*$/.test(lines[i])) { buf.push(lines[i]); i++; }
        i++; // skip the closing fence
        out.push('<pre class="md-pre"><code>' + esc(buf.join('\n')) + '</code></pre>');
        continue;
      }
      if (HR.test(ln)) { out.push('<hr class="md-hr">'); i++; continue; }
      var h = ln.match(HEAD);
      if (h) { var lvl = Math.min(h[1].length + 2, 6); out.push('<h' + lvl + ' class="md-h">' + mdInline(h[2]) + '</h' + lvl + '>'); i++; continue; }
      if (QUOTE.test(ln)) {
        var q = [];
        while (i < lines.length && QUOTE.test(lines[i])) { q.push(lines[i].replace(QUOTE, '')); i++; }
        out.push('<blockquote class="md-quote">' + mdish(q.join('\n')) + '</blockquote>');
        continue;
      }
      if (UL.test(ln)) { list('ul', UL); continue; }
      if (OL.test(ln)) { list('ol', OL); continue; }
      if (/^\s*$/.test(ln)) { i++; continue; }
      var para = [];
      while (i < lines.length && !/^\s*$/.test(lines[i]) && !FENCE.test(lines[i]) && !HEAD.test(lines[i]) &&
             !QUOTE.test(lines[i]) && !UL.test(lines[i]) && !OL.test(lines[i]) && !HR.test(lines[i])) {
        para.push(lines[i]); i++;
      }
      out.push('<p>' + para.map(mdInline).join('<br>') + '</p>');
    }
    return out.join('');
  }
  // A comment in the detail. Its text is untrusted like a description, so it takes the same
  // escaping renderer, and the `desc` class for the same Markdown styles (ticket `a883f8`).
  function commentHtml(c) {
    return '<div class="cmt"><div class="h"><b>' + esc(c.author || '') + '</b></div>' +
           '<div class="b desc">' + mdish(c.text || '') + '</div></div>';
  }
  // --- markdown:end ---
  // --- dates:begin ---
  // Relative age of an ISO-8601 timestamp (ti emits UTC). null for empty or unparseable input so
  // callers render nothing; `rel` is a compact age ("3d ago"), `full` the local date-time for the
  // native tooltip (ticket `6a8802`).
  function relTime(iso) {
    if (!iso) return null;
    var d = new Date(iso);
    var ms = d.getTime();
    if (isNaN(ms)) return null;
    var sec = Math.floor((Date.now() - ms) / 1000);
    var rel;
    if (sec < 60) rel = 'just now';
    else {
      var min = Math.floor(sec / 60), hr = Math.floor(min / 60),
          day = Math.floor(hr / 24), wk = Math.floor(day / 7),
          mo = Math.floor(day / 30), yr = Math.floor(day / 365);
      if (yr >= 1) rel = yr + 'y ago';
      else if (mo >= 1) rel = mo + 'mo ago';
      else if (wk >= 1) rel = wk + 'w ago';
      else if (day >= 1) rel = day + 'd ago';
      else if (hr >= 1) rel = hr + 'h ago';
      else rel = min + 'm ago';
    }
    function pad2(n) { return (n < 10 ? '0' : '') + n; }
    var full = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
      ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    return { rel: rel, full: full };
  }
  // Compact created-date label for list rows and board cards; '' when absent.
  function dateSpan(iso) {
    var r = relTime(iso);
    return r ? '<span class="date" title="Created ' + esc(r.full) + '">' + esc(r.rel) + '</span>' : '';
  }
  // --- dates:end ---

  // --- focus management (a11y) ---
  var FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),' +
    'select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  function focusables(container) {
    return Array.prototype.filter.call(container.querySelectorAll(FOCUSABLE), function (n) {
      return n.offsetParent !== null || n === document.activeElement; // skip hidden
    });
  }
  // Keep Tab/Shift+Tab inside [container]; wraps at both ends. Returns the
  // handler so callers can detach it on close.
  function trapFocus(container) {
    function onKey(e) {
      if (e.key !== 'Tab') return;
      var f = focusables(container); if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    container.addEventListener('keydown', onKey);
    return onKey;
  }
  // Remember focus before opening a transient surface so it can be restored on close.
  var restoreFocusTo = null;

  // State is display-only here: the color of the chip, dot and board column
  // (CONTEXT.md: State vs Status). Whether a Ticket is done is its Status, read
  // through isDone() below; no State is hard-coded as "closed". The nine States
  // are the ones `ti` accepts (`closed` is a Status, not a State).
  var STATE_META = {
    'new':{c:'--s-new'}, 'assigned':{c:'--s-new'},
    'in-progress':{c:'--s-prog'}, 'blocked':{c:'--s-block'},
    'review':{c:'--s-review'},
    'resolved':{c:'--s-done'},
    'wontfix':{c:'--s-wont'}, 'duplicate':{c:'--s-wont'}, 'invalid':{c:'--s-wont'}
  };
  function meta(state) { return STATE_META[state] || {c:'--s-new'}; }
  function chip(state) {
    if (!state) return '';
    return '<span class="chip" style="color:var(' + meta(state).c + ')">' + esc(state) + '</span>';
  }
  // A closed Ticket (by Status) gets the hollow dot; the color still follows its State.
  function dot(t) {
    var c = meta(t.state).c, done = isDone(t);
    return '<i class="dot' + (done ? ' hollow' : '') + '" style="' + (done ? 'color:' : 'background:') + 'var(' + c + ')"></i>';
  }
  function initials(email) {
    if (!email) return '';
    var name = String(email).split('@')[0].replace(/[^a-zA-Z0-9]/g, '');
    return (name.slice(0, 2) || '?').toUpperCase();
  }
  var state = {
    tickets: [], roots: [], activeRoot: '', gitDisabled: false, filters: {},
    binaryMissing: false, initialized: true, managedBy: '', error: '', loading: false,
    selectedId: null, detailTicket: null, detailHistory: null,
    metaRemoteConfigured: true, ghAvailable: true, currentUser: ''
  };
  // client-side view (UI-only, never sent to Kotlin)
  var view = { mode: 'list', status: 'open', search: '', assignee: '', tag: '', milestone: '', sortKey: 'created', sortDir: 'desc' };
  // overlay editing context
  var ov = { mode: null, id: null, original: null };
  // Optional Parent chosen on the new-ticket form (Task 14). Lives outside
  // `ov` since it's create-only state, not part of the edit-diff machinery;
  // reset in openCreate() so a stale pick never survives to the next open.
  var newTicketParentId = null;
  // popover state (board quick-action popovers)
  var openPop = null, openPopAnchor = null;
  var ovTrap = null, detailTrap = null, viewTrap = null, delViewTrap = null; // active focus-trap handlers for the modals
  var boardDetailOpen = false;
  var md = null; // active board pointer-drag: {id, el, x, y, dragging, ghost, col}
  var ld = null; // active list pointer-drag: {id, el, x, y, dragging, ghost, overRow, forbidden}
  var listJustDragged = false; // suppresses the spurious click a completed list drag can trigger

  function setState(patch) { for (var k in patch) state[k] = patch[k]; render(); }

  // --- client-side filter + sort ---
  // Status is read as `ti` reports it (CONTEXT.md: Status vs State); anything
  // else, e.g. an older `ti` that omits it, is 'unknown' and matches neither
  // the Open nor the Closed filter.
  function statusOf(t) { return t.status === 'open' || t.status === 'closed' ? t.status : 'unknown'; }
  // Done means Status 'closed' as `ti` reports it. 'unknown' (Status absent) is not done.
  function isDone(t) { return !!t && statusOf(t) === 'closed'; }

  // --- relationship badges (sub-issues / dependencies) ---
  // The host pushes the settings as a `config` message (before the first state,
  // and again on every change); until then, the JetBrains defaults.
  var cfg = { defaultView: 'list', blockedDragPolicy: 'WARN', defaultListTree: true, defaultGroupByEpic: false, showRelationshipBadges: true };
  // Tree UI state lives on `state` (not a local) so it survives renderList's
  // full innerHTML rebuild on every render. Initialized once here.
  if (state.collapsed === undefined) state.collapsed = {};
  if (state.listMode === undefined) state.listMode = cfg.defaultListTree ? 'tree' : 'flat';
  // Board layout: 'columns' (flat state buckets) or 'epic' (swimlanes keyed by
  // parent ticket). Lives on `state` for the same reason as listMode above.
  if (state.boardMode === undefined) state.boardMode = cfg.defaultGroupByEpic ? 'epic' : 'columns';

  // Index tickets by id for O(1) relation lookups.
  function ticketById(id) {
    var list = state.tickets || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function indexById(list) { var m = {}; (list || []).forEach(function (t) { m[t.id] = t; }); return m; }

  // A ticket is 'blocked' when a KNOWN blocker (present in byId) is not yet
  // done (isDone: the Ticket's Status is 'closed');
  // 'depends' when it has blockers that are done or not in the loaded set;
  // 'clear' when dependsOn is empty.
  function blockedState(t, byId) {
    var deps = t.dependsOn || [];
    if (!deps.length) return 'clear';
    for (var i = 0; i < deps.length; i++) {
      var b = byId[deps[i]];
      if (b && !isDone(b)) return 'blocked';
    }
    return 'depends';
  }

  // Badge cluster: sub-issue progress pill, parent chip, blocked lock / depends
  // marker. Returns '' when relationship badges are disabled in settings.
  var SVG_SUB = ic('subtree');
  var SVG_PAR = ic('parent');
  var SVG_BLK = ic('blocked');

  function relBadges(t, byId) {
    if (!cfg.showRelationshipBadges) return '';
    var out = '';
    var kids = t.children || [];
    if (kids.length) {
      // done/total count the FULL child set, not just the in-view rows: byId is
      // the complete loaded set (ti list --all --subissues pulls every child, and
      // status/tag/etc. filtering is client-side over `rows`), so a child hidden
      // by the active filter is still counted — the badge stays honest regardless
      // of the filter. Both numbers share one basis (children resolved via byId)
      // so they can never diverge; an unresolvable id (not present in normal
      // operation) drops out of total AND done together rather than inflating the
      // denominator into a misleading e.g. 0/3.
      var loaded = kids.map(function (id) { return byId[id]; }).filter(Boolean);
      var done = loaded.reduce(function (n, c) { return n + (isDone(c) ? 1 : 0); }, 0);
      out += '<span class="relbadge sub" role="button" tabindex="0" title="Drill down to sub-issues" data-act="subtree" data-sub="' + esc(t.id) + '">' + SVG_SUB + ' ' + done + '/' + loaded.length + '</span>';
    }
    if (t.parent) {
      out += '<span class="relbadge par" title="Sub-issue of ' + esc(t.parent) + '" data-rel="' + esc(t.parent) + '">' + SVG_PAR + '</span>';
    }
    var bs = blockedState(t, byId);
    if (bs === 'blocked') out += '<span class="relbadge blk" title="Blocked">' + SVG_BLK + '</span>';
    else if (bs === 'depends') out += '<span class="relbadge dep" title="Has dependencies">…</span>';
    return out;
  }

  // Order rows as a hoisted tree: each parent immediately followed by its
  // children (one level). `state.collapsed` (a plain object keyed by ticket
  // id) hides a parent's children without removing them from `rows`. Orphans
  // — no parent, or the parent isn't in the currently filtered `rows` — render
  // at depth 0 so a filter never hides a ticket outright.
  function treeOrder(rows, byId) {
    // `rows` arrives already sorted by applyView. Capture each id's position so
    // children can be ordered by the SAME active sort as the roots — the tree
    // grouping then holds under any sort, not just the default created desc.
    var inView = {}, pos = {};
    rows.forEach(function (t, i) { inView[t.id] = true; pos[t.id] = i; });
    var out = [];
    var visited = {};
    function pushNode(t, depth) {
      if (!t || visited[t.id]) return;
      visited[t.id] = true;
      var kids = (t.children || []).map(function (id) { return byId[id]; })
        .filter(function (c) { return c && inView[c.id]; })
        .sort(function (a, b) { return pos[a.id] - pos[b.id]; });
      var collapsed = !!(state.collapsed && state.collapsed[t.id]);
      out.push({ t: t, depth: depth, hasKids: kids.length > 0, collapsed: collapsed });
      if (!collapsed) kids.forEach(function (c) { pushNode(c, depth + 1); });
    }
    rows.forEach(function (t) { if (!t.parent || !inView[t.parent]) pushNode(t, 0); });
    return out;
  }

  function applyView(tickets, v) {
    var q = (v.search || '').toLowerCase();
    // Sub-issue drill-down: when set, narrow to that parent plus its direct
    // children (single level). Combined with the other filters via AND.
    var sub = state.subtreeFilter;
    var out = (tickets || []).filter(function (t) {
      if (sub && t.id !== sub && t.parent !== sub) return false;
      if (v.status && statusOf(t) !== v.status) return false;
      if (v.assignee === '@none') { if (t.assigned) return false; }
      else if (v.assignee === '@me') { if ((t.assigned || '') !== (state.currentUser || '')) return false; }
      else if (v.assignee) { if ((t.assigned || '') !== v.assignee) return false; }
      if (v.tag && (t.tags || []).indexOf(v.tag) < 0) return false;
      if (v.milestone && (t.milestone || '') !== v.milestone) return false;
      if (q) {
        var hay = [t.title, t.description, t.id, (t.tags || []).join(' ')].join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    var key = v.sortKey, dir = v.sortDir === 'asc' ? 1 : -1;
    function val(t) {
      if (key === 'points') { var n = parseFloat(t.points); return isNaN(n) ? -Infinity : n; }
      if (key === 'created') return t.createdAt || '';
      if (key === 'state') return t.state || '';
      if (key === 'assigned') return t.assigned || '';
      if (key === 'title') return (t.title || '').toLowerCase();
      return t.id || '';
    }
    out.sort(function (a, b) {
      if (key === 'priority') {
        // Unset priority always sorts last, regardless of direction; among set
        // tickets, ascending = most-important-first (lower number first).
        var pa = a.priority === '' || a.priority == null ? null : parseFloat(a.priority);
        var pb = b.priority === '' || b.priority == null ? null : parseFloat(b.priority);
        if (pa === null && pb === null) return 0;
        if (pa === null) return 1;
        if (pb === null) return -1;
        return (pa - pb) * dir;
      }
      var va = val(a), vb = val(b);
      if (va < vb) return -1 * dir; if (va > vb) return 1 * dir; return 0;
    });
    return out;
  }

  // --- board columns ---
  var COLUMNS = [
    { key: 'new',    label: 'New',         states: ['new', 'assigned'],                              drop: 'new',         token: '--s-new' },
    { key: 'prog',   label: 'In Progress', states: ['in-progress'],                                  drop: 'in-progress', token: '--s-prog' },
    { key: 'block',  label: 'Blocked',     states: ['blocked'],                                      drop: 'blocked',     token: '--s-block' },
    { key: 'review', label: 'Review',      states: ['review'],                                       drop: 'review',      token: '--s-review' },
    { key: 'done',   label: 'Done',        states: ['resolved', 'wontfix', 'duplicate', 'invalid'], drop: 'resolved', token: '--s-done' }
  ];
  function columnForState(s) {
    for (var i = 0; i < COLUMNS.length; i++) { if (COLUMNS[i].states.indexOf(s) >= 0) return COLUMNS[i]; }
    return null;
  }
  // The column by State; a State this board does not know falls back by Status
  // (closed -> Done, otherwise New) — never drop a ticket.
  function columnForTicket(t) {
    return columnForState(t.state) || (isDone(t) ? COLUMNS[COLUMNS.length - 1] : COLUMNS[0]);
  }
  // Per-column predicate, shared by the flat column board and the epic
  // swimlanes so both agree on which bucket a ticket belongs in.
  function columnMatch(t, col) { return columnForTicket(t) === col; }
  function bucketByColumn(tickets) {
    var buckets = COLUMNS.map(function (c) { return { column: c, tickets: [] }; });
    var byKey = {}; buckets.forEach(function (b) { byKey[b.column.key] = b; });
    (tickets || []).forEach(function (t) { byKey[columnForTicket(t).key].tickets.push(t); });
    return buckets;
  }
  function cardHtml(t, byId) {
    var idShort = String(t.id || '').slice(0, 4);
    var blocked = blockedState(t, byId) === 'blocked';
    var label = t.title + (t.state ? ', ' + t.state : '') +
      (t.assigned ? ', assigned ' + t.assigned : ', unassigned') +
      (t.priority ? ', priority ' + t.priority : '') +
      (t.points ? ', ' + t.points + ' points' : '') +
      (blocked ? ', blocked' : '');
    return '<div class="bcard' + (blocked ? ' blocked' : '') + '" data-id="' + esc(t.id) + '" role="button" tabindex="0" aria-label="' + esc(label) + '">' +
      '<div class="bcard-title">' + esc(t.title) + relBadges(t, byId) + '</div>' +
      '<div class="bcard-foot">' +
        '<span class="bcard-id copyid" title="Double-click to copy id" data-copy="' + esc(t.id) + '" aria-hidden="true">#' + esc(idShort) + '</span>' +
        dateSpan(t.createdAt) +
        priChipHtml('bcard-pri', t) +
        '<button type="button" class="bcard-move" data-act="move" aria-label="Move to column" title="Change status">' + ic('move') + '</button>' +
        '<button type="button" class="bcard-assign" data-act="assign" aria-label="Set assignee" title="Set assignee">' +
          ic('assignee') + (t.assigned ? esc(initials(t.assigned)) : '·') + '</button>' +
        '<button type="button" class="bcard-pts" data-act="points" aria-label="Set points" title="Set points">' +
          ic('points') + (t.points ? esc(t.points) : '–') + '</button>' +
        '<button type="button" class="kebab" data-act="kebab" aria-label="Relationship actions" title="Relationship actions">' + ic('kebab') + '</button>' +
      '</div>' +
    '</div>';
  }
  // Epic swimlanes: lanes are parent tickets (anything with children), plus a
  // trailing "No parent" lane. Each lane crosses the same state columns as the
  // flat board so a ticket's column never depends on which board mode is
  // active. A ticket that is itself a parent still only renders as a card
  // inside ITS OWN parent's lane (or "No parent") — its lane header stands in
  // for it, matching the flat board where a card is never duplicated.
  // --- managed-badge:begin --- a lock in every column header of a Managed Root (ticket `665659`)
  function managedBadge() {
    if (!state.managedBy) return '';
    return '<span class="managed-badge" title="Managed by ' + esc(state.managedBy) + '">' + ic('lock') + '</span>';
  }
  // --- managed-badge:end ---
  function renderSwimlanes(rows, byId) {
    var board = el('board'); if (!board) return;
    var rowsById = indexById(rows);  // Index only the filtered rows for visibility checks
    var parents = rows.filter(function (t) { return (t.children || []).length > 0; });
    var lanes = parents.map(function (p) {
      return { key: p.id, label: p.title, tickets: rows.filter(function (t) { return t.parent === p.id; }) };
    });
    lanes.push({
      key: '__none__', label: 'No parent',
      tickets: rows.filter(function (t) { return (!t.parent || !rowsById[t.parent]) && !(t.children || []).length; })
    });
    var colTemplate = 'grid-template-columns:repeat(' + COLUMNS.length + ',minmax(150px,1fr))';
    var colsHead = '<div class="lane-cols-head" style="' + colTemplate + '">' +
      COLUMNS.map(function (c) {
        return '<div class="lane-col-lbl"><span class="bcol-dot" style="background:var(' + c.token + ')"></span>' + esc(c.label) + managedBadge() + '</div>';
      }).join('') + '</div>';
    var body = lanes.map(function (lane) {
      var cells = COLUMNS.map(function (col) {
        var cards = lane.tickets.filter(function (t) { return columnMatch(t, col); })
          .map(function (t) { return cardHtml(t, byId); }).join('');
        return '<div class="lane-cell" data-col="' + col.key + '" role="group" aria-label="' +
            esc(lane.label) + ' — ' + esc(col.label) + '">' + (cards || '') + '</div>';
      }).join('');
      return '<div class="lane"><div class="lane-head">' + esc(lane.label) +
          '<span class="bcol-n">' + lane.tickets.length + '</span></div>' +
        '<div class="lane-body" style="' + colTemplate + '">' + cells + '</div></div>';
    }).join('');
    board.innerHTML = colsHead + body;
    wireBoard();
  }
  function renderBoard() {
    var board = el('board'); if (!board) return;
    if (md) cancelDrag(); // a background re-render mid-drag would detach the dragged node
    renderBoardModeSeg();
    board.classList.toggle('epic-mode', state.boardMode === 'epic');
    // The column headers are hidden from assistive tech, so the board's own name says it too.
    board.setAttribute('aria-label', 'Ticket board' + (state.managedBy ? ', managed by ' + state.managedBy : ''));
    var byId = indexById(state.tickets);
    var rows = applyView(state.tickets, view);
    if (state.boardMode === 'epic') { renderSwimlanes(rows, byId); return; }
    var buckets = bucketByColumn(rows);
    board.innerHTML = buckets.map(function (b) {
      var cards = b.tickets.map(function (t) { return cardHtml(t, byId); }).join('');
      return '<div class="bcol" data-col="' + b.column.key + '" role="group" aria-label="' +
          esc(b.column.label) + ', ' + b.tickets.length + (b.tickets.length === 1 ? ' ticket' : ' tickets') + '">' +
        '<div class="bcol-head" aria-hidden="true">' +
          '<span class="bcol-dot" style="background:var(' + b.column.token + ')"></span>' +
          esc(b.column.label) + managedBadge() + '<span class="bcol-n">' + b.tickets.length + '</span>' +
        '</div>' +
        '<div class="bcol-body">' + (cards || '<div class="bcol-empty">Drop here</div>') + '</div>' +
      '</div>';
    }).join('');
    wireBoard();
  }
  function renderBoardModeSeg() {
    var seg = el('boardModes'); if (!seg) return;
    Array.prototype.forEach.call(seg.querySelectorAll('button'), function (b) {
      var on = (b.getAttribute('data-board-mode') || 'columns') === state.boardMode;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }
  function renderViewSeg() {
    var seg = el('viewSeg'); if (!seg) return;
    Array.prototype.forEach.call(seg.querySelectorAll('button'), function (b) {
      var on = (b.getAttribute('data-mode') || 'list') === view.mode;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function setHint(btn, on, tip) {
    if (!btn) return;
    // Disabled, not just dimmed: a missing prerequisite (ticket d872f6) makes the action fail anyway.
    // A disabled button still shows its title tooltip, which says what to fix.
    if (on) { btn.classList.add('hint'); btn.disabled = true; btn.title = tip; }
    else { btn.classList.remove('hint'); btn.disabled = false; btn.removeAttribute('title'); }
  }
  function renderToolbarHints() {
    var noMeta = state.metaRemoteConfigured === false;
    setHint(el('btnSync'), noMeta, 'No sync remote configured — run `ti init` (needs a git remote)');
    setHint(el('btnPush'), noMeta, 'No sync remote configured — run `ti init` (needs a git remote)');
  }
  function closePop() {
    if (!openPop) return;
    var focusInside = openPop.contains(document.activeElement);
    if (openPop._trap) openPop.removeEventListener('keydown', openPop._trap);
    // Persistent panels (Filters, overflow) keep their controls in the DOM so
    // renderFacets() can target them any time — just hide them. Transient board
    // popovers are torn down.
    if (openPop._persistent) {
      openPop.classList.add('hidden');
      if (openPopAnchor && openPopAnchor.setAttribute) openPopAnchor.setAttribute('aria-expanded', 'false');
    } else if (openPop.parentNode) {
      openPop.parentNode.removeChild(openPop);
    }
    var anchor = openPopAnchor;
    openPop = null; openPopAnchor = null;
    // Only pull focus back to the anchor when it was living inside the popover;
    // an outside click or a mid-drag close must not steal focus.
    if (focusInside && anchor && anchor.focus) anchor.focus();
  }
  // Open a persistent dropdown panel anchored under [anchor], reusing the same
  // portal placement, focus-trap, outside-click, and Escape plumbing as the
  // board popovers. A repeat click on the same anchor toggles it closed.
  function openDropdown(panel, anchor) {
    if (togglePop(anchor)) return;
    closePop();
    panel.classList.remove('hidden');
    panel._persistent = true;
    panel.setAttribute('role', 'menu');
    openPop = panel; openPopAnchor = anchor;
    anchor.setAttribute('aria-expanded', 'true');
    panel.style.visibility = 'hidden';
    var r = anchor.getBoundingClientRect();
    var top = r.bottom + 4;
    if (top + panel.offsetHeight + 8 > window.innerHeight) top = Math.max(8, r.top - panel.offsetHeight - 4);
    var left = Math.min(r.left, window.innerWidth - panel.offsetWidth - 8);
    panel.style.top = top + 'px'; panel.style.left = Math.max(8, left) + 'px';
    panel.style.visibility = '';
    panel._trap = trapFocus(panel);
    var first = focusables(panel)[0]; if (first) first.focus();
  }
  // True when the popover anchored to [anchor] is already open — lets a repeat
  // click on the same chip toggle it closed instead of reopening.
  function togglePop(anchor) { if (openPop && openPopAnchor === anchor) { closePop(); return true; } return false; }
  // Portal a popover to <body> with fixed positioning anchored to a chip, so it
  // escapes the column's overflow clipping. Flips above the anchor near the
  // viewport bottom and clamps to the right edge.
  function placePop(pop, anchor) {
    pop.setAttribute('role', 'menu');
    pop.style.visibility = 'hidden';
    document.body.appendChild(pop); openPop = pop; openPopAnchor = anchor;
    var r = anchor.getBoundingClientRect();
    var top = r.bottom + 4;
    if (top + pop.offsetHeight + 8 > window.innerHeight) top = Math.max(8, r.top - pop.offsetHeight - 4);
    var left = Math.min(r.left, window.innerWidth - pop.offsetWidth - 8);
    pop.style.top = top + 'px'; pop.style.left = Math.max(8, left) + 'px';
    pop.style.visibility = '';
    pop._trap = trapFocus(pop);
    var first = focusables(pop)[0]; if (first) first.focus();
  }
  function openAssignPopover(card, anchor) {
    if (togglePop(anchor)) return;
    closePop();
    var id = card.getAttribute('data-id');
    var seen = {}, emails = [];
    (state.tickets || []).forEach(function (t) { if (t.assigned && !seen[t.assigned]) { seen[t.assigned] = 1; emails.push(t.assigned); } });
    emails.sort();
    var pop = document.createElement('div'); pop.className = 'popover';
    pop.innerHTML =
      emails.map(function (e) { return '<button class="pop-item" data-v="' + esc(e) + '">' + esc(e) + '</button>'; }).join('') +
      '<button class="pop-item pop-clear" data-v="" title="Unassign">' + ic('remove') + 'Unassign</button>';
    Array.prototype.forEach.call(pop.querySelectorAll('.pop-item'), function (b) {
      b.addEventListener('click', function (e) { e.stopPropagation(); post({ command: 'assign', id: id, value: b.getAttribute('data-v') }); closePop(); });
    });
    placePop(pop, anchor);
  }
  function openPointsPopover(card, anchor) {
    if (togglePop(anchor)) return;
    closePop();
    var id = card.getAttribute('data-id');
    var pop = document.createElement('div'); pop.className = 'popover';
    var presets = [1, 2, 3, 5, 8].map(function (n) { return '<button class="pop-item pop-preset" data-v="' + n + '">' + n + '</button>'; }).join('');
    pop.innerHTML = '<div class="pop-row">' + presets + '</div>' +
      '<div class="pop-row"><input class="pop-input" type="text" placeholder="pts"/><button class="pop-ok" title="Set value">' + ic('save') + 'Set</button></div>';
    Array.prototype.forEach.call(pop.querySelectorAll('.pop-preset'), function (b) {
      b.addEventListener('click', function (e) { e.stopPropagation(); post({ command: 'setPoints', id: id, value: b.getAttribute('data-v') }); closePop(); });
    });
    var inp = pop.querySelector('.pop-input'), ok = pop.querySelector('.pop-ok');
    inp.addEventListener('click', function (e) { e.stopPropagation(); });
    ok.addEventListener('click', function (e) { e.stopPropagation(); var v = inp.value.trim(); if (v) post({ command: 'setPoints', id: id, value: v }); closePop(); });
    placePop(pop, anchor);
  }
  // --- quick-actions:begin ---
  // Inline quick-actions (ticket `01eea3`). A list row carries data-id like a board card, so the
  // card popovers work against it unchanged with the chip as anchor. The block is evaluated on
  // its own by test/page.quickActions.test.ts.
  // Priority is numeric, lower is more important; P· is the empty chip.
  function priChipHtml(cls, t) {
    return '<button type="button" class="' + cls + (t.priority ? '' : ' none') + '" data-act="pri" aria-label="Set priority" title="Set priority">' +
      ic('priority') + (t.priority ? 'P' + esc(t.priority) : 'P·') + '</button>';
  }
  function rowChipsHtml(t) {
    return priChipHtml('pri', t) +
      '<button type="button" class="who' + (t.assigned ? '' : ' none') + '" data-act="assign" aria-label="Set assignee" title="Set assignee">' +
        ic('assignee') + (t.assigned ? esc(initials(t.assigned)) : '·') + '</button>' +
      '<button type="button" class="pts" data-act="points" aria-label="Set points" title="Set points">' +
        ic('points') + (t.points ? esc(t.points) : '–') + '</button>' +
      '<button type="button" class="kebab mv" data-act="move" aria-label="Change status" title="Change status">' + ic('move') + '</button>';
  }
  // Presets 1 to 3 plus a free input; unlike points, a blank value is valid and clears.
  function openPriorityPopover(card, anchor) {
    if (togglePop(anchor)) return;
    closePop();
    var id = card.getAttribute('data-id');
    var pop = document.createElement('div'); pop.className = 'popover';
    var presets = [1, 2, 3].map(function (n) { return '<button class="pop-item pop-preset" data-v="' + n + '">P' + n + '</button>'; }).join('');
    pop.innerHTML = '<div class="pop-row">' + presets + '</div>' +
      '<div class="pop-row"><input class="pop-input" type="text" placeholder="pri"/><button class="pop-ok" title="Set value">' + ic('save') + 'Set</button></div>' +
      '<button class="pop-item pop-clear" data-v="" title="Clear priority">' + ic('remove') + 'Clear priority</button>';
    Array.prototype.forEach.call(pop.querySelectorAll('.pop-preset'), function (b) {
      b.addEventListener('click', function (e) { e.stopPropagation(); post({ command: 'setPriority', id: id, value: b.getAttribute('data-v') }); closePop(); });
    });
    var clr = pop.querySelector('.pop-clear');
    clr.addEventListener('click', function (e) { e.stopPropagation(); post({ command: 'setPriority', id: id, value: '' }); closePop(); });
    var inp = pop.querySelector('.pop-input'), ok = pop.querySelector('.pop-ok');
    inp.addEventListener('click', function (e) { e.stopPropagation(); });
    ok.addEventListener('click', function (e) { e.stopPropagation(); post({ command: 'setPriority', id: id, value: inp.value.trim() }); closePop(); });
    placePop(pop, anchor);
  }
  // Each handler stops propagation so a chip click neither selects the row nor reaches the
  // row's drag-to-nest arming (that bails on any [data-act] target).
  function wireRowChips(li) {
    [['pri', openPriorityPopover], ['assign', openAssignPopover], ['points', openPointsPopover], ['move', openMovePopover]].forEach(function (p) {
      var btn = li.querySelector('[data-act="' + p[0] + '"]');
      if (btn) btn.onclick = function (e) { e.stopPropagation(); p[1](li, btn); };
    });
  }
  // --- quick-actions:end ---
  // All ids reachable from t by walking `children` — used to keep the
  // sub-issue picker from offering a ticket that's already nested under t
  // (re-parenting one of t's own descendants back onto t is a no-op at best
  // and a confusing "obvious cycle" at worst).
  function descendantIds(t) {
    var byId = indexById(state.tickets);
    var seen = {}, out = [], stack = (t.children || []).slice();
    while (stack.length) {
      var id = stack.shift();
      if (seen[id]) continue;
      seen[id] = true; out.push(id);
      var node = byId[id];
      if (node && node.children) stack = stack.concat(node.children);
    }
    return out;
  }
  // All ids on t's parent chain (t.parent, its parent, …). The child pickers
  // ("Add sub-issue" / "＋ sub-issue") make the PICKED ticket a child of t; if
  // the picked ticket is an ancestor of t that forms a parent/child cycle. The
  // `ti` backend does not guard against this, so we exclude ancestors here. The
  // `seen` guard keeps a pre-existing cycle from spinning this walk forever.
  function ancestorIds(t) {
    var byId = indexById(state.tickets);
    var seen = {}, out = [], cur = t.parent;
    while (cur && !seen[cur]) {
      seen[cur] = true; out.push(cur);
      var node = byId[cur];
      cur = node ? node.parent : null;
    }
    return out;
  }
  // Reusable filterable ticket picker, portaled to <body> via the same
  // placePop/closePop/togglePop mechanism as the assign/points/move
  // popovers, so it gets identical positioning, focus-trapping and
  // outside-click/Escape dismissal for free.
  // excludeIds: a single id or array of ids to hide from the list.
  function ticketPicker(anchor, excludeIds, onPick) {
    if (togglePop(anchor)) return;
    closePop();
    var exclude = {};
    [].concat(excludeIds || []).forEach(function (id) { if (id) exclude[id] = true; });
    var all = state.tickets || [];
    var pop = document.createElement('div'); pop.className = 'popover picker';
    pop.innerHTML = '<input class="picker-f" type="text" placeholder="Find ticket…">' +
      '<ul class="picker-l"></ul>';
    var input = pop.querySelector('.picker-f');
    var list = pop.querySelector('.picker-l');
    function renderList(q) {
      q = (q || '').toLowerCase();
      var items = all.filter(function (t) {
        if (exclude[t.id]) return false;
        if (!q) return true;
        return (t.title || '').toLowerCase().indexOf(q) >= 0 || String(t.id).toLowerCase().indexOf(q) >= 0;
      });
      list.innerHTML = items.length ? items.map(function (t) {
        return '<li data-pick="' + esc(t.id) + '">' + esc(t.title) +
          ' <span class="id">#' + esc(String(t.id).slice(0, 8)) + '</span></li>';
      }).join('') : '<li class="picker-empty">No matches</li>';
      Array.prototype.forEach.call(list.querySelectorAll('[data-pick]'), function (li) {
        li.addEventListener('click', function (e) {
          e.stopPropagation();
          var id = li.getAttribute('data-pick');
          closePop();
          onPick(id);
        });
      });
    }
    renderList('');
    input.addEventListener('click', function (e) { e.stopPropagation(); });
    input.addEventListener('input', function () { renderList(input.value.trim()); });
    placePop(pop, anchor);
  }
  // New-ticket Parent picker (Task 14) — reuses ticketPicker (Task 11) with an
  // empty exclude list since a brand-new ticket has no "self" to hide. The
  // chosen id lives in `newTicketParentId` and is mirrored into the hidden
  // #new-parent input, which saveOverlay reads when posting `create`.
  function renderNewParentField() {
    var box = el('newParentBox');
    if (!box) return;
    var hidden = el('new-parent');
    if (hidden) hidden.value = newTicketParentId || '';
    if (newTicketParentId) {
      var found = null, list = state.tickets || [];
      for (var i = 0; i < list.length; i++) { if (list[i].id === newTicketParentId) { found = list[i]; break; } }
      var label = found ? found.title : ('#' + String(newTicketParentId).slice(0, 8));
      box.innerHTML = '<span class="rel-item"><span class="rel-link">' + esc(label) + '</span>' +
        '<button type="button" class="rel-x" data-act="clearnewparent" id="newParentClear" title="Remove parent">' + ic('remove') + '</button></span>';
      var clear = el('newParentClear');
      if (clear) clear.onclick = function (e) { e.stopPropagation(); newTicketParentId = null; renderNewParentField(); };
    } else {
      // data-act marks this as an action trigger so the global outside-click
      // handler (which closes any open popover) doesn't treat the click that
      // opens ticketPicker as an "outside" click and immediately close it.
      box.innerHTML = '<button type="button" class="rel-add" data-act="addnewparent" id="newParentBtn" title="Add parent">' + ic('add') + 'parent</button>';
      var btn = el('newParentBtn');
      if (btn) btn.onclick = function (e) {
        e.stopPropagation();
        ticketPicker(btn, [], function (pickedId) {
          newTicketParentId = pickedId;
          renderNewParentField();
        });
      };
    }
  }
  // The single choke point where a card's column/state change is committed —
  // reached both by dropping a pointer-drag (onBoardMouseUp) and by picking a
  // column from the "⇄" move popover. Gating the blocked-drag policy here
  // (rather than only in the drag-drop handler) means both interaction paths
  // get the same warning/block behavior for free.
  function moveTo(id, colKey) {
    var col = null; COLUMNS.forEach(function (c) { if (c.key === colKey) col = c; });
    if (!col) return;
    var byId = indexById(state.tickets);
    var t = byId[id];
    if (!t) return;
    if (col.states.indexOf(t.state) >= 0) return; // already in that column's state group — no-op
    var warning = '';
    if (blockedState(t, byId) === 'blocked') {
      var policy = cfg.blockedDragPolicy;
      if (policy === 'BLOCK') {
        console.warn('Move blocked: "' + t.title + '" has an open dependency.');
        return;
      }
      if (policy === 'WARN') {
        var openBlocker = (t.dependsOn || []).map(function (bid) { return byId[bid]; })
          .filter(function (b) { return b && !isDone(b); })[0];
        // VS Code webviews ignore window.confirm (no allow-modals), so the
        // question rides on the message and the host asks natively.
        warning = 'This ticket is blocked' + (openBlocker ? ' by "' + openBlocker.title + '"' : '') + ' \u2014 move anyway?';
      }
      // policy === 'ALLOW' (or unrecognized) falls through silently.
    }
    post(warning ? { command: 'setState', id: id, value: col.drop, confirm: warning }
                 : { command: 'setState', id: id, value: col.drop });
  }
  function openMovePopover(card, anchor) {
    if (togglePop(anchor)) return;
    closePop();
    var id = card.getAttribute('data-id');
    var t = null; (state.tickets || []).forEach(function (x) { if (x.id === id) t = x; });
    var curKey = t ? columnForTicket(t).key : null;
    var pop = document.createElement('div'); pop.className = 'popover';
    pop.innerHTML = COLUMNS.filter(function (c) { return c.key !== curKey; })
      .map(function (c) { return '<button class="pop-item" data-col="' + c.key + '">' + esc(c.label) + '</button>'; }).join('');
    Array.prototype.forEach.call(pop.querySelectorAll('.pop-item'), function (b) {
      b.addEventListener('click', function (e) { e.stopPropagation(); moveTo(id, b.getAttribute('data-col')); closePop(); });
    });
    placePop(pop, anchor);
  }
  // --- ticket-actions:begin ---
  // One action list per Ticket (ticket `47315b`, stories 7-21 of spec `82b07e`), shared by
  // the kebab (⋮) and the right-click menu so the two can never drift apart. The block is
  // evaluated on its own by test/page.contextMenu.test.ts.
  //
  // Resolve the row/card element for a ticket id, or a stand-in exposing getAttribute('data-id'):
  // the open*Popover(card, anchor) functions only read data-id off their card argument.
  function cardFor(id) {
    var found = document.querySelector('[data-id="' + id + '"]');
    if (found) return found;
    return { getAttribute: function (k) { return k === 'data-id' ? id : null; } };
  }
  // A fake anchor at a cursor point: placePop only reads getBoundingClientRect() and may call
  // focus()/setAttribute(), so the follow-on popovers position at the mouse. placePop drops a
  // popover 4px below its anchor, so the rect sits 4px above the point to land on it. Closing
  // the menu hands focus back to [returnTo], the row or card that was right-clicked.
  function pointAnchor(x, y, returnTo) {
    return {
      getBoundingClientRect: function () {
        return { left: x, top: y, right: x, bottom: y - 4, width: 0, height: 0, x: x, y: y };
      },
      focus: function () { if (returnTo && returnTo.focus) returnTo.focus(); },
      setAttribute: function () {},
      removeAttribute: function () {}
    };
  }
  // One icon+label button per action, a thin separator between groups, danger styling for the
  // destructive item. The caller positions it with placePop(node, anchor).
  function renderActionMenu(actions) {
    var pop = document.createElement('div');
    pop.className = 'popover menu';
    var html = '', prevGroup = null;
    actions.forEach(function (a, i) {
      if (prevGroup !== null && a.group !== prevGroup) html += '<div class="pop-sep" role="separator"></div>';
      prevGroup = a.group;
      html += '<button type="button" class="pop-item' + (a.group === 'danger' ? ' danger' : '') + '" data-i="' + i + '">' +
        ic(a.icon) + esc(a.label) + '</button>';
    });
    pop.innerHTML = html;
    Array.prototype.forEach.call(pop.querySelectorAll('.pop-item'), function (b, i) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        closePop();
        actions[i].run();
      });
    });
    return pop;
  }
  // Each action: { label, icon, run, group }, group in 'open' | 'field' | 'rel' | 'danger'
  // (separators fall between groups; 'danger' is styled destructive). `anchor` is what the
  // follow-on pickers and popovers position against. id/value direction matters here: getting it
  // backwards mutates the wrong ticket.
  //   - Add sub-issue: the PICKED ticket becomes t's child, so the picked id is the `id` in
  //     setParent and t.id is the `value` (new parent).
  //   - Set parent: t itself is reparented, so t.id is the `id` and the picked ticket is the
  //     `value`.
  //   - Add dependency: t is the ticket gaining a dependency, so t.id is the `id` and the picked
  //     ticket is the `value` (the thing depended on).
  function ticketActions(t, anchor) {
    var descIds = descendantIds(t);
    var ancIds = ancestorIds(t);
    var card = cardFor(t.id);
    var actions = [
      { group: 'open', label: 'Open', icon: 'show', run: function () { openFromMenu(t.id); } },
      { group: 'field', label: 'Change status…', icon: 'move', run: function () { openMovePopover(card, anchor); } },
      { group: 'field', label: 'Assign…', icon: 'assignee', run: function () { openAssignPopover(card, anchor); } },
      { group: 'field', label: 'Set priority…', icon: 'priority', run: function () { openPriorityPopover(card, anchor); } },
      { group: 'field', label: 'Set points…', icon: 'points', run: function () { openPointsPopover(card, anchor); } },
      { group: 'rel', label: 'Add sub-issue…', icon: 'subtree', run: function () {
        // Picked becomes t's child: exclude t's ancestors (picking one would cycle) plus
        // descendants (already nested, a no-op reparent).
        ticketPicker(anchor, [t.id].concat(descIds).concat(ancIds), function (pickedChildId) {
          post({ command: 'setParent', id: pickedChildId, value: t.id });
        });
      } },
      { group: 'rel', label: 'Set parent…', icon: 'parent', run: function () {
        // t is reparented onto the picked ticket: exclude t's descendants (picking one as t's
        // new parent would create a cycle).
        ticketPicker(anchor, [t.id].concat(descIds), function (pickedParentId) {
          post({ command: 'setParent', id: t.id, value: pickedParentId });
        });
      } },
      { group: 'rel', label: 'Add dependency…', icon: 'link', run: function () {
        ticketPicker(anchor, [t.id].concat(t.dependsOn || []), function (pickedDepId) {
          post({ command: 'addDep', id: t.id, value: pickedDepId });
        });
      } }
    ];
    if (t.parent) {
      actions.push({ group: 'rel', label: 'Remove from parent', icon: 'promote', run: function () {
        post({ command: 'setParent', id: t.id, value: '' });
      } });
    }
    // Destructive and last; the host confirms before deleting (ticket `4f1eae`).
    actions.push({ group: 'danger', label: 'Delete ticket…', icon: 'trash', run: function () {
      post({ command: 'deleteTicket', id: t.id });
    } });
    return actions;
  }
  // Kebab (⋮): the full list, anchored under the button; toggles closed on a repeat click.
  function kebabMenu(anchor, t) {
    if (togglePop(anchor)) return;
    closePop();
    placePop(renderActionMenu(ticketActions(t, anchor)), anchor);
  }
  // Right-click (also the Menu key / Shift+F10, which reports no pointer position and so falls
  // back to the row's own corner): the same list at the cursor. Acts on the right-clicked
  // Ticket, never on the Selection, and leaves the Selection alone (only Open changes it).
  // Rows and cards are the only places that suppress the native menu.
  function contextMenu(e, t) {
    e.preventDefault();
    closePop();
    var x = e.clientX, y = e.clientY, row = e.currentTarget;
    if (!x && !y && row && row.getBoundingClientRect) {
      var r = row.getBoundingClientRect(); x = r.left + 8; y = r.bottom;
    }
    var anchor = pointAnchor(x, y, row);
    placePop(renderActionMenu(ticketActions(t, anchor)), anchor);
  }
  // Wire a row or card to the right-click menu for the Ticket [id]; looked up at click time so a
  // Ticket gone from the list opens nothing.
  function bindContextMenu(node, id) {
    node.addEventListener('contextmenu', function (e) {
      var t = ticketById(id);
      if (t) contextMenu(e, t);
    });
  }
  // --- ticket-actions:end ---
  // --- split:begin ---
  // List/detail split (ticket `3662f8`, stories 22-33 of spec `82b07e`): the list's share of #layout is wide with
  // no Selection and narrow with one; each ratio is retuned by dragging the #splitter while in that
  // state and kept for the session only (the view retains its context while hidden).
  var SPLIT_LIST_MIN = 220, SPLIT_DETAIL_MIN = 260;
  var listWideW = 0.70, listNarrowW = 0.44;
  // Keep both panes at their minimum width; when the container cannot fit both, the list minimum wins.
  function clampFrac(frac, width) {
    if (!(width > 0)) return frac;
    var lo = SPLIT_LIST_MIN / width, hi = 1 - SPLIT_DETAIL_MIN / width;
    if (hi < lo) return lo;
    return Math.min(hi, Math.max(lo, frac));
  }
  function hasSelection() { return !!state.selectedId; }
  function rememberListFrac(frac) { if (hasSelection()) listNarrowW = frac; else listWideW = frac; }
  // Size the list to [frac] of #layout, clamped to both minimums; returns the applied fraction.
  function setListFrac(frac) {
    var r = el('layout').getBoundingClientRect();
    if (!r.width) return null;
    frac = clampFrac(frac, r.width);
    el('list').style.width = (frac * 100) + '%';
    return frac;
  }
  function applyListWidth() {
    if (view.mode === 'list') setListFrac(hasSelection() ? listNarrowW : listWideW);
  }
  // Esc clears the Selection only in list view, with a Selection, while not typing. The caller has
  // already stood down when an overlay, popover or menu owns the key.
  function escapeDeselects(ctx) {
    return ctx.listView && ctx.hasSelection && !ctx.typing;
  }
  // Drop the Selection (never the Current Ticket) and tell the host to stop following its detail.
  function clearSelection() {
    state.selectedId = null; state.detailTicket = null; state.detailHistory = null;
    post({ command: 'closeDetail' });
    renderList();
    renderDetail(el('detail'));
    applyListWidth();
  }
  // --- split:end ---
  // Make [id] the Selection and show its detail, then put focus back on its freshly-created row
  // (renderList rebuilds the nodes) so a keyboard Enter does not drop focus to <body>.
  function selectTicket(id) {
    state.selectedId = id; post({ command: 'show', id: id }); renderList();
    var again = el('list').querySelector('li.row[data-id="' + id + '"]');
    if (again) again.focus();
  }
  // Open a Ticket from a menu action: the in-board drawer on the board, the Selection in the
  // list (same as clicking the row).
  function openFromMenu(id) {
    if (document.querySelector('.bcard[data-id="' + id + '"]')) { openCardDetail(id); return; }
    selectTicket(id);
  }

  // Pointer-based drag (NOT HTML5 draggable — that enters a native drag loop
  // that freezes the JCEF browser). mousedown on a card body arms md; the
  // document-level move/up handlers (installed once) promote it to a drag past
  // a small threshold, follow with a ghost, highlight the column under the
  // cursor, and drop via moveTo. A press without drag opens the detail.
  function openCardDetail(id) {
    restoreFocusTo = document.activeElement;
    state.selectedId = id; boardDetailOpen = true; post({ command: 'show', id: id });
  }
  // Drop target under the pointer: a flat-board column (`.bcol`) or, in the
  // "Group by epic" swimlane layout, a lane cell (`.lane-cell`). Both carry a
  // `data-col` attribute so the caller doesn't need to know which mode is active.
  function dropTargetAt(x, y) {
    var under = document.elementFromPoint(x, y);
    return under && under.closest ? under.closest('.bcol, .lane-cell') : null;
  }
  function onBoardMouseMove(e) {
    if (!md) return;
    if (!md.dragging) {
      if (Math.abs(e.clientX - md.x) + Math.abs(e.clientY - md.y) < 5) return;
      md.dragging = true; closePop(); md.el.classList.add('dragging');
      document.body.style.userSelect = 'none';
      var g = md.el.cloneNode(true); g.className = 'bcard drag-ghost';
      g.style.width = md.el.offsetWidth + 'px';
      document.body.appendChild(g); md.ghost = g;
    }
    if (md.ghost) { md.ghost.style.left = (e.clientX + 10) + 'px'; md.ghost.style.top = (e.clientY + 10) + 'px'; }
    var col = dropTargetAt(e.clientX, e.clientY);
    if (col !== md.col) {
      if (md.col) md.col.classList.remove('drop-hot');
      md.col = col; if (col) col.classList.add('drop-hot');
    }
  }
  // Tear down any in-flight drag (ghost, highlight, text-select lock). Returns
  // the drag record so callers can act on a completed drop.
  function teardownDrag() {
    if (!md) return null;
    var m = md; md = null;
    document.body.style.userSelect = '';
    if (m.ghost && m.ghost.parentNode) m.ghost.parentNode.removeChild(m.ghost);
    if (m.col) m.col.classList.remove('drop-hot');
    if (m.el) m.el.classList.remove('dragging');
    return m;
  }
  function onBoardMouseUp(e) {
    var m = teardownDrag(); if (!m) return;
    if (m.dragging) {
      var col = dropTargetAt(e.clientX, e.clientY);
      if (col) moveTo(m.id, col.getAttribute('data-col'));
    } else {
      openCardDetail(m.id); // a press without drag = open detail
    }
  }
  // Safety net: if the button is released outside the browser component or the
  // window loses focus mid-drag, mouseup never fires — cancel the drag (no drop)
  // so no ghost leaks and text selection is restored.
  function cancelDrag() { teardownDrag(); }

  // --- list drag-to-nest (Task 13) ---
  // Pointer-events only (NOT HTML5 draggable/dragstart/dataTransfer) — same
  // reason as the board drag above: native DnD freezes the JCEF browser.
  // Mirrors md/onBoardMouseMove/onBoardMouseUp/teardownDrag/cancelDrag above,
  // keyed off its own `ld` record so list and board drags never collide.
  // Drop target under the pointer: a row (`li.row[data-id]`) inside #list, the
  // list container itself (empty space — un-parent), or null when the pointer
  // is outside the list entirely (no-op).
  function listDropTargetAt(x, y) {
    var listEl = el('list'); if (!listEl) return null;
    var under = document.elementFromPoint(x, y); if (!under) return null;
    var row = under.closest ? under.closest('li.row[data-id]') : null;
    if (row && listEl.contains(row)) return { row: row };
    if (under === listEl || listEl.contains(under)) return { row: null };
    return null;
  }
  function onListMouseMove(e) {
    if (!ld) return;
    if (!ld.dragging) {
      if (Math.abs(e.clientX - ld.x) + Math.abs(e.clientY - ld.y) < 5) return;
      ld.dragging = true; closePop(); ld.el.classList.add('dragging');
      document.body.style.userSelect = 'none';
      var g = ld.el.cloneNode(true); g.className = 'row drag-ghost';
      g.style.width = ld.el.offsetWidth + 'px';
      document.body.appendChild(g); ld.ghost = g;
    }
    if (ld.ghost) { ld.ghost.style.left = (e.clientX + 10) + 'px'; ld.ghost.style.top = (e.clientY + 10) + 'px'; }
    var target = listDropTargetAt(e.clientX, e.clientY);
    // Cycle guard applies to the hover highlight too: never light up the
    // dragged row itself or one of its own descendants as a valid target.
    var row = (target && target.row && target.row !== ld.el &&
        ld.forbidden.indexOf(target.row.getAttribute('data-id')) < 0) ? target.row : null;
    if (row !== ld.overRow) {
      if (ld.overRow) ld.overRow.classList.remove('drop-into');
      ld.overRow = row; if (row) row.classList.add('drop-into');
    }
    var listEl = el('list');
    if (listEl) listEl.classList.toggle('list-drop-into', !!(target && !target.row));
  }
  function teardownListDrag() {
    if (!ld) return null;
    var m = ld; ld = null;
    document.body.style.userSelect = '';
    if (m.ghost && m.ghost.parentNode) m.ghost.parentNode.removeChild(m.ghost);
    if (m.overRow) m.overRow.classList.remove('drop-into');
    if (m.el) m.el.classList.remove('dragging');
    var listEl = el('list'); if (listEl) listEl.classList.remove('list-drop-into');
    return m;
  }
  function onListMouseUp(e) {
    var m = teardownListDrag(); if (!m) return;
    if (!m.dragging) return; // press+release with no movement — the row's own click handler opens it
    listJustDragged = true; // swallow the click DOM fires next, so a drag never re-triggers openRow
    var target = listDropTargetAt(e.clientX, e.clientY);
    if (!target) return; // released outside the list entirely — no-op
    if (target.row) {
      var targetId = target.row.getAttribute('data-id');
      if (targetId && targetId !== m.id && m.forbidden.indexOf(targetId) < 0) {
        post({ command: 'setParent', id: m.id, value: targetId });
      }
    } else {
      post({ command: 'setParent', id: m.id, value: '' }); // empty list area — un-parent
    }
  }
  // Safety net mirroring cancelDrag(): window blur / mouseleave mid-drag never
  // fires mouseup, so cancel without dropping to avoid a stuck ghost/highlight.
  function cancelListDrag() { teardownListDrag(); }

  function wireBoard() {
    var board = el('board'); if (!board) return;
    Array.prototype.forEach.call(board.querySelectorAll('.bcard'), function (card) {
      card.addEventListener('mousedown', function (e) {
        if (e.button !== 0) return;
        if (e.target.closest('[data-act]')) return;      // chips handle their own clicks
        md = { id: card.getAttribute('data-id'), el: card, x: e.clientX, y: e.clientY, dragging: false, ghost: null, col: null };
      });
      card.addEventListener('keydown', function (e) {
        if (e.target.closest('[data-act]')) return;      // let chip buttons handle their own keys
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openCardDetail(card.getAttribute('data-id')); }
      });
      var asg = card.querySelector('[data-act="assign"]');
      if (asg) asg.addEventListener('click', function (e) { e.stopPropagation(); openAssignPopover(card, asg); });
      var pts = card.querySelector('[data-act="points"]');
      if (pts) pts.addEventListener('click', function (e) { e.stopPropagation(); openPointsPopover(card, pts); });
      var mv = card.querySelector('[data-act="move"]');
      if (mv) mv.addEventListener('click', function (e) { e.stopPropagation(); openMovePopover(card, mv); });
      var pri = card.querySelector('[data-act="pri"]');
      if (pri) pri.addEventListener('click', function (e) { e.stopPropagation(); openPriorityPopover(card, pri); });
      var keb = card.querySelector('[data-act="kebab"]');
      if (keb) {
        // The card's own mousedown handler above already skips arming a drag
        // for any [data-act] target, but stop propagation explicitly too —
        // pressing the kebab must never start a pointer-drag on the card.
        keb.addEventListener('mousedown', function (e) { e.stopPropagation(); });
        keb.addEventListener('click', function (e) {
          e.stopPropagation();
          var t = ticketById(card.getAttribute('data-id'));
          if (t) kebabMenu(keb, t);
        });
      }
      bindContextMenu(card, card.getAttribute('data-id'));
      // ⊟ sub-issue badge → drill the board down to this parent's subtree.
      var sub = card.querySelector('[data-act="subtree"]');
      if (sub) {
        sub.addEventListener('mousedown', function (e) { e.stopPropagation(); });
        sub.addEventListener('click', function (e) { e.stopPropagation(); drillTo(sub.getAttribute('data-sub')); });
      }
    });
  }

  // Sub-issue drill-down (Task 6 Step 4). Clicking a ⊟ badge narrows the view
  // to that parent's subtree; a breadcrumb chip clears it. Single level.
  function drillTo(id) {
    if (!id) return;
    state.subtreeFilter = id;
    // Ensure the parent's children are visible in tree-mode list right away.
    if (state.collapsed) state.collapsed[id] = false;
    render();
  }
  function renderSubtreeCrumb() {
    var c = el('subtreeCrumb'); if (!c) return;
    var id = state.subtreeFilter;
    var parent = id ? indexById(state.tickets)[id] : null;
    // Stale filter (parent deleted / not in current root) — drop it silently.
    if (!parent) {
      if (id) state.subtreeFilter = null;
      c.classList.add('hidden'); c.innerHTML = ''; return;
    }
    var n = (parent.children || []).length;
    c.classList.remove('hidden');
    c.innerHTML = '<span class="crumb-chip">' +
      '<span class="crumb-label">' + esc(parent.title) + '</span>' +
      '<span class="crumb-sep" aria-hidden="true">▸</span>' +
      '<span class="crumb-n">' + n + (n === 1 ? ' sub-issue' : ' sub-issues') + '</span>' +
      '<button type="button" class="crumb-x" aria-label="Clear sub-issue filter" title="Clear filter">' + ic('remove') + '</button>' +
    '</span>';
    var x = c.querySelector('.crumb-x');
    if (x) x.onclick = function (e) { e.stopPropagation(); state.subtreeFilter = null; render(); };
  }
  function renderBanner() {
    var b = el('banner'); if (!b) return;
    if (state.error) {
      // Error state: message plus a Reload button (rebuilds the page and reloads the tickets).
      b.textContent = state.error + ' ';
      var r = document.createElement('button');
      r.type = 'button'; r.className = 'tbtn'; r.id = 'btnReload'; r.textContent = 'Reload';
      r.title = 'Reload the view'; r.onclick = function () { post({ command: 'reloadView' }); };
      b.appendChild(r);
    } else b.textContent = '';
  }
  function renderRoots() {
    var sel = el('rootSelect'); if (!sel) return; sel.innerHTML = '';
    var roots = state.roots || [];
    roots.forEach(function (r) {
      var o = document.createElement('option'); o.value = r; o.textContent = r;
      if (r === state.activeRoot) o.selected = true; sel.appendChild(o);
    });
    // Single root (the common case) needs no switcher — keep the row clean.
    sel.classList.toggle('hidden', roots.length <= 1);
  }
  // One-click "assigned to me" toggle. It's a shortcut into the same @me
  // assignee filter the dropdown exposes, so it only means anything when we know
  // who "me" is (git config user.email probed); otherwise it stays hidden.
  function renderMineToggle() {
    var b = el('btnMine'); if (!b) return;
    if (!state.currentUser) { b.classList.add('hidden'); return; }
    b.classList.remove('hidden');
    var on = view.assignee === '@me';
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  // Count of active narrowing filters that live inside the Filters popover, so
  // a collapsed filter is never silently forgotten. Status/search are visible
  // on the primary row; sort orders rather than filters — all excluded.
  function renderFilterBadge() {
    var b = el('filtersCount'); if (!b) return;
    var n = (view.assignee ? 1 : 0) + (view.tag ? 1 : 0) + (view.milestone ? 1 : 0);
    if (n) { b.textContent = n; b.classList.remove('hidden'); }
    else { b.textContent = ''; b.classList.add('hidden'); }
  }
  function renderStatusSeg() {
    var seg = el('statusSeg'); if (!seg) return;
    Array.prototype.forEach.call(seg.querySelectorAll('button'), function (b) {
      var on = (b.getAttribute('data-status') || '') === view.status;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function renderFacets() {
    // assignee options
    var aSel = el('assigneeSel');
    if (aSel) {
      // if @me was selected but the current repo has no user.email, don't leave
      // the filter set to an option that won't render (label/filter would desync)
      if (!state.currentUser && view.assignee === '@me') view.assignee = '';
      var cur = view.assignee;
      var seen = {}; var emails = [];
      (state.tickets || []).forEach(function (t) {
        if (t.assigned && !seen[t.assigned]) { seen[t.assigned] = 1; emails.push(t.assigned); }
      });
      emails.sort();
      var meOpt = state.currentUser ? '<option value="@me">Me</option>' : '';
      aSel.innerHTML = '<option value="">Anyone</option>' + meOpt + '<option value="@none">Unassigned</option>' +
        emails.map(function (e) { return '<option value="' + esc(e) + '">' + esc(e) + '</option>'; }).join('');
      aSel.value = cur;
    }
    // tag options
    var tSel = el('tagFilter');
    if (tSel) {
      var curT = view.tag; var seenT = {}; var tags = [];
      (state.tickets || []).forEach(function (t) {
        (t.tags || []).forEach(function (x) { if (!seenT[x]) { seenT[x] = 1; tags.push(x); } });
      });
      tags.sort();
      tSel.innerHTML = '<option value="">Any tag</option>' +
        tags.map(function (x) { return '<option value="' + esc(x) + '">' + esc(x) + '</option>'; }).join('');
      tSel.value = curT;
    }
    // milestone options
    var mSel = el('milestoneFilter');
    if (mSel) {
      var curM = view.milestone; var seenM = {}; var mils = [];
      (state.tickets || []).forEach(function (t) {
        if (t.milestone && !seenM[t.milestone]) { seenM[t.milestone] = 1; mils.push(t.milestone); }
      });
      mils.sort();
      mSel.innerHTML = '<option value="">Any milestone</option>' +
        mils.map(function (x) { return '<option value="' + esc(x) + '">' + esc(x) + '</option>'; }).join('');
      mSel.value = curM;
    }
    // saved views (action selector — always resets to the placeholder)
    var vSel = el('savedViewSel');
    if (vSel) {
      var views = state.savedViews || [];
      vSel.innerHTML = '<option value="">Saved view…</option>' +
        views.map(function (v, i) { return '<option value="' + i + '">' + esc(v.name) + '</option>'; }).join('');
      vSel.value = '';
    }
    // delete-view button is only actionable when there are views to delete
    var delBtn = el('btnDelView');
    if (delBtn) delBtn.disabled = !(state.savedViews || []).length;
  }

  // Translate a saved view's ti-flag filter set into the client-side `view`
  // object. Only dimensions the toolbar can display are honored, so every
  // applied filter stays visible in a control: a specific --state collapses to
  // its open/closed status category; --milestone has no ti-list flag, so it is
  // cleared. Then re-render so all controls reflect the applied view.
  // The Status `ti` reports for Tickets in `st`, read off the loaded Tickets (the
  // page keeps no State-to-Status table); '' (no Status filter) when none is loaded.
  function statusForState(st) {
    var list = state.tickets || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].state === st && statusOf(list[i]) !== 'unknown') return statusOf(list[i]);
    }
    return '';
  }
  function applySavedView(v) {
    if (!v) return;
    if (v.state) view.status = statusForState(v.state);
    else if (v.status === 'open' || v.status === 'closed') view.status = v.status;
    else view.status = '';
    view.tag = v.tag || '';
    view.assignee = v.assigned || '';
    view.search = v.search || '';
    view.milestone = '';
    if (v.order) {
      var parts = v.order.split('.');
      var known = { created: 1, state: 1, points: 1, priority: 1, assigned: 1, title: 1 };
      if (known[parts[0]]) {
        view.sortKey = parts[0];
        if (parts[1] === 'asc' || parts[1] === 'desc') view.sortDir = parts[1];
      }
    }
    // render() re-syncs the status segment and facet selects from `view`, but
    // not the free-text search box or the sort controls — do those here.
    var sb = el('searchBox'); if (sb) sb.value = view.search;
    var sk = el('sortKey'); if (sk) sk.value = view.sortKey;
    var sd = el('sortDir');
    if (sd) { sd.setAttribute('data-dir', view.sortDir); sd.textContent = view.sortDir === 'asc' ? '↑' : '↓'; }
    render();
  }
  function renderList() {
    if (ld) cancelListDrag(); // a background re-render mid-drag would detach the dragged node
    var ul = el('list'); if (!ul) return;
    applyListWidth();
    var prevScroll = ul.scrollTop;
    ul.innerHTML = '';
    var rows = applyView(state.tickets, view);
    if (!rows.length) {
      var empty = document.createElement('li');
      empty.className = 'list-empty'; empty.textContent = 'No tickets match';
      ul.appendChild(empty); return;
    }
    var byId = indexById(state.tickets);
    var flat = state.listMode === 'flat';
    var nodes = flat
      ? rows.map(function (t) { return { t: t, depth: 0, hasKids: false, collapsed: false }; })
      : treeOrder(rows, byId);
    nodes.forEach(function (node) {
      var t = node.t;
      var li = document.createElement('li');
      var selected = t.id === state.selectedId;
      var bs = blockedState(t, byId);
      li.className = 'row' + (selected ? ' sel' : '') + (isDone(t) ? ' done' : '') + (bs === 'blocked' ? ' blocked' : '');
      li.style.paddingLeft = (10 + node.depth * 16) + 'px';
      li.setAttribute('role', 'option');
      li.setAttribute('tabindex', '0');
      li.setAttribute('data-id', t.id);
      li.setAttribute('aria-selected', selected ? 'true' : 'false');
      var label = t.title + (t.state ? ', ' + t.state : '') +
        (t.assigned ? ', assigned ' + t.assigned : ', unassigned') +
        (t.priority ? ', priority ' + t.priority : '') +
        (t.points ? ', ' + t.points + ' points' : '');
      li.setAttribute('aria-label', label);
      // disclosure triangle (tree mode, parent with children); an empty
      // spacer otherwise so every row keeps the same grid alignment.
      var disc = (!flat && node.hasKids)
        ? '<span class="disc" data-disc="' + esc(t.id) + '" role="button" aria-hidden="true">' +
            (node.collapsed ? '▶' : '▼') + '</span>'
        : '<span class="disc empty" aria-hidden="true"></span>';
      var idShort = String(t.id || '').slice(0, 4);
      li.innerHTML = disc +
        '<span class="st" aria-hidden="true">' + dot(t) + '</span>' +
        '<span class="main"><div class="title">' + esc(t.title) + relBadges(t, byId) + '</div>' +
          '<div class="sub"><span class="id copyid" title="Double-click to copy id" data-copy="' + esc(t.id) + '">#' + esc(idShort) + '</span>' + chip(t.state) +
            (t.milestone ? '<span>· ' + esc(t.milestone) + '</span>' : '') +
            dateSpan(t.createdAt) +
            // Priority / assignee / points / status quick-actions (ticket `01eea3`) ride the
            // sub-line so the title keeps the full first line; each has its own aria-label on
            // top of the row's summary one.
            '<span class="lactions">' + rowChipsHtml(t) + '</span></div></span>' +
        // The right column keeps only the ✓ close and ⋮ kebab, both real controls. Close is always
        // present so the kebab never shifts; it is disabled once the ticket is closed.
        '<span class="right">' +
          (statusOf(t) === 'open'
            ? '<button type="button" class="kebab rowclose" data-act="close" aria-label="Close ticket" title="Close ticket">' + ic('close') + '</button>'
            : '<button type="button" class="kebab rowclose" data-act="close" disabled aria-label="Already closed" title="Already closed">' + ic('close') + '</button>') +
          '<button type="button" class="kebab" data-act="kebab" aria-label="Relationship actions" title="Relationship actions">' + ic('kebab') + '</button></span>';
      // renderList() rebuilds every row, so after selecting we re-focus the
      // freshly-created node for this ticket — otherwise a keyboard Enter drops
      // focus to <body> and the user loses their place.
      function openRow() { selectTicket(t.id); }
      // A parent badge (⊟/↳, from relBadges) navigates to that related
      // ticket instead of opening/selecting the current row.
      function goToRelated(id) {
        state.selectedId = id; post({ command: 'show', id: id }); renderList();
        var again = ul.querySelector('li.row[data-id="' + id + '"]');
        if (again) again.focus();
      }
      li.onclick = openRow;
      li.onkeydown = function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openRow(); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); if (li.nextElementSibling) li.nextElementSibling.focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); if (li.previousElementSibling) li.previousElementSibling.focus(); }
        else if (e.key === 'ArrowLeft' && !flat && node.hasKids && !node.collapsed) {
          e.preventDefault(); state.collapsed[t.id] = true; renderList();
        } else if (e.key === 'ArrowRight' && !flat && node.hasKids && node.collapsed) {
          e.preventDefault(); state.collapsed[t.id] = false; renderList();
        }
      };
      var dEl = li.querySelector('[data-disc]');
      if (dEl) dEl.onclick = function (e) {
        e.stopPropagation(); state.collapsed[t.id] = !state.collapsed[t.id]; renderList();
      };
      var relEl = li.querySelector('[data-rel]');
      if (relEl) relEl.onclick = function (e) {
        e.stopPropagation(); goToRelated(relEl.getAttribute('data-rel'));
      };
      // The ⊟ sub-issue badge drills the view down to this parent's subtree.
      var subEl = li.querySelector('[data-act="subtree"]');
      if (subEl) {
        subEl.onclick = function (e) { e.stopPropagation(); drillTo(subEl.getAttribute('data-sub')); };
        subEl.onkeydown = function (e) {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); drillTo(subEl.getAttribute('data-sub')); }
        };
      }
      var kebabBtn = li.querySelector('[data-act="kebab"]');
      if (kebabBtn) kebabBtn.onclick = function (e) {
        e.stopPropagation(); kebabMenu(kebabBtn, t);
      };
      bindContextMenu(li, t.id);
      var closeEl = li.querySelector('[data-act="close"]');
      if (closeEl) closeEl.onclick = function (e) {
        e.stopPropagation(); post({ command: 'close', id: t.id });
      };
      wireRowChips(li);
      // Arm a possible drag-to-nest (Task 13). Left button only; bail for the
      // kebab/other [data-act] controls and the disclosure triangle so they
      // keep handling their own clicks untouched. Actual dragging only starts
      // once onListMouseMove sees the pointer clear a small threshold — below
      // that this stays a normal click, handled by li.onclick above.
      li.addEventListener('mousedown', function (e) {
        if (e.button !== 0) return;
        if (e.target.closest('[data-act]')) return;
        if (e.target.closest('[data-disc]')) return;
        ld = {
          id: t.id, el: li, x: e.clientX, y: e.clientY, dragging: false, ghost: null, overRow: null,
          forbidden: [t.id].concat(descendantIds(t))
        };
      });
      ul.appendChild(li);
    });
    ul.scrollTop = prevScroll;
  }
  // Resolve a relation id to a clickable chip. Falls back to a short id when
  // the target isn't in the currently loaded ticket list (filtered/closed).
  function relLink(id) {
    var found = null, list = state.tickets || [];
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) { found = list[i]; break; } }
    var label = found ? found.title : ('#' + String(id).slice(0, 8));
    // A status dot and the State in the tooltip when the target is loaded (ticket `c5af65`).
    var tip = found && found.state ? ' title="' + esc(found.state) + '"' : '';
    return (found ? dot(found) : '') + '<button class="rel-link" data-rel="' + esc(id) + '"' + tip + '>' + esc(label) + '</button>';
  }
  // Recursive sub-issue tree (the `subissues` array `ti show` emits, ticket `c5af65`). Nodes
  // carry no Status, so the dot is the open one in the State's colour; only top-level nodes
  // get the unlink button, wired after injection like the flat row's.
  function subtreeNodes(nodes, topLevel) {
    return '<ul class="subtree">' + nodes.map(function (n) {
      var x = topLevel
        ? '<button type="button" class="rel-x" data-unlink-child="' + esc(n.id) + '" title="Remove sub-issue">' + ic('remove') + '</button>'
        : '';
      var label = n.title || ('#' + String(n.id).slice(0, 8));
      return '<li>' + dot({ state: n.state, status: 'open' }) +
        '<button class="rel-link" data-rel="' + esc(n.id) + '"' + (n.state ? ' title="' + esc(n.state) + '"' : '') + '>' + esc(label) + '</button>' + x +
        (n.subissues && n.subissues.length ? subtreeNodes(n.subissues, false) : '') +
        '</li>';
    }).join('') + '</ul>';
  }
  // Build one labeled row for a group of relation ids; returns '' when empty.
  // Read-only — used for "Blocks", which is derived from other tickets'
  // dependsOn and has no direct unlink action of its own.
  function relRow(label, ids) {
    if (!ids || !ids.length) return '';
    return '<div class="rel-row"><span class="rel-lbl">' + esc(label) + '</span>' +
           '<span class="rel-items">' + ids.map(relLink).join('') + '</span></div>';
  }
  // Same as relRow, but each chip also gets a ✕ unlink control. xAttr(id)
  // returns the data-* attributes (as a string) that identify what that
  // particular ✕ should do — renderDetail wires the actual click handlers
  // after the HTML is injected, keyed off those attributes.
  function relRowEditable(label, ids, xAttr) {
    if (!ids || !ids.length) return '';
    var items = ids.map(function (id) {
      return '<span class="rel-item">' + relLink(id) +
        '<button type="button" class="rel-x" ' + xAttr(id) + ' title="Remove">' + ic('remove') + '</button></span>';
    }).join('');
    return '<div class="rel-row"><span class="rel-lbl">' + esc(label) + '</span>' +
           '<span class="rel-items">' + items + '</span></div>';
  }
  // Assemble the whole Relations section. Always renders (even with zero
  // relations) so the ＋ sub-issue / ＋ depends on affordances stay reachable.
  function relationsSection(t) {
    var parentIds = t.parent ? [t.parent] : [];
    // A Ticket from `ti show` carries the open-only `subissues` tree; one from the list has
    // only child ids, so it falls back to the flat row (ticket `c5af65`).
    var subRow = (t.subissues && t.subissues.length)
      ? '<div class="rel-row"><span class="rel-lbl">Sub-issues</span>' +
          '<div class="rel-items rel-tree">' + subtreeNodes(t.subissues, true) + '</div></div>'
      : relRowEditable('Sub-issues', t.children, function (id) {
          return 'data-unlink-child="' + esc(id) + '" title="Remove sub-issue"';
        });
    var rows =
      relRowEditable('Parent', parentIds, function () {
        return 'data-unlink-parent="' + esc(t.id) + '" title="Remove parent"';
      }) +
      subRow +
      relRowEditable('Depends on', t.dependsOn, function (id) {
        return 'data-unlink-dep="' + esc(id) + '" data-for="' + esc(t.id) + '" title="Remove dependency"';
      }) +
      relRow('Blocks', t.blocks);
    var actions = '<div class="rel-actions">' +
        '<button type="button" class="rel-add" data-act="addparent" data-addparent="' + esc(t.id) + '" title="Add sub-issue">' + ic('add') + 'sub-issue</button>' +
        '<button type="button" class="rel-add" data-act="adddep" data-adddep="' + esc(t.id) + '" title="Add dependency">' + ic('add') + 'depends on</button>' +
      '</div>';
    return '<div class="relations"><p class="lbl">Relations</p>' + rows + actions + '</div>';
  }
  // "2026-09-29T04:58:38Z" -> "2026-09-29 04:58". Tolerates missing/odd values (ticket `6c4b6d`).
  function fmtHistAt(s) {
    if (!s) return '';
    return String(s).replace('T', ' ').slice(0, 16);
  }
  // Ticket change history (ti history). Lazy: a "Show history" button requests it
  // from the backend, which replies with a 'history' message; once loaded for the
  // shown ticket, the entries render in place (ticket `6c4b6d`).
  function historySection(t) {
    var h = state.detailHistory;
    var body;
    if (!h || h.id !== t.id) {
      body = '<button type="button" class="tbtn histShow" data-histfor="' + esc(t.id) + '" title="Show history">' + ic('show') + 'Show history</button>';
    } else if (h.error) {
      body = '<span class="empty">Error: ' + esc(h.error) + '</span>';
    } else if (!h.entries.length) {
      body = '<span class="empty">No history.</span>';
    } else {
      body = '<div class="hist-list">' + h.entries.map(function (e) {
        return '<div class="hist-entry">' +
          '<span class="hist-at">' + esc(fmtHistAt(e.at)) + '</span>' +
          '<span class="hist-field">' + esc(e.field) + '</span>' +
          (e.operation ? '<span class="hist-op">' + esc(e.operation) + '</span>' : '') +
          (e.value ? '<span class="hist-val">' + esc(e.value) + '</span>' : '') +
          (e.email ? '<span class="hist-who">' + esc(e.email) + '</span>' : '') +
          '</div>';
      }).join('') + '</div>';
    }
    return '<div class="history"><p class="lbl">History</p>' + body + '</div>';
  }
  // Code URI (ti code, ticket `89bcec`): shown as monospace text (not a live
  // anchor — a navigating link would hijack the webview), with an inline set/clear input.
  function codeSection(t) {
    var cur = t.code
      ? '<span class="code-cur mono">' + esc(t.code) + '</span>'
      : '<span class="empty">No code link</span>';
    return '<div class="codeSec"><p class="lbl">Code</p>' + cur +
      '<div class="row-inline">' +
        '<input class="codeInput" type="text" placeholder="https://host/path:branch (blank clears)" value="' + esc(t.code || '') + '" />' +
        '<button type="button" class="tbtn codeSet" title="Set code field">' + ic('link') + 'Set</button>' +
      '</div></div>';
  }
  // Custom metadata (ti meta, ticket `89bcec`): key/value rows + an add form. "Clear" writes an
  // empty value (the CLI has no field-remove).
  function metaSection(t) {
    var m = t.meta || {};
    var keys = Object.keys(m);
    var rows = keys.map(function (k) {
      return '<div class="meta-row"><span class="meta-k">' + esc(k) + '</span>' +
        '<span class="meta-v">' + esc(m[k]) + '</span>' +
        '<button type="button" class="meta-del" data-metak="' + esc(k) + '" title="Clear field">' + ic('remove') + '</button></div>';
    }).join('');
    return '<div class="metaSec"><p class="lbl">Metadata</p>' +
      (rows || '<span class="empty">No metadata</span>') +
      '<div class="row-inline meta-add">' +
        '<input class="metaKey" type="text" placeholder="field" />' +
        '<input class="metaVal" type="text" placeholder="value" />' +
        '<button type="button" class="tbtn metaAdd" title="Add field">' + ic('add') + 'Add</button>' +
      '</div></div>';
  }
  // --- detail-stable:begin ---
  // Background refreshes leave the shown detail alone (ticket `d24805`, stories 34-38 of spec `82b07e`).
  // A state push never changes the Ticket the detail shows, so renderDetail skips the rebuild when the pane already shows
  // this signature. It covers the Ticket, its loaded history and the title + state of every Ticket it links to
  // by id (parent, children, dependsOn, blocks; status too, as the chip dot shows done), so a linked Ticket changing in the background still refreshes
  // the relation chips. The recursive subissues tree is embedded in the Ticket itself.
  function relDigest(t, byId) {
    var ids = [];
    if (t.parent) ids.push(t.parent);
    [t.children, t.dependsOn, t.blocks].forEach(function (arr) {
      if (arr) arr.forEach(function (id) { ids.push(id); });
    });
    return ids.map(function (id) {
      var x = byId[id];
      return id + ':' + (x ? (x.title || '') + '/' + (x.state || '') + '/' + (x.status || '') : '');
    }).join(',');
  }
  // The classed inputs and textareas of a detail pane, keyed so they can be matched across a rebuild:
  // the class list, plus an occurrence index when the same class list repeats.
  function detailFields(d) {
    var fields = {}, seen = {};
    Array.prototype.forEach.call(d.querySelectorAll('input, textarea'), function (f) {
      if (!f.className) return;
      var base = f.className.trim().split(/\s+/).join('.');
      var n = seen[base] = (seen[base] || 0) + 1;
      fields[n > 1 ? base + '#' + n : base] = f;
    });
    return fields;
  }
  // Which Ticket and content signature a pane shows; the pair always travels together.
  function paneShows(d, id, sig) {
    return d.getAttribute('data-detail-id') === id && d.getAttribute('data-detail-sig') === sig;
  }
  function paneShowsTicket(d, id) { return d.getAttribute('data-detail-id') === id; }
  function forgetDetail(d) {
    d.removeAttribute('data-detail-id'); d.removeAttribute('data-detail-sig');
  }
  function markDetail(d, id, sig) {
    d.setAttribute('data-detail-id', id); d.setAttribute('data-detail-sig', sig);
  }
  function detailSig(t, history, byId) {
    return JSON.stringify([t, history || null]) + '|' + relDigest(t, byId);
  }
  // --- detail-stable:end ---
  function renderDetail(target) {
    var d = target || el('detail'); if (!d) return;
    var t = state.detailTicket;
    if (!t) {
      d.innerHTML = '<div class="placeholder">Select a ticket</div>';
      forgetDetail(d);
      return;
    }
    // The signature is kept on the pane itself, so the list (#detail) and board (#detailCard) never read each other's.
    var sig = detailSig(t, state.detailHistory, indexById(state.tickets));
    if (paneShows(d, t.id, sig)) return;
    // Same Ticket, changed content (a new comment, loaded history): keep the scroll position and the unsent
    // text of every input/textarea (keyed by class) plus the focused field and caret. A different Ticket starts fresh.
    var sameTicket = paneShowsTicket(d, t.id);
    var keepScroll = sameTicket ? d.scrollTop : 0;
    var edits = null, editDefaults = null, focus = null;
    if (sameTicket) {
      edits = {}; editDefaults = {};
      var before = detailFields(d);
      Object.keys(before).forEach(function (key) {
        var f = before[key];
        edits[key] = f.value; editDefaults[key] = f.defaultValue;
        if (f === document.activeElement) focus = { key: key, start: f.selectionStart, end: f.selectionEnd };
      });
    }
    var idShort = String(t.id || '').slice(0, 8);
    var tags = (t.tags || []).map(function (x) { return '<span class="tag">' + esc(x) + '</span>'; }).join('');
    var cmts = (t.comments || []).map(commentHtml).join('');
    d.innerHTML =
      '<div class="d-head"><h2 class="copyid copyid-click" title="Click to copy title" data-copy-kind="title" data-copy="' + esc(t.title) + '">' + esc(t.title) + '</h2>' +
        '<div class="meta">' + chip(t.state) +
          '<span class="kv">id <b class="copyid copyid-click" title="Click to copy id" data-copy="' + esc(t.id) + '">#' + esc(idShort) + '</b></span>' +
          '<span class="kv">assignee <b>' + esc(t.assigned || '—') + '</b></span>' +
          '<span class="kv">points <b>' + esc(t.points || '–') + '</b></span>' +
          '<span class="kv">priority <b>' + esc(t.priority || '–') + '</b></span>' +
          '<span class="kv">milestone <b>' + esc(t.milestone || '—') + '</b></span>' +
          (function () {
            var r = relTime(t.createdAt);
            if (!r) return '';
            return '<span class="kv">created <b title="' + esc(r.full) + '">' + esc(r.rel) + '</b></span>' +
              (t.createdBy ? '<span class="kv">created by <b>' + esc(t.createdBy) + '</b></span>' : '');
          })() +
        '</div>' +
        (tags ? '<div class="tags">' + tags + '</div>' : '') +
      '</div>' +
      '<div class="d-body">' +
        '<p class="lbl">Description</p>' +
        '<div class="desc">' + (t.description ? mdish(t.description) : '<span class="empty">No description</span>') + '</div>' +
        relationsSection(t) +
        codeSection(t) +
        metaSection(t) +
        (cmts ? '<div class="cmts">' + cmts + '</div>' : '') +
        historySection(t) +
        '<div class="cmt-add">' +
          '<textarea class="cmtBox" rows="2" placeholder="Add a comment…"></textarea>' +
          '<div class="row-end"><button class="cmtSend tbtn primary" title="Add comment">' + ic('comment') + 'Comment</button></div>' +
        '</div>' +
      '</div>' +
      '<div class="actions">' +
        '<button class="abtn btnEdit" title="Edit ticket">' + ic('edit') + 'Edit…</button>' +
        '<button class="abtn btnCheckout" title="Checkout this ticket\'s branch">' + ic('checkout') + 'Checkout</button>' +
        // Close is a resolve action, only meaningful while the ticket is open.
        (statusOf(t) === 'open' ? '<button class="abtn primary btnClose" title="Close ticket">' + ic('close') + 'Close</button>' : '') +
      '</div>';
    d.querySelector('.btnEdit').onclick = function () { hideDetailOverlay(); openEdit(t); };
    d.querySelector('.btnCheckout').onclick = function () { post({ command: 'checkout', id: t.id }); };
    var closeBtn = d.querySelector('.btnClose');
    if (closeBtn) closeBtn.onclick = function () { post({ command: 'close', id: t.id }); };
    var send = d.querySelector('.cmtSend');
    if (send) send.onclick = function () {
      var box = d.querySelector('.cmtBox');
      var v = box.value.trim();
      if (v) { post({ command: 'comment', id: t.id, value: v }); box.value = ''; }
    };
    var histBtn = d.querySelector('.histShow');
    if (histBtn) histBtn.onclick = function () { post({ command: 'history', id: t.id }); };
    var codeSet = d.querySelector('.codeSet');
    if (codeSet) codeSet.onclick = function () {
      post({ command: 'setCode', id: t.id, value: d.querySelector('.codeInput').value.trim() });
    };
    var metaAdd = d.querySelector('.metaAdd');
    if (metaAdd) metaAdd.onclick = function () {
      var keyEl = d.querySelector('.metaKey'), valEl = d.querySelector('.metaVal');
      var k = keyEl.value.trim();
      if (k) { post({ command: 'setMeta', id: t.id, field: k, value: valEl.value }); keyEl.value = ''; valEl.value = ''; }
    };
    Array.prototype.forEach.call(d.querySelectorAll('.meta-del'), function (b) {
      b.onclick = function () { post({ command: 'setMeta', id: t.id, field: b.getAttribute('data-metak'), value: '' }); };
    });

    Array.prototype.forEach.call(d.querySelectorAll('.rel-link'), function (b) {
      b.onclick = function () { openCardDetail(b.getAttribute('data-rel')); };
    });
    // Relations: unlink controls (✕) — each posts the write directly, no picker.
    Array.prototype.forEach.call(d.querySelectorAll('[data-unlink-parent]'), function (b) {
      b.onclick = function (e) { e.stopPropagation(); post({ command: 'setParent', id: b.getAttribute('data-unlink-parent'), value: '' }); };
    });
    Array.prototype.forEach.call(d.querySelectorAll('[data-unlink-child]'), function (b) {
      b.onclick = function (e) { e.stopPropagation(); post({ command: 'setParent', id: b.getAttribute('data-unlink-child'), value: '' }); };
    });
    Array.prototype.forEach.call(d.querySelectorAll('[data-unlink-dep]'), function (b) {
      b.onclick = function (e) {
        e.stopPropagation();
        post({ command: 'removeDep', id: b.getAttribute('data-for'), value: b.getAttribute('data-unlink-dep') });
      };
    });
    // Relations: add controls — open the shared ticket picker anchored to the button.
    var addParentBtn = d.querySelector('[data-addparent]');
    if (addParentBtn) addParentBtn.onclick = function (e) {
      e.stopPropagation();
      // Picked becomes t's child: exclude ancestors (cycle) + descendants (no-op).
      var exclude = [t.id].concat(descendantIds(t)).concat(ancestorIds(t));
      ticketPicker(addParentBtn, exclude, function (pickedId) {
        post({ command: 'setParent', id: pickedId, value: t.id });
      });
    };
    var addDepBtn = d.querySelector('[data-adddep]');
    if (addDepBtn) addDepBtn.onclick = function (e) {
      e.stopPropagation();
      var exclude = [t.id].concat(t.dependsOn || []);
      ticketPicker(addDepBtn, exclude, function (pickedId) {
        post({ command: 'addDep', id: t.id, value: pickedId });
      });
    };
    // Put back the unsent text snapshotted above. Sent comments and added fields were cleared by their
    // handlers, so a committed draft is not resurrected.
    if (edits) {
      var after = detailFields(d);
      Object.keys(after).forEach(function (key) {
        // Only text the user changed: an untouched field takes its fresh value from the new content.
        if (edits.hasOwnProperty(key) && edits[key] !== editDefaults[key]) after[key].value = edits[key];
      });
      var refocus = focus && after[focus.key];
      if (refocus) { refocus.focus(); try { refocus.setSelectionRange(focus.start, focus.end); } catch (e) {} }
    }
    d.scrollTop = keepScroll;
    markDetail(d, t.id, sig);
  }
  function hideDetailOverlay() {
    boardDetailOpen = false;
    post({ command: 'closeDetail' }); // the host stops refreshing the drawer
    // Forget the card's content so reopening starts clean: no stale unsent text, and a changed ticket rebuilds.
    var card = el('detailCard');
    if (card) forgetDetail(card);
    var o = el('detailOverlay'); if (o) o.classList.add('hidden');
    if (detailTrap && o) { o.removeEventListener('keydown', detailTrap); detailTrap = null; }
    if (restoreFocusTo && restoreFocusTo.focus) restoreFocusTo.focus();
    restoreFocusTo = null;
  }

  // --- overlay ---
  function showOverlay(mode, title) {
    ov.mode = mode;
    el('ovTitle').textContent = title;
    el('ovError').textContent = '';
    Array.prototype.forEach.call(document.querySelectorAll('.edit-only'), function (n) {
      if (mode === 'edit') n.classList.remove('hidden'); else n.classList.add('hidden');
    });
    Array.prototype.forEach.call(document.querySelectorAll('.create-only'), function (n) {
      if (mode === 'create') n.classList.remove('hidden'); else n.classList.add('hidden');
    });
    restoreFocusTo = document.activeElement;
    el('overlay').classList.remove('hidden');
    ovTrap = trapFocus(el('overlay'));
    el('fTitle').focus();
  }
  function hideOverlay() {
    el('overlay').classList.add('hidden');
    if (ovTrap) { el('overlay').removeEventListener('keydown', ovTrap); ovTrap = null; }
    ov.mode = null; ov.id = null; ov.original = null;
    if (restoreFocusTo && restoreFocusTo.focus) restoreFocusTo.focus();
    restoreFocusTo = null;
  }
  function openCreate() {
    ov.id = null; ov.original = null;
    el('fTitle').value = ''; el('fDesc').value = ''; el('fAssigned').value = ''; el('fTags').value = '';
    el('fState').value = 'new'; el('fPoints').value = ''; el('fPriority').value = ''; el('fMilestone').value = '';
    newTicketParentId = null;
    renderNewParentField();
    showOverlay('create', 'New Ticket');
  }
  function openEdit(t) {
    ov.id = t.id; ov.original = t;
    el('fTitle').value = t.title || ''; el('fDesc').value = t.description || '';
    el('fAssigned').value = t.assigned || ''; el('fTags').value = (t.tags || []).join(', ');
    el('fState').value = t.state || 'new'; el('fPoints').value = t.points || '';
    el('fPriority').value = t.priority || ''; el('fMilestone').value = t.milestone || '';
    showOverlay('edit', 'Edit Ticket');
  }
  function saveOverlay() {
    var title = el('fTitle').value.trim();
    if (!title) { el('ovError').textContent = 'Title is required'; return; }
    if (ov.mode === 'create') {
      post({ command: 'create', title: title, description: el('fDesc').value.trim(),
             tags: el('fTags').value.trim(), assigned: el('fAssigned').value.trim(),
             parent: (el('new-parent') || {}).value || '' });
      newTicketParentId = null;
      hideOverlay(); return;
    }
    // edit: diff against original
    var o = ov.original || {};
    var changes = { id: ov.id };
    var newDesc = el('fDesc').value.trim();
    if (title !== (o.title || '') || newDesc !== (o.description || '')) {
      changes.title = title; changes.description = newDesc; // edit rewrites both
    }
    var st = el('fState').value;
    if (st && st !== (o.state || '')) changes.state = st;
    var asg = el('fAssigned').value.trim();
    if (asg !== (o.assigned || '')) changes.assigned = asg;
    var pts = el('fPoints').value.trim();
    if (pts && pts !== (o.points || '')) changes.points = pts;
    // No truthy guard: blanking a set priority sends "" so the bridge clears it.
    var pri = el('fPriority').value.trim();
    if (pri !== (o.priority || '')) changes.priority = pri;
    var ms = el('fMilestone').value.trim();
    if (ms && ms !== (o.milestone || '')) changes.milestone = ms;
    // tags diff
    var oldTags = (o.tags || []);
    var newTags = el('fTags').value.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
    var add = newTags.filter(function (x) { return oldTags.indexOf(x) < 0; });
    var remove = oldTags.filter(function (x) { return newTags.indexOf(x) < 0; });
    if (add.length) changes.tagsAdd = add.join(',');
    if (remove.length) changes.tagsRemove = remove.join(',');

    var keys = Object.keys(changes).filter(function (k) { return k !== 'id'; });
    if (keys.length) post({ command: 'editBatch', id: ov.id, title: changes.title, description: changes.description,
      state: changes.state, assigned: changes.assigned, points: changes.points,
      priority: changes.priority, milestone: changes.milestone,
      tagsAdd: changes.tagsAdd, tagsRemove: changes.tagsRemove });
    hideOverlay();
  }

  // --- save-view modal (names the current filter set for `ti views save`) ---
  // Only dimensions ti's `list`/`views` can round-trip are sent; milestone and
  // the client-only free-text search have no view flag and are dropped. '@me'
  // resolves to the real email; '@none' (unassigned) has no --assigned flag.
  function currentFilterMessage(name) {
    var msg = { command: 'saveView', name: name };
    if (view.status === 'open' || view.status === 'closed') msg.status = view.status;
    if (view.tag) msg.tag = view.tag;
    if (view.assignee === '@me') { if (state.currentUser) msg.assigned = state.currentUser; }
    else if (view.assignee && view.assignee !== '@none') msg.assigned = view.assignee;
    var okSort = { created: 1, state: 1, title: 1, assigned: 1, priority: 1 };
    if (okSort[view.sortKey]) msg.order = view.sortKey + '.' + view.sortDir;
    return msg;
  }
  function showViewOverlay() {
    el('vovError').textContent = '';
    el('fViewName').value = '';
    restoreFocusTo = document.activeElement;
    el('viewOverlay').classList.remove('hidden');
    viewTrap = trapFocus(el('viewOverlay'));
    el('fViewName').focus();
  }
  function hideViewOverlay() {
    el('viewOverlay').classList.add('hidden');
    if (viewTrap) { el('viewOverlay').removeEventListener('keydown', viewTrap); viewTrap = null; }
    if (restoreFocusTo && restoreFocusTo.focus) restoreFocusTo.focus();
    restoreFocusTo = null;
  }
  function saveViewSubmit() {
    var name = el('fViewName').value.trim();
    if (!name) { el('vovError').textContent = 'Name is required'; return; }
    post(currentFilterMessage(name));
    hideViewOverlay();
  }

  // --- delete-view modal ---
  function showDelViewOverlay() {
    var views = state.savedViews || [];
    if (!views.length) return;
    el('dvovError').textContent = '';
    el('fDelView').innerHTML = views.map(function (v) {
      return '<option value="' + esc(v.name) + '">' + esc(v.name) + '</option>';
    }).join('');
    restoreFocusTo = document.activeElement;
    el('delViewOverlay').classList.remove('hidden');
    delViewTrap = trapFocus(el('delViewOverlay'));
    el('fDelView').focus();
  }
  function hideDelViewOverlay() {
    el('delViewOverlay').classList.add('hidden');
    if (delViewTrap) { el('delViewOverlay').removeEventListener('keydown', delViewTrap); delViewTrap = null; }
    if (restoreFocusTo && restoreFocusTo.focus) restoreFocusTo.focus();
    restoreFocusTo = null;
  }
  function delViewSubmit() {
    var name = el('fDelView').value;
    if (!name) { el('dvovError').textContent = 'Select a view'; return; }
    post({ command: 'deleteView', value: name });
    hideDelViewOverlay();
  }

  // --- stats dashboard (ti stats) (ticket `d449a1`) ---
  var statsTrap = null;
  function statBar(label, count, max) {
    var pct = max > 0 ? Math.round((count / max) * 100) : 0;
    return '<div class="stat-bar-row"><span class="k" title="' + esc(label) + '">' + esc(label) + '</span>' +
      '<span class="bar"><span style="width:' + pct + '%"></span></span>' +
      '<span class="v">' + count + '</span></div>';
  }
  function statBreak(title, obj) {
    var keys = Object.keys(obj || {});
    if (!keys.length) return '';
    keys.sort(function (a, b) { return obj[b] - obj[a]; });
    var max = obj[keys[0]] || 0;
    var rows = keys.map(function (k) { return statBar(k, obj[k], max); }).join('');
    return '<div class="stat-break"><p class="lbl">' + esc(title) + '</p>' + rows + '</div>';
  }
  function renderStats(s) {
    var body = el('statsBody'); if (!body) return;
    if (!s) { body.innerHTML = '<div class="empty">Stats unavailable.</div>'; return; }
    function tile(n, l) { return '<div class="stat-tile"><div class="n">' + (n != null ? n : 0) + '</div><div class="l">' + l + '</div></div>'; }
    body.innerHTML =
      '<div class="stat-tiles">' +
        tile(s.total, 'total') + tile(s.open, 'open') + tile(s.closed, 'closed') +
        tile(s.created7d != null ? s.created7d : s.created_7d, 'created 7d') +
        tile(s.closed7d != null ? s.closed7d : s.closed_7d, 'closed 7d') +
        tile(s.withComments != null ? s.withComments : s.with_comments, 'commented') +
      '</div>' +
      statBreak('By state', s.states) +
      statBreak('By tag', s.tags) +
      statBreak('By assignee', s.assignees);
  }
  function showStats() {
    restoreFocusTo = document.activeElement;
    var ov = el('statsOverlay');
    el('statsBody').innerHTML = '<div class="empty">Loading…</div>';
    ov.classList.remove('hidden');
    statsTrap = trapFocus(ov);
    el('statsClose').focus();
    post({ command: 'stats' }); // backend replies with a 'stats' message
  }
  function hideStats() {
    var ov = el('statsOverlay'); ov.classList.add('hidden');
    if (statsTrap) { ov.removeEventListener('keydown', statsTrap); statsTrap = null; }
    if (restoreFocusTo && restoreFocusTo.focus) restoreFocusTo.focus();
    restoreFocusTo = null;
  }

  // --- import overlay (ti import gh | linear, ticket `e1d31f`) ---
  var importTrap = null;
  function updateImportRows() {
    var src = el('iovSource').value;
    Array.prototype.forEach.call(document.querySelectorAll('.gh-only'), function (n) {
      n.classList.toggle('hidden', src !== 'gh');
    });
    Array.prototype.forEach.call(document.querySelectorAll('.linear-only'), function (n) {
      n.classList.toggle('hidden', src !== 'linear');
    });
  }
  function showImport() {
    restoreFocusTo = document.activeElement;
    el('iovError').textContent = '';
    var ghOpt = el('iovSource').querySelector('option[value="gh"]');
    if (state.ghAvailable === false) {
      if (ghOpt) { ghOpt.disabled = true; ghOpt.title = 'GitHub import needs the gh CLI'; }
      el('iovSource').value = 'linear';
    } else {
      if (ghOpt) { ghOpt.disabled = false; ghOpt.title = ''; }
      el('iovSource').value = 'gh';
    }
    el('iovRepo').value = ''; el('iovTeam').value = ''; el('iovLimit').value = '';
    updateImportRows();
    var ov = el('importOverlay');
    ov.classList.remove('hidden');
    importTrap = trapFocus(ov);
    el('iovSource').focus();
  }
  function hideImport() {
    var ov = el('importOverlay'); ov.classList.add('hidden');
    if (importTrap) { ov.removeEventListener('keydown', importTrap); importTrap = null; }
    if (restoreFocusTo && restoreFocusTo.focus) restoreFocusTo.focus();
    restoreFocusTo = null;
  }
  function runImport() {
    if (el('iovSource').value === 'linear') {
      post({ command: 'importLinear', team: el('iovTeam').value.trim(), limit: el('iovLimit').value.trim() });
    } else {
      post({ command: 'importGh', repo: el('iovRepo').value.trim() });
    }
    hideImport();
  }

  // --- users mailmap (ti users, ticket `b77885`) ---
  var usersTrap = null;
  function renderUsers(users) {
    var body = el('usersList'); if (!body) return;
    var nicks = Object.keys(users || {});
    var rows = [];
    nicks.forEach(function (nick) {
      (users[nick] || []).forEach(function (email) {
        rows.push('<div class="user-row"><span class="u-nick">' + esc(nick) + '</span>' +
          '<span class="u-email">' + esc(email) + '</span>' +
          '<button type="button" class="u-del" data-nick="' + esc(nick) + '" data-email="' + esc(email) + '" title="Remove">' + ic('remove') + '</button></div>');
      });
    });
    body.innerHTML = rows.length ? rows.join('') : '<span class="empty">No users mapped</span>';
    Array.prototype.forEach.call(body.querySelectorAll('.u-del'), function (b) {
      b.onclick = function () { post({ command: 'usersRemove', nick: b.getAttribute('data-nick'), email: b.getAttribute('data-email') }); };
    });
  }
  function showUsers() {
    restoreFocusTo = document.activeElement;
    el('usersList').innerHTML = '<span class="empty">Loading…</span>';
    el('uovNick').value = ''; el('uovEmail').value = '';
    var ov = el('usersOverlay');
    ov.classList.remove('hidden');
    usersTrap = trapFocus(ov);
    el('uovNick').focus();
    post({ command: 'usersList' });
  }
  function hideUsers() {
    var ov = el('usersOverlay'); ov.classList.add('hidden');
    if (usersTrap) { ov.removeEventListener('keydown', usersTrap); usersTrap = null; }
    if (restoreFocusTo && restoreFocusTo.focus) restoreFocusTo.focus();
    restoreFocusTo = null;
  }
  function addUser() {
    var nick = el('uovNick').value.trim(), email = el('uovEmail').value.trim();
    if (nick && email) { post({ command: 'usersAdd', nick: nick, email: email }); el('uovNick').value = ''; el('uovEmail').value = ''; el('uovNick').focus(); }
  }

  // --- writeups (ti writeup — raw text) ---
  var writeupTrap = null;
  function wuAll() { return el('wuAll').checked ? 'true' : 'false'; } // the list the page is showing; writes answer with the same one
  function showWriteups() {
    restoreFocusTo = document.activeElement;
    el('wuList').textContent = 'Loading…'; el('wuShowOut').textContent = '';
    el('wuTitle').value = ''; el('wuBody').value = ''; el('wuTags').value = '';
    el('wuId').value = ''; el('wuEditBody').value = ''; el('wuLinkTicket').value = '';
    var ov = el('writeupOverlay'); ov.classList.remove('hidden');
    writeupTrap = trapFocus(ov); el('wuTitle').focus();
    post({ command: 'writeupList', all: wuAll() });
  }
  function hideWriteups() {
    var ov = el('writeupOverlay'); ov.classList.add('hidden');
    if (writeupTrap) { ov.removeEventListener('keydown', writeupTrap); writeupTrap = null; }
    if (restoreFocusTo && restoreFocusTo.focus) restoreFocusTo.focus();
    restoreFocusTo = null;
  }

  // --- code reviews (ti review — JSON list/show; ticket `7d6ec6`) ---
  var reviewTrap = null;
  function rvAll() { return el('rvAll').checked ? 'true' : 'false'; }
  function showReviews() {
    restoreFocusTo = document.activeElement;
    el('rvList').textContent = 'Loading…'; el('rvShowOut').textContent = '';
    el('rvNewTicket').value = ''; el('rvNewReviewers').value = '';
    el('rvId').value = ''; el('rvReviewer').value = ''; el('rvBody').value = '';
    var ov = el('reviewOverlay'); ov.classList.remove('hidden');
    reviewTrap = trapFocus(ov); el('rvId').focus();
    post({ command: 'reviewList', all: rvAll() });
  }
  function hideReviews() {
    var ov = el('reviewOverlay'); ov.classList.add('hidden');
    if (reviewTrap) { ov.removeEventListener('keydown', reviewTrap); reviewTrap = null; }
    if (restoreFocusTo && restoreFocusTo.focus) restoreFocusTo.focus();
    restoreFocusTo = null;
  }
  function renderReviewList(text) {
    var box = el('rvList');
    var arr; try { arr = JSON.parse(text); } catch (e) { box.textContent = text; return; }
    if (!Array.isArray(arr) || !arr.length) { box.innerHTML = '<span class="empty">No reviews</span>'; return; }
    box.innerHTML = arr.map(function (r) {
      var br = r.branch_id || r.branch || r.id || r.title || '(review)';
      var st = r.status || r.state || '';
      var ti = r.title && r.title !== br ? ' — ' + r.title : '';
      return '<div class="rv-row"><span class="rv-br">' + esc(String(br)) + '</span>' +
        (st ? ' <span class="rv-st">[' + esc(String(st)) + ']</span>' : '') + esc(ti) + '</div>';
    }).join('');
  }
  function prettyOrRaw(text) {
    try { return JSON.stringify(JSON.parse(text), null, 2); } catch (e) { return text; }
  }

  // Nothing to show: the whole UI gives way to one empty state. Restricted Mode
  // comes first (nothing may run), then Git disabled (ADR-0002: no Roots can be
  // found), then `ti` not found.
  function renderGate() {
    var gate = state.untrusted ? 'untrusted' : state.gitDisabled ? 'gitOff' : state.binaryMissing ? 'tiMissing' : '';
    ['untrusted', 'gitOff', 'tiMissing'].forEach(function (id) {
      el(id).classList.toggle('hidden', id !== gate);
    });
    ['toolbar', 'banner', 'subtreeCrumb', 'layout', 'board', 'boardModes'].forEach(function (id) {
      el(id).classList.toggle('gated', !!gate);
    });
    return !!gate;
  }

  function render() {
    // A background state push (setState -> render) rebuilds the list/board/drawer,
    // replacing the chip an open popover is anchored to and leaving it floating
    // detached. Close any open popover up front — same precedent as cancelDrag()
    // in renderBoard(). No-op when nothing is open; item clicks already closePop().
    closePop();
    if (renderGate()) return;
    renderBanner(); renderRoots(); renderStatusSeg(); renderViewSeg(); renderToolbarHints(); renderFacets(); renderFilterBadge(); renderMineToggle(); renderSubtreeCrumb();
    // When the repo isn't initialized, show the Initialize TicGit empty state (ticket `692da4`).
    var notInit = !!state.activeRoot && !state.binaryMissing && !state.initialized;
    el('notInitialized').classList.toggle('hidden', !notInit);
    el('toolbar').classList.toggle('not-initialized', notInit);
    if (notInit) {
      el('layout').classList.add('hidden');
      el('board').classList.add('hidden');
      el('boardModes').classList.add('hidden');
      return;
    }
    var boardMode = view.mode === 'board';
    el('layout').classList.toggle('hidden', boardMode);
    el('board').classList.toggle('hidden', !boardMode);
    el('boardModes').classList.toggle('hidden', !boardMode);
    if (boardMode) { renderBoard(); }
    else { renderList(); renderDetail(el('detail')); }
  }

  // Re-render just the active content pane (board or list) after a filter/sort
  // change, dispatching on view.mode so the board stays in sync too. Unlike
  // render() this does NOT closePop(), so an open Filters dropdown (which hosts
  // the sort + filter controls) stays open while you adjust it.
  function renderActive() {
    if (view.mode === 'board') renderBoard();
    else { renderList(); renderDetail(el('detail')); }
  }

  // The backend picked a ticket for us (e.g. `ti next`): highlight it and open
  // its drawer. Clear any active subtree drill-down so a ticket outside the
  // current filter is actually visible.
  function gotoTicket(id) {
    if (!id) return;
    state.selectedId = id;
    state.subtreeFilter = null;
    if (view.mode === 'board') boardDetailOpen = true;
    post({ command: 'show', id: id });
    render();
    var row = document.querySelector('#list li.row[data-id="' + id + '"]');
    if (row) row.focus();
  }

  window.__ticgitRender = function (initial) { setState(initial || {}); };
  // Apply a pushed config live. A `default*` setting resets the matching mode
  // only when its own value changed (or on first receipt), so an unrelated
  // change never undoes a mode the user toggled by hand.
  var cfgSeen = false;
  function applyConfig(next) {
    var prev = cfg;
    cfg = next;
    if (!cfgSeen || next.defaultView !== prev.defaultView) view.mode = next.defaultView === 'board' ? 'board' : 'list';
    if (!cfgSeen || next.defaultListTree !== prev.defaultListTree) state.listMode = next.defaultListTree ? 'tree' : 'flat';
    if (!cfgSeen || next.defaultGroupByEpic !== prev.defaultGroupByEpic) state.boardMode = next.defaultGroupByEpic ? 'epic' : 'columns';
    cfgSeen = true;
    render();
  }
  window.addEventListener('message', function (e) {
    var m = e.data; if (!m) return;
    if (m.command === 'config') applyConfig(m.config || {});
    else if (m.command === 'state') setState(m.state || {});
    else if (m.command === 'stats') {
      if (m.error || !m.stats) {
        var body = el('statsBody');
        if (body) body.innerHTML = '<div class="empty">Error: ' + esc(m.error || 'Stats unavailable.') + '</div>';
      } else {
        renderStats(m.stats);
      }
    }
    else if (m.command === 'users') {
      if (m.error) {
        var body = el('usersList');
        if (body) body.innerHTML = '<span class="empty">Error: ' + esc(m.error) + '</span>';
      } else {
        renderUsers(m.users || {});
      }
    }
    else if (m.command === 'writeupText') {
      var out = m.error ? 'Error: ' + m.error : (m.text || '');
      if (m.kind === 'show') el('wuShowOut').textContent = out;
      else el('wuList').textContent = m.error ? out : (m.text || '(no writeups)');
    }
    else if (m.command === 'reviewData') {
      if (m.error) { (m.kind === 'show' ? el('rvShowOut') : el('rvList')).textContent = 'Error: ' + m.error; }
      else if (m.kind === 'show') el('rvShowOut').textContent = prettyOrRaw(m.text || '');
      else renderReviewList(m.text || '[]');
    }
    else if (m.command === 'copied') { if (copyAnchor && document.body.contains(copyAnchor)) showCopyToast(copyAnchor); copyAnchor = null; }
    else if (m.command === 'newTicket') openCreate(); // the New Ticket palette command / toolbar button
    else if (m.command === 'goto') gotoTicket(m.id);
    else if (m.command === 'history') {
      if (!state.detailTicket || state.detailTicket.id !== m.id) return;
      state.detailHistory = { id: m.id, entries: m.entries || [], error: m.error || '' };
      renderDetail(view.mode === 'board' ? el('detailCard') : el('detail'));
    }
    else if (m.command === 'detail') {
      state.detailTicket = m.ticket || null;
      // Drop history loaded for a different ticket so it can't bleed across.
      if (!m.ticket || (state.detailHistory && state.detailHistory.id !== m.ticket.id)) {
        state.detailHistory = null;
      }

      if (view.mode === 'board') {
        if (state.detailTicket) {
          renderDetail(el('detailCard'));
          if (boardDetailOpen) {
            var dov = el('detailOverlay');
            dov.classList.remove('hidden');
            if (!detailTrap) detailTrap = trapFocus(dov);
            // Only grab focus on first open, so a refresh-driven detail push never interrupts typing.
            if (!dov.contains(document.activeElement)) {
              var first = focusables(el('detailCard'))[0]; if (first) first.focus();
            }
          }
        } else if (boardDetailOpen) hideDetailOverlay(); // its Ticket is gone (deleted, ticket `4f1eae`)
      } else { render(); }
    }
  });

  // A text-entry element has focus — suppress letter/arrow shortcuts (Esc still allowed).
  function isTyping() {
    var a = document.activeElement;
    if (!a) return false;
    var tag = a.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || a.isContentEditable === true;
  }
  // Any modal surface open — global shortcuts stand down so the modal owns the keys.
  function overlayOpen() {
    return !el('overlay').classList.contains('hidden') ||
           !el('detailOverlay').classList.contains('hidden') ||
           !el('viewOverlay').classList.contains('hidden') ||
           !el('delViewOverlay').classList.contains('hidden') ||
           !el('statsOverlay').classList.contains('hidden') ||
           !el('importOverlay').classList.contains('hidden') ||
           !el('usersOverlay').classList.contains('hidden') ||
           !el('writeupOverlay').classList.contains('hidden') ||
           !el('reviewOverlay').classList.contains('hidden') ||
           !!openPop;
  }

  // List: when focus is outside the list, an arrow grabs the first (Down) or
  // last (Up) visible row. Once a row is focused, its own onkeydown owns
  // row-to-row movement, so we bail out here to avoid double-handling.
  function handleListArrow(e) {
    var a = document.activeElement;
    if (a && a.classList && a.classList.contains('row')) return;
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    var ul = el('list'); if (!ul) return;
    var rows = ul.querySelectorAll('li.row');
    if (!rows.length) return;
    e.preventDefault();
    if (e.key === 'ArrowDown') rows[0].focus();
    else rows[rows.length - 1].focus();
  }
  // Board: 2D roving over columns × cards, computed live from the DOM.
  // Up/Down move within a column (clamped); Left/Right jump to the same index
  // (clamped) in the nearest non-empty column. No wrapping.
  function handleBoardArrow(e) {
    var board = el('board'); if (!board) return;
    var cols = Array.prototype.slice.call(board.querySelectorAll('.bcol'));
    if (!cols.length) return;
    function cardsOf(col) { return Array.prototype.slice.call(col.querySelectorAll('.bcard')); }
    e.preventDefault();
    var a = document.activeElement;
    var card = (a && a.classList && a.classList.contains('bcard')) ? a
             : (a && a.closest ? a.closest('.bcard') : null);
    if (!card) { // nothing focused: grab first card of first non-empty column
      for (var i = 0; i < cols.length; i++) {
        var cs = cardsOf(cols[i]); if (cs.length) { cs[0].focus(); return; }
      }
      return;
    }
    var colEl = card.closest('.bcol');
    var colIdx = cols.indexOf(colEl);
    var cards = cardsOf(colEl);
    var cardIdx = cards.indexOf(card);
    var k = e.key;
    if (k === 'ArrowDown') { if (cardIdx + 1 < cards.length) cards[cardIdx + 1].focus(); }
    else if (k === 'ArrowUp') { if (cardIdx - 1 >= 0) cards[cardIdx - 1].focus(); }
    else if (k === 'ArrowLeft' || k === 'ArrowRight') {
      var step = k === 'ArrowRight' ? 1 : -1;
      for (var j = colIdx + step; j >= 0 && j < cols.length; j += step) {
        var target = cardsOf(cols[j]);
        if (target.length) { target[Math.min(cardIdx, target.length - 1)].focus(); return; }
      }
    }
  }

  var searchTimer = null;

  document.addEventListener('DOMContentLoaded', function () {
    el('btnGitSetting').onclick = function () { post({ command: 'openGitSetting' }); };
    el('btnTiSetting').onclick = function () { post({ command: 'openTiSetting' }); };
    el('btnManageTrust').onclick = function () { post({ command: 'manageTrust' }); };
    el('btnRefresh').onclick = function () { post({ command: 'refresh' }); };
    el('btnNext').onclick = function () { closePop(); post({ command: 'next' }); };
    el('btnNew').onclick = function () { openCreate(); };
    el('btnFilters').onclick = function (e) { e.stopPropagation(); openDropdown(el('filterPanel'), el('btnFilters')); };
    el('btnOverflow').onclick = function (e) { e.stopPropagation(); openDropdown(el('overflowMenu'), el('btnOverflow')); };
    el('btnStats').onclick = function () { closePop(); showStats(); };
    el('btnUsers').onclick = function () { closePop(); showUsers(); };
    el('uovClose').onclick = function () { hideUsers(); };
    el('uovAdd').onclick = function () { addUser(); };
    el('usersOverlay').addEventListener('click', function (e) { if (e.target === el('usersOverlay')) hideUsers(); });

    // Writeups panel
    el('btnWriteups').onclick = function () { closePop(); showWriteups(); };
    el('wuCloseBtn').onclick = function () { hideWriteups(); };
    el('writeupOverlay').addEventListener('click', function (e) { if (e.target === el('writeupOverlay')) hideWriteups(); });
    el('wuAll').onchange = function () { post({ command: 'writeupList', all: wuAll() }); };
    el('wuNew').onclick = function () {
      var title = el('wuTitle').value.trim();
      if (title) post({ command: 'writeupNew', title: title, body: el('wuBody').value, tags: el('wuTags').value.trim(), all: wuAll() });
    };
    el('wuShow').onclick = function () { var id = el('wuId').value.trim(); if (id) post({ command: 'writeupShow', id: id, all: wuAll() }); };
    el('wuPromote').onclick = function () { var id = el('wuId').value.trim(); if (id) post({ command: 'writeupPromote', id: id, all: wuAll() }); };
    el('wuCloseW').onclick = function () { var id = el('wuId').value.trim(); if (id) post({ command: 'writeupClose', id: id, all: wuAll() }); };
    el('wuEdit').onclick = function () {
      var id = el('wuId').value.trim(), body = el('wuEditBody').value;
      if (id && body.trim()) post({ command: 'writeupEdit', id: id, body: body, all: wuAll() });
    };
    el('wuLink').onclick = function () {
      var w = el('wuId').value.trim(), t = el('wuLinkTicket').value.trim();
      if (w && t) post({ command: 'writeupLink', writeup: w, ticket: t, all: wuAll() });
    };
    el('wuUnlink').onclick = function () {
      var w = el('wuId').value.trim(), t = el('wuLinkTicket').value.trim();
      if (w && t) post({ command: 'writeupUnlink', writeup: w, ticket: t, all: wuAll() });
    };
    // Reviews panel (ticket `7d6ec6`)
    el('btnReviews').onclick = function () { closePop(); showReviews(); };
    el('rvCloseBtn').onclick = function () { hideReviews(); };
    el('reviewOverlay').addEventListener('click', function (e) { if (e.target === el('reviewOverlay')) hideReviews(); });
    el('rvAll').onchange = function () { post({ command: 'reviewList', all: rvAll() }); };
    el('rvNew').onclick = function () {
      post({ command: 'reviewNew', ticket: el('rvNewTicket').value.trim(), reviewers: el('rvNewReviewers').value.trim(), all: rvAll() });
    };
    el('rvShow').onclick = function () { post({ command: 'reviewShow', review: el('rvId').value.trim() }); };
    el('rvUpdate').onclick = function () { post({ command: 'reviewUpdate', review: el('rvId').value.trim() }); };
    el('rvApprove').onclick = function () { var r = el('rvId').value.trim(); if (r) post({ command: 'reviewApprove', review: r }); };
    el('rvAddReviewer').onclick = function () {
      var r = el('rvId').value.trim(), em = el('rvReviewer').value.trim();
      if (r && em) post({ command: 'reviewAddReviewer', review: r, email: em });
    };
    el('rvCommentBtn').onclick = function () {
      var r = el('rvId').value.trim(), b = el('rvBody').value.trim();
      if (r && b) post({ command: 'reviewComment', review: r, body: b });
    };
    el('rvReqChanges').onclick = function () {
      var r = el('rvId').value.trim(), b = el('rvBody').value.trim();
      if (!r) return;
      if (!b) { el('rvShowOut').textContent = 'Error: Request changes needs a comment.'; el('rvBody').focus(); return; }
      post({ command: 'reviewRequestChanges', review: r, body: b });
    };
    el('btnSync').onclick = function () { closePop(); post({ command: 'sync' }); };
    el('btnPush').onclick = function () { closePop(); post({ command: 'push' }); };
    el('btnImport').onclick = function () { closePop(); showImport(); };
    el('iovSource').onchange = updateImportRows;
    el('iovCancel').onclick = function () { hideImport(); };
    el('iovRun').onclick = function () { runImport(); };
    el('importOverlay').addEventListener('click', function (e) { if (e.target === el('importOverlay')) hideImport(); });
    el('rootSelect').onchange = function (e) { post({ command: 'setRoot', root: e.target.value }); };
    el('btnInit').onclick = function () { post({ command: 'init' }); };

    el('searchBox').oninput = function (e) {
      var val = e.target.value;
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(function () { view.search = val; renderActive(); }, 120);
    };
    el('assigneeSel').onchange = function (e) { view.assignee = e.target.value; renderFilterBadge(); renderActive(); };
    el('tagFilter').onchange = function (e) { view.tag = e.target.value; renderFilterBadge(); renderActive(); };
    el('milestoneFilter').onchange = function (e) { view.milestone = e.target.value; renderFilterBadge(); renderActive(); };
    el('savedViewSel').onchange = function (e) {
      var idx = e.target.value;
      e.target.value = ''; // reset immediately — it applies an action, holds no state
      if (idx !== '') applySavedView((state.savedViews || [])[parseInt(idx, 10)]);
    };
    el('sortKey').onchange = function (e) { view.sortKey = e.target.value; renderActive(); };
    el('sortDir').onclick = function () {
      view.sortDir = view.sortDir === 'asc' ? 'desc' : 'asc';
      el('sortDir').setAttribute('data-dir', view.sortDir);
      el('sortDir').textContent = view.sortDir === 'asc' ? '↑' : '↓';
      renderActive();
    };
    Array.prototype.forEach.call(el('statusSeg').querySelectorAll('button'), function (b) {
      b.onclick = function () {
        view.status = b.getAttribute('data-status') || '';
        renderStatusSeg(); renderActive();
      };
    });
    var mineBtn = el('btnMine');
    if (mineBtn) mineBtn.onclick = function () {
      // toggle the @me filter; full render() re-syncs the toggle, the assignee
      // select, and the filter badge so all three stay in step
      view.assignee = view.assignee === '@me' ? '' : '@me';
      render();
    };
    Array.prototype.forEach.call(el('viewSeg').querySelectorAll('button'), function (b) {
      b.onclick = function () {
        view.mode = b.getAttribute('data-mode') || 'list';
        hideDetailOverlay();
        render();
      };
    });
    Array.prototype.forEach.call(el('boardModes').querySelectorAll('button'), function (b) {
      b.onclick = function () {
        state.boardMode = b.getAttribute('data-board-mode') || 'columns';
        renderBoard();
      };
    });
    document.addEventListener('click', function (e) {
      if (openPop && !openPop.contains(e.target) && !e.target.closest('[data-act]')) closePop();
    });
    // Copy the full ticket id on double-click of a row/card id badge, or on a single click of the
    // detail's badge; swallow the single clicks (capture phase) so the row/card doesn't open
    // mid-copy (tickets `b31e9a`, `00aa36`).
    document.addEventListener('click', function (e) {
      if (onCopyIdClick(e.target, e.detail)) e.stopPropagation();
    }, true);
    document.addEventListener('dblclick', function (e) {
      var n = e.target.closest && e.target.closest('.copyid');
      if (!n || copiesOnClick(n)) return; // already copied on click
      e.preventDefault(); e.stopPropagation();
      copyIdFrom(n);
    });
    document.addEventListener('mousemove', onBoardMouseMove);
    document.addEventListener('mouseup', onBoardMouseUp);
    window.addEventListener('blur', cancelDrag);
    document.addEventListener('mouseleave', cancelDrag);
    document.addEventListener('mousemove', onListMouseMove);
    document.addEventListener('mouseup', onListMouseUp);
    window.addEventListener('blur', cancelListDrag);
    document.addEventListener('mouseleave', cancelListDrag);
    // A completed list drag still fires a native 'click' afterward; swallow
    // exactly that one click (capture phase, so it never reaches li.onclick)
    // so a drag never re-opens/re-selects the dragged or dropped-on row.
    document.addEventListener('click', function (e) {
      if (listJustDragged) { listJustDragged = false; e.stopPropagation(); e.preventDefault(); }
    }, true);
    el('detailOverlay').addEventListener('click', function (e) {
      if (e.target === el('detailOverlay')) hideDetailOverlay();
    });
    el('statsClose').onclick = function () { hideStats(); };
    el('statsOverlay').addEventListener('click', function (e) {
      if (e.target === el('statsOverlay')) hideStats();
    });

    el('ovCancel').onclick = function () { hideOverlay(); };
    el('ovSave').onclick = function () { saveOverlay(); };
    el('overlay').addEventListener('click', function (e) { if (e.target === el('overlay')) hideOverlay(); });
    el('btnSaveView').onclick = function () { closePop(); showViewOverlay(); };
    el('vovCancel').onclick = function () { hideViewOverlay(); };
    el('vovSave').onclick = function () { saveViewSubmit(); };
    el('viewOverlay').addEventListener('click', function (e) { if (e.target === el('viewOverlay')) hideViewOverlay(); });
    el('btnDelView').onclick = function () { closePop(); showDelViewOverlay(); };
    el('dvovCancel').onclick = function () { hideDelViewOverlay(); };
    el('dvovDelete').onclick = function () { delViewSubmit(); };
    el('delViewOverlay').addEventListener('click', function (e) { if (e.target === el('delViewOverlay')) hideDelViewOverlay(); });
    document.addEventListener('keydown', function (e) {
      // While anything modal is open this listener owns Escape: stop the event so the shortcuts
      // listener below cannot also act on it (closing a popover must not deselect the Ticket).
      if (e.key === 'Escape' && overlayOpen()) e.stopImmediatePropagation();
      if (e.key === 'Escape' && openPop) { closePop(); return; }
      if (e.key === 'Escape' && !el('statsOverlay').classList.contains('hidden')) { hideStats(); return; }
      if (!el('importOverlay').classList.contains('hidden')) {
        if (e.key === 'Escape') hideImport();
        else if (e.key === 'Enter') runImport();
        return;
      }
      if (!el('usersOverlay').classList.contains('hidden')) {
        if (e.key === 'Escape') hideUsers();
        else if (e.key === 'Enter') addUser();
        return;
      }
      // Writeup panel has many fields + textareas — Esc closes, Enter does not submit.
      if (e.key === 'Escape' && !el('writeupOverlay').classList.contains('hidden')) { hideWriteups(); return; }
      if (e.key === 'Escape' && !el('reviewOverlay').classList.contains('hidden')) { hideReviews(); return; }
      if (e.key === 'Escape' && !el('detailOverlay').classList.contains('hidden')) { hideDetailOverlay(); return; }
      if (!el('delViewOverlay').classList.contains('hidden')) {
        // No Enter-to-confirm: deletion is destructive, require the explicit click.
        if (e.key === 'Escape') hideDelViewOverlay();
        return;
      }
      if (!el('viewOverlay').classList.contains('hidden')) {
        if (e.key === 'Escape') hideViewOverlay();
        else if (e.key === 'Enter') saveViewSubmit(); // single field — plain Enter submits
        return;
      }
      if (el('overlay').classList.contains('hidden')) return;
      if (e.key === 'Escape') hideOverlay();
      else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) saveOverlay();
    });

    // Splitter drag: pointer events, not HTML5 drag. Live-resizes the list; on release the ratio is
    // stored against the current Selection state.
    (function () {
      var sp = el('splitter');
      if (!sp) return;
      var frac = null;
      function onMove(e) {
        var r = el('layout').getBoundingClientRect();
        if (!r.width) return;
        frac = setListFrac((e.clientX - r.left) / r.width);
      }
      function onUp() {
        document.body.classList.remove('resizing');
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        if (frac !== null) rememberListFrac(frac);
        frac = null;
      }
      sp.addEventListener('mousedown', function (e) {
        if (e.button !== 0) return;
        e.preventDefault();
        document.body.classList.add('resizing');
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
      });
      // Re-apply the stored ratio whenever #layout changes size: its first layout, a return from the
      // board (it was display:none, so setListFrac saw no width), and a narrowing window.
      if (window.ResizeObserver) new ResizeObserver(applyListWidth).observe(el('layout'));
    })();

    // Global keyboard shortcuts. Runs alongside the overlay Esc/save handler
    // above; the two never act on the same key in the same state.
    document.addEventListener('keydown', function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return; // modifier combos handled elsewhere
      if (e.key === 'Escape') {
        // The overlay Esc chain (above) stops the event when it acts. Otherwise: release the
        // search box first, then clear the Selection (ticket `3662f8`).
        if (overlayOpen()) return;
        if (document.activeElement === el('searchBox')) { el('searchBox').blur(); return; }
        if (escapeDeselects({ listView: view.mode === 'list', hasSelection: hasSelection(), typing: isTyping() })) clearSelection();
        return;
      }
      if (isTyping() || overlayOpen()) return; // no letter/arrow shortcuts while typing or in a modal
      var k = e.key;
      if (k === 'n') { e.preventDefault(); openCreate(); return; }
      if (k === 'r') { e.preventDefault(); post({ command: 'refresh' }); return; }
      if (k === '/') { e.preventDefault(); el('searchBox').focus(); return; }
      if (k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight') {
        if (view.mode === 'board') handleBoardArrow(e);
        else handleListArrow(e);
      }
    });
  });
})();
