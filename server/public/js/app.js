import { api, cart, compare, session, euro, onChange } from './store.js';
import { machineArt } from './art.js';

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const main = $('#main');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const date = (s) => new Date(String(s).replace(' ', 'T') + (String(s).length > 10 ? 'Z' : '')).toLocaleDateString('fr-FR');

let categories = [];

// ---------------- Contact : WhatsApp et e-mail ----------------
// Coordonnées lues sur le serveur (/api/shop, réglables dans server/.env) ; valeurs de secours si l'API ne répond pas.
let shop = { name: 'ALYSTORETECH', whatsapp: '221773533798', whatsappDisplay: '+221 77 353 37 98', email: 'alythiobane2000@gmail.com', city: 'Dakar, Sénégal' };
const waLink = (text = '') => `https://wa.me/${shop.whatsapp}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
const mailLink = (subject = '', body = '') => `mailto:${shop.email}?subject=${encodeURIComponent(subject)}${body ? `&body=${encodeURIComponent(body)}` : ''}`;
const icon = (name) => `<svg class="ico" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const pageUrl = (hash) => `${location.origin}/${hash}`;
const isPhone = () => matchMedia('(max-width: 760px)').matches;

/** Barre fixe du bas (téléphone, #buy-bar) : masquée tant que le bouton principal de la page est à l'écran. */
let barObserver = null;
function stickyBar(mainBtn) {
  barObserver?.disconnect(); // le panier se redessine sans changer de page : un seul observateur à la fois
  barObserver = null;
  const bar = $('#buy-bar');
  if (!bar || !mainBtn || !('IntersectionObserver' in window)) return;
  barObserver = new IntersectionObserver(([e]) => bar.classList.toggle('off', e.isIntersecting));
  barObserver.observe(mainBtn);
}

// ---------------- 3D et relief ----------------
// La 3D (three.js) est chargée à la demande ; sans WebGL, les illustrations 2D restent affichées.
let three = null;
const load3d = () => (load3d.p ||= import('./viewer3d.js').then((m) => (three = m)).catch((e) => { console.warn('3D indisponible', e); return null; }));
const stillHere = (el) => el && document.body.contains(el);

/** Effet de relief : la carte s'incline vers le pointeur, avec un reflet lumineux. */
function bindTilt(root = main) {
  if (matchMedia('(prefers-reduced-motion: reduce), (hover: none)').matches) return;
  $$('.card, .cat-card, .tilt', root).forEach((el) => {
    el.classList.add('tilt-on');
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      el.style.setProperty('--ry', `${(x - 0.5) * 12}deg`);
      el.style.setProperty('--rx', `${(0.5 - y) * 10}deg`);
      el.style.setProperty('--gx', `${x * 100}%`);
      el.style.setProperty('--gy', `${y * 100}%`);
    });
    el.addEventListener('pointerleave', () => {
      el.style.setProperty('--rx', '0deg');
      el.style.setProperty('--ry', '0deg');
    });
  });
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2600);
}

function stockLabel(p) {
  if (p.quoteOnly) return '<span class="stock ok">Sur devis</span>';
  if (p.stock <= 0) return '<span class="stock out">Rupture de stock</span>';
  if (p.stock <= 2) return `<span class="stock low">Plus que ${p.stock} en stock</span>`;
  return '<span class="stock ok">En stock</span>';
}

/** Visuel d'un produit : sa photo (ou la photo d'illustration de sa catégorie), sinon l'illustration dessinée. */
const productVisual = (p, size, slug = p.category?.slug) => p.photo
  ? `<img class="pimg ${p.photoGeneric ? 'cover' : 'contain'}" src="${esc(p.photo)}" alt="${p.photoGeneric ? '' : esc(p.name)}" loading="lazy" decoding="async">`
  : machineArt(slug, size, p.name);

function productCard(p) {
  return `<article class="card">
    <a class="card-media" href="#/produit/${p.slug}" aria-label="${esc(p.name)}">
      ${p.quoteOnly ? '<span class="tag">Sur devis</span>' : p.featured ? '<span class="tag tag-amber">Populaire</span>' : ''}
      ${productVisual(p, 190)}
      ${p.photoGeneric ? '<span class="tag tag-illu" title="Photo d’illustration, non contractuelle">Illustration</span>' : ''}
      <span class="badge3d" title="Visible en 3D sur la fiche produit">3D</span>
    </a>
    <div class="card-body">
      <span class="brand">${esc(p.brand)}</span>
      <a class="card-title" href="#/produit/${p.slug}">${esc(p.name)}</a>
      <span class="muted desc" style="font-size:14px">${esc(p.shortDescription)}</span>
      <div class="price">${euro(p.priceTtc)} <small>TTC</small></div>
      ${stockLabel(p)}
      <div class="card-actions">
        ${p.quoteOnly
          ? `<a class="btn btn-sm btn-dark" href="#/devis?produit=${p.id}">Demander un devis</a>`
          : p.stock <= 0
            ? `<a class="btn btn-sm btn-wa" target="_blank" rel="noopener" href="${waLink(`Bonjour ALYSTORETECH, le produit ${p.name} (réf. ${p.sku}) est en rupture : quand sera-t-il de nouveau disponible ? ${pageUrl(`#/produit/${p.slug}`)}`)}">${icon('chat')} Disponibilité</a>`
            : `<button class="btn btn-sm" data-add="${p.id}">Ajouter au panier</button>`}
        <label class="compare-check"><input type="checkbox" data-compare="${p.id}" ${compare.has(p.id) ? 'checked' : ''}> Comparer</label>
      </div>
    </div>
  </article>`;
}

function bindCards(root = main) {
  $$('[data-add]', root).forEach((b) => b.addEventListener('click', () => {
    cart.add(Number(b.dataset.add));
    toast('Produit ajouté au panier');
  }));
  $$('[data-compare]', root).forEach((c) => c.addEventListener('change', () => {
    if (!compare.toggle(Number(c.dataset.compare))) {
      c.checked = false;
      toast('Vous pouvez comparer 4 produits au maximum');
    }
  }));
}

// ---------------- Pages ----------------

async function home() {
  const [featured] = await Promise.all([api('/products?featured=1')]);
  document.title = 'ALYSTORETECH — Ordinateurs portables, tablettes, iPad et accessoires';
  main.innerHTML = `
    <section class="hero">
      <div>
        <h1>${esc(shop.heroTitle || 'Ordinateurs portables, tablettes et iPad, livrés prêts à l’emploi')}</h1>
        ${shop.heroText ? `<p>${esc(shop.heroText)}</p>` : ''}
        <p><a class="btn" href="#/catalogue">Voir le catalogue</a> &nbsp; <a class="btn btn-ghost" style="color:#fff;border-color:#fff" href="#/devis">Demander un devis</a></p>
      </div>
      <div class="hero-art hero-3d" id="hero3d">${machineArt('ordinateurs-portables', 300)}</div>
    </section>
    <div class="reassure">
      <div><strong>Livraison 24 h à Dakar</strong>${shop.shipping?.freeDakarFromTtc > 0 ? `Offerte dès ${euro(shop.shipping.freeDakarFromTtc)}` : 'Livraison rapide'}, partout au Sénégal</div>
      <div><strong>Prêt à l’emploi</strong>Configuration et transfert de données en option</div>
      <div><strong>Produits neufs garantis</strong>Extension de garantie et assurance casse disponibles</div>
      <div><strong>Paiement simple</strong>Wave, Orange Money ou à la livraison</div>
    </div>
    <h2>Nos univers</h2>
    <div class="cat-grid">${categories.map((c) => `
      <a class="cat-card${c.imageUrl ? ' has-photo' : ''}" href="#/catalogue?cat=${c.slug}">${c.imageUrl ? `<img class="cat-img" src="${esc(c.imageUrl)}" alt="" loading="lazy">` : machineArt(c.slug, 120)}<div>${esc(c.name)}</div><div class="muted">${c.count} produit${c.count > 1 ? 's' : ''}</div></a>`).join('')}
    </div>
    <h2>Meilleures ventes</h2>
    <div class="grid">${featured.map(productCard).join('')}</div>`;
  bindCards();
  load3d().then((m) => {
    const el = $('#hero3d');
    if (!m || !stillHere(el) || !m.webglAvailable()) return;
    el.innerHTML = '';
    m.mountHeroScene(el);
  });
}

async function catalogue(params) {
  const cat = params.get('cat') || '';
  const q = params.get('q') || '';
  const sort = params.get('tri') || '';
  const min = params.get('min') || '';
  const max = params.get('max') || '';
  const qs = new URLSearchParams({ ...(cat && { category: cat }), ...(q && { q }), ...(sort && { sort }), ...(min && { min }), ...(max && { max }) });
  const products = await api(`/products?${qs}`);
  const current = categories.find((c) => c.slug === cat);
  document.title = `${current ? current.name : q ? `Recherche « ${q} »` : 'Catalogue'} — ALYSTORETECH`;
  main.innerHTML = `
    <div class="crumbs"><a href="#/">Accueil</a> › Catalogue${current ? ` › ${esc(current.name)}` : ''}</div>
    <h1>${current ? esc(current.name) : q ? `Résultats pour « ${esc(q)} »` : 'Tous nos produits'}</h1>
    <div class="layout">
      <aside class="filters" aria-label="Filtres"><details id="filters-box" open>
        <summary>${icon('filter')} Filtres${min || max ? ' <span class="pill">prix</span>' : ''}</summary>
        <h3>Catégorie</h3>
        <label><input type="radio" name="cat" value="" ${!cat ? 'checked' : ''}> Toutes</label>
        ${categories.map((c) => `<label><input type="radio" name="cat" value="${c.slug}" ${c.slug === cat ? 'checked' : ''}> ${esc(c.name)} (${c.count})</label>`).join('')}
        <h3>Prix TTC (FCFA)</h3>
        <div style="display:flex;gap:8px"><input type="number" id="f-min" placeholder="Min" value="${esc(min)}" min="0" step="1000"><input type="number" id="f-max" placeholder="Max" value="${esc(max)}" min="0" step="1000"></div>
        <p><button class="btn btn-sm btn-dark btn-block" id="f-apply">Appliquer</button></p>
      </details></aside>
      <section>
        <div class="toolbar">
          <span class="muted">${products.length} produit${products.length > 1 ? 's' : ''}</span>
          <label>Trier par <select id="sort">
            <option value="">Pertinence</option>
            <option value="price_asc" ${sort === 'price_asc' ? 'selected' : ''}>Prix croissant</option>
            <option value="price_desc" ${sort === 'price_desc' ? 'selected' : ''}>Prix décroissant</option>
            <option value="name" ${sort === 'name' ? 'selected' : ''}>Nom</option>
            <option value="newest" ${sort === 'newest' ? 'selected' : ''}>Nouveautés</option>
          </select></label>
        </div>
        ${products.length ? `<div class="grid">${products.map(productCard).join('')}</div>`
          : `<div class="empty"><p>Aucun produit ne correspond à votre recherche.</p><a class="btn" href="#/devis">Demander un devis personnalisé</a></div>`}
      </section>
    </div>`;
  const go = (changes) => {
    const p = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
    location.hash = `#/catalogue?${p}`;
  };
  $$('input[name=cat]').forEach((r) => r.addEventListener('change', () => go({ cat: r.value })));
  $('#sort').addEventListener('change', (e) => go({ tri: e.target.value }));
  $('#f-apply').addEventListener('click', () => go({ min: $('#f-min').value, max: $('#f-max').value }));
  if (isPhone()) $('#filters-box').open = false; // sur téléphone, les filtres se déplient à la demande
  bindCards();
}

async function product(slug) {
  const p = await api(`/products/${encodeURIComponent(slug)}`);
  document.title = `${p.name} — ALYSTORETECH`;
  main.innerHTML = `
    <div class="crumbs"><a href="#/">Accueil</a> › <a href="#/catalogue?cat=${p.category?.slug}">${esc(p.category?.name)}</a> › ${esc(p.name)}</div>
    <div class="product">
      <div>
        <div class="product-media stage3d${p.photo ? ' show-photo' : ''}" id="media">
          ${p.photo ? `<figure class="photo-view" id="photo-view"><img id="main-photo" src="${esc(p.photo)}" alt="${esc(p.name)}${p.photoGeneric ? ' (photo d’illustration)' : ''}">
            ${p.photoGeneric ? `<figcaption>Photo d’illustration, non contractuelle${p.photoCredit ? ` · ${esc(p.photoCredit)}` : ''}</figcaption>` : ''}</figure>` : ''}
          <div class="stage-canvas" id="stage" ${p.photo ? 'hidden' : ''}>${machineArt(p.category?.slug, 420, p.name)}</div>
          <div class="stage-tools" id="stage-tools" hidden>
            <button type="button" class="chip" id="v-rotate" aria-pressed="true">⟳ Rotation auto</button>
            <button type="button" class="chip" id="v-open" hidden>Fermer l’écran</button>
            <button type="button" class="chip" id="v-reset">Vue de face</button>
          </div>
          <p class="stage-hint" id="stage-hint" hidden>${matchMedia('(pointer: coarse)').matches ? 'Glissez un doigt pour faire tourner · pincez pour zoomer' : 'Glissez pour faire tourner · Ctrl + molette pour zoomer'}</p>
          ${p.photo ? `<div class="view-switch" role="group" aria-label="Affichage"><button type="button" data-viewmode="photo" aria-pressed="true">Photo${p.images.length > 1 ? 's' : ''}</button><button type="button" data-viewmode="3d" aria-pressed="false">Vue 3D</button></div>` : ''}
        </div>
        ${p.images.length > 1 ? `<div class="gallery" role="list">${p.images.map((img, i) => `<button type="button" role="listitem" class="gthumb${i ? '' : ' on'}" data-photo="${esc(img.url)}" aria-label="Photo ${i + 1}"><img src="${esc(img.url)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
      </div>
      <div class="buybox">
        <span class="brand">${esc(p.brand)} · Réf. ${esc(p.sku)}</span>
        <h1 style="margin:0">${esc(p.name)}</h1>
        <p class="muted" style="margin:0">${esc(p.shortDescription)}</p>
        <div class="price" id="price">${euro(p.priceTtc)} <small>TTC</small></div>
        <div class="muted" style="font-size:13px">${euro(p.priceHt)} HT · TVA 18 %</div>
        ${stockLabel(p)}
        ${p.options.length ? `<div><strong>Options</strong>${p.options.map((o) => `
          <label class="opt"><span><input type="checkbox" value="${o.code}" data-price="${o.price_ttc}"> ${esc(o.name)}</span><span>+ ${euro(o.price_ttc)}</span></label>`).join('')}</div>` : ''}
        ${p.quoteOnly ? `
          <a class="btn btn-dark btn-block" href="#/devis?produit=${p.id}">Demander un devis</a>
          <p class="muted" style="font-size:14px;margin:0">Offre sur mesure pour les entreprises et les écoles : réponse sous 48 h ouvrées.</p>` : `
          <div style="display:flex;gap:10px;align-items:center">
            <div class="qty"><button type="button" id="minus" aria-label="Diminuer">−</button><input id="qty" value="1" inputmode="numeric" aria-label="Quantité"><button type="button" id="plus" aria-label="Augmenter">+</button></div>
            <button class="btn" style="flex:1" id="add" ${p.stock <= 0 ? 'disabled' : ''}>Ajouter au panier</button>
          </div>
          ${p.stock <= 0 ? `<a class="btn btn-wa btn-block" target="_blank" rel="noopener" href="${waLink(`Bonjour ALYSTORETECH, le produit ${p.name} (réf. ${p.sku}) est en rupture : quand sera-t-il de nouveau disponible ? ${pageUrl(`#/produit/${p.slug}`)}`)}">${icon('chat')} Rupture : demander la disponibilité sur WhatsApp</a>` : ''}
          <a class="btn btn-ghost btn-block" href="#/devis?produit=${p.id}">Équiper une équipe ou une classe ? Demander un devis</a>`}
        <label class="compare-check"><input type="checkbox" data-compare="${p.id}" ${compare.has(p.id) ? 'checked' : ''}> Ajouter au comparateur</label>
        <ul class="perks">
          <li>Livraison en 24 h à Dakar, en 48 à 72 h en régions, ou retrait en boutique</li>
          <li>Configuration et transfert de vos données en option</li>
          <li>Garantie ${p.warrantyMonths} mois · facture fournie</li>
        </ul>
        <div class="help-box">
          <strong>Une question sur ce produit ?</strong>
          <span class="muted">Disponibilité, configuration, paiement : un conseiller vous répond.</span>
          <div class="help-actions">
            <a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="${waLink(`Bonjour ALYSTORETECH, je suis intéressé(e) par : ${p.name} (réf. ${p.sku}, ${euro(p.priceTtc)}). ${pageUrl(`#/produit/${p.slug}`)}`)}">${icon('chat')} WhatsApp</a>
            <a class="btn btn-ghost btn-sm" href="${mailLink(`Question : ${p.name} (réf. ${p.sku})`, `Bonjour,\n\nJ’ai une question sur ce produit : ${p.name} (réf. ${p.sku}).\n${pageUrl(`#/produit/${p.slug}`)}\n\n`)}">${icon('mail')} E-mail</a>
          </div>
        </div>
      </div>
    </div>
    ${p.quoteOnly ? `<div class="buy-bar" id="buy-bar"><div class="bb-info"><strong>Sur devis</strong><small>Réponse sous 48 h</small></div><a class="btn btn-dark" href="#/devis?produit=${p.id}">Demander un devis</a></div>`
      : `<div class="buy-bar" id="buy-bar"><div class="bb-info"><strong id="bb-price">${euro(p.priceTtc)}</strong><small>TTC · ${p.stock > 0 ? 'en stock' : 'rupture'}</small></div>${p.stock <= 0 ? `<a class="btn btn-wa" target="_blank" rel="noopener" href="${waLink(`Bonjour ALYSTORETECH, quand le produit ${p.name} (réf. ${p.sku}) sera-t-il disponible ?`)}">${icon('chat')} Disponibilité</a>` : `<button class="btn" id="bb-add">${icon('cart')} Ajouter</button>`}</div>`}
    <h2>Caractéristiques techniques</h2>
    <table class="specs">${Object.entries(p.specs).map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}
      ${Object.keys(p.specs).some((k) => /^poids$/i.test(k.trim())) || !p.weightKg ? '' : `<tr><th>Poids</th><td>${String(p.weightKg).replace('.', ',')} kg</td></tr>`}</table>
    <p><a href="/api/products/${p.slug}/manual" target="_blank" rel="noopener">📄 Télécharger la fiche technique et la notice</a></p>
    <h2>Description</h2>
    <p>${esc(p.description)}</p>
    ${p.related.length ? `<h2>Dans la même catégorie</h2><div class="grid">${p.related.map(productCard).join('')}</div>` : ''}`;

  // Vue 3D : tout de suite s'il n'y a pas de photo, sinon au premier clic sur « Vue 3D »
  const mount3d = () => load3d().then((m) => {
    const stage = $('#stage');
    if (!m || !stillHere(stage)) return;
    stage.innerHTML = '';
    const v = m.mountProductViewer(stage, p);
    if (!v) { stage.innerHTML = machineArt(p.category?.slug, 420, p.name); return; }
    $('#stage-tools').hidden = false;
    $('#stage-hint').hidden = false;
    $('#v-rotate').addEventListener('click', (e) => {
      const on = v.toggleRotate();
      e.currentTarget.setAttribute('aria-pressed', on);
    });
    $('#v-reset').addEventListener('click', () => v.reset());
    if (v.canOpen) {
      const b = $('#v-open');
      b.hidden = false;
      b.addEventListener('click', () => { b.textContent = v.toggleOpen() ? 'Fermer l’écran' : 'Ouvrir l’écran'; });
    }
  });
  if (!p.photo) mount3d();
  let mounted = !p.photo;
  $$('[data-viewmode]').forEach((b) => b.addEventListener('click', () => {
    const is3d = b.dataset.viewmode === '3d';
    $$('[data-viewmode]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    $('#media').classList.toggle('show-photo', !is3d);
    $('#photo-view').hidden = is3d;
    $('#stage').hidden = !is3d;
    if (is3d && !mounted) { mounted = true; mount3d(); }
  }));
  $$('[data-photo]').forEach((t) => t.addEventListener('click', () => {
    $('#main-photo').src = t.dataset.photo;
    $$('.gthumb').forEach((x) => x.classList.toggle('on', x === t));
    $('[data-viewmode="photo"]')?.click();
  }));
  const opts = () => $$('.opt input:checked').map((i) => i.value);
  const updatePrice = () => {
    const extra = $$('.opt input:checked').reduce((s, i) => s + Number(i.dataset.price), 0);
    $('#price').innerHTML = `${euro(p.priceTtc + extra)} <small>TTC</small>`;
    if ($('#bb-price')) $('#bb-price').textContent = euro(p.priceTtc + extra);
  };
  stickyBar($('#add') || $('.buybox .btn-dark'));
  $('#bb-add')?.addEventListener('click', () => $('#add').click());
  $$('.opt input').forEach((i) => i.addEventListener('change', updatePrice));
  if (!p.quoteOnly) {
    const qty = $('#qty');
    const clamp = (v) => Math.max(1, Math.min(99, parseInt(v, 10) || 1));
    $('#minus').addEventListener('click', () => (qty.value = clamp(qty.value - 1)));
    $('#plus').addEventListener('click', () => (qty.value = clamp(+qty.value + 1)));
    $('#add').addEventListener('click', () => {
      cart.add(p.id, clamp(qty.value), opts());
      toast('Produit ajouté au panier');
    });
  }
  bindCards();
}

async function cartPage() {
  document.title = 'Panier — ALYSTORETECH';
  if (!cart.items.length) {
    main.innerHTML = `<h1>Votre panier</h1><div class="panel empty"><p>Votre panier est vide.</p><a class="btn" href="#/catalogue">Découvrir nos produits</a></div>`;
    return;
  }
  const q = await api('/cart/quote', { method: 'POST', body: { items: cart.items, promoCode: cart.promo, shippingMethod: cart.shipping } });
  main.innerHTML = `
    <h1>Votre panier</h1>
    <div class="cart">
      <div>
        <div class="panel">${q.lines.map((l, i) => `
          <div class="cart-line">
            <div class="thumb">${l.photo ? `<img src="${esc(l.photo)}" alt="" loading="lazy">` : machineArt(l.categorySlug, 70, l.name)}</div>
            <div><a class="card-title" href="#/produit/${l.slug}">${esc(l.name)}</a>
              ${l.optionNames.length ? `<div class="muted" style="font-size:13px">+ ${l.optionNames.map(esc).join(', ')}</div>` : ''}
              <div class="muted" style="font-size:13px">${euro(l.unitPriceTtc)} TTC l’unité</div></div>
            <div class="qty"><button data-dec="${i}" aria-label="Diminuer">−</button><input value="${l.quantity}" data-qty="${i}" aria-label="Quantité"><button data-inc="${i}" aria-label="Augmenter">+</button></div>
            <div style="text-align:right"><strong>${euro(l.lineTtc)}</strong><br><button class="link-btn" data-del="${i}">Retirer</button></div>
          </div>`).join('')}
        </div>
        ${q.errors.length ? `<div class="alert alert-err">${q.errors.map(esc).join('<br>')}</div>` : ''}
        <div class="panel" style="margin-top:16px">
          <h3 style="margin-top:0">Mode de livraison</h3>
          ${q.shippingOptions.map((o) => `
            <label class="ship-opt"><input type="radio" name="ship" value="${o.code}" ${o.code === q.shippingMethod ? 'checked' : ''}>
              <span><strong>${esc(o.name)}</strong><br><span class="muted" style="font-size:14px">${esc(o.description)}</span></span>
              <span class="p">${o.price_ttc ? euro(o.price_ttc) : 'Gratuit'}</span></label>`).join('')}
          <p class="muted" style="font-size:13px;margin:0">Poids total : ${q.weightKg} kg</p>
        </div>
      </div>
      <aside class="panel">
        <h3 style="margin-top:0">Récapitulatif</h3>
        <div class="sum-row"><span>Sous-total</span><span>${euro(q.subtotalTtc)}</span></div>
        ${q.discountHt ? `<div class="sum-row" style="color:var(--ok)"><span>Code ${esc(q.promo.code)} (−${q.promo.percent} %)</span><span>−${euro(q.discountTtc)}</span></div>` : ''}
        <div class="sum-row"><span>Livraison</span><span>${q.shippingTtc ? euro(q.shippingTtc) : 'Gratuite'}</span></div>
        <div class="sum-row sum-total"><span>Total TTC</span><span>${euro(q.totalTtc)}</span></div>
        <div class="sum-row muted" style="font-size:13px"><span>dont TVA</span><span>${euro(q.vat)}</span></div>
        <form id="promo-form" style="display:flex;gap:8px;margin:12px 0">
          <input class="input" id="promo" placeholder="Code promo" value="${esc(cart.promo)}" aria-label="Code promo">
          <button class="btn btn-sm btn-ghost">OK</button>
        </form>
        ${q.promoRejected ? '<div class="alert alert-err">Ce code promo n’est pas valable.</div>' : ''}
        <a class="btn btn-block" id="checkout-btn" href="#/commande" ${q.errors.length ? 'aria-disabled="true" style="pointer-events:none;opacity:.5"' : ''}>Passer commande</a>
        <p class="muted" style="font-size:13px;text-align:center">Wave · Orange Money · paiement à la livraison</p>
        <p class="help-line">Besoin d’aide pour commander ? <a target="_blank" rel="noopener" href="${waLink(`Bonjour ALYSTORETECH, j’ai besoin d’aide pour ma commande (${q.lines.map((l) => `${l.quantity} × ${l.name}`).join(', ')}).`)}">${icon('chat')} WhatsApp</a></p>
      </aside>
    </div>
    ${q.errors.length ? '' : `<div class="buy-bar" id="buy-bar"><div class="bb-info"><strong>${euro(q.totalTtc)}</strong><small>Total TTC · ${cart.count} article${cart.count > 1 ? 's' : ''}</small></div><a class="btn" href="#/commande">Commander</a></div>`}`;
  stickyBar($('#checkout-btn'));
  const items = cart.items;
  $$('[data-dec]').forEach((b) => b.addEventListener('click', () => { cart.setQty(+b.dataset.dec, items[+b.dataset.dec].quantity - 1); cartPage(); }));
  $$('[data-inc]').forEach((b) => b.addEventListener('click', () => { cart.setQty(+b.dataset.inc, items[+b.dataset.inc].quantity + 1); cartPage(); }));
  $$('[data-qty]').forEach((i) => i.addEventListener('change', () => { cart.setQty(+i.dataset.qty, parseInt(i.value, 10) || 0); cartPage(); }));
  $$('[data-del]').forEach((b) => b.addEventListener('click', () => { cart.setQty(+b.dataset.del, 0); cartPage(); }));
  $$('input[name=ship]').forEach((r) => r.addEventListener('change', () => { cart.shipping = r.value; cartPage(); }));
  $('#promo-form').addEventListener('submit', (e) => { e.preventDefault(); cart.promo = $('#promo').value.trim(); cartPage(); });
}

async function checkout() {
  document.title = 'Commande — ALYSTORETECH';
  if (!cart.items.length) return (location.hash = '#/panier');
  const [q, pm] = await Promise.all([
    api('/cart/quote', { method: 'POST', body: { items: cart.items, promoCode: cart.promo, shippingMethod: cart.shipping } }),
    api('/payment-methods').catch(() => ({ simulation: true, methods: [{ code: 'cod', label: 'Paiement à la livraison', hint: '' }] })),
  ]);
  const u = session.user || {};
  main.innerHTML = `
    <div class="crumbs"><a href="#/panier">Panier</a> › Commande</div>
    <h1>Finaliser la commande</h1>
    ${!session.user ? `<div class="alert alert-info">Vous avez déjà un compte ? <a href="#/compte">Connectez-vous</a> pour retrouver vos appareils et factures. Vous pouvez aussi commander sans compte.</div>` : ''}
    <form class="cart" id="checkout-form" novalidate>
      <div>
        <div class="panel">
          <h3 style="margin-top:0">Coordonnées de livraison</h3>
          <div class="form-grid">
            <div class="field full"><label for="c-name">Nom et prénom ou raison sociale *</label><input class="input" id="c-name" required value="${esc([u.firstName, u.lastName].filter(Boolean).join(' '))}" autocomplete="name"></div>
            <div class="field"><label for="c-email">E-mail *</label><input class="input" id="c-email" type="email" required value="${esc(u.email || '')}" autocomplete="email"></div>
            <div class="field"><label for="c-phone">Téléphone * (livreur, Wave, Orange Money)</label><input class="input" id="c-phone" type="tel" required placeholder="77 123 45 67" value="${esc(u.phone || '')}" autocomplete="tel"></div>
            <div class="field full"><label for="c-address">Adresse ou quartier *</label><input class="input" id="c-address" required placeholder="Ex. : Sacré-Cœur 3, villa 120" autocomplete="street-address"></div>
            <div class="field"><label for="c-zip">Point de repère</label><input class="input" id="c-zip" placeholder="Ex. : près de la pharmacie"></div>
            <div class="field"><label for="c-city">Ville *</label><input class="input" id="c-city" required list="sn-cities" autocomplete="address-level2"><datalist id="sn-cities">${["Dakar", "Pikine", "Guédiawaye", "Rufisque", "Thiès", "Mbour", "Saint-Louis", "Touba", "Kaolack", "Ziguinchor", "Diourbel", "Louga", "Tambacounda", "Kolda", "Fatick"].map((c) => `<option value="${c}">`).join("")}</datalist></div>
          </div>
        </div>
        <div class="panel" style="margin-top:16px">
          <h3 style="margin-top:0">Paiement</h3>
          ${pm.simulation ? '<div class="alert alert-info">Paiement en ligne en mode simulation : aucun argent n’est débité. Il s’active dès que les clés Wave ou PayDunya sont renseignées sur le serveur.</div>'
            : pm.sandbox ? '<div class="alert alert-info">Paiements en mode test PayDunya : utilisez un compte de test, aucun argent réel n’est débité.</div>' : ''}
          ${pm.methods.map((m, i) => `<label class="ship-opt"><input type="radio" name="pay" value="${esc(m.code)}" ${i === 0 ? 'checked' : ''}><span><strong>${esc(m.label)}</strong><br><span class="muted" style="font-size:14px">${esc(m.hint || '')}</span></span></label>`).join('')}
          ${pm.methods.some((m) => m.online) ? '<p class="muted" style="font-size:13px;margin:8px 0 0">🔒 Paiement en ligne : vous serez redirigé vers la page sécurisée de l’opérateur.</p>' : ''}
          ${pm.methods.some((m) => m.direct) ? '<p class="muted" style="font-size:13px;margin:8px 0 0">Wave ou Orange Money : après la commande, vous verrez le montant et le numéro auquel envoyer le paiement. La commande est confirmée dès réception.</p>' : ''}
        </div>
      </div>
      <aside class="panel">
        <h3 style="margin-top:0">Votre commande</h3>
        ${q.lines.map((l) => `<div class="sum-row"><span>${l.quantity} × ${esc(l.name)}</span><span>${euro(l.lineTtc)}</span></div>`).join('')}
        ${q.discountHt ? `<div class="sum-row" style="color:var(--ok)"><span>Remise ${esc(q.promo.code)}</span><span>−${euro(q.discountTtc)}</span></div>` : ''}
        <div class="sum-row"><span>${esc(q.shippingOptions.find((o) => o.code === q.shippingMethod).name)}</span><span>${q.shippingTtc ? euro(q.shippingTtc) : 'Gratuit'}</span></div>
        <div class="sum-row sum-total"><span>Total TTC</span><span>${euro(q.totalTtc)}</span></div>
        <div class="sum-row muted" style="font-size:13px"><span>dont TVA 18 %</span><span>${euro(q.vat)}</span></div>
        <label style="display:flex;gap:8px;font-size:14px;margin:14px 0"><input type="checkbox" id="cgv" required> <span>J’accepte les <a href="#/page/cgv" target="_blank">conditions générales de vente</a> *</span></label>
        <div id="err"></div>
        <button class="btn btn-block" id="pay-btn">Commander et payer</button>
      </aside>
    </form>`;
  $('#checkout-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#pay-btn');
    btn.disabled = true;
    try {
      const order = await api('/orders', {
        method: 'POST',
        body: {
          items: cart.items,
          promoCode: cart.promo,
          shippingMethod: cart.shipping,
          paymentMethod: $('input[name=pay]:checked').value,
          acceptTerms: $('#cgv').checked,
          customer: { name: $('#c-name').value, email: $('#c-email').value, phone: $('#c-phone').value, address: [$('#c-address').value, $('#c-zip').value].filter((s) => s.trim()).join(' — '), city: $('#c-city').value },
        },
      });
      cart.clear();
      cart.promo = '';
      // localStorage (et non sessionStorage) : au retour de Wave ou d’Orange Money, le site peut s’ouvrir dans un autre onglet.
      localStorage.setItem('aly_last_order', JSON.stringify({ number: order.number, email: order.email }));
      if (order.payment?.redirectUrl) { btn.textContent = 'Ouverture du paiement…'; location.href = order.payment.redirectUrl; return; }
      if (order.paymentError) sessionStorage.setItem('aly_pay_error', order.paymentError);
      location.hash = `#/confirmation/${order.number}`;
    } catch (err) {
      $('#err').innerHTML = `<div class="alert alert-err">${esc(err.message)}</div>`;
      btn.disabled = false;
    }
  });
}

async function confirmation(number) {
  const last = JSON.parse(localStorage.getItem('aly_last_order') || sessionStorage.getItem('aly_last_order') || '{}');
  const email = last.number === number ? last.email || '' : '';
  let o = await api(`/orders/${encodeURIComponent(number)}?email=${encodeURIComponent(email)}`);
  // Paiement en ligne pas encore confirmé : on demande au serveur de vérifier auprès de l’opérateur.
  if (o.onlinePayment && o.paymentStatus !== 'paid') {
    o = await api(`/orders/${encodeURIComponent(number)}/payment/check`, { method: 'POST', body: { email } }).catch(() => o);
  }
  const payError = sessionStorage.getItem('aly_pay_error');
  sessionStorage.removeItem('aly_pay_error');
  document.title = `Commande ${o.number} — ALYSTORETECH`;
  if (o.directPayment && o.paymentStatus !== 'paid' && o.status !== 'cancelled') return directPaymentPage(o, email);
  const unpaid = o.onlinePayment && o.paymentStatus !== 'paid';
  const head = !unpaid
    ? `<h1>✅ Merci pour votre commande</h1>
       <p>Votre commande <strong>${esc(o.number)}</strong> est confirmée${o.paymentStatus === 'paid' ? ' et payée' : ''}. Le récapitulatif est rattaché à l’adresse ${esc(o.email)}.</p>`
    : o.paymentStatus === 'failed'
      ? `<h1>Le paiement n’a pas abouti</h1>
         <div class="alert alert-err">Le paiement ${esc(o.paymentLabel)} a été annulé ou refusé. Votre commande <strong>${esc(o.number)}</strong> est gardée : vous pouvez réessayer, ou choisir le paiement à la livraison en nous écrivant.</div>`
      : `<h1>Commande ${esc(o.number)} enregistrée</h1>
         <div class="alert alert-info">${payError ? esc(payError) + ' ' : ''}${o.paymentStatus === 'review' ? 'Nous vérifions votre paiement : notre équipe vous contacte rapidement.' : `Paiement ${esc(o.paymentLabel)} en attente. Si vous venez de payer, la confirmation peut prendre quelques instants.`}</div>`;
  main.innerHTML = `<div class="panel" style="max-width:720px;margin:0 auto">
    ${head}
    ${unpaid && o.paymentStatus !== 'review' ? `<div class="pay-actions">
        <button class="btn" id="pay-again">Payer ${euro(o.totalTtc)} avec ${esc(o.paymentLabel)}</button>
        <button class="btn btn-ghost" id="pay-check">J’ai payé : vérifier</button>
        <a class="btn btn-wa" target="_blank" rel="noopener" href="${waLink(`Bonjour ALYSTORETECH, j’ai un souci de paiement pour la commande ${o.number}.`)}">${icon('chat')} Aide</a>
      </div><div id="pay-err"></div>` : ''}
    ${o.paymentMethod === 'transfer' ? '<div class="alert alert-info">Nous préparerons votre commande dès réception de votre virement. Les coordonnées bancaires vous seront communiquées par notre service client.</div>' : ''}
    ${orderDetail(o)}
    <p><a class="btn" href="#/catalogue">Continuer mes achats</a> ${session.user ? '<a class="btn btn-ghost" href="#/compte">Voir mes commandes</a>' : '<a class="btn btn-ghost" href="#/compte">Créer un compte pour suivre mes appareils</a>'}</p>
  </div>`;
  $('#pay-check')?.addEventListener('click', () => route());
  $('#pay-again')?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    try {
      const p = await api(`/orders/${encodeURIComponent(o.number)}/pay`, { method: 'POST', body: { email } });
      location.href = p.redirectUrl;
    } catch (err) {
      $('#pay-err').innerHTML = `<div class="alert alert-err">${esc(err.message)}</div>`;
      e.target.disabled = false;
    }
  });
}

/** Paiement par envoi direct (Wave / Orange Money) au numéro de la boutique, puis déclaration de la transaction. */
function directPaymentPage(o, email) {
  const d = o.directPayment;
  const declared = o.paymentStatus === 'declared';
  const isOm = o.paymentMethod === 'orange_money_direct';
  const proof = waLink(`Bonjour ALYSTORETECH, j’ai payé la commande ${o.number} (${euro(o.totalTtc)}) par ${d.label}. Identifiant de transaction : ${o.paymentTx || '…'}`);
  main.innerHTML = `<div class="panel" style="max-width:720px;margin:0 auto">
    <h1>${declared ? '✅ Paiement déclaré' : `Payez avec ${esc(d.label)}`}</h1>
    ${declared
      ? `<div class="alert alert-info">Merci ! Nous vérifions la réception de ${euro(o.totalTtc)} (transaction <strong>${esc(o.paymentTx)}</strong>) et nous confirmons votre commande <strong>${esc(o.number)}</strong> très vite. Vous pouvez aussi nous envoyer la capture du SMS.</div>
         <p><a class="btn btn-wa" target="_blank" rel="noopener" href="${proof}">${icon('chat')} Envoyer la preuve sur WhatsApp</a></p>`
      : `<p>Votre commande <strong>${esc(o.number)}</strong> est enregistrée. Il reste à envoyer le paiement :</p>
      <div class="pay-box">
        <div class="pay-row"><span>Montant exact</span><strong class="pay-big">${euro(o.totalTtc)}</strong></div>
        <div class="pay-row"><span>Numéro ${esc(d.label)}</span><strong class="pay-big">${esc(d.number)}</strong>
          <button type="button" class="btn btn-sm btn-ghost" data-copy="${esc(d.number.replace(/\s/g, ''))}">Copier</button></div>
        <div class="pay-row"><span>Bénéficiaire</span><strong>${esc(d.name)}</strong></div>
        <div class="pay-row"><span>Motif à indiquer</span><strong>${esc(o.number)}</strong>
          <button type="button" class="btn btn-sm btn-ghost" data-copy="${esc(o.number)}">Copier</button></div>
      </div>
      <ol class="pay-steps">
        <li>${esc(d.how)}</li>
        <li>Validez avec votre code secret. Vous recevez un SMS avec l’<strong>identifiant de la transaction</strong>.</li>
        <li>Indiquez cet identifiant ci-dessous : nous confirmons la commande dès réception.</li>
      </ol>
      ${isOm ? '<p><a class="btn btn-ghost btn-sm" href="tel:%23144%23">Composer #144# (Orange Money)</a></p>' : ''}
      <form id="declare-form" class="form-grid" style="margin-top:12px">
        <div class="field"><label for="tx-id">Identifiant de la transaction *</label><input class="input" id="tx-id" required minlength="4" maxlength="60" autocomplete="off" placeholder="Ex. : CI251212.1530.A12345"></div>
        <div class="field"><label for="tx-from">Numéro qui a payé</label><input class="input" id="tx-from" type="tel" inputmode="tel" maxlength="20" placeholder="77 123 45 67" value="${esc(o.phone)}"></div>
        <div class="field full"><button class="btn btn-block" id="declare-btn">J’ai payé : envoyer l’identifiant</button><div id="pay-err"></div></div>
      </form>
      <p class="muted" style="font-size:13px">Un souci ? <a target="_blank" rel="noopener" href="${waLink(`Bonjour ALYSTORETECH, j’ai une question sur le paiement de la commande ${o.number}.`)}">Écrivez-nous sur WhatsApp</a>.</p>`}
    ${orderDetail(o)}
    <p><a class="btn" href="#/catalogue">Continuer mes achats</a></p>
  </div>`;
  $$('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); toast('Copié'); } catch { toast(b.dataset.copy); }
  }));
  $('#declare-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#declare-btn');
    btn.disabled = true;
    try {
      await api(`/orders/${encodeURIComponent(o.number)}/payment/declare`, { method: 'POST', body: { email, txId: $('#tx-id').value, payer: $('#tx-from').value } });
      route();
    } catch (err) {
      $('#pay-err').innerHTML = `<div class="alert alert-err">${esc(err.message)}</div>`;
      btn.disabled = false;
    }
  });
}

// QR code d'un n° de série : scanné, il ouvre la fiche de l'appareil (#/appareil?code=…).
const qrImg = (code) => code
  ? `<img class="qr" src="/api/qr/${encodeURIComponent(code)}.svg" width="84" height="84" loading="lazy" alt="QR code du n° de série ${esc(code)}">`
  : '';

const STEPS = [['confirmed', 'Confirmée'], ['preparing', 'En préparation'], ['shipped', 'Expédiée'], ['delivered', 'Livrée']];
function orderDetail(o) {
  const idx = STEPS.findIndex(([s]) => s === o.status);
  return `
    ${o.status === 'cancelled' ? '<p><span class="pill err">Annulée</span></p>' : `<div class="steps">${STEPS.map(([, l], i) => `<span class="${i <= idx ? 'done' : ''}">${l}</span>`).join('')}</div>`}
    ${o.trackingNumber ? `<p>Numéro de suivi : <strong>${esc(o.trackingNumber)}</strong></p>` : ''}
    <table class="table">${o.items.map((i) => `<tr><td>${qrImg(i.serialNumber)}${i.quantity} × ${esc(i.name)}${i.options.length ? `<br><span class="muted">+ ${i.options.map(esc).join(', ')}</span>` : ''}<br><span class="muted">N° de série ${esc(i.serialNumber)}</span></td><td style="text-align:right">${euro(i.lineTtc)}</td></tr>`).join('')}
      <tr><td>${esc(o.shippingLabel)}</td><td style="text-align:right">${o.shippingTtc ? euro(o.shippingTtc) : 'Gratuit'}</td></tr>
      ${o.discountTtc ? `<tr><td>Remise ${esc(o.promoCode)}</td><td style="text-align:right">−${euro(o.discountTtc)}</td></tr>` : ''}
      <tr><th>Total TTC (${esc(o.paymentLabel)}${o.paymentStatusLabel ? ` · ${esc(o.paymentStatusLabel)}` : ''})</th><th style="text-align:right">${euro(o.totalTtc)}</th></tr></table>
    <p class="muted" style="font-size:14px">Livraison : ${esc(o.customerName)}, ${esc(o.address)}, ${esc(o.city)} · ${esc(o.phone)}</p>`;
}

async function account(params) {
  document.title = 'Mon compte — ALYSTORETECH';
  if (!session.user) return authPage();
  const tab = params.get('onglet') || 'commandes';
  const u = session.user;
  main.innerHTML = `
    <h1>Bonjour ${esc(u.firstName || u.email)}</h1>
    ${u.role === 'admin' ? '<div class="alert alert-info">Vous êtes administrateur : <a href="/admin">ouvrir le back office</a>.</div>' : ''}
    <div class="tabs" role="tablist">
      ${[['commandes', 'Mes commandes'], ['machines', 'Mes appareils'], ['sav', 'Service après-vente'], ['devis', 'Mes devis'], ['profil', 'Mon profil']]
        .map(([k, l]) => `<button role="tab" class="${k === tab ? 'active' : ''}" data-tab="${k}">${l}</button>`).join('')}
    </div>
    <div id="tab-body" class="spinner">Chargement…</div>`;
  $$('[data-tab]').forEach((b) => b.addEventListener('click', () => (location.hash = `#/compte?onglet=${b.dataset.tab}`)));
  const body = $('#tab-body');
  body.classList.remove('spinner');

  if (tab === 'commandes') {
    const orders = await api('/orders');
    body.innerHTML = orders.length ? orders.map((o) => `
      <details class="panel" style="margin-bottom:12px"><summary style="cursor:pointer"><strong>${esc(o.number)}</strong> · ${date(o.createdAt)} · ${euro(o.totalTtc)} · <span class="pill ${o.status === 'delivered' ? 'ok' : o.status === 'cancelled' ? 'err' : 'warn'}">${esc(o.statusLabel)}</span></summary>${orderDetail(o)}</details>`).join('')
      : '<div class="panel empty">Aucune commande pour le moment.</div>';
  } else if (tab === 'machines') {
    const machines = await api('/my-machines');
    body.innerHTML = machines.length ? `<div class="grid">${machines.map((m) => `
      <div class="card"><div class="card-body">
        <div class="machine-head"><div>
          <a class="card-title" href="#/produit/${m.slug}">${esc(m.name)}</a><br>
          <span class="muted" style="font-size:13px">N° de série ${esc(m.serialNumber)} · achetée le ${date(m.purchasedAt)}</span>
        </div>${qrImg(m.serialNumber)}</div>
        <div>${m.underWarranty ? `<span class="pill ok">Garantie jusqu’au ${date(m.warrantyEnd)}</span>` : '<span class="pill err">Hors garantie</span>'}</div>
        <div style="font-size:14px">🔋 Bilan conseillé (batterie, nettoyage) : <strong>${date(m.nextMaintenance)}</strong></div>
        <div class="card-actions"><a class="btn btn-sm btn-ghost" href="${m.manualUrl}" target="_blank" rel="noopener">Notice</a>
          <a class="btn btn-sm" href="#/compte?onglet=sav&machine=${m.orderItemId}">Déclarer une panne</a></div>
      </div></div>`).join('')}</div>` : '<div class="panel empty">Vos appareils achetés apparaîtront ici, avec leur numéro de série et leur garantie.</div>';
  } else if (tab === 'sav') {
    const [machines, tickets] = await Promise.all([api('/my-machines'), api('/tickets')]);
    const pre = params.get('machine');
    body.innerHTML = `
      <div class="cart">
        <div>${tickets.length ? tickets.map((t) => `
          <div class="panel" style="margin-bottom:12px"><strong>${esc(t.subject)}</strong> <span class="pill ${t.status === 'closed' ? 'ok' : 'warn'}">${{ open: 'Ouverte', in_progress: 'En cours', closed: 'Résolue' }[t.status]}</span>
            <div class="muted" style="font-size:13px">${date(t.created_at)}${t.machine_name ? ` · ${esc(t.machine_name)} (${esc(t.serial_number)})` : ''}</div>
            <p>${esc(t.message)}</p>${t.answer ? `<div class="alert alert-ok"><strong>Réponse du SAV :</strong> ${esc(t.answer)}</div>` : ''}</div>`).join('')
          : '<div class="panel empty">Aucune demande SAV.</div>'}</div>
        <form class="panel" id="ticket-form">
          <h3 style="margin-top:0">Nouvelle demande</h3>
          <div class="field"><label for="t-machine">Appareil concerné</label><select id="t-machine"><option value="">Autre / question générale</option>
            ${machines.map((m) => `<option value="${m.orderItemId}" ${String(m.orderItemId) === pre ? 'selected' : ''}>${esc(m.name)} — ${esc(m.serialNumber)}</option>`).join('')}</select></div>
          <div class="field" style="margin-top:10px"><label for="t-subject">Objet *</label><input class="input" id="t-subject" required></div>
          <div class="field" style="margin-top:10px"><label for="t-msg">Décrivez le problème *</label><textarea id="t-msg" rows="5" required></textarea></div>
          <div id="t-err"></div>
          <button class="btn btn-block" style="margin-top:12px">Envoyer au SAV</button>
        </form>
      </div>`;
    $('#ticket-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/tickets', { method: 'POST', body: { orderItemId: $('#t-machine').value || null, subject: $('#t-subject').value, message: $('#t-msg').value } });
        toast('Demande SAV envoyée');
        location.hash = '#/compte?onglet=sav';
        account(new URLSearchParams('onglet=sav'));
      } catch (err) { $('#t-err').innerHTML = `<div class="alert alert-err">${esc(err.message)}</div>`; }
    });
  } else if (tab === 'devis') {
    const quotes = await api('/quotes');
    body.innerHTML = quotes.length ? `<table class="table"><tr><th>Date</th><th>Produit</th><th>Quantité</th><th>Statut</th><th>Réponse</th></tr>
      ${quotes.map((q) => `<tr><td>${date(q.created_at)}</td><td>${esc(q.product_name || 'Demande libre')}</td><td>${q.quantity}</td><td><span class="pill">${{ new: 'Envoyée', sent: 'Devis reçu', accepted: 'Acceptée', refused: 'Refusée' }[q.status]}</span></td><td>${esc(q.answer)}</td></tr>`).join('')}</table>`
      : '<div class="panel empty">Aucune demande de devis. <a href="#/devis">En faire une</a>.</div>';
  } else {
    body.innerHTML = `<form class="panel" id="profile" style="max-width:560px">
      <div class="form-grid">
        <div class="field"><label for="p-fn">Prénom</label><input class="input" id="p-fn" value="${esc(u.firstName)}"></div>
        <div class="field"><label for="p-ln">Nom</label><input class="input" id="p-ln" value="${esc(u.lastName)}"></div>
        <div class="field"><label for="p-co">Entreprise</label><input class="input" id="p-co" value="${esc(u.company)}"></div>
        <div class="field"><label for="p-ph">Téléphone</label><input class="input" id="p-ph" value="${esc(u.phone)}"></div>
      </div>
      <p class="muted" style="font-size:14px">E-mail : ${esc(u.email)}</p>
      <button class="btn">Enregistrer</button> <button type="button" class="btn btn-ghost" id="logout">Se déconnecter</button>
    </form>`;
    $('#profile').addEventListener('submit', async (e) => {
      e.preventDefault();
      const user = await api('/auth/me', { method: 'PUT', body: { firstName: $('#p-fn').value, lastName: $('#p-ln').value, company: $('#p-co').value, phone: $('#p-ph').value } });
      session.set(session.token, user);
      toast('Profil enregistré');
    });
    $('#logout').addEventListener('click', async () => {
      await api('/auth/logout', { method: 'POST' }).catch(() => {});
      session.clear();
      refreshHeader();
      location.hash = '#/';
    });
  }
}

function authPage() {
  main.innerHTML = `
    <h1>Mon compte</h1>
    <div class="cart" style="grid-template-columns:1fr 1fr">
      <form class="panel" id="login">
        <h3 style="margin-top:0">J’ai déjà un compte</h3>
        <div class="field"><label for="l-email">E-mail</label><input class="input" id="l-email" type="email" required autocomplete="username"></div>
        <div class="field" style="margin-top:10px"><label for="l-pass">Mot de passe</label><input class="input" id="l-pass" type="password" required autocomplete="current-password"></div>
        <div id="l-err"></div>
        <button class="btn btn-block" style="margin-top:12px">Se connecter</button>
      </form>
      <form class="panel" id="register">
        <h3 style="margin-top:0">Créer un compte</h3>
        <div class="form-grid">
          <div class="field"><label for="r-fn">Prénom</label><input class="input" id="r-fn" autocomplete="given-name"></div>
          <div class="field"><label for="r-ln">Nom</label><input class="input" id="r-ln" autocomplete="family-name"></div>
          <div class="field full"><label for="r-co">Entreprise (facultatif)</label><input class="input" id="r-co" autocomplete="organization"></div>
          <div class="field full"><label for="r-email">E-mail *</label><input class="input" id="r-email" type="email" required autocomplete="email"></div>
          <div class="field full"><label for="r-pass">Mot de passe * (8 caractères minimum)</label><input class="input" id="r-pass" type="password" minlength="8" required autocomplete="new-password"></div>
        </div>
        <label style="display:flex;gap:8px;font-size:13px;margin-top:10px"><input type="checkbox" id="r-news"> Recevoir les offres et nouveautés par e-mail (facultatif)</label>
        <div id="r-err"></div>
        <button class="btn btn-dark btn-block" style="margin-top:12px">Créer mon compte</button>
      </form>
    </div>`;
  const done = (r) => { session.set(r.token, r.user); refreshHeader(); toast('Connexion réussie'); route(); };
  $('#login').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { done(await api('/auth/login', { method: 'POST', body: { email: $('#l-email').value, password: $('#l-pass').value } })); }
    catch (err) { $('#l-err').innerHTML = `<div class="alert alert-err">${esc(err.message)}</div>`; }
  });
  $('#register').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      done(await api('/auth/register', { method: 'POST', body: { firstName: $('#r-fn').value, lastName: $('#r-ln').value, company: $('#r-co').value, email: $('#r-email').value, password: $('#r-pass').value } }));
    } catch (err) { $('#r-err').innerHTML = `<div class="alert alert-err">${esc(err.message)}</div>`; }
  });
}

async function quotePage(params) {
  document.title = 'Demande de devis — ALYSTORETECH';
  const pid = params.get('produit');
  const p = pid ? await api(`/products/${pid}`).catch(() => null) : null;
  const u = session.user || {};
  main.innerHTML = `
    <div class="cart">
      <form class="panel" id="quote">
        <h1>Demande de devis</h1>
        <p class="muted">Pour équiper une entreprise, une école ou une association, commander en quantité ou obtenir une configuration particulière. Réponse sous 48 h ouvrées.</p>
        ${p ? `<div class="alert alert-info">Produit : <strong>${esc(p.name)}</strong> (réf. ${esc(p.sku)})</div>` : ''}
        <div class="form-grid">
          <div class="field"><label for="q-name">Nom *</label><input class="input" id="q-name" required value="${esc([u.firstName, u.lastName].filter(Boolean).join(' '))}"></div>
          <div class="field"><label for="q-co">Entreprise</label><input class="input" id="q-co" value="${esc(u.company || '')}"></div>
          <div class="field"><label for="q-email">E-mail *</label><input class="input" id="q-email" type="email" required value="${esc(u.email || '')}"></div>
          <div class="field"><label for="q-phone">Téléphone</label><input class="input" id="q-phone" type="tel" value="${esc(u.phone || '')}"></div>
          <div class="field"><label for="q-qty">Quantité</label><input class="input" id="q-qty" type="number" min="1" value="1"></div>
          <div class="field full"><label for="q-msg">Votre besoin</label><textarea id="q-msg" rows="5" placeholder="Usage, options souhaitées, délai, lieu de livraison…"></textarea></div>
        </div>
        <p class="muted" style="font-size:12px">Vos données servent uniquement à répondre à votre demande (voir la politique de confidentialité).</p>
        <div id="q-res"></div>
        <button class="btn">Envoyer ma demande</button>
      </form>
      <aside class="panel">${p ? machineArt(p.category?.slug, 300, p.name) + `<p><strong>${esc(p.name)}</strong><br>À partir de ${euro(p.priceTtc)} TTC</p>` : '<h3>Pourquoi un devis ?</h3><ul class="perks"><li>Tarifs dégressifs par quantité</li><li>Configuration sur mesure</li><li>Location ou paiement échelonné</li><li>Préparation du parc et livraison sur site</li></ul>'}</aside>
    </div>`;
  $('#quote').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await api('/quotes', { method: 'POST', body: { productId: p?.id, name: $('#q-name').value, company: $('#q-co').value, email: $('#q-email').value, phone: $('#q-phone').value, quantity: $('#q-qty').value, message: $('#q-msg').value } });
      $('#q-res').innerHTML = `<div class="alert alert-ok">${esc(r.message)}</div>`;
      e.target.reset();
    } catch (err) { $('#q-res').innerHTML = `<div class="alert alert-err">${esc(err.message)}</div>`; }
  });
}

async function comparePage() {
  document.title = 'Comparateur — ALYSTORETECH';
  const ids = compare.ids;
  if (!ids.length) {
    main.innerHTML = '<h1>Comparateur</h1><div class="panel empty"><p>Cochez « Comparer » sur 2 à 4 produits pour les voir côte à côte.</p><a class="btn" href="#/catalogue">Parcourir le catalogue</a></div>';
    return;
  }
  const products = await Promise.all(ids.map((id) => api(`/products/${id}`).catch(() => null)));
  const list = products.filter(Boolean);
  const keys = [...new Set(list.flatMap((p) => Object.keys(p.specs)))];
  main.innerHTML = `<h1>Comparateur</h1>
    <div style="overflow-x:auto" class="panel"><table class="table compare-table">
      <tr><th></th>${list.map((p) => `<td>${machineArt(p.category?.slug, 140, p.name)}<br><a class="card-title" href="#/produit/${p.slug}">${esc(p.name)}</a><br><button class="link-btn" data-rm="${p.id}">Retirer</button></td>`).join('')}</tr>
      <tr><th>Prix TTC</th>${list.map((p) => `<td><strong>${euro(p.priceTtc)}</strong></td>`).join('')}</tr>
      <tr><th>Disponibilité</th>${list.map((p) => `<td>${stockLabel(p)}</td>`).join('')}</tr>
      ${keys.map((k) => `<tr><th>${esc(k)}</th>${list.map((p) => `<td>${esc(p.specs[k] ?? '—')}</td>`).join('')}</tr>`).join('')}
      <tr><th>Poids</th>${list.map((p) => `<td>${p.weightKg} kg</td>`).join('')}</tr>
      <tr><th>Garantie</th>${list.map((p) => `<td>${p.warrantyMonths} mois</td>`).join('')}</tr>
      <tr><th></th>${list.map((p) => `<td>${p.quoteOnly ? `<a class="btn btn-sm btn-dark" href="#/devis?produit=${p.id}">Devis</a>` : `<button class="btn btn-sm" data-add="${p.id}" ${p.stock <= 0 ? 'disabled' : ''}>Ajouter</button>`}</td>`).join('')}</tr>
    </table></div><p><button class="btn btn-ghost btn-sm" id="clear-compare">Vider le comparateur</button></p>`;
  $$('[data-rm]').forEach((b) => b.addEventListener('click', () => { compare.toggle(Number(b.dataset.rm)); comparePage(); }));
  $('#clear-compare').addEventListener('click', () => { compare.clear(); comparePage(); });
  bindCards();
}

const PAGES = {
  cgv: ['Conditions générales de vente', 'Les présentes conditions s’appliquent à toute commande passée sur le site ALYSTORETECH par un client au Sénégal.\n\nProduits\nTous les produits vendus sont neufs, sauf mention contraire sur la fiche produit. Les photos d’illustration ne sont pas contractuelles ; seules les caractéristiques indiquées sur la fiche font foi.\n\nPrix\nLes prix sont indiqués en francs CFA (FCFA), toutes taxes comprises (TVA de 18 % incluse). Les frais de livraison sont affichés avant la validation de la commande.\n\nCommande\nLa commande est ferme après acceptation des présentes conditions et confirmation du paiement, ou dès sa validation pour un paiement à la livraison. Un récapitulatif et une facture sont disponibles dans votre espace client.\n\nPaiement\nWave, Orange Money ou paiement à la livraison (Dakar). Pour Wave et Orange Money, la commande est confirmée dès réception du paiement.\n\nLivraison\nRetrait gratuit en boutique à Dakar ; livraison à domicile à Dakar en 24 h ; livraison en régions en 48 à 72 h. Vérifiez le colis devant le livreur et signalez tout dommage immédiatement.\n\nRetours\nUn produit non ouvert, dans son emballage d’origine, peut être retourné dans les 7 jours suivant la livraison : contactez-nous par WhatsApp ou par e-mail avant tout renvoi. Le remboursement intervient après contrôle du produit.\n\nGarantie et service après-vente\nChaque appareil bénéficie de la garantie indiquée sur sa fiche (12 mois en général), sur présentation de la facture. Les demandes se font depuis votre espace client (rubrique SAV), par WhatsApp ou par e-mail.\n\nLitiges\nLes présentes conditions sont soumises au droit sénégalais. En cas de différend, une solution amiable est recherchée en priorité ; à défaut, les tribunaux de Dakar sont compétents.'],
  mentions: ['Mentions légales', 'Éditeur du site\nALYSTORETECH, vente d’ordinateurs portables, tablettes, iPad et accessoires.\nVille : Dakar, Sénégal.\nTéléphone et WhatsApp : +221 77 353 37 98.\nE-mail : alythiobane2000@gmail.com.\n\nPropriété intellectuelle\nLes textes, illustrations et le logo ALYSTORETECH sont protégés. Les marques citées (Apple, Samsung, Lenovo, HP, Dell, ASUS, Microsoft…) appartiennent à leurs propriétaires respectifs.\n\nContact\nPour toute question sur le site, écrivez-nous par WhatsApp ou par e-mail : nous répondons rapidement.'],
  confidentialite: ['Politique de confidentialité et cookies', 'ALYSTORETECH respecte la loi sénégalaise n° 2008-12 sur la protection des données à caractère personnel.\n\nDonnées collectées\nNom, e-mail, téléphone et adresse de livraison lors d’une commande, d’une demande de devis, d’un message ou d’une demande de SAV ; numéros de série des appareils achetés, pour la garantie.\n\nUtilisation\nCes données servent uniquement à traiter vos commandes, livrer, facturer, assurer la garantie et vous répondre. Elles ne sont jamais vendues.\n\nDestinataires\nLe livreur (nom, téléphone, adresse) et le service de paiement choisi, pour ce qui les concerne.\n\nDurée de conservation\nLes données de commande et de facturation sont conservées le temps imposé par la loi ; les autres, tant que votre compte est actif.\n\nVos droits\nVous pouvez demander l’accès, la correction ou la suppression de vos données par e-mail à alythiobane2000@gmail.com. Vous pouvez aussi saisir la CDP (Commission de protection des données personnelles du Sénégal).\n\nCookies\nLe site n’utilise pas de cookies publicitaires ni de suivi. Il garde seulement dans votre navigateur votre panier, votre comparateur et votre connexion.'],
};
const TOPICS = ['Question sur un produit', 'Ma commande ou la livraison', 'Service après-vente', 'Devis entreprise ou école', 'Autre demande'];

function contactPage(params) {
  document.title = 'Nous contacter — ALYSTORETECH';
  const u = session.user || {};
  const topic = TOPICS.includes(params.get('sujet')) ? params.get('sujet') : TOPICS[0];
  main.innerHTML = `
    <div class="crumbs"><a href="#/">Accueil</a> › Contact</div>
    <h1>Nous contacter</h1>
    <p class="lead muted">Une question avant d’acheter, le suivi d’une commande ou un souci avec un appareil : écrivez-nous, un conseiller vous répond.</p>
    <div class="contact-grid">
      <a class="contact-card cc-wa" target="_blank" rel="noopener" href="${waLink('Bonjour ALYSTORETECH, ')}">
        <span class="cc-ico">${icon('chat')}</span>
        <span><strong>WhatsApp</strong><span class="cc-val">${esc(shop.whatsappDisplay)}</span><small>La réponse la plus rapide</small></span>
      </a>
      <a class="contact-card cc-mail" href="${mailLink('Contact depuis le site ALYSTORETECH')}">
        <span class="cc-ico">${icon('mail')}</span>
        <span><strong>E-mail</strong><span class="cc-val">${esc(shop.email)}</span><small>Devis, factures et documents</small></span>
      </a>
      <div class="contact-card">
        <span class="cc-ico">${icon('pin')}</span>
        <span><strong>Boutique</strong><span class="cc-val">${esc(shop.city)}</span><small>Retrait des commandes et SAV</small></span>
      </div>
    </div>
    <form class="panel contact-form" id="contact-form" novalidate>
      <h2>Écrire un message</h2>
      <p class="muted">Remplissez le formulaire puis choisissez WhatsApp ou e-mail : votre message est préparé, il ne reste qu’à l’envoyer.</p>
      <div class="form-grid">
        <div class="field"><label for="c-name">Nom et prénom *</label><input class="input" id="c-name" autocomplete="name" value="${esc([u.firstName, u.lastName].filter(Boolean).join(' '))}"></div>
        <div class="field"><label for="c-phone">Téléphone</label><input class="input" id="c-phone" type="tel" autocomplete="tel" placeholder="77 123 45 67" value="${esc(u.phone || '')}"></div>
        <div class="field full"><label for="c-topic">Sujet</label><select id="c-topic">${TOPICS.map((t) => `<option ${t === topic ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
        <div class="field full"><label for="c-msg">Votre message *</label><textarea id="c-msg" rows="5" placeholder="Bonjour, je souhaite…">${esc(params.get('message') || '')}</textarea></div>
      </div>
      <div class="alert alert-err" id="c-err" role="alert" hidden></div>
      <div class="contact-actions">
        <button type="button" class="btn btn-wa" data-send="wa">${icon('chat')} Envoyer sur WhatsApp</button>
        <button type="button" class="btn btn-dark" data-send="mail">${icon('mail')} Envoyer par e-mail</button>
      </div>
    </form>`;
  $$('[data-send]').forEach((b) => b.addEventListener('click', () => {
    const name = $('#c-name').value.trim();
    const phone = $('#c-phone').value.trim();
    const subject = $('#c-topic').value;
    const msg = $('#c-msg').value.trim();
    const err = $('#c-err');
    const missing = [!name && 'votre nom', !msg && 'votre message'].filter(Boolean);
    if (missing.length) {
      err.textContent = `Indiquez ${missing.join(' et ')}.`;
      err.hidden = false;
      (!name ? $('#c-name') : $('#c-msg')).focus();
      return;
    }
    err.hidden = true;
    const text = `Bonjour ALYSTORETECH,\n\nSujet : ${subject}\n${msg}\n\n${name}${phone ? ` · ${phone}` : ''}${u.email ? ` · ${u.email}` : ''}`;
    if (b.dataset.send === 'wa') window.open(waLink(text), '_blank', 'noopener');
    else location.href = mailLink(`${subject} — ${name}`, text);
  }));
}

function legalPage(name) {
  const custom = shop.pages?.[name];
  const [title, text] = custom ? [custom.title, custom.text] : PAGES[name] || ['Page introuvable', ''];
  document.title = `${title} — ALYSTORETECH`;
  main.innerHTML = `<div class="panel legal" style="max-width:820px"><h1>${esc(title)}</h1>${String(text).split(/\n\s*\n/).map((p) => { const [first, ...rest] = p.split('\n'); return rest.length ? `<h2>${esc(first)}</h2><p>${rest.map(esc).join('<br>')}</p>` : `<p>${esc(p)}</p>`; }).join('')}</div>`;
}

// ---------------- Routeur ----------------

/** Page d’erreur utile : on ne laisse jamais le visiteur dans une impasse. */
function lostPage(title, text) {
  title = String(title).replace(/[.\s]+$/, '');
  document.title = `${title} — ALYSTORETECH`;
  return `<div class="panel empty lost">
    <h1>${esc(title)}</h1>
    <p class="muted">${esc(text)}</p>
    <form class="search lost-search" onsubmit="event.preventDefault();location.hash='#/catalogue?q='+encodeURIComponent(this.q.value.trim())">
      <label for="lost-q" class="sr-only">Rechercher un produit</label>
      <input id="lost-q" name="q" type="search" placeholder="MacBook, iPad, Galaxy Tab…" enterkeyhint="search">
      <button type="submit" aria-label="Rechercher">${icon('search')}</button>
    </form>
    <div class="lost-actions">
      <a class="btn" href="#/catalogue">Voir le catalogue</a>
      <a class="btn btn-wa" target="_blank" rel="noopener" href="${waLink('Bonjour ALYSTORETECH, je cherche un produit : ')}">${icon('chat')} Demander sur WhatsApp</a>
      <a class="btn btn-ghost" href="#/">Accueil</a>
    </div>
  </div>`;
}

async function route() {
  const raw = location.hash.slice(1) || '/';
  const [path, query = ''] = raw.split('?');
  const params = new URLSearchParams(query);
  const parts = path.split('/').filter(Boolean);
  $$('#cat-nav a').forEach((a) => a.classList.toggle('active', parts[0] === 'catalogue' && a.dataset.cat === (params.get('cat') || '')));
  const page = parts[0] || 'home';
  document.body.dataset.page = page;
  $$('.bottom-nav a').forEach((a) => {
    const on = a.dataset.nav === page || (a.dataset.nav === 'catalogue' && page === 'produit') || (a.dataset.nav === 'panier' && page === 'commande');
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  stickyBar(null); // coupe l’observateur de la barre fixe de la page précédente
  three?.disposeAll();
  main.innerHTML = '<div class="spinner">Chargement…</div>';
  try {
    switch (parts[0]) {
      case undefined: await home(); break;
      case 'catalogue': await catalogue(params); break;
      case 'produit': await product(parts[1]); break;
      case 'appareil': { // ouvert par le QR code d'un appareil : n° de série ou référence → fiche produit
        const code = (params.get('code') || '').trim();
        if (!code) throw new Error('Aucun code d’appareil à rechercher.');
        const p = await api(`/lookup/${encodeURIComponent(code)}`);
        location.replace(`#/produit/${p.slug}`);
        return;
      }
      case 'panier': await cartPage(); break;
      case 'commande': await checkout(); break;
      case 'confirmation': await confirmation(parts[1]); break;
      case 'compte': await account(params); break;
      case 'devis': await quotePage(params); break;
      case 'comparer': await comparePage(); break;
      case 'page': legalPage(parts[1]); break;
      case 'contact': contactPage(params); break;
      default: main.innerHTML = lostPage('Page introuvable', 'Cette page n’existe pas ou a été déplacée.');
    }
    bindTilt();
  } catch (err) {
    main.innerHTML = lostPage(/introuvable/i.test(err.message) ? err.message : 'Un petit souci', /introuvable/i.test(err.message)
      ? 'Ce produit n’est plus au catalogue ou son adresse a changé. Il a peut-être un successeur : cherchez-le ou demandez-nous.'
      : `${err.message} Réessayez dans un instant ; si cela continue, écrivez-nous.`);
  }
  window.scrollTo(0, 0);
}

function refreshHeader() {
  const c = cart.count;
  const cc = $('#cart-count');
  cc.textContent = c;
  cc.hidden = !c;
  const cb = $('#cart-count-bn');
  cb.textContent = c;
  cb.hidden = !c;
  const n = compare.ids.length;
  const ccmp = $('#compare-count');
  ccmp.textContent = n;
  ccmp.hidden = !n;
  $('#account-link').textContent = session.user ? (session.user.firstName || 'Mon compte') : 'Se connecter';
  $('#admin-link').hidden = session.user?.role !== 'admin'; // accès direct au back office pour les administrateurs
}

/** Pied de page et bouton flottant : catégories, WhatsApp, e-mail, année. */
function fillFooter() {
  if (shop.topbar !== undefined) {
    $('.topbar').innerHTML = `<span>${esc(shop.topbar)}</span>${shop.topbarMore ? `<span class="tb-more"> · ${esc(shop.topbarMore)}</span>` : ''}`;
    $('.topbar').hidden = !shop.topbar && !shop.topbarMore;
  }
  if (shop.footerText) $('.f-brand p').textContent = shop.footerText;
  $('#footer-cats').innerHTML = `<li><a href="#/catalogue">Tous les produits</a></li>` +
    categories.map((c) => `<li><a href="#/catalogue?cat=${c.slug}">${esc(c.name)}</a></li>`).join('') +
    `<li><a href="#/comparer">Comparateur</a></li>`;
  $('#footer-contact').innerHTML = `
    <li><a target="_blank" rel="noopener" href="${waLink()}">${icon('chat')} ${esc(shop.whatsappDisplay)}</a></li>
    <li><a href="${mailLink('Contact depuis le site ALYSTORETECH')}">${icon('mail')} ${esc(shop.email)}</a></li>
    <li>${icon('pin')} ${esc(shop.city)}</li>`;
  const hello = waLink('Bonjour ALYSTORETECH, j’ai une question : ');
  for (const a of [$('#footer-wa'), $('#wa-fab')]) {
    a.href = hello;
    a.target = '_blank';
    a.rel = 'noopener';
  }
  $('#year').textContent = new Date().getFullYear();
}

async function init() {
  const [cats, info] = await Promise.all([api('/categories').catch(() => []), api('/shop').catch(() => null)]);
  categories = cats;
  if (info?.whatsapp) shop = info;
  $('#cat-nav').innerHTML = `<a href="#/catalogue" data-cat="">Tous les produits</a>` +
    categories.map((c) => `<a href="#/catalogue?cat=${c.slug}" data-cat="${c.slug}">${esc(c.name)}</a>`).join('') +
    `<a href="#/devis" data-cat="__devis">Devis</a>`;
  fillFooter();
  $('#search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('#search-input').value.trim();
    location.hash = q ? `#/catalogue?q=${encodeURIComponent(q)}` : '#/catalogue';
  });
  onChange(refreshHeader);
  refreshHeader();
  // Le profil gardé dans le navigateur peut être périmé (droits changés, compte supprimé) : on le vérifie auprès du serveur.
  if (session.token) api('/auth/me').then((u) => session.set(session.token, u)).catch(() => {}).finally(refreshHeader);
  window.addEventListener('hashchange', route);
  route();
}

init();
