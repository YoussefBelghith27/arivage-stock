// Usage: npm run set-password -- <youssef|aziz> <new password>
import { openDb } from '../db.js';
import { setPassword } from '../lib/auth.js';

const [username, password] = process.argv.slice(2);
if (!username || !password || password.length < 10) {
  console.error('Usage : npm run set-password -- <youssef|aziz> <mot de passe de 10 caractères minimum>');
  process.exit(1);
}
const db = await openDb();
await setPassword(db, username, password);
console.log(`Mot de passe de ${username} changé. Ses sessions ouvertes sont fermées.`);
await db.close();
