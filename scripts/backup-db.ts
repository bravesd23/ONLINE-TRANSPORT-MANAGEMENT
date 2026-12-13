import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { db } from '../src/db/index.ts';
import {
  appSettings,
  auditLogs,
  bookings,
  payments,
  users,
  vehicleTypes,
} from '../src/db/schema.ts';

/**
 * Automated Daily Database Backup Script
 * Exports a timestamped JSON snapshot of all critical operational tables
 * and prunes backups older than 30 days.
 *
 * Schedule via cron:
 *   0 2 * * * cd /app && npx tsx scripts/backup-db.ts >> /var/log/vsm-backup.log 2>&1
 */
async function runBackup() {
  const backupDir = path.resolve(process.cwd(), 'backups');
  fs.mkdirSync(backupDir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outFile = path.join(backupDir, `vsm-backup-${stamp}.json`);

  const [userRows, typeRows, bookingRows, paymentRows, settingRows, auditRows] = await Promise.all([
    db
      .select({
        id: users.id,
        username: users.username,
        fullName: users.fullName,
        mobile: users.mobile,
        email: users.email,
        role: users.role,
        canManageAll: users.canManageAll,
        isActive: users.isActive,
        createdAt: users.createdAt,
      })
      .from(users),
    db.select().from(vehicleTypes),
    db.select().from(bookings),
    db.select().from(payments),
    db.select().from(appSettings),
    db.select().from(auditLogs),
  ]);

  const payload = {
    exportedAt: new Date().toISOString(),
    counts: {
      users: userRows.length,
      vehicleTypes: typeRows.length,
      bookings: bookingRows.length,
      payments: paymentRows.length,
      auditLogs: auditRows.length,
    },
    data: {
      users: userRows,
      vehicleTypes: typeRows,
      bookings: bookingRows,
      payments: paymentRows,
      appSettings: settingRows,
      auditLogs: auditRows,
    },
  };

  fs.writeFileSync(outFile, JSON.stringify(payload, null, 2), 'utf8');
  console.log(`Backup written: ${outFile}`);

  // Prune files older than 30 days
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  for (const entry of fs.readdirSync(backupDir)) {
    const full = path.join(backupDir, entry);
    const stat = fs.statSync(full);
    if (stat.isFile() && stat.mtimeMs < cutoff) {
      fs.unlinkSync(full);
      console.log(`Pruned old backup: ${entry}`);
    }
  }
}

runBackup()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Backup failed:', err);
    process.exit(1);
  });
