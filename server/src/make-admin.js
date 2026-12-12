// Donne les droits d'administrateur à un compte existant (créé sur la boutique avec son propre mot de passe).
// Usage : npm.cmd run admin -- adresse@exemple.com        (retirer les droits : ajouter --retirer)
import { db } from './db.js';

const args = process.argv.slice(2);
const email = args.find((a) => a.includes('@'))?.trim().toLowerCase();
const revoke = args.includes('--retirer');

if (!email) {
  console.error('Indiquez l’e-mail du compte : npm.cmd run admin -- adresse@exemple.com');
  process.exit(1);
}
const user = db.prepare('SELECT id, email, role FROM users WHERE lower(email) = ?').get(email);
if (!user) {
  console.error(`Aucun compte avec l’e-mail ${email}. Créez-le d’abord sur la boutique (Mon compte › Créer un compte).`);
  process.exit(1);
}
if (revoke) {
  const admins = db.prepare(`SELECT COUNT(*) AS n FROM users WHERE role = 'admin'`).get().n;
  if (user.role === 'admin' && admins <= 1) {
    console.error('C’est le dernier administrateur : ses droits ne peuvent pas être retirés.');
    process.exit(1);
  }
}
const role = revoke ? 'customer' : 'admin';
db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, user.id);
db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id); // droits changés : reconnexion
console.log(revoke
  ? `${user.email} n’est plus administrateur.`
  : `${user.email} est administrateur. Connectez-vous sur /admin avec votre mot de passe habituel.`);
