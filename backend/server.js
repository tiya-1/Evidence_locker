// ══════════════════════════════════════════════
// server.js  — updated with contact route
// ══════════════════════════════════════════════

const express  = require('express');
const mongoose = require('mongoose');
const dotenv   = require('dotenv');
const cors     = require('cors');
const path     = require('path');

dotenv.config({ path: path.join(__dirname, '.env') });
const app = express();

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Serve static frontend files from the project root.
app.use('/frontend', express.static(path.join(__dirname, '..', 'frontend')));

// Connect MongoDB
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('✅ MongoDB connected'))
  .catch(err => { console.error('❌ MongoDB error:', err.message); process.exit(1); });

// ── Routes ───────────────────────────────────
app.use('/api/auth',       require('./routes/authRoutes'));
app.use('/api/legal',      require('./routes/legalRoutes'));
app.use('/api/legal/evidence', require('./routes/evidenceRoutes'));

// Health check
app.get('/api/health', (req, res) =>
  res.json({ success: true, message: 'LegalLink running ✅' })
);

// 404
app.use((req, res) =>
  res.status(404).json({ success: false, message: `Route ${req.originalUrl} not found` })
);

// Global error handler
app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal server error'
  });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`🚀 Server on http://localhost:${PORT}`));