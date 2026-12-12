// Montants en francs CFA (XOF). Les prix sont stockés hors taxes, au centième de franc,
// pour que les prix TTC ronds (849 000 FCFA) retombent exactement. Les TTC sont toujours des francs entiers.
import { getSettings } from './settings.js';

export const CURRENCY = 'XOF';
export const VAT_RATE = 0.18; // TVA Sénégal
// Frais de livraison : réglables dans le back office (Contenu du site › Livraison).
const shipCfg = () => getSettings().shipping;
const fcfa = (n) => `${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`;

export const SHIPPING_METHODS = [
  {
    code: 'pickup',
    name: 'Retrait en boutique (Dakar)',
    description: 'Gratuit, disponible sous 2 h pour les produits en stock.',
  },
  {
    code: 'dakar',
    name: 'Livraison à domicile — Dakar',
    description: 'Livraison en 24 h par coursier. Offerte dès 100 000 FCFA.',
  },
  {
    code: 'regions',
    name: 'Livraison en régions',
    description: 'Thiès, Saint-Louis, Touba, Kaolack, Ziguinchor… en 48 à 72 h.',
  },
];

export const r2 = (n) => Math.round(Number(n) * 100) / 100;
export const ttc = (ht) => Math.round(r2(ht) * (1 + VAT_RATE));
/** Prix HT (au centième) dont le TTC arrondi retombe exactement sur le prix TTC donné. */
export const htFromTtc = (ttcAmount) => r2(Number(ttcAmount) / (1 + VAT_RATE));

export function unitPriceHt(product, selectedOptionCodes = []) {
  const options = JSON.parse(product.options || '[]');
  const extra = options
    .filter((o) => selectedOptionCodes.includes(o.code))
    .reduce((sum, o) => sum + o.price_ht, 0);
  return r2(product.price_ht + extra);
}

/** Frais de livraison HT selon le mode et le montant TTC des produits. */
export function shippingHt(method, _totalWeightKg, goodsTtc) {
  switch (method) {
    case 'pickup':
      return 0;
    case 'dakar': {
      const c = shipCfg();
      return c.freeDakarFromTtc > 0 && goodsTtc >= c.freeDakarFromTtc ? 0 : htFromTtc(c.dakarTtc);
    }
    case 'regions':
      return htFromTtc(shipCfg().regionsTtc);
    default:
      throw new Error('Mode de livraison inconnu.');
  }
}

export function shippingQuotes(totalWeightKg, goodsTtc) {
  const c = shipCfg();
  return SHIPPING_METHODS.map((m) => {
    const ht = shippingHt(m.code, totalWeightKg, goodsTtc);
    const description = m.code === 'dakar'
      ? `Livraison en 24 h par coursier.${c.freeDakarFromTtc > 0 ? ` Offerte dès ${fcfa(c.freeDakarFromTtc)}.` : ''}`
      : m.description;
    return { ...m, description, price_ht: ht, price_ttc: ttc(ht) };
  });
}

export const DEFAULT_SHIPPING = 'dakar';
