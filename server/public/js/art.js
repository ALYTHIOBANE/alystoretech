// Illustrations vectorielles par catégorie, en attendant les vraies photos produits.
const N = '#14213d', A = '#f2a900', G = '#8a94a6', L = '#cfd6e3', S = '#2b4a8b';

const drawings = {
  'ordinateurs-portables': `
    <rect x="60" y="28" width="140" height="96" rx="8" fill="${N}"/>
    <rect x="68" y="36" width="124" height="80" rx="3" fill="${S}"/>
    <path d="M68 116 L150 36 H192 V116 Z" fill="#3a5fa8" opacity=".55"/>
    <rect x="96" y="60" width="44" height="6" rx="3" fill="${A}"/><rect x="96" y="72" width="68" height="5" rx="2.5" fill="${L}"/><rect x="96" y="82" width="54" height="5" rx="2.5" fill="${L}"/>
    <path d="M36 132 H224 L212 148 H48 Z" fill="${G}"/>
    <rect x="36" y="124" width="188" height="10" rx="3" fill="${L}"/>
    <rect x="112" y="126" width="36" height="4" rx="2" fill="${G}"/>`,
  tablettes: `
    <rect x="48" y="40" width="164" height="112" rx="12" fill="${N}"/>
    <rect x="58" y="50" width="144" height="92" rx="4" fill="${S}"/>
    <rect x="70" y="62" width="30" height="30" rx="7" fill="${A}"/><rect x="108" y="62" width="30" height="30" rx="7" fill="#3a8dde"/><rect x="146" y="62" width="30" height="30" rx="7" fill="#1f8a4c"/>
    <rect x="70" y="100" width="30" height="30" rx="7" fill="#c0392b"/><rect x="108" y="100" width="30" height="30" rx="7" fill="${L}"/>
    <circle cx="205" cy="96" r="2.5" fill="${G}"/>`,
  ipad: `
    <rect x="70" y="22" width="120" height="150" rx="14" fill="#d9dde5"/>
    <rect x="78" y="30" width="104" height="134" rx="8" fill="${N}"/>
    <path d="M78 120 Q130 60 182 90 V156 Q182 164 174 164 H86 Q78 164 78 156 Z" fill="${A}" opacity=".85"/>
    <path d="M78 140 Q130 100 182 120 V156 Q182 164 174 164 H86 Q78 164 78 156 Z" fill="#e06d2f"/>
    <circle cx="130" cy="26" r="2" fill="${G}"/>
    <rect x="198" y="40" width="7" height="120" rx="3.5" fill="#f4f5f7" stroke="${L}"/>`,
  accessoires: `
    <path d="M70 70 Q70 40 98 40 Q126 40 126 70 V120 Q126 150 98 150 Q70 150 70 120 Z" fill="${N}"/>
    <line x1="98" y1="44" x2="98" y2="84" stroke="${G}" stroke-width="3"/>
    <rect x="94" y="56" width="8" height="16" rx="4" fill="${A}"/>
    <rect x="150" y="70" width="54" height="70" rx="12" fill="#f4f5f7" stroke="${L}" stroke-width="3"/>
    <rect x="164" y="84" width="10" height="5" rx="2" fill="${G}"/><rect x="180" y="84" width="10" height="5" rx="2" fill="${G}"/>
    <path d="M177 140 V158 Q177 170 160 170 H136" stroke="${G}" stroke-width="5" fill="none"/>
    <rect x="200" y="36" width="6" height="96" rx="3" transform="rotate(25 203 84)" fill="${A}"/>`,
};

// Un dessin par type d’accessoire, pour qu’un stylet ne soit pas illustré par une souris.
const accessoryDrawings = {
  pencil: `
    <g transform="rotate(-28 130 100)">
      <rect x="40" y="92" width="170" height="16" rx="8" fill="#f4f5f7" stroke="${L}" stroke-width="2"/>
      <path d="M210 92 L236 100 L210 108 Z" fill="${L}"/><path d="M228 97.6 L236 100 L228 102.4 Z" fill="${N}"/>
      <rect x="150" y="92" width="4" height="16" fill="${L}"/>
    </g>`,
  keyboard: `
    <rect x="34" y="70" width="192" height="82" rx="10" fill="${N}"/>
    ${[0, 1, 2, 3].map((r) => Array.from({ length: 10 }, (_, c) => `<rect x="${46 + c * 17.2}" y="${80 + r * 15}" width="13" height="11" rx="2.5" fill="#3a4766"/>`).join("")).join("")}
    <rect x="80" y="80" width="0" height="0"/><rect x="98" y="125" width="64" height="11" rx="2.5" fill="#3a4766"/>
    <rect x="58" y="40" width="144" height="34" rx="6" fill="#d9dde5"/>`,
  mouse: `
    <path d="M130 30 C 92 30 82 70 82 108 C 82 150 102 168 130 168 C 158 168 178 150 178 108 C 178 70 168 30 130 30 Z" fill="${N}"/>
    <line x1="130" y1="32" x2="130" y2="88" stroke="#3a4766" stroke-width="3"/>
    <rect x="125" y="50" width="10" height="22" rx="5" fill="${A}"/>
    <path d="M84 100 C 70 104 70 116 82 120" stroke="${G}" stroke-width="4" fill="none"/>`,
  hub: `
    <rect x="58" y="78" width="150" height="46" rx="12" fill="#8a919c"/>
    <rect x="58" y="78" width="150" height="10" rx="5" fill="#a4aab3"/>
    <rect x="72" y="96" width="22" height="10" rx="2" fill="${N}"/><rect x="102" y="96" width="18" height="10" rx="2" fill="${N}"/>
    <rect x="128" y="96" width="18" height="10" rx="2" fill="${N}"/><rect x="154" y="96" width="12" height="6" rx="3" fill="${N}"/>
    <rect x="174" y="94" width="22" height="14" rx="2" fill="${N}"/>
    <path d="M58 101 H36 Q24 101 24 113 V150" stroke="${G}" stroke-width="6" fill="none" stroke-linecap="round"/>
    <rect x="18" y="148" width="12" height="18" rx="3" fill="#a4aab3"/>`,
  bag: `
    <path d="M104 52 Q104 30 130 30 Q156 30 156 52" stroke="${N}" stroke-width="8" fill="none"/>
    <rect x="40" y="50" width="180" height="120" rx="14" fill="${N}"/>
    <rect x="40" y="50" width="180" height="30" rx="14" fill="#22325a"/>
    <rect x="70" y="104" width="120" height="44" rx="8" fill="#22325a"/>
    <rect x="122" y="70" width="16" height="12" rx="3" fill="${A}"/>`,
  folio: `
    <rect x="66" y="26" width="128" height="150" rx="14" fill="#6d8fc9"/>
    <line x1="108" y1="30" x2="108" y2="172" stroke="#5a7bb3" stroke-width="3"/>
    <line x1="150" y1="30" x2="150" y2="172" stroke="#5a7bb3" stroke-width="3"/>
    <circle cx="176" cy="46" r="8" fill="#5a7bb3"/>`,
  charger: `
    <rect x="84" y="56" width="80" height="92" rx="16" fill="#f4f5f7" stroke="${L}" stroke-width="3"/>
    <rect x="100" y="40" width="8" height="20" rx="2" fill="${G}"/><rect x="140" y="40" width="8" height="20" rx="2" fill="${G}"/>
    <rect x="104" y="112" width="14" height="6" rx="3" fill="${G}"/><rect x="130" y="112" width="14" height="6" rx="3" fill="${G}"/>
    <path d="M124 148 V160 Q124 172 140 172 H204" stroke="${G}" stroke-width="5" fill="none" stroke-linecap="round"/>
    <circle cx="124" cy="80" r="6" fill="${A}"/>`,
};

function accessoryKind(name = "") {
  const s = name.toLowerCase();
  if (/pencil|stylet/.test(s)) return "pencil";
  if (/keyboard|clavier/.test(s)) return "keyboard";
  if (/souris|mouse/.test(s)) return "mouse";
  if (/hub|adaptateur/.test(s)) return "hub";
  if (/sacoche|sac |housse/.test(s)) return "bag";
  if (/coque|folio|etui|étui/.test(s)) return "folio";
  if (/chargeur|charger|alimentation/.test(s)) return "charger";
  return null;
}

/** Illustration d’un produit : par catégorie, et par type pour les accessoires quand le nom est connu. */
export function machineArt(categorySlug, size = 200, productName = "") {
  const kind = categorySlug === "accessoires" && productName ? accessoryKind(productName) : null;
  const body = (kind && accessoryDrawings[kind]) || drawings[categorySlug] || drawings["ordinateurs-portables"];
  return `<svg viewBox="0 0 260 190" width="${size}" height="${Math.round(size * 0.73)}" role="img" aria-hidden="true">
    <ellipse cx="130" cy="178" rx="100" ry="7" fill="${L}"/>${body}</svg>`;
}
