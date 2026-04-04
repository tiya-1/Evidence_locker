// ══════════════════════════════════════════════════════════════════
// routes/evidenceRoutes.js
// All routes for blockchain-backed evidence management
// Base path: /api/legal/evidence
// ══════════════════════════════════════════════════════════════════

const express = require('express');
const router = express.Router();

const {
  uploadEvidence,
  getCaseEvidence,
  getEvidenceById,
  verifyEvidence,
  downloadEvidence,
  getEvidenceChain,
  sealEvidence,
  getChainOfCustody,
  deleteEvidence,
  updateEvidence
} = require('../controllers/evidenceController');

const { protect, optionalProtect } = require('../middleware/auth');

// ── EVIDENCE UPLOAD & MANAGEMENT ──────────────────

// POST /api/legal/evidence
// Upload new evidence to a case
// Params: caseId, title, description, evidenceType, fileContent, fileName
// Optional: Bearer token for authenticated upload
router.post('/', optionalProtect, uploadEvidence);

// GET /api/legal/evidence
// Get all evidence for a case
// Query: ?caseId=xxx
router.get('/', getCaseEvidence);

// GET /api/legal/evidence/:id
// Get specific evidence by ID
router.get('/:id', getEvidenceById);

// PUT /api/legal/evidence/:id
// Update evidence metadata (title, description, tags)
router.put('/:id', protect, updateEvidence);

// ── EVIDENCE VERIFICATION & INTEGRITY ─────────────

// POST /api/legal/evidence/:id/verify
// Verify evidence integrity (check hash)
// Returns: isValid, contentHash, blockNumber
router.post('/:id/verify', optionalProtect, verifyEvidence);

// GET /api/legal/evidence/:id/download
// Download evidence file
router.get('/:id/download', optionalProtect, downloadEvidence);

// ── BLOCKCHAIN & CHAIN ────────────────────────────

// GET /api/legal/evidence/chain/:caseId
// Get evidence blockchain for a case
// Returns: chain of all evidence with hashes and previous hashes
router.get('/chain/:caseId', getEvidenceChain);

// GET /api/legal/evidence/:id/custody
// Get chain of custody for evidence
// Shows who accessed, verified, downloaded, etc.
router.get('/:id/custody', getChainOfCustody);

// ── EVIDENCE SEALING ──────────────────────────────

// POST /api/legal/evidence/:id/seal
// Seal evidence (make immutable)
router.post('/:id/seal', protect, sealEvidence);

// ── EVIDENCE DELETION ─────────────────────────────

// DELETE /api/legal/evidence/:id
// Soft delete evidence
router.delete('/:id', protect, deleteEvidence);

module.exports = router;
