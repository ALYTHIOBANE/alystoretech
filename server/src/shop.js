// Coordonnées de la boutique, affichées sur le site et dans l'application mobile.
// Valeurs par défaut : server/.env (CONTACT_…) ; modifiables ensuite dans le back office (settings.js).

/** Numéro au format international sans « + » ni espaces (wa.me l'exige) : 773533798 → 221773533798. */
export function normalizeWhatsapp(raw) {
  const digits = String(raw || '').replace(/\D/g, '').replace(/^00/, '');
  return digits.length === 9 ? `221${digits}` : digits; // 9 chiffres : numéro sénégalais sans indicatif
}

/** 221773533798 → « +221 77 353 37 98 ». */
export function displayPhone(intl) {
  const m = /^221(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(intl);
  return m ? `+221 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : `+${intl}`;
}

