/* Toymover driver app: Find Customer (online-only search). Additive module, loaded after app.js.
   Uses only the new RPCs find_customers / find_customer_detail. Results are kept in memory while the panel is open and are never stored (no localStorage, no cache). */
(function () {
  var TM = window.TM; if (!TM) return;
  var sb = TM.sb, esc = TM.esc, R = TM.R;
  var VT = { 'Motorcycle': 'Moto', 'Boat/Watercraft': 'Boat', 'Camper/RV': 'RV', 'Trailer': 'Trailer', 'Car': 'Car', 'ATV/UTV/Equipment': 'ATV' };
  var FIELD_CHIPS = [['name', 'Name'], ['city', 'City'], ['phone', 'Phone']];
  var TYPE_CHIPS = [['moto', 'Moto'], ['boat', 'Boat'], ['rv', 'RV'], ['trailer', 'Trailer'], ['car', 'Car'], ['atv', 'ATV']];
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var panel = null, pushed = false, seq = 0, timer = null;
  var st = { q: '', fields: {}, types: {}, results: null, msg: '' };

  // styles are injected here so no existing stylesheet is touched
  var css = document.createElement('style');
  css.textContent = '#fcpanel{position:fixed;inset:0;z-index:30;background:var(--bg);overflow-y:auto;-webkit-overflow-scrolling:touch}' +
    '#fcpanel .fcbar{position:sticky;top:0;z-index:2;background:var(--accent);color:#fff;display:flex;align-items:center;gap:10px;padding:calc(10px + env(safe-area-inset-top)) 14px 10px}' +
    '#fcpanel .fcbar b{font-size:18px;flex:1}#fcpanel .fcbar button{font:inherit;font-weight:600;color:#fff;background:rgba(255,255,255,.18);border:1px solid rgba(255,255,255,.55);border-radius:8px;padding:6px 12px;min-height:36px}' +
    '#fcpanel .fcbody{max-width:640px;margin:0 auto;padding:12px 14px calc(30px + env(safe-area-inset-bottom))}' +
    '.fcchips{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 2px}.fcchips .lbl{flex-basis:100%;font-size:12.5px;color:var(--mute);margin:4px 0 -2px}' +
    '.fcchip{font:inherit;font-size:14px;padding:6px 14px;border-radius:99px;border:1px solid var(--accent);background:#fff;color:var(--accent);min-height:36px}' +
    '.fcchip[aria-pressed="true"]{background:var(--accent);color:#fff}' +
    '.fctag{display:inline-block;padding:1px 9px;border-radius:99px;font-size:12px;background:#eceff3;margin:2px 4px 0 0;white-space:nowrap}' +
    '.fctag.past{background:var(--okbg);color:var(--ok);font-weight:700;letter-spacing:.03em}.fctag.dns{background:var(--errbg);color:var(--err);font-weight:700}' +
    '.fccard{display:block;width:100%;text-align:left;font:inherit;color:inherit;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px 14px;margin:10px 0}' +
    '.fccard .nm{font-weight:700;font-size:17px}.fcjob{display:flex;justify-content:space-between;gap:8px;align-items:flex-start;padding:10px 0;color:inherit;text-decoration:none}' +
    '.fcjob + .fcjob{border-top:1px solid var(--line)}.fcjob.off{opacity:.75}';
  document.head.appendChild(css);

  function monthLbl(d) { if (!d) return ''; var p = String(d).slice(0, 10).split('-'); var m = +p[1]; return m >= 1 && m <= 12 ? MON[m - 1] + ' ' + p[0] : ''; }
  function tags(types) { return (types || []).map(function (t) { return VT[t] ? '<span class="fctag">' + esc(VT[t]) + '</span>' : ''; }).join(''); }
  function place(c) { return [c.city, c.state].filter(Boolean).join(', '); }
  var isApple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent || '');

  function ensurePanel() {
    if (panel) return;
    panel = document.createElement('div'); panel.id = 'fcpanel'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Find Customer');
    document.body.appendChild(panel);
    try { history.pushState({ tmfc: 1 }, '', location.href); pushed = true; } catch (e) { pushed = false; }
  }
  function closePanel(viaButton) {
    clearTimeout(timer); seq++;
    if (panel) { panel.remove(); panel = null; }
    st = { q: '', fields: {}, types: {}, results: null, msg: '' }; // nothing is kept after the panel closes
    if (viaButton && pushed) { pushed = false; try { history.back(); } catch (e) {} } else pushed = false;
  }
  window.addEventListener('popstate', function () { if (panel) closePanel(false); });
  window.addEventListener('hashchange', function () { if (panel) closePanel(false); });
  function shell(title, backFn, bodyHtml) {
    panel.innerHTML = '<div class="fcbar"><button type="button" id="fcback">← Back</button><b>' + esc(title) + '</b></div><div class="fcbody">' + bodyHtml + '</div>';
    panel.querySelector('#fcback').onclick = backFn;
    panel.scrollTop = 0;
  }

  /* ---------- search panel ---------- */
  function chipHtml(list, sel) { return list.map(function (c) { return '<button type="button" class="fcchip" data-chip="' + c[0] + '" aria-pressed="' + (sel[c[0]] ? 'true' : 'false') + '">' + esc(c[1]) + '</button>'; }).join(''); }
  function openSearch() {
    ensurePanel();
    shell('Find Customer', function () { closePanel(true); },
      '<input id="fcq" type="search" inputmode="search" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Name, city, phone, email, or item (KTM, boat…)" value="' + esc(st.q) + '">' +
      '<div class="fcchips"><span class="lbl">Search in (optional)</span><span id="fcf" style="display:contents">' + chipHtml(FIELD_CHIPS, st.fields) + '</span></div>' +
      '<div class="fcchips"><span class="lbl">Item type (optional)</span><span id="fct" style="display:contents">' + chipHtml(TYPE_CHIPS, st.types) + '</span></div>' +
      '<div id="fcres"></div>');
    var q = panel.querySelector('#fcq');
    q.addEventListener('input', function () { st.q = q.value; schedule(); });
    q.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); q.blur(); schedule(0); } });
    function bind(id, map) {
      panel.querySelector(id).addEventListener('click', function (e) {
        var b = e.target.closest('[data-chip]'); if (!b) return;
        var k = b.dataset.chip; if (map[k]) delete map[k]; else map[k] = 1;
        b.setAttribute('aria-pressed', map[k] ? 'true' : 'false'); schedule(0);
      });
    }
    bind('#fcf', st.fields); bind('#fct', st.types);
    renderResults();
    if (!st.results) q.focus();
  }
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(runSearch, ms == null ? 300 : ms); }
  async function runSearch() {
    var my = ++seq, q = (st.q || '').trim(), f = Object.keys(st.fields), t = Object.keys(st.types);
    if (q.length < 2 && !t.length) { st.results = null; st.msg = ''; return renderResults(); }
    if (navigator.onLine === false) { st.results = null; st.msg = 'Search needs an internet connection. Check your signal and try again.'; return renderResults(); }
    st.msg = 'Searching…'; st.results = null; renderResults();
    try {
      var r = await sb.rpc('find_customers', { p_q: q, p_fields: f.length ? f : null, p_types: t.length ? t : null, p_limit: 40 });
      if (my !== seq || !panel) return;
      if (r.error) throw r.error;
      st.results = r.data || []; st.msg = '';
    } catch (e) { if (my !== seq || !panel) return; st.results = null; st.msg = 'Search failed: ' + TM.errMsg(e); }
    renderResults();
  }
  function renderResults() {
    var box = panel && panel.querySelector('#fcres'); if (!box) return;
    if (st.msg) { box.innerHTML = '<p class="muted center" style="margin-top:20px">' + esc(st.msg) + '</p>'; return; }
    if (!st.results) { box.innerHTML = '<p class="muted center" style="margin-top:20px">Type at least 2 letters, or pick an item type. Misspelled names are okay.</p>'; return; }
    if (!st.results.length) { box.innerHTML = '<p class="muted center" style="margin-top:20px">No customers found. Try fewer words or a different spelling.</p>'; return; }
    box.innerHTML = '<p class="muted" style="margin:10px 0 0">' + st.results.length + (st.results.length >= 40 ? '+' : '') + ' found</p>' + st.results.map(function (c, i) {
      var meta = c.past_customer ? [c.job_count + (c.job_count === 1 ? ' job' : ' jobs'), c.last_job_date ? 'last ' + monthLbl(c.last_job_date) : '', c.last_item || ''].filter(Boolean).join(' · ') : '';
      return '<button type="button" class="fccard" data-i="' + i + '"><div class="nm">' + esc(c.full_name) + '</div>' +
        '<div class="muted">' + (place(c) ? esc(place(c)) : 'City not on file') + '</div>' +
        '<div>' + (c.past_customer ? '<span class="fctag past">PAST CUSTOMER</span>' : '') + (c.exclude_from_leads ? '<span class="fctag dns">Don\'t solicit</span>' : '') + tags(c.vehicle_types) + '</div>' +
        (meta ? '<div class="muted" style="margin-top:4px;overflow-wrap:anywhere">' + esc(meta) + '</div>' : '') + '</button>';
    }).join('');
    Array.prototype.forEach.call(box.querySelectorAll('.fccard'), function (b) { b.onclick = function () { openDetail(st.results[+b.dataset.i].customer_id, st.results[+b.dataset.i].full_name); }; });
  }

  /* ---------- customer detail ---------- */
  async function openDetail(id, nm) {
    shell(nm || 'Customer', openSearch, '<p class="muted center">Loading…</p>');
    var d;
    try {
      if (navigator.onLine === false) throw new Error('No internet connection');
      var r = await sb.rpc('find_customer_detail', { p_customer_id: id }); if (r.error) throw r.error; d = r.data;
    } catch (e) { if (!panel) return; shell(nm || 'Customer', openSearch, '<div class="msg err">' + esc(TM.errMsg(e)) + '</div>'); return; }
    if (!panel) return;
    var addrLine2 = [d.city, [d.state, d.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    var addrFull = [d.street, addrLine2].filter(Boolean).join(', ');
    var maps = addrFull ? (isApple ? 'https://maps.apple.com/?q=' : 'https://www.google.com/maps/search/?api=1&query=') + encodeURIComponent(addrFull) : '';
    var tel = d.phone_e164 ? String(d.phone_e164).replace(/[^\d+]/g, '') : '';
    var html = '<div class="card"><div style="font-size:20px;font-weight:700">' + esc(d.full_name) + '</div><div>' +
      (d.job_count > 0 ? '<span class="fctag past">PAST CUSTOMER</span>' : '') + (d.exclude_from_leads ? '<span class="fctag dns">Don\'t solicit</span>' : '') + tags(d.vehicle_types) + '</div>' +
      (d.last_item ? '<div class="muted" style="margin-top:6px">Last item: ' + esc(d.last_item) + '</div>' : '') + '</div>';
    html += '<div class="card"><div class="lbl muted" style="font-size:12.5px;text-transform:uppercase;letter-spacing:.04em">Phone</div><div>' + (d.phone_display ? esc(d.phone_display) : '<span class="muted">Not on file</span>') + '</div>' +
      (tel ? '<div class="links"><a class="btn primary" href="tel:' + esc(tel) + '">📞 Call</a><a class="btn" href="sms:' + esc(tel) + '">💬 Text</a></div>' : '') +
      '<div class="muted" style="font-size:12.5px;text-transform:uppercase;letter-spacing:.04em;margin-top:12px">Email</div><div style="overflow-wrap:anywhere">' + (d.email ? esc(d.email) : '<span class="muted">Not on file</span>') + '</div>' +
      (d.email ? '<div class="links"><a class="btn" href="mailto:' + esc(d.email) + '">✉️ Email</a></div>' : '') +
      '<div class="muted" style="font-size:12.5px;text-transform:uppercase;letter-spacing:.04em;margin-top:12px">Address</div><div>' + (addrFull ? esc(d.street || '') + (d.street ? '<br>' : '') + esc(addrLine2) : '<span class="muted">Not on file</span>') + '</div>' +
      (maps ? '<div class="links"><a class="btn" target="_blank" rel="noopener" href="' + esc(maps) + '">🗺️ Maps</a></div>' : '') + '</div>';
    html += '<h2>Recent jobs</h2><div class="card">';
    if (d.jobs && d.jobs.length) {
      html += d.jobs.map(function (j) {
        var inner = '<span><b>' + esc(j.id) + '</b> <span class="badge">' + esc(j.status || '') + '</span><br><span class="muted">' + esc([monthLbl(j.job_date), j.item || '', j.role || ''].filter(Boolean).join(' · ')) + '</span></span>' + (j.can_open ? '<span class="muted">Open ›</span>' : '');
        return j.can_open ? '<a class="fcjob" href="#" data-fcjob="' + esc(j.id) + '">' + inner + '</a>' : '<div class="fcjob off">' + inner + '</div>';
      }).join('');
    } else html += '<div class="muted">No jobs on file in the job list.</div>';
    if (d.earlier_shipments > 0) html += '<div class="muted" style="margin-top:8px">Plus ' + d.earlier_shipments + ' earlier shipment' + (d.earlier_shipments === 1 ? '' : 's') + ' on record.</div>';
    html += '</div>';
    html += d.exclude_from_leads ? '<div class="msg warn">Don\'t solicit. No referral lead for this customer.</div>' : '<p><button type="button" class="btn primary block" id="fcref">➕ Referral lead</button></p>';
    shell(d.full_name || 'Customer', openSearch, html);
    Array.prototype.forEach.call(panel.querySelectorAll('[data-fcjob]'), function (a) {
      a.onclick = function (e) { e.preventDefault(); var jid = a.dataset.fcjob, sup = d.is_supervisor; closePanel(false); location.hash = (sup ? '#/team/job/' : '#/job/') + encodeURIComponent(jid); };
    });
    var rb = panel.querySelector('#fcref');
    if (rb) rb.onclick = function () {
      var notes = 'Referral from customer list (' + d.customer_id + ').' + (d.email ? ' Email: ' + d.email + '.' : '') + (d.last_item ? ' Last item: ' + d.last_item + '.' : '');
      TM.leadPrefill = { cn: d.full_name, cp: d.phone_display || '', pc: d.city || '', nt: notes };
      closePanel(false);
      if (location.hash === '#/lead') R.lead(); else location.hash = '#/lead';
    };
  }

  /* ---------- hooks: wrap, never edit, the existing screens ---------- */
  var origJobs = R.jobs;
  R.jobs = async function () {
    await origJobs.apply(this, arguments);
    var h1 = view_h1();
    if (h1 && !document.getElementById('fcopen')) {
      var b = document.createElement('button'); b.type = 'button'; b.id = 'fcopen'; b.className = 'btn primary block'; b.textContent = '🔎 Find Customer'; b.style.margin = '0 0 10px';
      b.onclick = openSearch; h1.insertAdjacentElement('afterend', b);
    }
  };
  function view_h1() { var v = document.getElementById('view'); return v && v.querySelector('h1'); }
  var origLead = R.lead;
  R.lead = async function () {
    var pre = TM.leadPrefill; TM.leadPrefill = null; // used once; a normal visit has no prefill
    await origLead.apply(this, arguments);
    if (!pre) return;
    ['cn', 'cp', 'pc', 'nt'].forEach(function (k) { var el = document.getElementById(k); if (el && pre[k]) el.value = pre[k]; });
  };
})();
