// Contenu et réglages du site, modifiables dans le back office (rubrique « Contenu du site »).
// Enregistrés dans la table meta (clé « settings ») ; les valeurs par défaut ci-dessous servent tant que
// l'administrateur n'a rien changé. Les coordonnées par défaut viennent de server/.env (CONTACT_…).
import { getMeta, setMeta } from './db.js';
import { normalizeWhatsapp, displayPhone } from './shop.js';

const PAGE_DEFAULTS = {
  cgv: ['Conditions générales de vente', 'Les présentes conditions s’appliquent à toute commande passée sur le site ALYSTORETECH par un client au Sénégal.\n\nProduits\nTous les produits vendus sont neufs, sauf mention contraire sur la fiche produit. Les photos d’illustration ne sont pas contractuelles ; seules les caractéristiques indiquées sur la fiche font foi.\n\nPrix\nLes prix sont indiqués en francs CFA (FCFA), toutes taxes comprises (TVA de 18 % incluse). Les frais de livraison sont affichés avant la validation de la commande.\n\nCommande\nLa commande est ferme après acceptation des présentes conditions et confirmation du paiement, ou dès sa validation pour un paiement à la livraison. Un récapitulatif et une facture sont disponibles dans votre espace client.\n\nPaiement\nWave, Orange Money ou paiement à la livraison (Dakar). Pour Wave et Orange Money, la commande est confirmée dès réception du paiement.\n\nLivraison\nRetrait gratuit en boutique à Dakar ; livraison à domicile à Dakar en 24 h ; livraison en régions en 48 à 72 h. Vérifiez le colis devant le livreur et signalez tout dommage immédiatement.\n\nRetours\nUn produit non ouvert, dans son emballage d’origine, peut être retourné dans les 7 jours suivant la livraison : contactez-nous par WhatsApp ou par e-mail avant tout renvoi. Le remboursement intervient après contrôle du produit.\n\nGarantie et service après-vente\nChaque appareil bénéficie de la garantie indiquée sur sa fiche (12 mois en général), sur présentation de la facture. Les demandes se font depuis votre espace client (rubrique SAV), par WhatsApp ou par e-mail.\n\nLitiges\nLes présentes conditions sont soumises au droit sénégalais. En cas de différend, une solution amiable est recherchée en priorité ; à défaut, les tribunaux de Dakar sont compétents.'],
  mentions: ['Mentions légales', 'Éditeur du site\nALYSTORETECH, vente d’ordinateurs portables, tablettes, iPad et accessoires.\nVille : Dakar, Sénégal.\nTéléphone et WhatsApp : +221 77 353 37 98.\nE-mail : alythiobane2000@gmail.com.\n\nPropriété intellectuelle\nLes textes, illustrations et le logo ALYSTORETECH sont protégés. Les marques citées (Apple, Samsung, Lenovo, HP, Dell, ASUS, Microsoft…) appartiennent à leurs propriétaires respectifs.\n\nContact\nPour toute question sur le site, écrivez-nous par WhatsApp ou par e-mail : nous répondons rapidement.'],
  confidentialite: ['Politique de confidentialité et cookies', 'ALYSTORETECH respecte la loi sénégalaise n° 2008-12 sur la protection des données à caractère personnel.\n\nDonnées collectées\nNom, e-mail, téléphone et adresse de livraison lors d’une commande, d’une demande de devis, d’un message ou d’une demande de SAV ; numéros de série des appareils achetés, pour la garantie.\n\nUtilisation\nCes données servent uniquement à traiter vos commandes, livrer, facturer, assurer la garantie et vous répondre. Elles ne sont jamais vendues.\n\nDestinataires\nLe livreur (nom, téléphone, adresse) et le service de paiement choisi, pour ce qui les concerne.\n\nDurée de conservation\nLes données de commande et de facturation sont conservées le temps imposé par la loi ; les autres, tant que votre compte est actif.\n\nVos droits\nVous pouvez demander l’accès, la correction ou la suppression de vos données par e-mail à alythiobane2000@gmail.com. Vous pouvez aussi saisir la CDP (Commission de protection des données personnelles du Sénégal).\n\nCookies\nLe site n’utilise pas de cookies publicitaires ni de suivi. Il garde seulement dans votre navigateur votre panier, votre comparateur et votre connexion.'],
};
export const PAGE_KEYS = Object.keys(PAGE_DEFAULTS);

function defaults() {
  return {
    topbar: 'Livraison 24 h à Dakar · offerte dès 100 000 FCFA',
    topbarMore: 'Wave, Orange Money ou paiement à la livraison · SAV à Dakar',
    heroTitle: 'Ordinateurs portables, tablettes et iPad, livrés prêts à l’emploi',
    heroText: 'MacBook, PC portables, tablettes Android, iPad et tous leurs accessoires : commandez en ligne, faites-vous livrer en 24 h à Dakar ou en 48 à 72 h en régions, et suivez la garantie de chaque appareil dans votre espace client.',
    footerText: 'Ordinateurs portables, tablettes, iPad et accessoires neufs, livrés prêts à l’emploi partout au Sénégal.',
    whatsapp: process.env.CONTACT_WHATSAPP || '773533798',
    email: process.env.CONTACT_EMAIL || 'alythiobane2000@gmail.com',
    city: process.env.CONTACT_CITY || 'Dakar, Sénégal',
    shipping: { dakarTtc: 2000, freeDakarFromTtc: 100000, regionsTtc: 5000 },
    pages: Object.fromEntries(Object.entries(PAGE_DEFAULTS).map(([k, [title, text]]) => [k, { title, text }])),
  };
}

function saved() {
  try { return JSON.parse(getMeta('settings') || '{}'); } catch { return {}; }
}

/** Réglages complets : valeurs par défaut, remplacées par celles enregistrées dans le back office. */
const isPlaceholder = (t) => typeof t === 'string' && /^(À compléter :|Modèle à faire rédiger ou valider par un juriste :)/.test(t.trim());

export function getSettings() {
  const d = defaults();
  const s = saved();
  return {
    ...d,
    ...s,
    shipping: { ...d.shipping, ...(s.shipping || {}) },
    // Un texte resté sur l’ancienne note de travail (« À compléter… ») est remplacé par le texte par défaut ;
    // un texte rédigé dans le back office est toujours gardé.
    pages: Object.fromEntries(PAGE_KEYS.map((k) => [k, { ...d.pages[k], ...(isPlaceholder(s.pages?.[k]?.text) ? {} : s.pages?.[k] || {}) }])),
  };
}

/** Données publiques du site (boutique et application). */
export function publicSettings() {
  const s = getSettings();
  const whatsapp = normalizeWhatsapp(s.whatsapp);
  return {
    name: 'ALYSTORETECH',
    whatsapp,
    whatsappDisplay: displayPhone(whatsapp),
    email: s.email,
    city: s.city,
    topbar: s.topbar,
    topbarMore: s.topbarMore,
    heroTitle: s.heroTitle,
    heroText: s.heroText,
    footerText: s.footerText,
    shipping: s.shipping,
    pages: s.pages,
  };
}

// Erreur 400 (même forme que HttpError, sans dépendre du catalogue : évite un import circulaire).
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

const text = (v, field, max, { required = false } = {}) => {
  const t = String(v ?? '').trim();
  if (required && !t) throw new HttpError(400, `Le champ « ${field} » est obligatoire.`);
  if (t.length > max) throw new HttpError(400, `Le champ « ${field} » dépasse ${max} caractères.`);
  return t;
};
const amount = (v, field) => {
  const n = Number(String(v ?? '').replace(/[\s ]/g, ''));
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) throw new HttpError(400, `Montant invalide pour « ${field} ».`);
  return Math.round(n);
};

/** Enregistre les réglages envoyés par le back office, après vérification. */
export function saveSettings(body = {}) {
  const cur = getSettings();
  const b = { ...cur, ...body };
  const whatsapp = normalizeWhatsapp(b.whatsapp);
  if (!/^\d{8,15}$/.test(whatsapp)) throw new HttpError(400, 'Numéro WhatsApp invalide (ex. 77 353 37 98 ou +221 77 353 37 98).');
  const email = text(b.email, 'E-mail', 200, { required: true });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Adresse e-mail invalide.');
  const ship = { ...cur.shipping, ...(body.shipping || {}) };
  const pages = Object.fromEntries(PAGE_KEYS.map((k) => {
    const p = { ...cur.pages[k], ...(body.pages?.[k] || {}) };
    return [k, { title: text(p.title, 'Titre de page', 120, { required: true }), text: text(p.text, 'Texte de page', 20000) }];
  }));
  const next = {
    topbar: text(b.topbar, 'Bandeau', 160),
    topbarMore: text(b.topbarMore, 'Bandeau (suite)', 200),
    heroTitle: text(b.heroTitle, 'Titre de l’accueil', 160, { required: true }),
    heroText: text(b.heroText, 'Texte de l’accueil', 600),
    footerText: text(b.footerText, 'Texte du pied de page', 300),
    whatsapp,
    email,
    city: text(b.city, 'Ville', 120),
    shipping: {
      dakarTtc: amount(ship.dakarTtc, 'Livraison Dakar'),
      freeDakarFromTtc: amount(ship.freeDakarFromTtc, 'Livraison offerte dès'),
      regionsTtc: amount(ship.regionsTtc, 'Livraison régions'),
    },
    pages,
  };
  setMeta('settings', JSON.stringify(next));
  return getSettings();
}
