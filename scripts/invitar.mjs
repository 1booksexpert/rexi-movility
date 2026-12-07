#!/usr/bin/env node
// Crea un vinculo de registro de un solo uso para un chofer.
//
//   node scripts/invitar.mjs 5537479831
//   node scripts/invitar.mjs 5537479831 --dias 3 --aplicar
//
// Sin --aplicar solo imprime el comando de wrangler.
// Con --aplicar guarda la invitacion en KV (requiere sesion de wrangler).
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const API = join(RAIZ, 'api');
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : undefined; };
const tel = String(args[0] || '').replace(/\D/g, '').slice(-10);
const aplicar = args.includes('--aplicar');

if (tel.length !== 10) {
  console.error('Uso: node scripts/invitar.mjs 5537479831 [--dias 7] [--plan pro|tarjeta|flota] [--aplicar]');
  process.exit(1);
}

const dias = Math.max(1, Math.min(30, Number(opt('dias') || 7)));
const plan = ['tarjeta', 'pro', 'flota'].includes(opt('plan')) ? opt('plan') : 'pro';
const token = randomBytes(16).toString('hex');
const creado = new Date().toISOString();
const expira = new Date(Date.now() + dias * 86400000).toISOString();
const valor = JSON.stringify({ telefono: tel, creado, expira, plan });
const meta = JSON.stringify({ telefono: tel, creado, expira, plan });
const url = 'https://rexi-movility.pages.dev/registro/?t=' + token;
const clave = 'inv:' + token;
const tmp = join(tmpdir(), 'rexi-inv-' + token + '.json');

writeFileSync(tmp, valor, 'utf8');

console.log('\nVinculo de un solo uso para ' + tel + '\n');
console.log('  ' + url + '\n');
console.log('  Expira: ' + expira.slice(0, 10) + '  (al registrarse deja de funcionar)\n');

const argv = ['kv', 'key', 'put', clave, '--path', tmp, '--binding', 'PINS', '--remote',
  '--metadata', meta, '--expiration', String(Math.floor(Date.now() / 1000) + dias * 86400)];
const wrangler = join(API, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const aMano = 'cd api && npx wrangler kv key put ' + clave + ' --path <archivo.json> --binding PINS --remote';

if (!aplicar) {
  console.log('Para activarlo, ejecuta:\n\n  ' + aMano + '\n');
  try { unlinkSync(tmp); } catch {}
  process.exit(0);
}

if (!existsSync(wrangler)) {
  console.error('Falta wrangler en api/. Ejecuta primero:  cd api && npm install\n\nLuego:  ' + aMano);
  try { unlinkSync(tmp); } catch {}
  process.exit(1);
}

const r = spawnSync(process.execPath, [wrangler, ...argv], { cwd: API, stdio: 'inherit' });
try { unlinkSync(tmp); } catch {}
if (r.status !== 0) {
  console.error('\nwrangler fallo. Comando para repetir a mano:\n  ' + aMano);
  process.exit(1);
}
console.log('\nInvitacion activa. Enviale el vinculo por WhatsApp.');