// Token Radar dashboard (radar-3): renders window.RADAR, offline by design.
(function () {
  var D = window.RADAR;
  if (!D) { document.body.innerHTML = '<p style="padding:30px">No radar data (data.js missing).</p>'; return; }
  var rows = D.rows, live = D.live;

  function $(id) { return document.getElementById(id); }
  function money(n) {
    if (n == null) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'K';
    return '$' + n;
  }
  function pct(v) {
    if (v == null) return '—';
    var s = (v > 0 ? '+' : '') + v.toFixed(1) + '%';
    return '<span class="' + (v > 0 ? 'pos' : v < 0 ? 'neg' : '') + '">' + s + '</span>';
  }
  function age(a) { return a == null ? '—' : a + 'd'; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  // ---- KPIs
  var top = rows[0];
  $('asof').textContent = D.as_of;
  $('src').textContent = D.source;
  $('kpis').innerHTML =
    kpi(D.coverage.watchlist, 'on the watchlist') +
    kpi(D.board_size, 'protocols ranked') +
    kpi(money(top.implied_value_usd), 'top implied value · ' + esc(top.name)) +
    kpi((D.validation.loo_concordance * 100).toFixed(1) + '%', 'held-out ordering (LOO)') +
    kpi((D.rows.reduce(function (a, r) { return a + r.launch_odds; }, 0) / D.rows.length * 100).toFixed(0) + '%', 'median launch odds');
  function kpi(v, l) { return '<div class="kpi"><b>' + v + '</b><span>' + l + '</span></div>'; }

  // ---- filter controls
  var cats = {}, chains = {};
  rows.forEach(function (r) {
    if (r.category) cats[r.category] = 1;
    r.chains.forEach(function (c) { chains[c] = 1; });
  });
  Object.keys(cats).sort().forEach(function (c) { $('cat').appendChild(opt(c)); });
  Object.keys(chains).sort().forEach(function (c) { $('chain').appendChild(opt(c)); });
  function opt(v) { var o = document.createElement('option'); o.value = v; o.textContent = v; return o; }

  var sortKey = 'rank', selected = null;
  function filtered() {
    var q = $('q').value.trim().toLowerCase();
    var list = rows.filter(function (r) {
      if ($('wl').checked && !r.watchlist) return false;
      if ($('cat').value && r.category !== $('cat').value) return false;
      if ($('chain').value && r.chains.indexOf($('chain').value) < 0) return false;
      if (q && (r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0)) return false;
      return true;
    });
    var key = sortKey;
    list.sort(function (a, b) {
      if (key === 'value') return b.implied_value_usd - a.implied_value_usd;
      if (key === 'tvl') return b.tvl_usd - a.tvl_usd;
      if (key === 'odds') return b.launch_odds - a.launch_odds;
      if (key === 'growth') return (b.change_7d || 0) - (a.change_7d || 0);
      return a.rank - b.rank;
    });
    return list;
  }
  function render() {
    var list = filtered();
    $('count').textContent = list.length + ' of ' + rows.length + ' ranked protocols shown';
    $('rows').innerHTML = list.map(function (r) {
      return '<tr data-slug="' + esc(r.slug) + '" class="' + (selected === r.slug ? 'sel' : '') + '">' +
        '<td>' + r.rank + '</td>' +
        '<td><b>' + esc(r.name) + '</b>' + (r.watchlist ? '<span class="badge">watchlist</span>' : '') +
        '<br><span style="color:var(--muted);font-size:12px">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td>' + esc(r.chains.join(', ')) + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + age(r.age_days) + '</td>' +
        '<td class="num">' + (r.launch_odds * 100).toFixed(0) + '%</td>' +
        '<td class="num"><b>' + money(r.implied_value_usd) + '</b></td>' +
        '<td class="num">' + money(r.interval_low_usd) + ' – ' + money(r.interval_high_usd) + '</td></tr>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('#rows tr'), function (tr) {
      tr.addEventListener('click', function () { showDetail(tr.getAttribute('data-slug')); });
    });
  }
  ['q', 'cat', 'chain', 'wl', 'sort'].forEach(function (id) {
    $(id).addEventListener('input', function () { if (id === 'sort') sortKey = $('sort').value; render(); });
    $(id).addEventListener('change', function () { if (id === 'sort') sortKey = $('sort').value; render(); });
  });

  // ---- detail view: the factor breakdown and the farm plan
  function showDetail(slug, pin) {
    var r = null;
    rows.forEach(function (x) { if (x.slug === slug) r = x; });
    if (!r) return;
    selected = slug;
    render();
    var v = r.value_if_launched_usd;
    $('detail').hidden = false;
    $('detail').innerHTML =
      '<h3>#' + r.rank + ' ' + esc(r.name) + (r.watchlist ? ' <span class="badge">watchlist</span>' : '') + '</h3>' +
      '<p style="color:var(--muted);margin:0">' + esc(r.slug) + ' · ' + esc(r.category || 'no category') + ' · ' + esc(r.chains.join(', ')) +
      ' · listed ' + esc(r.listed_at || 'date unknown') + '</p>' +
      '<div class="facts">' +
      fact(money(r.implied_value_usd), 'implied value (expected value)') +
      fact(money(v), 'value if it launches') +
      fact((r.launch_odds * 100).toFixed(0) + '%', 'launch odds (peer rate)') +
      fact('×' + r.growth_multiplier.toFixed(2), 'growth discount (7d ' + pct(r.change_7d) + ')') +
      fact(money(r.interval_low_usd) + ' – ' + money(r.interval_high_usd), '80% range') +
      fact(money(r.tvl_usd), 'TVL') +
      '</div>' +
      '<p style="margin:0 0 6px"><b>How the value is built.</b> Value if launched = 10^(3.0247 + 0.5223 × log10 TVL), ' +
      'fitted on the snapshot’s 128 traded peers. Times the growth discount (×' + r.growth_multiplier.toFixed(2) +
      '), times the launch odds (' + (r.launch_odds * 100).toFixed(0) + '% of peers in its age and size band already record a token). ' +
      'The 80% range comes from the leave-one-out residuals of the fitted curve.</p>' +
      '<h4 style="margin:14px 0 4px">Farm plan — 7 steps, costed</h4>' +
      '<ol>' + r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>';
    function fact(b, l) { return '<div><b>' + b + '</b><span>' + l + '</span></div>'; }
    if (pin) {
      // Deep link: put the panel at the top of the tab so it renders in the
      // first viewport without scrolling (headless screenshots do not follow scroll).
      $('tab-board').insertBefore($('detail'), $('tab-board').firstChild);
    } else {
      $('detail').scrollIntoView({ block: 'nearest' });
    }
  }

  // ---- already trading
  $('liveRows').innerHTML = live.map(function (p) {
    return '<tr><td><b>' + esc(p.name) + '</b><br><span style="color:var(--muted);font-size:12px">' + esc(p.slug) + '</span></td>' +
      '<td>' + esc(p.category || '—') + '</td><td>' + esc(p.chains.join(', ')) + '</td>' +
      '<td class="num">' + money(p.tvl_usd) + '</td><td class="num">' + money(p.mcap_usd) + '</td>' +
      '<td class="num">' + pct(p.change_7d) + '</td></tr>';
  }).join('');

  // ---- methodology
  var V = D.validation, F = D.fit;
  $('method').innerHTML = '<div class="method">' +
    '<h3>The value curve — fitted, not guessed</h3>' +
    '<p>Training set: the snapshot’s <b>' + V.train_n + ' protocols with a recorded market cap</b>. Target: log10(market cap). ' +
    'Fit (ordinary least squares, one driver): <code>log10(value) = ' + F.intercept + ' + ' + F.tvl_slope + ' × log10(TVL)</code>. ' +
    'The multiple falls with size: 0.22 at $50M TVL, 0.074 at $500M, 0.025 at $5B.</p>' +
    '<table><tbody>' +
    '<tr><td>Leave-one-out</td><td>R² ' + V.loo_r2 + ', MAE ' + V.loo_mae_dex + ' dex, ordering ' + (V.loo_concordance * 100).toFixed(1) + '%</td></tr>' +
    '<tr><td>Random 50/50 split (seed 7)</td><td>R² ' + V.split_r2 + ', MAE ' + V.split_mae_dex + ' dex</td></tr>' +
    '<tr><td>Walk-forward split by listing date</td><td>R² ' + V.walk_r2 + ', MAE ' + V.walk_mae_dex + ' dex</td></tr>' +
    '<tr><td>Old rule (0.30 × TVL, fixed), same LOO</td><td>R² ' + V.baseline_loo_r2 + ', MAE ' + V.baseline_loo_mae_dex + ' dex, ordering ' + (V.baseline_loo_concordance * 100).toFixed(1) + '%</td></tr>' +
    '</tbody></table>' +
    '<h3>Terms kept and terms dropped</h3>' +
    '<p><b>Kept — growth, shrunk.</b> A 7-day TVL spike predicts a <i>lower</i> multiple on the traded peers: the fitted sign is negative in both blind halves (−0.60, −3.31) and on the full set (−1.44 winsorized). Spikes mean-revert; the market pays for sustained size. The coefficient is shrunk to −0.30, below both halves, and growth is winsorized to [−20%, +50%], so the term moves a value by at most ×1.15 up or ×0.71 down.</p>' +
    '<p><b>Kept — launch odds.</b> Implied value is expected value: value if launched × the chance it launches. The chance is a peer rate — the share of protocols in the same age band and size band that already record a token, Laplace-smoothed (10 pseudo-counts at the global rate 54.9%). Cells run 25.8% to 79.4%. It costs held-out market-cap accuracy (LOO MAE 0.740 with odds vs 0.693 without) and is kept anyway, with the cost printed: the board ranks expected value, not market cap.</p>' +
    '<p><b>Dropped — age and chain count as value terms.</b> Both flip sign between the blind halves (age −0.49 / +0.17, chains −0.01 / +0.22), so they do not move the value. Age still sets the odds and the farm plan’s hold; chains still set the plan’s second action. <b>Dropped — category median multiples.</b> They score a negative held-out R².</p>' +
    '<h3>The interval</h3>' +
    '<p>Each row’s 80% range comes from the leave-one-out residuals of the fitted curve, split by TVL tercile: ±1.29 dex (small), ±0.98 dex (mid), ±1.04 dex (large). Market caps vary about 9× around the curve, so the band is wide — and it is shown on every row instead of hidden.</p>' +
    '<h3>What the model does not do</h3>' +
    '<p>It does not predict whether or when a token is issued, and it never special-cases a name: the same curve, odds cells and growth discount score every row. “Records no token” means the snapshot’s record carries no token — never that the protocol has none.</p>' +
    '</div>';

  // ---- coverage
  var C = D.coverage;
  $('coverage').innerHTML = '<div class="cov">' +
    '<p><b>' + C.total + ' protocols</b> in the snapshot, every one placed: <b>' + C.ranked + ' ranked</b> on this board (the ' + C.watchlist +
    ' on the watchlist plus every protocol below the floor that passes the house rule), <b>' + C.trading +
    '</b> already trading and listed apart at market value, and <b>' + C.excluded + ' excluded</b> — ' + C.excluded_above_floor +
    ' above the floor that fail the house rule (wrapped, staked or bridged products of tokens that already trade, like WBTC and Binance staked ETH) and ' + C.excluded_below_floor +
    ' below the floor that fail it. The watchlist is the floor, never the ceiling.</p>' +
    '<table><tbody>' +
    '<tr><td>Ranked</td><td>' + C.ranked + '</td></tr>' +
    '<tr><td>Already trading (listed apart)</td><td>' + C.trading + '</td></tr>' +
    '<tr><td>Excluded, above the floor</td><td>' + C.excluded_above_floor + '</td></tr>' +
    '<tr><td>Excluded, below the floor</td><td>' + C.excluded_below_floor + '</td></tr>' +
    '<tr><td>Total</td><td>' + C.total + '</td></tr>' +
    '</tbody></table></div>';

  // ---- tabs
  Array.prototype.forEach.call(document.querySelectorAll('.tabs button'), function (b) {
    b.addEventListener('click', function () {
      Array.prototype.forEach.call(document.querySelectorAll('.tabs button'), function (x) { x.classList.remove('active'); });
      Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (x) { x.classList.remove('active'); });
      b.classList.add('active');
      $('tab-' + b.getAttribute('data-tab')).classList.add('active');
    });
  });

  // ---- deep links for screenshots: #detail=<slug>, #filter=watchlist, #tab=<name>
  function applyHash() {
    var h = (location.hash || '').slice(1);
    var parts = {};
    h.split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) parts[p[0]] = decodeURIComponent(p[1] || ''); });
    if (parts.tab) {
      var btn = document.querySelector('.tabs button[data-tab="' + parts.tab + '"]');
      if (btn) btn.click();
    }
    if (parts.filter === 'watchlist') { $('wl').checked = true; }
    if (parts.cat) { $('cat').value = parts.cat; }
    render();
    if (parts.detail) showDetail(parts.detail, true);
  }
  render();
  applyHash();
})();
