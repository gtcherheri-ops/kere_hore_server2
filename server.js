const express = require('express');
const cors = require('cors');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'admin-kerehore-2026';

const DATA_DIR = path.join(__dirname, 'data');
const UPLOAD_DIR = path.join(__dirname, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'db.json');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Load / initialize simple JSON database
function loadDB() {
  if (!fs.existsSync(DB_FILE)) {
    const initial = {
      devices: [],
      licenses: [
        { key: 'KH-VIP-2026-AB12', tier: 'VIP-HEMAT', label: 'Promo Awal', usedBy: null }
      ],
      apks: [],
      notifications: []
    };
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2));
    return initial;
  }
  return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
}

function saveDB(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

// Multer storage for .apk files
const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, UPLOAD_DIR),
  filename: (_, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}_${safeName}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 250 * 1024 * 1024 }, // 250 MB max
  fileFilter: (_, file, cb) => {
    if (!file.originalname.toLowerCase().endsWith('.apk')) {
      return cb(new Error('Hanya file .apk yang diizinkan'));
    }
    cb(null, true);
  }
});

app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(UPLOAD_DIR));
app.use(express.static(path.join(__dirname, 'public')));

// Simple admin auth middleware
function requireAdmin(req, res, next) {
  const token = req.headers['x-admin-token'];
  if (token !== ADMIN_TOKEN) {
    return res.status(401).json({ error: 'Token admin tidak valid' });
  }
  next();
}

// 1. Client requests activation or redeems license key
app.post('/api/activate', (req, res) => {
  const { deviceId, label, licenseKey } = req.body || {};
  if (!deviceId) {
    return res.status(400).json({ error: 'deviceId wajib diisi' });
  }

  const db = loadDB();
  let dev = db.devices.find(d => d.id === deviceId);
  if (!dev) {
    dev = {
      id: deviceId,
      label: label || `Perangkat ${deviceId}`,
      status: 'pending',
      tier: 'KERE-HORE',
      createdAt: new Date().toISOString()
    };
    db.devices.push(dev);
  }

  if (licenseKey) {
    const lic = db.licenses.find(l => l.key.toUpperCase() === String(licenseKey).trim().toUpperCase());
    if (!lic) {
      return res.status(404).json({ error: 'Kode lisensi tidak ditemukan' });
    }
    if (lic.usedBy && lic.usedBy !== deviceId) {
      return res.status(409).json({ error: 'Kode lisensi sudah dipakai perangkat lain' });
    }
    dev.status = 'active';
    dev.tier = lic.tier;
    lic.usedBy = deviceId;
  }

  saveDB(db);
  res.json({ device: dev });
});

// 2. Check activation status
app.get('/api/devices/:id/status', (req, res) => {
  const db = loadDB();
  const dev = db.devices.find(d => d.id === req.params.id);
  if (!dev) return res.status(404).json({ error: 'Perangkat belum terdaftar' });
  res.json({ device: dev });
});

// 3. List all APKs for App Store
app.get('/api/apks', (req, res) => {
  const db = loadDB();
  res.json({ apks: db.apks, notifications: db.notifications.slice(0, 30) });
});

// 4. Check APK updates for installed apps
// Query or POST body: { installed: { "com.kerehore.app": 12 } }
app.post('/api/updates/check', (req, res) => {
  const installed = (req.body && req.body.installed) || {};
  const db = loadDB();
  const updates = db.apks.filter(app => {
    const currentCode = Number(installed[app.pkg]);
    return Number.isFinite(currentCode) && app.versionCode > currentCode;
  });
  res.json({ updatesCount: updates.length, updates });
});

// =========================================================================
// ADMIN ENDPOINTS (header: x-admin-token)
// =========================================================================
app.get('/api/admin/devices', requireAdmin, (req, res) => {
  const db = loadDB();
  res.json({ devices: db.devices, licenses: db.licenses });
});

app.post('/api/admin/devices/:id/toggle', requireAdmin, (req, res) => {
  const { status } = req.body || {}; // 'active' | 'blocked' | 'pending'
  const db = loadDB();
  const dev = db.devices.find(d => d.id === req.params.id);
  if (!dev) return res.status(404).json({ error: 'Perangkat tidak ditemukan' });
  dev.status = ['active', 'blocked', 'pending'].includes(status) ? status : 'active';
  saveDB(db);
  res.json({ device: dev });
});

app.post('/api/admin/licenses', requireAdmin, (req, res) => {
  const { label, tier } = req.body || {};
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  const key = `KH-${rand.slice(0, 4)}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  const db = loadDB();
  const lic = { key, tier: tier || 'VIP-HEMAT', label: label || 'Pengguna Baru', usedBy: null };
  db.licenses.unshift(lic);
  saveDB(db);
  res.json({ license: lic });
});

// Upload new APK or publish update
app.post('/api/apks/upload', requireAdmin, upload.single('apk'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'File .apk wajib diunggah' });
  }
  const { name, pkg, version, versionCode, category, changelog } = req.body || {};
  if (!name || !pkg || !version) {
    return res.status(400).json({ error: 'name, pkg, dan version wajib diisi' });
  }

  const db = loadDB();
  const sizeMB = `${(req.file.size / (1024 * 1024)).toFixed(1)} MB`;
  const downloadUrl = `/uploads/${req.file.filename}`;
  const existing = db.apks.find(a => a.pkg === pkg);

  let savedApp;
  let isUpdate = false;

  if (existing) {
    isUpdate = true;
    existing.name = name;
    existing.version = version;
    existing.versionCode = Number(versionCode) || existing.versionCode + 1;
    existing.category = category || existing.category;
    existing.size = sizeMB;
    existing.downloadUrl = downloadUrl;
    existing.changelog = changelog || 'Pembaruan versi terbaru';
    existing.updatedAt = new Date().toISOString();
    savedApp = existing;
  } else {
    savedApp = {
      id: `app-${Date.now()}`,
      name,
      pkg,
      category: category || 'Utilitas',
      version,
      versionCode: Number(versionCode) || 1,
      size: sizeMB,
      downloadUrl,
      changelog: changelog || 'Rilis perdana',
      updatedAt: new Date().toISOString()
    };
    db.apks.unshift(savedApp);
  }

  db.notifications.unshift({
    id: `notif-${Date.now()}`,
    appId: savedApp.id,
    pkg: savedApp.pkg,
    title: isUpdate ? `Update Tersedia: ${savedApp.name} v${savedApp.version}` : `APK Baru: ${savedApp.name} v${savedApp.version}`,
    message: savedApp.changelog,
    createdAt: new Date().toISOString()
  });

  saveDB(db);
  res.json({ ok: true, isUpdate, apk: savedApp });
});

app.listen(PORT, () => {
  console.log(`Kere Hore Activation Server berjalan di http://localhost:${PORT}`);
  console.log(`ADMIN_TOKEN default: ${ADMIN_TOKEN}`);
});
