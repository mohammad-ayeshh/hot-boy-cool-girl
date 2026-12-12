// The owner's stats page, served at /stats (docs/PLAY_STATS.md, step 1). One file, no libraries.
// Everything that came from players is put on the page with textContent, never as HTML.
// Note: the script below must not use backticks or dollar-brace, because this whole page is one template string.

export const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Play stats</title>
<style>
:root {
  --bg: #f6f3ee; --card: #ffffff; --ink: #1d1a17; --muted: #6f675e; --line: #e4ddd3;
  --fire: #e2572b; --water: #2b8fd6; --gold: #c99328; --bad: #fde3dc; --good: #e0f2e4;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #12100e; --card: #1c1916; --ink: #f1ebe3; --muted: #a39a8f; --line: #2f2a25;
    --fire: #ff7a4d; --water: #5ab4f2; --gold: #e3b04b; --bad: #47231b; --good: #1d3a24;
  }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 15px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; }
main { max-width: 1100px; margin: 0 auto; padding: 20px 16px 60px; }
header { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; margin-bottom: 16px; }
h1 { font-size: 22px; margin: 0; }
h2 { font-size: 16px; margin: 0 0 4px; }
.hint { color: var(--muted); font-size: 13px; margin: 0 0 12px; }
button, input { font: inherit; }
button { border: 1px solid var(--line); background: var(--card); color: var(--ink); border-radius: 8px; padding: 6px 12px; cursor: pointer; }
button.on { background: var(--ink); color: var(--bg); border-color: var(--ink); }
.bar-row { display: flex; gap: 6px; flex-wrap: wrap; }
.grid { display: grid; gap: 14px; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); margin-bottom: 14px; }
.card { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 14px 16px; min-width: 0; }
.wide { margin-bottom: 14px; }
.tiles { display: grid; gap: 14px; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); margin-bottom: 14px; }
.tile .n { font-size: 30px; font-weight: 700; }
.tile .l { color: var(--muted); font-size: 13px; }
.cols { display: flex; align-items: flex-end; gap: 2px; height: 140px; }
.cols > div { flex: 1; display: flex; align-items: flex-end; gap: 1px; min-width: 2px; max-width: 40px; height: 100%; }
.cols > div > div { flex: 1; min-width: 1px; }
.cols .p { background: var(--fire); border-radius: 2px 2px 0 0; }
.cols .v { background: var(--water); border-radius: 2px 2px 0 0; opacity: .75; }
.axis { display: flex; justify-content: space-between; color: var(--muted); font-size: 12px; margin-top: 4px; }
.legend { font-size: 12px; color: var(--muted); }
.legend i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin: 0 4px 0 10px; vertical-align: -1px; }
.hbar { display: grid; grid-template-columns: minmax(80px, 40%) 1fr 40px; gap: 8px; align-items: center; font-size: 13px; margin: 3px 0; }
.hbar .k { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hbar .track { background: var(--line); border-radius: 4px; height: 10px; }
.hbar .fill { background: var(--gold); border-radius: 4px; height: 10px; }
.hbar .v { text-align: right; font-variant-numeric: tabular-nums; }
.scroll { overflow-x: auto; }
table { border-collapse: collapse; width: 100%; font-size: 13px; font-variant-numeric: tabular-nums; }
th, td { text-align: left; padding: 5px 8px; border-bottom: 1px solid var(--line); white-space: nowrap; }
th { color: var(--muted); font-weight: 600; }
tr.stuck td { background: var(--bad); }
tr.easy td { background: var(--good); }
.empty { color: var(--muted); font-size: 13px; }
#login { max-width: 360px; margin: 80px auto; }
#login input { width: 100%; padding: 8px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--ink); margin: 8px 0; }
.err { color: var(--fire); font-size: 13px; }
</style>
</head>
<body>
<main>
  <form id="login" class="card" hidden>
    <h1>Play stats</h1>
    <p class="hint">Type the stats password (the STATS_KEY you set on the Worker). It is kept in this browser only.</p>
    <input id="key" type="password" autocomplete="current-password" placeholder="Password">
    <button type="submit">Open</button>
    <p id="login-err" class="err"></p>
  </form>
  <div id="app" hidden>
    <header>
      <h1>Hot Boy &amp; Cool Girl: play stats</h1>
      <div class="bar-row" id="ranges"></div>
      <div class="bar-row"><button id="reload">Refresh</button><button id="logout">Log out</button></div>
    </header>
    <p class="hint" id="asof"></p>
    <div class="tiles" id="tiles"></div>
    <div class="card wide">
      <h2>Players per day</h2>
      <p class="legend"><i style="background:var(--fire)"></i>players in the game<i style="background:var(--water)"></i>website visitors</p>
      <div class="cols" id="perday"></div>
      <div class="axis" id="perday-axis"></div>
    </div>
    <div class="card wide">
      <h2>Levels</h2>
      <p class="hint">People (not pairs) who started each level, and how it went. Red rows: fewer than half of the people who started it ever won it. Green: almost everyone wins on the first try. Times and deaths are averages of winning runs.</p>
      <div class="scroll"><table id="levels"></table></div>
    </div>
    <div class="grid">
      <div class="card"><h2>When they play</h2><p class="hint">Game opened, by hour (your time).</p><div class="cols" id="hours"></div><div class="axis"><span>0:00</span><span>12:00</span><span>23:00</span></div></div>
      <div class="card"><h2>Rooms</h2><p class="hint">Rooms made, joined, friends connected, and failures.</p><div id="rooms"></div></div>
      <div class="card"><h2>Website</h2><p class="hint">Visitors and what they clicked.</p><div id="site"></div></div>
    </div>
    <div class="grid" id="breakdowns"></div>
    <div class="card wide">
      <h2>Latest visits</h2>
      <p class="hint">The last 50 page loads. "Player" is the anonymous id; "visits" counts how often that phone came back.</p>
      <div class="scroll"><table id="recent"></table></div>
    </div>
    <div class="card wide"><h2>Errors</h2><p class="hint">Short error messages from players' phones.</p><div id="errors"></div></div>
    <div class="card wide">
      <h2>🏆 Best-time records</h2>
      <p class="hint">The fastest pair on each level (doc 13.10). Empty name = "Anonymous". If a name is rude or a time looks fake, rename that side or delete the record.</p>
      <div class="scroll"><table id="records"></table></div>
    </div>
  </div>
</main>
<script>
(function () {
  var KEY = 'hbcg.statsKey';
  var RANGES = [[1, 'Today'], [7, '7 days'], [30, '30 days'], [90, '90 days'], [365, 'Year']];
  var days = 30;
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  }
  function getKey() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return sessionKey; } }
  var sessionKey = '';
  function setKey(k) { sessionKey = k; try { if (k) localStorage.setItem(KEY, k); else localStorage.removeItem(KEY); } catch (e) {} }
  function fmt(n, digits) { return n === null || n === undefined ? '–' : Number(n).toFixed(digits || 0); }
  function when(t) {
    var d = new Date(t);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }
  var APP_NAMES = { web: 'Browser game', app: 'Android app', test: 'Test APK', site: 'Website' };

  function showLogin(msg) {
    $('app').hidden = true; $('login').hidden = false; $('login-err').textContent = msg || ''; $('key').focus();
  }
  $('login').addEventListener('submit', function (ev) { ev.preventDefault(); setKey($('key').value); load(); });
  $('logout').onclick = function () { setKey(''); showLogin(''); };
  $('reload').onclick = function () { load(); };
  RANGES.forEach(function (r) {
    var b = el('button', r[0] === days ? 'on' : '', r[1]);
    b.onclick = function () { days = r[0]; Array.prototype.forEach.call($('ranges').children, function (c) { c.className = ''; }); b.className = 'on'; load(); };
    $('ranges').appendChild(b);
  });

  function load() {
    var key = getKey();
    if (!key) { showLogin(''); return; }
    var tz = -new Date().getTimezoneOffset();
    fetch('api/summary?days=' + days + '&tz=' + tz, { headers: { Authorization: 'Bearer ' + key }, cache: 'no-store' })
      .then(function (r) {
        if (r.status === 401) { setKey(''); showLogin('Wrong password.'); return null; }
        if (!r.ok) return r.json().then(function (j) { throw new Error(j.error || r.status); });
        return r.json();
      })
      .then(function (d) { if (d) { $('login').hidden = true; $('app').hidden = false; render(d); loadRecords(); } })
      .catch(function (e) { showLogin('Could not load: ' + e.message); });
  }

  // ---- best-time records: list, rename a side, delete
  function recordsApi(body) {
    return fetch('api/records', body
      ? { method: 'POST', headers: { Authorization: 'Bearer ' + getKey(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : { headers: { Authorization: 'Bearer ' + getKey() }, cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('error ' + r.status); return r.json(); });
  }
  function loadRecords() {
    recordsApi().then(function (d) { renderRecords(d.records || []); })
      .catch(function (e) { var t = clear('records'); var tr = el('tr'); tr.appendChild(el('td', 'empty', 'Could not load records: ' + e.message)); t.appendChild(tr); });
  }
  function renderRecords(rows) {
    var t = clear('records');
    if (!rows.length) { var tr0 = el('tr'); tr0.appendChild(el('td', 'empty', 'No records yet.')); t.appendChild(tr0); return; }
    var hr = el('tr');
    ['Level', 'Time (s)', 'Hot Boy', 'Cool Girl', 'When', ''].forEach(function (h) { hr.appendChild(el('th', '', h)); });
    t.appendChild(hr);
    rows.sort(levelOrder).forEach(function (r) {
      var tr = el('tr');
      tr.appendChild(el('td', '', r.lv));
      tr.appendChild(el('td', '', fmt(r.time, 1)));
      ['fire', 'water'].forEach(function (side) {
        var td = el('td');
        td.appendChild(el('span', '', (r[side] || 'Anonymous') + (r[side + '_cc'] ? ' (' + r[side + '_cc'] + ')' : '') + ' '));
        var b = el('button', 'small', 'Rename');
        b.onclick = function () {
          var name = prompt('New name for this side (English letters and numbers, up to 12; empty = Anonymous):', r[side] || '');
          if (name === null) return;
          recordsApi({ lv: r.lv, act: 'rename', side: side, name: name }).then(loadRecords).catch(function (e) { alert(e.message); });
        };
        td.appendChild(b);
        tr.appendChild(td);
      });
      tr.appendChild(el('td', '', when(r.t)));
      var td = el('td'); var del = el('button', 'small', 'Delete');
      del.onclick = function () {
        if (!confirm('Delete the record on ' + r.lv + '? The next pair to win it sets a new one.')) return;
        recordsApi({ lv: r.lv, act: 'delete' }).then(loadRecords).catch(function (e) { alert(e.message); });
      };
      td.appendChild(del); tr.appendChild(td);
      t.appendChild(tr);
    });
  }

  function clear(id) { var n = $(id); while (n.firstChild) n.removeChild(n.firstChild); return n; }

  function hbars(target, rows, label) {
    if (!rows || !rows.length) { target.appendChild(el('p', 'empty', 'Nothing yet.')); return; }
    var max = Math.max.apply(null, rows.map(function (r) { return r.n; })) || 1;
    rows.forEach(function (r) {
      var row = el('div', 'hbar');
      var k = el('span', 'k', label ? label(r.k) : r.k); k.title = k.textContent;
      var track = el('span', 'track'); var fill = el('span', 'fill'); fill.style.width = (100 * r.n / max) + '%'; fill.style.display = 'block';
      track.appendChild(fill);
      row.appendChild(k); row.appendChild(track); row.appendChild(el('span', 'v', r.n));
      target.appendChild(row);
    });
  }

  function table(id, head, rows, rowClass) {
    var t = clear(id);
    if (!rows.length) { var tr0 = el('tr'); tr0.appendChild(el('td', 'empty', 'Nothing yet.')); t.appendChild(tr0); return; }
    var hr = el('tr'); head.forEach(function (h) { hr.appendChild(el('th', '', h)); }); t.appendChild(hr);
    rows.forEach(function (cells, i) {
      var tr = el('tr', rowClass ? rowClass(i) : '');
      cells.forEach(function (c) { tr.appendChild(el('td', '', c)); });
      t.appendChild(tr);
    });
  }

  function levelOrder(a, b) {
    function key(lv) { if (lv === 'custom') return [999, 0]; var p = lv.split('-'); return [Number(p[0]), Number(p[1])]; }
    var x = key(a.lv), y = key(b.lv);
    return x[0] - y[0] || x[1] - y[1];
  }

  function render(d) {
    $('asof').textContent = 'Updated ' + when(d.now) + '. Times are in your time zone.';
    var p = d.players;
    var tiles = clear('tiles');
    [[p.day, 'players in the last 24 h'], [p.week, 'players in 7 days'], [p.month, 'players in 30 days'],
     [d.newPlayers, 'new players in this range'], [p.ever, 'players ever'], [d.site.visitors, 'website visitors in this range']]
      .forEach(function (x) { var c = el('div', 'card tile'); c.appendChild(el('div', 'n', x[0])); c.appendChild(el('div', 'l', x[1])); tiles.appendChild(c); });

    // players per day
    var pd = clear('perday');
    var maxDay = Math.max.apply(null, [1].concat(d.perDay.map(function (r) { return Math.max(r.players, r.visitors); })));
    d.perDay.forEach(function (r) {
      var col = el('div'); col.title = r.d + ': ' + r.players + ' players, ' + r.visitors + ' website visitors';
      var pl = el('div', 'p'); pl.style.height = (130 * r.players / maxDay) + 'px';
      var v = el('div', 'v'); v.style.height = (130 * r.visitors / maxDay) + 'px';
      col.appendChild(pl); col.appendChild(v); pd.appendChild(col);
    });
    var ax = clear('perday-axis');
    if (d.perDay.length) { ax.appendChild(el('span', '', d.perDay[0].d)); ax.appendChild(el('span', '', 'most in a day: ' + maxDay)); ax.appendChild(el('span', '', d.perDay[d.perDay.length - 1].d)); }
    else ax.appendChild(el('span', 'empty', 'Nothing yet.'));

    // hours
    var hrs = clear('hours'); var byH = {}; d.perHour.forEach(function (r) { byH[r.h] = r.n; });
    var maxH = Math.max.apply(null, [1].concat(d.perHour.map(function (r) { return r.n; })));
    for (var h = 0; h < 24; h++) {
      var c = el('div'); c.title = h + ':00 – ' + (byH[h] || 0);
      var b = el('div', 'p'); b.style.height = (130 * (byH[h] || 0) / maxH) + 'px'; c.appendChild(b); hrs.appendChild(c);
    }

    // levels
    var lv = d.levels.slice().sort(levelOrder);
    table('levels', ['Level', 'People', 'Tries', 'Won', 'Never won', 'Quit', 'Left app', 'Friend dropped', 'Win time (s)', 'Deaths per win', 'Stars'],
      lv.map(function (r) {
        return [r.lv, r.players, r.tries, r.winners, Math.max(0, r.players - r.winners), r.quits, r.hidden, r.drops,
          fmt(r.win_time, 1), fmt(r.win_deaths, 1), fmt(r.stars, 1)];
      }),
      function (i) {
        var r = lv[i];
        if (r.players >= 2 && r.winners < r.players / 2) return 'stuck';
        if (r.players >= 2 && r.winners >= r.players * 0.9 && r.tries <= r.players * 1.2) return 'easy';
        return '';
      });

    // rooms
    var rm = clear('rooms'); var names = { room_create: 'Rooms made', room_join: 'Join pressed', paired: 'Friends connected', room_fail: 'Failed to connect', designer: 'Level designer opened' };
    hbars(rm, d.rooms.map(function (r) { return { k: names[r.e] || r.e, n: r.n }; }));
    if (d.roomFails.length) {
      rm.appendChild(el('p', 'hint', 'Failures by where they played (timeout = phones found each other but could not connect):'));
      hbars(rm, d.roomFails.map(function (r) { return { k: (APP_NAMES[r.app] || r.app) + ' · ' + (r.why || '?'), n: r.n }; }));
    }

    // website
    var st = clear('site'); var cn = { site_play: 'Play in browser', site_apk: 'Download APK', site_feedback: 'Feedback form' };
    st.appendChild(el('p', '', d.site.visitors + ' visitors'));
    hbars(st, d.site.clicks.map(function (r) { return { k: (cn[r.e] || r.e) + ' (' + r.people + ' people)', n: r.n }; }));

    // breakdowns
    var bd = clear('breakdowns');
    var titles = { app: 'Where they play', os: 'Phone system', model: 'Phone model', browser: 'Browser', country: 'Country', src: 'How they arrived', lang: 'Language' };
    Object.keys(titles).forEach(function (k) {
      var card = el('div', 'card'); card.appendChild(el('h2', '', titles[k]));
      card.appendChild(el('p', 'hint', 'People in this range.'));
      hbars(card, d.breakdowns[k] || [], k === 'app' ? function (x) { return APP_NAMES[x] || x; } : null);
      bd.appendChild(card);
    });

    // latest visits
    table('recent', ['When', 'Player', 'Visits', 'Where', 'Country', 'Phone', 'Browser', 'Arrived from', 'Levels played', 'Wins'],
      d.recent.map(function (r) {
        var phone = [r.os, r.osv, r.model].filter(Boolean).join(' ');
        return [when(r.first_t), '#' + r.player, r.visits, APP_NAMES[r.app] || r.app, r.country || '?', phone || '?', r.browser || '?', r.src || '?', r.levels || '–', r.wins];
      }));

    // errors
    var er = clear('errors');
    if (!d.errors.length) er.appendChild(el('p', 'empty', 'No errors. 🎉'));
    d.errors.forEach(function (r) { er.appendChild(el('p', '', r.n + '× ' + (r.msg || '?') + ' (last ' + when(r.last) + ')')); });
  }

  load();
})();
</script>
</body>
</html>
`;
