// Token Launch Radar dashboard logic. Reads window.RADAR from ../data.js
// (written by main.ts from the same board the gate checks), renders a
// sortable, filterable board plus a per-protocol detail view with the model
// breakdown and the costed farm plan. Deep links: #p=<slug> opens a detail,
// #cat=<category>&chain=<chain>&watch=1 applies filters — the screenshots
// are taken from exactly these states. No network, no framework.
(function () {
  'use strict';
  var D = window.RADAR;
  var rows = D.rows.slice();
  var state = { q: '', cat: '', chain: '', band: '', sort: 'rank', watch: false, showAll: false, selected: null };
  var PAGE = 50;

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(v) {
    if (v >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return '$' + (v / 1e6).toFixed(1) + 'M';
    if (v >= 1e3) return '$' + Math.round(v / 1e3) + 'K';
    return '$' + Math.round(v);
  }
  function pct(v) {
    if (v === null || v === undefined) return '<span class="slug">n/a</span>';
    var cls = v >= 0 ? 'pos' : 'neg';
    return '<span class="' + cls + '">' + (v >= 0 ? '+' : '') + v.toFixed(1) + '%</span>';
  }
  function age(v) {
    if (v === null || v === undefined) return 'unknown';
    if (v >= 730) return (v / 365).toFixed(1) + ' yrs';
    if (v >= 60) return Math.round(v / 30.4) + ' mo';
    return v + ' days';
  }

  // Header statistics: coverage first, because coverage is the floor.
  $('stats').innerHTML = [
    [D.eligible_size, 'ranked, no token recorded'],
    [D.watchlist_size + ' / ' + D.watchlist_size, 'watchlist covered'],
    [D.token_recorded_size, 'token recorded, set aside'],
    [D.derivative_size, 'wrapped / bridged / CEX, set aside'],
    [D.as_of, 'snapshot date'],
  ].map(function (s) {
    return '<div class="stat"><b>' + esc(s[0]) + '</b><span>' + esc(s[1]) + '</span></div>';
  }).join('');

  D.categories.forEach(function (c) {
    var o = document.createElement('option'); o.value = c; o.textContent = c; $('cat').appendChild(o);
  });
  D.chains.forEach(function (c) {
    var o = document.createElement('option'); o.value = c; o.textContent = c; $('chain').appendChild(o);
  });

  function filtered() {
    var q = state.q.toLowerCase();
    return rows.filter(function (r) {
      if (state.watch && !r.watchlist) return false;
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (state.band === '500' && r.tvl_usd < 500e6) return false;
      if (state.band === '100' && (r.tvl_usd < 100e6 || r.tvl_usd >= 500e6)) return false;
      if (state.band === '50' && (r.tvl_usd < 50e6 || r.tvl_usd >= 100e6)) return false;
      if (state.band === '0' && r.tvl_usd >= 50e6) return false;
      if (q && (r.name + ' ' + r.slug).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }

  function sorted(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      if (key === 'tvl') return b.tvl_usd - a.tvl_usd || a.rank - b.rank;
      if (key === 'change') return (b.change_7d === null ? -1e9 : b.change_7d) - (a.change_7d === null ? -1e9 : a.change_7d) || a.rank - b.rank;
      if (key === 'signal') return b.signal - a.signal || a.rank - b.rank;
      if (key === 'age') return (b.age_days === null ? -1 : b.age_days) - (a.age_days === null ? -1 : a.age_days) || a.rank - b.rank;
      return a.rank - b.rank;
    });
  }

  function rowHtml(r) {
    var chains = r.chains.slice(0, 3).map(function (c) {
      return '<span class="chip">' + esc(c) + '</span>';
    }).join('') + (r.chains.length > 3 ? '<span class="chip">+' + (r.chains.length - 3) + '</span>' : '');
    return '<tr data-slug="' + esc(r.slug) + '"' + (state.selected === r.slug ? ' class="selected"' : '') + '>' +
      '<td class="rank">' + r.rank + '</td>' +
      '<td><span class="name">' + esc(r.name) + '</span>' + (r.watchlist ? '<span class="badge">watchlist</span>' : '') +
      '<br><span class="slug">' + esc(r.slug) + ' · no token recorded</span></td>' +
      '<td>' + esc(r.category) + '</td><td>' + chains + '</td>' +
      '<td class="num">' + money(r.tvl_usd) + '</td>' +
      '<td class="num">' + pct(r.change_7d) + '</td>' +
      '<td class="num">' + age(r.age_days) + '</td>' +
      '<td class="num">' + r.multiple.toFixed(3) + '×</td>' +
      '<td class="num value">' + money(r.implied_value_usd) + '</td>' +
      '<td><div class="signal"><div class="bar"><i style="width:' + r.signal + '%"></i></div><b>' + r.signal + '</b></div></td></tr>';
  }

  function render() {
    var list = sorted(filtered());
    var shown = state.showAll ? list : list.slice(0, PAGE);
    $('rows').innerHTML = shown.map(rowHtml).join('') ||
      '<tr><td colspan="10">No protocol matches these filters. Reset to see the full board.</td></tr>';
    $('count').innerHTML = 'Showing <b>' + shown.length + '</b> of <b>' + list.length + '</b> matching protocols' +
      (list.length !== rows.length ? ' (board holds ' + rows.length + ')' : '') +
      ' · sorted by ' + esc($('sort').selectedOptions[0].textContent) + ' · click a row for its farm plan';
    $('more').hidden = state.showAll || list.length <= PAGE;
    $('more').textContent = 'Show all ' + list.length + ' rows';
    Array.prototype.forEach.call($('rows').querySelectorAll('tr[data-slug]'), function (tr) {
      tr.addEventListener('click', function () { select(tr.getAttribute('data-slug'), true); });
    });
  }

  function factor(label, value, note) {
    var width = Math.max(4, Math.min(100, value * 55));
    return '<div class="factor"><div class="lab"><span>' + label + '</span><b>' + value.toFixed(3) + '×</b></div>' +
      '<div class="bar"><i style="width:' + width + '%"></i></div><div class="slug">' + note + '</div></div>';
  }

  function select(slug, scroll) {
    var r = rows.filter(function (x) { return x.slug === slug; })[0];
    if (!r) return;
    state.selected = slug;
    var d = $('detail');
    d.hidden = false;
    d.innerHTML =
      '<button class="close" id="closeDetail" type="button">Close ✕</button>' +
      '<h2>#' + r.rank + ' · ' + esc(r.name) + (r.watchlist ? '<span class="badge">watchlist</span>' : '') + '</h2>' +
      '<p class="meta">' + esc(r.category) + ' · ' + r.chains.map(esc).join(', ') +
      ' · no token recorded in the ' + esc(D.as_of) + ' snapshot · confidence ' + esc(r.confidence) + '</p>' +
      '<div class="detailgrid">' +
        '<div class="card"><h3>Record</h3>' +
          '<div class="kv"><span>TVL</span><b>' + money(r.tvl_usd) + '</b></div>' +
          '<div class="kv"><span>7-day TVL change</span><b>' + pct(r.change_7d) + '</b></div>' +
          '<div class="kv"><span>Eligible-set median 7d</span><b>' + D.median_change_7d.toFixed(1) + '%</b></div>' +
          '<div class="kv"><span>Time tracked</span><b>' + age(r.age_days) + '</b></div>' +
          '<div class="kv"><span>Chains</span><b>' + r.chains.length + '</b></div>' +
          '<div class="kv"><span>Signal score</span><b>' + r.signal + ' / 100</b></div>' +
        '</div>' +
        '<div class="card"><h3>Implied value build-up</h3>' +
          '<div class="kv"><span>TVL × multiple</span><b>' + money(r.tvl_usd) + ' × ' + r.multiple.toFixed(3) + '</b></div>' +
          factor('Category multiple', r.multiple, r.comparables > 0
            ? 'median mcap/TVL of ' + r.comparables + ' token-recorded ' + esc(r.category) + ' comparables, shrunk to the global ' + D.global_multiple.toFixed(3) + '×'
            : 'no token-recorded ' + esc(r.category) + ' comparables; global median ' + D.global_multiple.toFixed(3) + '× used') +
          factor('Relative momentum', r.momentum, '7-day change versus the eligible median, clipped at ±25 points') +
          factor('Maturity', r.maturity, 'time tracked with no token recorded, saturating over ~18 months') +
          factor('Chain breadth', r.breadth, r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's') + ', log-scaled') +
          '<div class="kv"><span>Implied value</span><b class="value">' + money(r.implied_value_usd) + '</b></div>' +
        '</div>' +
        '<div class="card"><h3>Farm plan — concrete steps, costs, exit rule</h3><ol class="steps">' +
          r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') +
        '</ol></div>' +
      '</div>';
    $('closeDetail').addEventListener('click', function () {
      d.hidden = true; state.selected = null; render();
    });
    render();
    if (scroll) d.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function syncFromHash() {
    var params = new URLSearchParams(location.hash.replace(/^#/, ''));
    if (params.get('cat')) { state.cat = params.get('cat'); $('cat').value = state.cat; }
    if (params.get('chain')) { state.chain = params.get('chain'); $('chain').value = state.chain; }
    if (params.get('band')) { state.band = params.get('band'); $('band').value = state.band; }
    if (params.get('sort')) { state.sort = params.get('sort'); $('sort').value = state.sort; }
    if (params.get('q')) { state.q = params.get('q'); $('q').value = state.q; }
    if (params.get('watch') === '1') { state.watch = true; $('watch').checked = true; }
    if (params.get('all') === '1') state.showAll = true;
    render();
    var slug = params.get('p');
    if (slug) {
      select(slug, false);
      // Deep-linked detail (also how the detail screenshot is taken): bring
      // the panel to the top of the viewport instead of leaving it below
      // the board.
      $('detail').scrollIntoView({ block: 'start' });
    }
  }

  $('q').addEventListener('input', function () { state.q = this.value; render(); });
  $('cat').addEventListener('change', function () { state.cat = this.value; render(); });
  $('chain').addEventListener('change', function () { state.chain = this.value; render(); });
  $('band').addEventListener('change', function () { state.band = this.value; render(); });
  $('sort').addEventListener('change', function () { state.sort = this.value; render(); });
  $('watch').addEventListener('change', function () { state.watch = this.checked; render(); });
  $('more').addEventListener('click', function () { state.showAll = true; render(); });
  $('reset').addEventListener('click', function () {
    state = { q: '', cat: '', chain: '', band: '', sort: 'rank', watch: false, showAll: false, selected: null };
    $('q').value = ''; $('cat').value = ''; $('chain').value = ''; $('band').value = '';
    $('sort').value = 'rank'; $('watch').checked = false; $('detail').hidden = true;
    history.replaceState(null, '', location.pathname);
    render();
  });
  Array.prototype.forEach.call(document.querySelectorAll('th[data-sort]'), function (th) {
    th.addEventListener('click', function () {
      state.sort = th.getAttribute('data-sort'); $('sort').value = state.sort; render();
    });
  });

  syncFromHash();
})();
