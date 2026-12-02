import 'dotenv/config';
import mysql from 'mysql2/promise';
import { initDatabase } from './db.js';

const DB_NAME = process.env.DB_NAME || 'DB-reffo_digital_printing';
const config = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
};

const conn = await mysql.createConnection(config);
await conn.query(`DROP DATABASE IF EXISTS \`${DB_NAME}\``);
await conn.end();
console.log(`Database ${DB_NAME} dihapus. Membuat ulang + seed...`);
const info = await initDatabase();
console.log(`Selesai. Database ${info.database} siap dengan data demo.`);
process.exit(0);
