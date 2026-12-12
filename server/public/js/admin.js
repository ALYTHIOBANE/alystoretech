import { api, session, euro } from './store.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const app = $('#app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const date = (s) => new Date(String(s).replace(' ', 'T') + 'Z').toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
const toast = (m) => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2400); };

const ORDER_STATUS = { confirmed: 'Confirmée', preparing: 'En préparation', shipped: 'Expédiée', delivered: 'Livrée', cancelled: 'Annulée' };
const QUOTE_STATUS = { new: 'Nouvelle', sent: 'Devis envoyé', accepted: 'Acceptée', refused: 'Refusée' };
const TICKET_STATUS = { open: 'Ouverte', in_progress: 'En cours', closed: 'Résolue' };
const pillClass = (s) => ({ delivered: 'ok', closed: 'ok', accepted: 'ok', cancelled: 'err', refused: 'err', new: 'warn', open: 'warn' })[s] || '';

let view = 'dashboard';
let stats = null;

function loginScreen(error = '') {
  app.innerHTML = `
    <div style="min-height:100vh;display:grid;place-items:center;padding:20px">
      <form class="panel" id="login" style="width:min(400px,100%)">
        <div class="logo" style="margin-bottom:16px"><img class="logo-img" src="/img/logo-embleme.jpg" alt="" width="73" height="40"><span>ALYSTORE<b>TECH</b></span></div>
        <h1 style="font-size:22px">Back office</h1>
        <div class="field"><label for="email">E-mail</label><input class="input" id="email" type="email" required autocomplete="username"></div>
        <div class="field" style="margin-top:10px"><label for="pass">Mot de passe</label><input class="input" id="pass" type="password" required autocomplete="current-password"></div>
        ${error ? `<div class="alert alert-err">${esc(error)}</div>` : ''}
        <button class="btn btn-block" style="margin-top:14px">Se connecter</button>
        <p class="muted" style="font-size:13px">Connectez-vous avec un compte administrateur (votre e-mail et votre mot de passe habituels).</p>
        <p style="font-size:13px"><a href="/">← Retour à la boutique</a></p>
      </form>
    </div>`;
  $('#login').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await api('/auth/login', { method: 'POST', body: { email: $('#email').value, password: $('#pass').value } });
      if (r.user.role !== 'admin') return loginScreen('Ce compte n’a pas accès au back office.');
      session.set(r.token, r.user);
      shell();
    } catch (err) { loginScreen(err.message); }
  });
}

async function shell() {
  stats = await api('/admin/stats');
  const items = [
    ['dashboard', 'Tableau de bord'],
    ['orders', 'Commandes'],
    ['products', 'Produits et stocks'],
    ['categories', 'Catégories'],
    ['promos', 'Codes promo'],
    ['quotes', 'Devis', stats.openQuotes],
    ['tickets', 'SAV', stats.openTickets],
    ['users', 'Clients et comptes'],
    ['settings', 'Contenu du site'],
  ];
  app.innerHTML = `
    <div class="admin">
      <nav class="side" aria-label="Back office">
        <div class="logo"><img class="logo-img" src="/img/logo-embleme.jpg" alt="" width="73" height="40"><span>ALYSTORE<b>TECH</b></span></div>
        ${items.map(([k, l, n]) => `<button data-view="${k}" class="${k === view ? 'active' : ''}">${l}${n ? `<span class="count">${n}</span>` : ''}</button>`).join('')}
        <hr style="border-color:rgba(255,255,255,.15);margin:18px 0">
        <button onclick="window.open('/','_blank')">Voir la boutique ↗</button>
        <button id="logout">Se déconnecter</button>
      </nav>
      <section class="content" id="content"></section>
    </div>`;
  $$('[data-view]').forEach((b) => b.addEventListener('click', () => { view = b.dataset.view; shell(); }));
  $('#logout').addEventListener('click', async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); session.clear(); loginScreen(); });
  await ({ dashboard, orders, products, categories, promos, quotes, tickets, users, settings })[view]();
}

const go = (v) => { view = v; shell(); };
const fmtShort = (n) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)} M` : n >= 1e3 ? `${Math.round(n / 1e3)} k` : `${n}`).replace('.', ',');
const pctChange = (cur, prev) => (prev ? Math.round(((cur - prev) / prev) * 100) : null);
let chartMode = 'daily';

/** Graphique en colonnes (une série) : CA TTC par période, survol et clavier pour le détail. */
function salesChart(el, rows, mode) {
  const W = Math.max(320, el.clientWidth || 640);
  const H = 220;
  const m = { top: 12, right: 8, bottom: 26, left: 48 };
  const iw = W - m.left - m.right;
  const ih = H - m.top - m.bottom;
  const max = Math.max(...rows.map((r) => r.revenueTtc), 0);
  // Graduations « rondes » : 1, 2 ou 5 × 10^n
  const rawStep = (max || 1) / 4;
  const p = 10 ** Math.floor(Math.log10(rawStep));
  const step = [1, 2, 5, 10].map((k) => k * p).find((s) => s >= rawStep);
  const top = Math.max(step * Math.ceil((max || 1) / step), step);
  const y = (v) => m.top + ih - (v / top) * ih;
  const band = iw / rows.length;
  const bw = Math.min(24, Math.max(4, band - 4)); // colonnes fines, l'espace restant sert d'air
  const label = (r) => mode === 'daily'
    ? new Date(`${r.period}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
    : new Date(`${r.period}-15T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' });
  const ticks = [];
  for (let v = 0; v <= top + 1e-9; v += step) ticks.push(v);
  // Une étiquette sur « every » : jamais moins de ~52 px entre deux étiquettes (pas de chevauchement sur téléphone)
  const every = Math.max(mode === 'daily' ? 5 : 1, Math.ceil(52 / band));
  const bars = rows.map((r, i) => {
    const x = m.left + i * band + (band - bw) / 2;
    const h = ih - (y(r.revenueTtc) - m.top);
    const rr = Math.min(4, h, bw / 2);
    const yb = m.top + ih;
    const d = h > 0 ? `M${x},${yb} V${yb - h + rr} Q${x},${yb - h} ${x + rr},${yb - h} H${x + bw - rr} Q${x + bw},${yb - h} ${x + bw},${yb - h + rr} V${yb} Z` : '';
    return `${d ? `<path class="bar" d="${d}"/>` : ''}
      <rect class="hit" x="${m.left + i * band}" y="${m.top}" width="${band}" height="${ih}" data-i="${i}" tabindex="0" role="img"
        aria-label="${esc(label(r))} : ${euro(r.revenueTtc)}, ${r.orders} commande(s)"></rect>
      ${i % every === 0 || i === rows.length - 1 ? `<text class="xt" x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${esc(label(r))}</text>` : ''}`;
  }).join('');
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="group" aria-label="Chiffre d’affaires TTC par ${mode === 'daily' ? 'jour' : 'mois'}">
      ${ticks.map((v) => `<line class="grid" x1="${m.left}" x2="${W - m.right}" y1="${y(v)}" y2="${y(v)}"/><text class="yt" x="${m.left - 8}" y="${y(v) + 4}" text-anchor="end">${fmtShort(v)}</text>`).join('')}
      ${bars}
    </svg><div class="tip" hidden></div>`;
  const tip = $('.tip', el);
  const show = (i, target) => {
    const r = rows[i];
    tip.innerHTML = `<strong>${esc(label(r))}</strong><br>${euro(r.revenueTtc)}<br><span>${r.orders} commande${r.orders > 1 ? 's' : ''}</span>`;
    tip.hidden = false;
    const box = target.getBoundingClientRect();
    const host = el.getBoundingClientRect();
    const left = Math.min(Math.max(box.left - host.left + box.width / 2 - tip.offsetWidth / 2, 0), host.width - tip.offsetWidth);
    tip.style.left = `${left}px`;
    tip.style.top = `${Math.max(0, y(r.revenueTtc) - tip.offsetHeight - 10)}px`;
    $$('.hit', el).forEach((h) => h.classList.toggle('on', h === target));
  };
  const hide = () => { tip.hidden = true; $$('.hit', el).forEach((h) => h.classList.remove('on')); };
  $$('.hit', el).forEach((h) => {
    h.addEventListener('pointerenter', () => show(+h.dataset.i, h));
    h.addEventListener('focus', () => show(+h.dataset.i, h));
    h.addEventListener('blur', hide);
  });
  el.addEventListener('pointerleave', hide);
}

async function dashboard() {
  const s = stats;
  const recent = (await api('/admin/orders')).slice(0, 6);
  const now = new Date();
  const hour = now.getHours();
  const hello = hour < 12 ? 'Bonjour' : hour < 18 ? 'Bon après-midi' : 'Bonsoir';
  const evo = pctChange(s.monthRevenueTtc, s.prevMonthRevenueTtc);
  const tasks = [
    ['orders', '📦', s.toPrepare, 'commande(s) à préparer'],
    ['orders', '💳', s.pendingPayments, 'paiement(s) en attente'],
    ['quotes', '📝', s.openQuotes, 'demande(s) de devis'],
    ['tickets', '🛠️', s.openTickets, 'demande(s) SAV ouvertes'],
    ['products', '⚠️', s.outOfStock, 'produit(s) en rupture'],
  ].filter((t) => t[2] > 0);
  $('#content').innerHTML = `
    <div class="dash-head">
      <div><h1>${hello}${s.adminName ? ` ${esc(s.adminName)}` : ''} 👋</h1>
        <p class="muted" style="margin:0">${now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · ${s.activeProducts} produits en ligne</p></div>
      <div class="quick">
        <button class="btn btn-sm" data-quick="product">+ Produit</button>
        <button class="btn btn-sm btn-ghost" data-go="promos">+ Code promo</button>
        <button class="btn btn-sm btn-ghost" data-go="settings">Contenu du site</button>
        <a class="btn btn-sm btn-ghost" href="/" target="_blank" rel="noopener">Boutique ↗</a>
      </div>
    </div>

    <section class="panel todo" aria-label="À traiter">
      <h3>À traiter</h3>
      ${tasks.length ? `<div class="todo-list">${tasks.map(([v, ico, n, l]) => `<button class="todo-item" data-go="${v}"><span class="ti" aria-hidden="true">${ico}</span><strong>${n}</strong> ${l}<span class="arrow" aria-hidden="true">→</span></button>`).join('')}</div>`
        : '<p class="muted" style="margin:0">✓ Rien en attente : tout est à jour.</p>'}
    </section>

    <div class="kpis">
      <div class="kpi"><div class="l">CA TTC du mois</div><div class="v">${euro(s.monthRevenueTtc)}</div>
        <div class="d">${evo === null ? 'Pas de ventes le mois dernier' : `<span class="${evo >= 0 ? 'up' : 'down'}">${evo >= 0 ? '▲' : '▼'} ${Math.abs(evo)} %</span> vs mois dernier (${euro(s.prevMonthRevenueTtc)})`}</div></div>
      <div class="kpi"><div class="l">Commandes du mois</div><div class="v">${s.monthOrders}</div><div class="d">${s.prevMonthOrders} le mois dernier · ${s.orders} au total</div></div>
      <div class="kpi"><div class="l">Panier moyen TTC</div><div class="v">${euro(s.averageBasketTtc)}</div><div class="d">CA total ${euro(s.revenueTtc)}</div></div>
      <div class="kpi"><div class="l">Clients</div><div class="v">${s.customers}</div><div class="d">${s.newCustomersMonth} nouveau(x) ce mois-ci</div></div>
    </div>

    <section class="panel chart-panel">
      <div class="chart-head">
        <div><h3>Chiffre d’affaires TTC par ${chartMode === 'daily' ? 'jour, 30 derniers jours' : 'mois, 12 derniers mois'}</h3>
          <p class="muted">Hors commandes annulées · paiements de test inclus</p></div>
        <div class="seg" role="group" aria-label="Période">
          <button data-mode="daily" aria-pressed="${chartMode === 'daily'}">30 jours</button>
          <button data-mode="monthly" aria-pressed="${chartMode === 'monthly'}">12 mois</button>
        </div>
      </div>
      <div class="chart" id="chart"></div>
      <details class="chart-table"><summary>Voir les chiffres en tableau</summary>
        <table class="table"><tr><th>Période</th><th>CA TTC</th><th>Commandes</th></tr>
          ${s[chartMode].filter((r) => r.orders).reverse().map((r) => `<tr><td>${esc(r.period)}</td><td>${euro(r.revenueTtc)}</td><td>${r.orders}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">Aucune vente sur la période.</td></tr>'}</table>
      </details>
    </section>

    <div class="two">
      <div class="panel"><h3 style="margin-top:0">Dernières commandes</h3>
        ${recent.length ? `<table class="table">${recent.map((o) => `<tr class="clickable" data-go="orders"><td><strong>${esc(o.number)}</strong><br><span class="muted">${esc(o.customerName)} · ${date(o.createdAt)}</span></td><td>${euro(o.totalTtc)}</td><td><span class="pill ${pillClass(o.status)}">${ORDER_STATUS[o.status]}</span></td></tr>`).join('')}</table>` : '<p class="muted">Aucune commande pour le moment.</p>'}
      </div>
      <div>
        <div class="panel"><h3 style="margin-top:0">Stock bas (2 ou moins)</h3>
          ${s.lowStock.length ? `<table class="table">${s.lowStock.map((p) => `<tr class="clickable" data-go="products"><td>${esc(p.name)}</td><td><span class="pill ${p.stock ? 'warn' : 'err'}">${p.stock ? `${p.stock} en stock` : 'Rupture'}</span></td></tr>`).join('')}</table>` : '<p class="muted">✓ Aucune alerte.</p>'}
        </div>
        <div class="panel" style="margin-top:16px"><h3 style="margin-top:0">Meilleures ventes</h3>
          ${s.topProducts.length ? `<table class="table">${s.topProducts.map((t) => `<tr><td>${esc(t.name)}</td><td>${t.qty} vendu(s)</td><td>${euro(t.revenueTtc)}</td></tr>`).join('')}</table>` : '<p class="muted">Pas encore de ventes.</p>'}
        </div>
      </div>
    </div>`;
  $$('#content [data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));
  $('[data-quick="product"]').addEventListener('click', async () => { view = 'products'; await shell(); productForm(null, await api('/admin/categories')); });
  $$('[data-mode]').forEach((b) => b.addEventListener('click', () => { chartMode = b.dataset.mode; dashboard(); }));
  const draw = () => { if ($('#chart')) salesChart($('#chart'), s[chartMode], chartMode); };
  draw();
  clearTimeout(dashboard.rt);
  window.onresize = () => { clearTimeout(dashboard.rt); dashboard.rt = setTimeout(draw, 150); };
}

async function orders() {
  const list = await api('/admin/orders');
  $('#content').innerHTML = `
    <h1>Commandes</h1>
    <div class="panel" style="overflow-x:auto">
      ${list.length ? `<table class="table"><tr><th>N°</th><th>Date</th><th>Client</th><th>Total TTC</th><th>Paiement</th><th>Livraison</th><th>Statut</th><th>Suivi</th><th></th></tr>
        ${list.map((o) => `<tr>
          <td><strong>${esc(o.number)}</strong></td><td>${date(o.createdAt)}</td>
          <td>${esc(o.customerName)}<br><span class="muted">${esc(o.email)}</span></td>
          <td>${euro(o.totalTtc)}</td>
          <td>${esc(o.paymentLabel)}<br><span class="pill ${o.paymentStatus === 'paid' || o.paymentStatus === 'paid_test' ? 'ok' : o.paymentStatus === 'failed' || o.paymentStatus === 'review' || o.paymentStatus === 'declared' ? 'err' : 'warn'}">${esc(o.paymentStatusLabel || o.paymentStatus)}</span>${o.paymentTx ? `<br><small class="muted" title="Identifiant de transaction">Transaction : <strong>${esc(o.paymentTx)}</strong></small>` : ''}</td>
          <td>${esc(o.shippingLabel)}<br><span class="muted">${esc(o.city)} · ${esc(o.phone)}</span></td>
          <td><select data-status="${o.id}">${Object.entries(ORDER_STATUS).map(([k, l]) => `<option value="${k}" ${k === o.status ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
          <td><input class="input" style="width:130px" data-track="${o.id}" value="${esc(o.trackingNumber)}" placeholder="N° de suivi"></td>
          <td class="row-actions">${['pending', 'awaiting', 'declared', 'failed', 'review'].includes(o.paymentStatus) ? `<button class="btn btn-sm" data-paid="${o.id}" title="Argent reçu (espèces, virement, mobile money vérifié)">Marquer payé</button>` : ''}<button class="btn btn-sm btn-ghost" data-detail="${o.id}">Détail</button></td>
        </tr>`).join('')}</table>` : '<p class="muted">Aucune commande.</p>'}
    </div>`;
  $$('[data-status]').forEach((s) => s.addEventListener('change', async () => {
    if (s.value === 'cancelled' && !confirm('Annuler la commande ? Le stock sera remis à jour.')) return orders();
    await api(`/admin/orders/${s.dataset.status}`, { method: 'PATCH', body: { status: s.value } });
    toast('Statut mis à jour');
  }));
  $$('[data-track]').forEach((i) => i.addEventListener('change', async () => {
    await api(`/admin/orders/${i.dataset.track}`, { method: 'PATCH', body: { trackingNumber: i.value } });
    toast('Numéro de suivi enregistré');
  }));
  $$('[data-paid]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Avez-vous bien vu l’argent arriver sur votre compte Wave / Orange Money (ou reçu le paiement) ? La commande sera marquée payée.')) return;
    await api(`/admin/orders/${b.dataset.paid}`, { method: 'PATCH', body: { paymentStatus: 'paid' } });
    toast('Paiement marqué comme reçu');
    orders();
  }));
  $$('[data-detail]').forEach((b) => b.addEventListener('click', async () => {
    const o = await api(`/admin/orders/${b.dataset.detail}`);
    modal(`<h2 style="margin-top:0">Commande ${esc(o.number)}</h2>
      <p>${esc(o.customerName)} · ${esc(o.email)} · ${esc(o.phone)}<br>${esc(o.address)}, ${esc(o.city)}</p>
      <table class="table">${o.items.map((i) => `<tr><td>${i.quantity} × ${esc(i.name)}${i.options.length ? `<br><span class="muted">+ ${i.options.map(esc).join(', ')}</span>` : ''}</td><td>${i.serialNumber ? `<img class="qr" src="/api/qr/${encodeURIComponent(i.serialNumber)}.svg" alt="QR code du n° de série ${esc(i.serialNumber)}">` : ''}${esc(i.serialNumber)}</td><td>${euro(i.lineTtc)}</td></tr>`).join('')}
      <tr><td>${esc(o.shippingLabel)}</td><td></td><td>${euro(o.shippingTtc)}</td></tr>
      ${o.discountTtc ? `<tr><td>Remise ${esc(o.promoCode)}</td><td></td><td>−${euro(o.discountTtc)}</td></tr>` : ''}
      <tr><th>Total TTC</th><th>dont TVA ${euro(o.vat)}</th><th>${euro(o.totalTtc)}</th></tr></table>
      <p class="muted" style="font-size:13px">Le QR code de chaque appareil ouvre sa fiche (garantie, accessoires, SAV) avec l’appareil photo du téléphone ou l’application ALYSTORETECH.</p>
      <p class="no-print"><button class="btn" onclick="window.print()">Imprimer (bon de livraison / facture)</button></p>`);
  }));
}

function modal(html) {
  const m = document.createElement('div');
  m.className = 'modal';
  m.innerHTML = `<div class="panel" role="dialog" aria-modal="true">${html}<p style="text-align:right"><button class="btn btn-ghost btn-sm" data-close>Fermer</button></p></div>`;
  document.body.appendChild(m);
  const close = () => m.remove();
  m.addEventListener('click', (e) => { if (e.target === m || e.target.matches('[data-close]')) close(); });
  return { el: m, close };
}

async function products() {
  const [list, cats] = await Promise.all([api('/admin/products'), api('/admin/categories')]);
  $('#content').innerHTML = `
    <div class="page-head"><h1>Produits et stocks</h1><button class="btn" id="new">+ Nouveau produit</button></div>
    <div class="toolbar-a"><input class="input" id="p-search" type="search" placeholder="Rechercher par nom, marque, référence…" aria-label="Rechercher un produit">
      <select id="p-filter" aria-label="Filtrer"><option value="">Tous (${list.length})</option><option value="on">En vente</option><option value="off">Désactivés</option><option value="low">Stock bas</option></select></div>
    <div class="panel" style="overflow-x:auto"><table class="table" id="p-table">
      <tr><th>Produit</th><th>Réf.</th><th>Catégorie</th><th>Prix TTC</th><th>Stock</th><th>Statut</th><th></th></tr>
      ${list.map((p) => `<tr data-row="${p.id}" data-text="${esc(`${p.name} ${p.brand} ${p.sku}`.toLowerCase())}" data-state="${p.active ? 'on' : 'off'}${p.stock <= 2 ? ' low' : ''}" style="${p.active ? '' : 'opacity:.55'}">
        <td><strong>${esc(p.name)}</strong><br><span class="muted">${esc(p.brand)}</span></td>
        <td>${esc(p.sku)}</td><td>${esc(p.category?.name || '—')}</td><td>${euro(p.priceTtc)}</td>
        <td><input class="input stock-in ${p.stock === 0 ? 'is-err' : p.stock <= 2 ? 'is-warn' : ''}" type="number" min="0" value="${p.stock}" data-stock="${p.id}" aria-label="Stock de ${esc(p.name)}"></td>
        <td>${p.active ? (p.quoteOnly ? 'Sur devis' : 'En vente') : 'Désactivé'}${p.featured ? ' · ⭐' : ''}</td>
        <td class="row-actions"><button class="btn btn-sm btn-ghost" data-edit="${p.id}">Modifier</button>
          ${p.active ? `<button class="btn btn-sm btn-ghost" data-off="${p.id}">Désactiver</button>` : `<button class="btn btn-sm" data-on="${p.id}">Réactiver</button>`}
          <button class="btn btn-sm btn-danger" data-del="${p.id}" title="Supprimer définitivement">Supprimer</button></td>
      </tr>`).join('')}
    </table></div>`;
  const filterRows = () => {
    const q = $('#p-search').value.trim().toLowerCase();
    const f = $('#p-filter').value;
    $$('[data-row]').forEach((r) => { r.hidden = (q && !r.dataset.text.includes(q)) || (f && !r.dataset.state.split(' ').includes(f)); });
  };
  $('#p-search').addEventListener('input', filterRows);
  $('#p-filter').addEventListener('change', filterRows);
  $('#new').addEventListener('click', () => productForm(null, cats));
  $$('[data-edit]').forEach((b) => b.addEventListener('click', () => productForm(list.find((p) => p.id === +b.dataset.edit), cats)));
  $$('[data-stock]').forEach((i) => i.addEventListener('change', async () => {
    try {
      await api(`/admin/products/${i.dataset.stock}`, { method: 'PATCH', body: { stock: i.value } });
      toast('Stock mis à jour');
    } catch (err) { toast(err.message); }
  }));
  $$('[data-off]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Désactiver ce produit ? Il ne sera plus visible sur la boutique (vous pourrez le réactiver).')) return;
    await api(`/admin/products/${b.dataset.off}`, { method: 'DELETE' });
    toast('Produit désactivé');
    products();
  }));
  $$('[data-on]').forEach((b) => b.addEventListener('click', async () => {
    await api(`/admin/products/${b.dataset.on}`, { method: 'PATCH', body: { active: true } });
    toast('Produit réactivé');
    products();
  }));
  $$('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    const p = list.find((x) => x.id === +b.dataset.del);
    if (!confirm(`Supprimer définitivement « ${p.name} » ? Cette action est irréversible.`)) return;
    try {
      await api(`/admin/products/${p.id}?definitif=1`, { method: 'DELETE' });
      toast('Produit supprimé');
      products();
    } catch (err) { alert(err.message); }
  }));
}

/** Envoie un fichier image brut au serveur (les photos ne passent pas par JSON). */
async function uploadImage(path, file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error(`« ${file.name} » : formats acceptés JPEG, PNG ou WebP.`);
  if (file.size > 8 * 1024 * 1024) throw new Error(`« ${file.name} » dépasse 8 Mo.`);
  const res = await fetch(`/api${path}`, { method: 'POST', headers: { 'content-type': file.type, authorization: `Bearer ${session.token}` }, body: file });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erreur ${res.status}`);
  return data;
}

/** Bloc « Photos » d'un produit : envoi (plusieurs à la fois), photo principale, suppression. */
function photoManager(box, p) {
  const render = (prod, error = '') => {
    box.innerHTML = `
      <h3>Photos du produit <span class="muted" style="font-weight:400;font-size:13px">${prod.images.length}/8 · la première est la photo principale</span></h3>
      ${prod.images.length ? `<div class="thumbs">${prod.images.map((img, i) => `<figure>
          <img src="${esc(img.url)}" alt="Photo ${i + 1} de ${esc(prod.name)}" loading="lazy">
          <figcaption>${i === 0 ? '<span class="pill ok">Principale</span>' : `<button type="button" class="link-btn" data-main="${esc(img.file)}">Mettre en principale</button>`}
            <button type="button" class="link-btn danger" data-rm="${esc(img.file)}">Supprimer</button></figcaption></figure>`).join('')}</div>`
        : `<p class="muted" style="margin:0 0 8px">Aucune photo : la boutique affiche ${prod.photoGeneric ? 'la photo d’illustration de la catégorie (non contractuelle)' : 'l’illustration et la vue 3D'}.</p>`}
      ${prod.images.length < 8 ? `<label class="btn btn-sm btn-ghost upload-btn">+ Ajouter des photos<input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden></label>
        <span class="muted" style="font-size:12px">JPEG, PNG ou WebP · 8 Mo max · fond clair et format carré ou 4:3 conseillés</span>` : ''}
      ${error ? `<div class="alert alert-err">${esc(error)}</div>` : ''}`;
    $('input[type=file]', box)?.addEventListener('change', async (e) => {
      let cur = prod;
      const errors = [];
      box.classList.add('busy');
      for (const file of [...e.target.files]) {
        try { cur = await uploadImage(`/admin/products/${p.id}/images`, file); } catch (err) { errors.push(err.message); }
      }
      box.classList.remove('busy');
      render(cur, errors.join(' '));
      if (!errors.length) toast('Photos ajoutées');
    });
    $$('[data-main]', box).forEach((b) => b.addEventListener('click', async () => render(await api(`/admin/products/${p.id}/images/${b.dataset.main}/main`, { method: 'POST' }))));
    $$('[data-rm]', box).forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('Supprimer cette photo ?')) return;
      render(await api(`/admin/products/${p.id}/images/${b.dataset.rm}`, { method: 'DELETE' }));
    }));
  };
  render(p);
}

function productForm(p, cats) {
  const specs = p ? Object.entries(p.specs).map(([k, v]) => `${k} : ${v}`).join('\n') : '';
  const opts = p ? p.options.map((o) => `${o.code} | ${o.name} | ${o.price_ttc}`).join('\n') : '';
  const m = modal(`
    <h2 style="margin-top:0">${p ? 'Modifier le produit' : 'Nouveau produit'}</h2>
    ${p ? '<section class="photos" id="photos"></section>' : '<p class="muted" style="font-size:13px">Les photos s’ajoutent juste après l’enregistrement du produit.</p>'}
    <form id="pf" class="form-grid">
      <div class="field full"><label>Nom *</label><input class="input" name="name" required value="${esc(p?.name)}"></div>
      <div class="field"><label>Référence (SKU) *</label><input class="input" name="sku" required value="${esc(p?.sku)}"></div>
      <div class="field"><label>Marque</label><input class="input" name="brand" value="${esc(p?.brand)}"></div>
      <div class="field"><label>Catégorie</label><select name="categoryId">${cats.map((c) => `<option value="${c.id}" ${c.id === p?.categoryId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
      <div class="field"><label>Prix TTC (FCFA) *</label><input class="input" name="priceTtc" required inputmode="numeric" value="${p ? p.priceTtc : ''}"></div>
      <div class="field"><label>Stock</label><input class="input" name="stock" type="number" min="0" value="${p?.stock ?? 0}"></div>
      <div class="field"><label>Poids (kg)</label><input class="input" name="weightKg" type="number" step="0.1" min="0" value="${p?.weightKg ?? 0}"></div>
      <div class="field"><label>Bilan conseillé tous les (mois)</label><input class="input" name="maintenanceMonths" type="number" min="1" value="${p?.maintenanceMonths ?? 12}"></div>
      <div class="field"><label>Garantie (mois)</label><input class="input" name="warrantyMonths" type="number" min="0" value="${p?.warrantyMonths ?? 12}"></div>
      <div class="field"><label>Couleur du modèle 3D</label><input class="input" name="modelColor" type="color" value="${esc(p?.modelColor || '#a7abb3')}" style="height:44px;padding:4px"></div>
      <div class="field full"><label>Description courte</label><input class="input" name="shortDescription" value="${esc(p?.shortDescription)}"></div>
      <div class="field full"><label>Description</label><textarea name="description" rows="3">${esc(p?.description)}</textarea></div>
      <div class="field full"><label>Caractéristiques (une par ligne : « Nom : valeur »)</label><textarea name="specs" rows="5">${esc(specs)}</textarea></div>
      <div class="field full"><label>Options (une par ligne : « code | nom | prix TTC »)</label><textarea name="options" rows="3">${esc(opts)}</textarea></div>
      <label><input type="checkbox" name="quoteOnly" ${p?.quoteOnly ? 'checked' : ''}> Vendue sur devis uniquement</label>
      <label><input type="checkbox" name="featured" ${p?.featured ? 'checked' : ''}> Mise en avant (accueil)</label>
      <label><input type="checkbox" name="active" ${!p || p.active ? 'checked' : ''}> Visible sur la boutique</label>
      <div class="full" id="pf-err"></div>
      <div class="full"><button class="btn">Enregistrer</button></div>
    </form>`);
  if (p) photoManager($('#photos', m.el), p);
  $('#pf', m.el).addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const body = Object.fromEntries(f.entries());
    body.quoteOnly = f.has('quoteOnly');
    body.featured = f.has('featured');
    body.active = f.has('active');
    body.specs = Object.fromEntries(String(body.specs).split('\n').map((l) => l.split(/\s*:\s*/)).filter((x) => x[0]?.trim() && x.length > 1).map(([k, ...v]) => [k.trim(), v.join(' : ').trim()]));
    body.options = String(body.options).split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((x) => x.length === 3 && x[0])
      .map(([code, name, price]) => ({ code, name, price_ht: Math.round((Number(price.replace(/[\s ]/g, '')) / 1.18) * 100) / 100 }));
    if (p) body.slug = p.slug;
    try {
      const saved = await api(p ? `/admin/products/${p.id}` : '/admin/products', { method: p ? 'PUT' : 'POST', body });
      m.close();
      await products();
      if (!p) { toast('Produit créé : ajoutez maintenant ses photos'); productForm(saved, cats); } // enchaîne sur les photos
      else toast('Produit enregistré');
    } catch (err) { $('#pf-err', m.el).innerHTML = `<div class="alert alert-err">${esc(err.message)}</div>`; }
  });
}

async function quotes() {
  const list = await api('/admin/quotes');
  $('#content').innerHTML = `<h1>Demandes de devis</h1>
    ${list.length ? list.map((q) => `<div class="panel" style="margin-bottom:12px">
      <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><div><strong>${esc(q.name)}</strong>${q.company ? ` · ${esc(q.company)}` : ''} · <a href="mailto:${esc(q.email)}">${esc(q.email)}</a> ${esc(q.phone)}<br>
        <span class="muted">${date(q.created_at)} · ${esc(q.product_name || 'Demande libre')} · quantité ${q.quantity}</span></div>
        <select data-qs="${q.id}">${Object.entries(QUOTE_STATUS).map(([k, l]) => `<option value="${k}" ${k === q.status ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      ${q.message ? `<p>${esc(q.message)}</p>` : ''}
      <div style="display:flex;gap:8px;flex-wrap:wrap"><input class="input" style="flex:1;min-width:200px" data-qa="${q.id}" placeholder="Réponse visible par le client (montant, délai…)" value="${esc(q.answer)}"><button class="btn btn-sm" data-qsave="${q.id}">Enregistrer</button><button class="btn btn-sm btn-danger" data-qdel="${q.id}">Supprimer</button></div>
    </div>`).join('') : '<div class="panel empty">Aucune demande de devis.</div>'}`;
  $$('[data-qdel]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Supprimer définitivement cette demande de devis ?')) return;
    await api(`/admin/quotes/${b.dataset.qdel}`, { method: 'DELETE' });
    toast('Demande supprimée');
    shell();
  }));
  $$('[data-qs]').forEach((s) => s.addEventListener('change', async () => { await api(`/admin/quotes/${s.dataset.qs}`, { method: 'PATCH', body: { status: s.value } }); toast('Statut mis à jour'); }));
  $$('[data-qsave]').forEach((b) => b.addEventListener('click', async () => {
    await api(`/admin/quotes/${b.dataset.qsave}`, { method: 'PATCH', body: { answer: $(`[data-qa="${b.dataset.qsave}"]`).value, status: 'sent' } });
    toast('Réponse enregistrée');
    shell();
  }));
}

async function tickets() {
  const list = await api('/admin/tickets');
  $('#content').innerHTML = `<h1>Service après-vente</h1>
    ${list.length ? list.map((t) => `<div class="panel" style="margin-bottom:12px">
      <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><div><strong>${esc(t.subject)}</strong> <span class="pill ${pillClass(t.status)}">${TICKET_STATUS[t.status]}</span><br>
        <span class="muted">${date(t.created_at)} · ${esc(t.first_name)} ${esc(t.last_name)} (${esc(t.email)})${t.machine_name ? ` · ${esc(t.machine_name)} — ${esc(t.serial_number)}` : ''}</span></div>
        <select data-ts="${t.id}">${Object.entries(TICKET_STATUS).map(([k, l]) => `<option value="${k}" ${k === t.status ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <p>${esc(t.message)}</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><input class="input" style="flex:1;min-width:200px" data-ta="${t.id}" placeholder="Réponse au client" value="${esc(t.answer)}"><button class="btn btn-sm" data-tsave="${t.id}">Répondre</button><button class="btn btn-sm btn-danger" data-tdel="${t.id}">Supprimer</button></div>
    </div>`).join('') : '<div class="panel empty">Aucune demande SAV.</div>'}`;
  $$('[data-tdel]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Supprimer définitivement cette demande SAV ?')) return;
    await api(`/admin/tickets/${b.dataset.tdel}`, { method: 'DELETE' });
    toast('Demande supprimée');
    shell();
  }));
  $$('[data-ts]').forEach((s) => s.addEventListener('change', async () => { await api(`/admin/tickets/${s.dataset.ts}`, { method: 'PATCH', body: { status: s.value } }); toast('Statut mis à jour'); }));
  $$('[data-tsave]').forEach((b) => b.addEventListener('click', async () => {
    await api(`/admin/tickets/${b.dataset.tsave}`, { method: 'PATCH', body: { answer: $(`[data-ta="${b.dataset.tsave}"]`).value, status: 'in_progress' } });
    toast('Réponse envoyée');
    shell();
  }));
}

async function categories() {
  const list = await api('/admin/categories');
  $('#content').innerHTML = `
    <div class="page-head"><h1>Catégories</h1><button class="btn" id="new">+ Nouvelle catégorie</button></div>
    <div class="panel" style="overflow-x:auto">${list.length ? `<table class="table"><tr><th>Photo d’illustration</th><th>Nom</th><th>Adresse</th><th>Produits</th><th>Description</th><th></th></tr>
      ${list.map((c) => `<tr><td>${c.image ? `<img class="cat-thumb" src="/uploads/${esc(c.image)}" alt="">` : '<span class="muted">Aucune</span>'}</td><td><strong>${esc(c.name)}</strong></td><td><a href="/#/catalogue?cat=${esc(c.slug)}" target="_blank" rel="noopener">${esc(c.slug)}</a></td>
        <td>${c.count} en vente${c.products > c.count ? ` · ${c.products - c.count} désactivé(s)` : ''}</td><td class="muted">${esc(c.description)}</td>
        <td class="row-actions"><button class="btn btn-sm btn-ghost" data-photo="${c.id}">Photo</button><button class="btn btn-sm btn-ghost" data-edit="${c.id}">Modifier</button><button class="btn btn-sm btn-danger" data-del="${c.id}" ${c.products ? 'title="Contient des produits"' : ''}>Supprimer</button></td></tr>`).join('')}</table>`
      : '<p class="muted">Aucune catégorie.</p>'}</div>
    <p class="muted" style="font-size:13px">Une catégorie qui contient des produits ne peut pas être supprimée : déplacez d’abord ses produits (Produits › Modifier).<br>La photo d’illustration s’affiche pour les produits de la catégorie qui n’ont pas encore leur propre photo, avec la mention « Photo d’illustration, non contractuelle ».</p>`;
  $$('[data-photo]').forEach((b) => b.addEventListener('click', () => categoryPhoto(list.find((c) => c.id === +b.dataset.photo))));
  const form = (c) => {
    const m = modal(`<h2 style="margin-top:0">${c ? 'Modifier la catégorie' : 'Nouvelle catégorie'}</h2>
      <form id="cf" class="form-grid">
        <div class="field full"><label for="cf-name">Nom *</label><input class="input" id="cf-name" name="name" required maxlength="80" value="${esc(c?.name)}"></div>
        <div class="field full"><label for="cf-slug">Adresse (slug, facultatif)</label><input class="input" id="cf-slug" name="slug" maxlength="80" value="${esc(c?.slug)}" placeholder="générée à partir du nom"></div>
        <div class="field full"><label for="cf-desc">Description</label><textarea id="cf-desc" name="description" rows="3" maxlength="500">${esc(c?.description)}</textarea></div>
        <div class="full" id="cf-err"></div>
        <div class="full"><button class="btn">Enregistrer</button></div>
      </form>`);
    $('#cf', m.el).addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(c ? `/admin/categories/${c.id}` : '/admin/categories', { method: c ? 'PUT' : 'POST', body: Object.fromEntries(new FormData(e.target)) });
        m.close();
        toast('Catégorie enregistrée');
        categories();
      } catch (err) { $('#cf-err', m.el).innerHTML = `<div class="alert alert-err">${esc(err.message)}</div>`; }
    });
  };
  $('#new').addEventListener('click', () => form(null));
  $$('[data-edit]').forEach((b) => b.addEventListener('click', () => form(list.find((c) => c.id === +b.dataset.edit))));
  $$('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    const c = list.find((x) => x.id === +b.dataset.del);
    if (!confirm(`Supprimer la catégorie « ${c.name} » ?`)) return;
    try { await api(`/admin/categories/${c.id}`, { method: 'DELETE' }); toast('Catégorie supprimée'); categories(); } catch (err) { alert(err.message); }
  }));
}

/** Photo d'illustration d'une catégorie : envoi avec crédit (auteur, licence), suppression. */
function categoryPhoto(c) {
  const m = modal(`<h2 style="margin-top:0">Photo d’illustration — ${esc(c.name)}</h2>
    ${c.image ? `<img class="cat-preview" src="/uploads/${esc(c.image)}" alt="Photo actuelle">` : '<p class="muted">Aucune photo pour le moment.</p>'}
    <form id="cpf" class="form-grid">
      <div class="field full"><label for="cp-credit">Crédit (auteur, source, licence)</label><input class="input" id="cp-credit" name="credit" maxlength="300" value="${esc(c.image_credit)}" placeholder="Ex. Photo : Jean Dupont, Wikimedia Commons, CC BY 4.0"></div>
      <div class="field full"><label for="cp-file">${c.image ? 'Remplacer la photo' : 'Photo'} (JPEG, PNG ou WebP, 8 Mo max)</label><input id="cp-file" type="file" accept="image/jpeg,image/png,image/webp"></div>
      <div class="full" id="cp-err"></div>
      <div class="full row-actions"><button class="btn">Enregistrer</button>${c.image ? '<button type="button" class="btn btn-danger" id="cp-del">Retirer la photo</button>' : ''}</div>
    </form>`);
  $('#cpf', m.el).addEventListener('submit', async (e) => {
    e.preventDefault();
    const file = $('#cp-file', m.el).files[0];
    const credit = $('#cp-credit', m.el).value.trim();
    try {
      if (file) await uploadImage(`/admin/categories/${c.id}/image?credit=${encodeURIComponent(credit)}`, file);
      else await api(`/admin/categories/${c.id}`, { method: 'PUT', body: { name: c.name, slug: c.slug, description: c.description, imageCredit: credit } });
      m.close();
      toast('Photo enregistrée');
      categories();
    } catch (err) { $('#cp-err', m.el).innerHTML = `<div class="alert alert-err">${esc(err.message)}</div>`; }
  });
  $('#cp-del', m.el)?.addEventListener('click', async () => {
    if (!confirm('Retirer la photo d’illustration de cette catégorie ?')) return;
    await api(`/admin/categories/${c.id}/image`, { method: 'DELETE' });
    m.close();
    toast('Photo retirée');
    categories();
  });
}

async function promos() {
  const list = await api('/admin/promos');
  const today = new Date().toISOString().slice(0, 10);
  $('#content').innerHTML = `
    <div class="page-head"><h1>Codes promo</h1><button class="btn" id="new">+ Nouveau code</button></div>
    <div class="panel" style="overflow-x:auto">${list.length ? `<table class="table"><tr><th>Code</th><th>Remise</th><th>Valable jusqu’au</th><th>État</th><th>Utilisations</th><th></th></tr>
      ${list.map((p) => {
        const expired = p.validUntil && p.validUntil < today;
        return `<tr><td><strong>${esc(p.code)}</strong></td><td>−${p.percent} %</td><td>${p.validUntil ? new Date(p.validUntil).toLocaleDateString('fr-FR') : 'Sans limite'}</td>
        <td><span class="pill ${!p.active || expired ? 'err' : 'ok'}">${!p.active ? 'Désactivé' : expired ? 'Expiré' : 'Actif'}</span></td><td>${p.uses} commande(s)</td>
        <td class="row-actions"><button class="btn btn-sm btn-ghost" data-edit="${esc(p.code)}">Modifier</button><button class="btn btn-sm btn-ghost" data-toggle="${esc(p.code)}">${p.active ? 'Désactiver' : 'Activer'}</button><button class="btn btn-sm btn-danger" data-del="${esc(p.code)}">Supprimer</button></td></tr>`;
      }).join('')}</table>` : '<p class="muted">Aucun code promo.</p>'}</div>
    <p class="muted" style="font-size:13px">Le client saisit le code dans son panier. Supprimer un code ne modifie pas les commandes déjà passées.</p>`;
  const form = (p) => {
    const m = modal(`<h2 style="margin-top:0">${p ? `Modifier ${esc(p.code)}` : 'Nouveau code promo'}</h2>
      <form id="pf2" class="form-grid">
        <div class="field"><label for="pc-code">Code *</label><input class="input" id="pc-code" name="code" required pattern="[A-Za-z0-9_-]{3,30}" value="${esc(p?.code)}" ${p ? 'readonly' : ''} placeholder="TABASKI10" style="text-transform:uppercase"></div>
        <div class="field"><label for="pc-pct">Remise (%) *</label><input class="input" id="pc-pct" name="percent" type="number" min="1" max="90" required value="${p?.percent ?? 10}"></div>
        <div class="field"><label for="pc-until">Valable jusqu’au</label><input class="input" id="pc-until" name="validUntil" type="date" value="${esc(p?.validUntil)}"></div>
        <label style="align-self:end"><input type="checkbox" name="active" ${!p || p.active ? 'checked' : ''}> Code actif</label>
        <div class="full" id="pc-err"></div>
        <div class="full"><button class="btn">Enregistrer</button></div>
      </form>`);
    $('#pf2', m.el).addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const body = { ...Object.fromEntries(f), active: f.has('active') };
      try {
        await api(p ? `/admin/promos/${encodeURIComponent(p.code)}` : '/admin/promos', { method: p ? 'PUT' : 'POST', body });
        m.close();
        toast('Code promo enregistré');
        promos();
      } catch (err) { $('#pc-err', m.el).innerHTML = `<div class="alert alert-err">${esc(err.message)}</div>`; }
    });
  };
  const find = (code) => list.find((p) => p.code === code);
  $('#new').addEventListener('click', () => form(null));
  $$('[data-edit]').forEach((b) => b.addEventListener('click', () => form(find(b.dataset.edit))));
  $$('[data-toggle]').forEach((b) => b.addEventListener('click', async () => {
    const p = find(b.dataset.toggle);
    await api(`/admin/promos/${encodeURIComponent(p.code)}`, { method: 'PUT', body: { ...p, active: !p.active } });
    toast(p.active ? 'Code désactivé' : 'Code activé');
    promos();
  }));
  $$('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm(`Supprimer le code ${b.dataset.del} ?`)) return;
    await api(`/admin/promos/${encodeURIComponent(b.dataset.del)}`, { method: 'DELETE' });
    toast('Code supprimé');
    promos();
  }));
}

async function users() {
  const list = await api('/admin/users');
  const me = session.user?.id;
  $('#content').innerHTML = `
    <div class="page-head"><h1>Clients et comptes</h1><button class="btn btn-ghost btn-sm" id="csv">Exporter les clients (CSV)</button></div>
    <div class="toolbar-a"><input class="input" id="u-search" type="search" placeholder="Rechercher par nom, e-mail, téléphone…" aria-label="Rechercher un compte">
      <select id="u-filter" aria-label="Filtrer"><option value="">Tous (${list.length})</option><option value="customer">Clients</option><option value="admin">Administrateurs</option></select></div>
    <div class="panel" style="overflow-x:auto">${list.length ? `<table class="table"><tr><th>Compte</th><th>Rôle</th><th>Entreprise</th><th>Téléphone</th><th>Inscrit le</th><th>Commandes</th><th>Total TTC</th><th></th></tr>
      ${list.map((c) => `<tr data-row data-role="${c.role}" data-text="${esc(`${c.first_name} ${c.last_name} ${c.email} ${c.phone} ${c.company}`.toLowerCase())}">
        <td>${esc(c.first_name)} ${esc(c.last_name)}${c.id === me ? ' <span class="muted">(vous)</span>' : ''}<br><span class="muted">${esc(c.email)}</span></td>
        <td><span class="pill ${c.role === 'admin' ? 'warn' : ''}">${c.role === 'admin' ? 'Administrateur' : 'Client'}</span></td>
        <td>${esc(c.company)}</td><td>${esc(c.phone)}</td><td>${date(c.created_at)}</td><td>${c.orders}</td><td>${euro(c.spent_ttc)}</td>
        <td class="row-actions"><button class="btn btn-sm btn-ghost" data-edit="${c.id}">Modifier</button>${c.id === me ? '' : `<button class="btn btn-sm btn-danger" data-del="${c.id}">Supprimer</button>`}</td></tr>`).join('')}</table>`
      : '<p class="muted">Aucun compte.</p>'}</div>
    <p class="muted" style="font-size:13px">Un compte qui a passé des commandes est conservé (factures, garanties). Un nouvel administrateur doit se reconnecter pour obtenir ses droits.</p>`;
  const filterRows = () => {
    const q = $('#u-search').value.trim().toLowerCase();
    const f = $('#u-filter').value;
    $$('[data-row]').forEach((r) => { r.hidden = (q && !r.dataset.text.includes(q)) || (f && r.dataset.role !== f); });
  };
  $('#u-search').addEventListener('input', filterRows);
  $('#u-filter').addEventListener('change', filterRows);
  $$('[data-edit]').forEach((b) => b.addEventListener('click', () => {
    const c = list.find((x) => x.id === +b.dataset.edit);
    const m = modal(`<h2 style="margin-top:0">Modifier le compte</h2>
      <form id="uf" class="form-grid">
        <div class="field"><label for="uf-fn">Prénom</label><input class="input" id="uf-fn" name="firstName" value="${esc(c.first_name)}"></div>
        <div class="field"><label for="uf-ln">Nom</label><input class="input" id="uf-ln" name="lastName" value="${esc(c.last_name)}"></div>
        <div class="field full"><label for="uf-em">E-mail *</label><input class="input" id="uf-em" name="email" type="email" required value="${esc(c.email)}"></div>
        <div class="field"><label for="uf-ph">Téléphone</label><input class="input" id="uf-ph" name="phone" value="${esc(c.phone)}"></div>
        <div class="field"><label for="uf-co">Entreprise</label><input class="input" id="uf-co" name="company" value="${esc(c.company)}"></div>
        <div class="field full"><label for="uf-role">Rôle</label><select id="uf-role" name="role" ${c.id === me ? 'disabled' : ''}>
          <option value="customer" ${c.role === 'customer' ? 'selected' : ''}>Client</option>
          <option value="admin" ${c.role === 'admin' ? 'selected' : ''}>Administrateur (accès au back office)</option></select></div>
        <div class="full" id="uf-err"></div>
        <div class="full"><button class="btn">Enregistrer</button></div>
      </form>`);
    $('#uf', m.el).addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.target));
      if (c.id === me) body.role = 'admin';
      if (body.role === 'admin' && c.role !== 'admin' && !confirm(`Donner l’accès complet au back office à ${c.email} ?`)) return;
      try {
        await api(`/admin/users/${c.id}`, { method: 'PUT', body });
        m.close();
        toast('Compte enregistré');
        users();
      } catch (err) { $('#uf-err', m.el).innerHTML = `<div class="alert alert-err">${esc(err.message)}</div>`; }
    });
  }));
  $$('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    const c = list.find((x) => x.id === +b.dataset.del);
    if (!confirm(`Supprimer définitivement le compte ${c.email} ? Ses demandes SAV seront supprimées.`)) return;
    try { await api(`/admin/users/${c.id}`, { method: 'DELETE' }); toast('Compte supprimé'); users(); } catch (err) { alert(err.message); }
  }));
  $('#csv').addEventListener('click', () => {
    const rows = [['Prénom', 'Nom', 'E-mail', 'Entreprise', 'Téléphone', 'Rôle', 'Commandes', 'Total TTC']]
      .concat(list.filter((c) => c.role === 'customer').map((c) => [c.first_name, c.last_name, c.email, c.company, c.phone, 'Client', c.orders, Math.round(c.spent_ttc)]));
    const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv' }));
    a.download = 'clients-alystoretech.csv';
    a.click();
  });
}

const PAGE_LABELS = { cgv: 'Conditions générales de vente', mentions: 'Mentions légales', confidentialite: 'Confidentialité et cookies' };

async function settings() {
  const s = await api('/admin/settings');
  const f = (name, label, value, { max = 300, area = false, rows = 3, type = 'text', hint = '' } = {}) => `
    <div class="field ${area ? 'full' : ''}"><label for="st-${name}">${label}</label>
      ${area ? `<textarea id="st-${name}" name="${name}" rows="${rows}" maxlength="${max}">${esc(value)}</textarea>`
        : `<input class="input" id="st-${name}" name="${name}" type="${type}" maxlength="${max}" value="${esc(value)}">`}
      ${hint ? `<small class="muted">${hint}</small>` : ''}</div>`;
  $('#content').innerHTML = `
    <div class="page-head"><h1>Contenu du site</h1><a class="btn btn-ghost btn-sm" href="/" target="_blank" rel="noopener">Voir la boutique ↗</a></div>
    <form id="sf" class="settings">
      <section class="panel"><h2>Coordonnées</h2><p class="muted">Utilisées par les boutons WhatsApp, le formulaire de contact, le pied de page et l’application.</p>
        <div class="form-grid">
          ${f('whatsapp', 'Numéro WhatsApp *', s.whatsapp, { max: 30, hint: 'Ex. 77 353 37 98 (indicatif +221 ajouté automatiquement)' })}
          ${f('email', 'E-mail *', s.email, { max: 200, type: 'email' })}
          ${f('city', 'Ville / adresse', s.city, { max: 120 })}
        </div></section>
      <section class="panel"><h2>Bandeau et accueil</h2>
        <div class="form-grid">
          ${f('topbar', 'Bandeau du haut', s.topbar, { max: 160, hint: 'Visible sur toutes les pages, aussi sur téléphone' })}
          ${f('topbarMore', 'Bandeau (suite, ordinateur seulement)', s.topbarMore, { max: 200 })}
          ${f('heroTitle', 'Titre de l’accueil *', s.heroTitle, { max: 160, area: true, rows: 2 })}
          ${f('heroText', 'Texte de l’accueil', s.heroText, { max: 600, area: true, rows: 3 })}
          ${f('footerText', 'Présentation dans le pied de page', s.footerText, { max: 300, area: true, rows: 2 })}
        </div></section>
      <section class="panel"><h2>Livraison (FCFA TTC)</h2>
        <div class="form-grid">
          ${f('ship.dakarTtc', 'Livraison à domicile — Dakar', s.shipping.dakarTtc, { type: 'number' })}
          ${f('ship.freeDakarFromTtc', 'Livraison Dakar offerte dès', s.shipping.freeDakarFromTtc, { type: 'number', hint: '0 = jamais offerte' })}
          ${f('ship.regionsTtc', 'Livraison en régions', s.shipping.regionsTtc, { type: 'number' })}
        </div></section>
      <section class="panel"><h2>Pages légales</h2><p class="muted">Laissez une ligne vide entre deux paragraphes.</p>
        ${Object.entries(PAGE_LABELS).map(([k, l]) => `<details class="page-edit"><summary>${l}</summary><div class="form-grid">
          ${f(`page.${k}.title`, 'Titre', s.pages[k].title, { max: 120 })}
          ${f(`page.${k}.text`, 'Texte', s.pages[k].text, { max: 20000, area: true, rows: 10 })}
          <p class="full"><a href="/#/page/${k}" target="_blank" rel="noopener">Voir la page ↗</a></p></div></details>`).join('')}
      </section>
      <div id="sf-err"></div>
      <div class="save-bar"><button class="btn">Enregistrer les modifications</button></div>
    </form>`;
  $('#sf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = { shipping: {}, pages: {} };
    for (const [k, v] of new FormData(e.target)) {
      const [a, b, c] = k.split('.');
      if (a === 'ship') body.shipping[b] = v;
      else if (a === 'page') (body.pages[b] ||= {})[c] = v;
      else body[k] = v;
    }
    try {
      await api('/admin/settings', { method: 'PUT', body });
      $('#sf-err').innerHTML = '';
      toast('Contenu du site enregistré');
    } catch (err) {
      $('#sf-err').innerHTML = `<div class="alert alert-err">${esc(err.message)}</div>`;
      $('#sf-err').scrollIntoView({ block: 'center' });
    }
  });
}

if (session.user?.role === 'admin') shell().catch(() => { session.clear(); loginScreen(); });
else loginScreen();
