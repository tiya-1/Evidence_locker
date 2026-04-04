// ══════════════════════════════════════════════════════════════════
// models/Evidence.js
// Blockchain-backed evidence storage for legal cases
// Each evidence record is immutable and tamper-proof via hashing
// ══════════════════════════════════════════════════════════════════

const mongoose = require('mongoose');
const crypto = require('crypto');

const EvidenceSchema = new mongoose.Schema(
  {
    // Link to the case this evidence belongs to
    caseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Case',
      required: true,
      index: true
    },

    // Link to lawyer/user who uploaded this evidence
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },

    // ── Evidence Details ──────────────────────────────
    title: {
      type: String,
      required: true,
      trim: true
    },

    description: {
      type: String,
      trim: true
    },

    evidenceType: {
      type: String,
      enum: [
        'document',      // PDF, Word, etc.
        'photo',         // Images
        'video',         // Video files
        'audio',         // Legacy audio type (backward compatibility)
        'voice',         // Voice recording (AI transcription enabled)
        'text',          // Plain text notes
        'email',         // Email correspondence
        'contract',      // Legal documents
        'other'          // Miscellaneous
      ],
      required: true
    },

    // ── File Storage ──────────────────────────────────
    fileName: {
      type: String,
      required: true
    },

    fileSize: {
      type: Number,      // bytes
      default: 0
    },

    mimeType: {
      type: String,
      default: 'application/octet-stream'
    },

    // Base64 encoded file content (for small files; can be replaced with S3 URL for large files)
    fileContent: {
      type: String,     // base64 encoded
      default: null
    },

    // For external storage (S3, etc)
    fileUrl: {
      type: String,
      default: null
    },

    // Text extracted from evidence for AI strategy reasoning.
    extractedText: {
      type: String,
      default: ''
    },

    extractionStatus: {
      type: String,
      enum: ['not_processed', 'processed', 'unsupported_format', 'failed', 'unavailable'],
      default: 'not_processed'
    },

    extractionMethod: {
      type: String,
      default: 'none'
    },

    // ── Blockchain / Integrity Hashing ───────────────
    // SHA-256 hash of the file content (immutable proof of integrity)
    contentHash: {
      type: String,
      default: null,
      unique: true,      // No duplicate evidence
      sparse: true,      // Allow nulls for uniqueness
      index: true
    },

    // Hash of the previous evidence in chain (blockchain link)
    previousHash: {
      type: String,
      default: null      // First evidence in chain has null previousHash
    },

    // Chain ID: identifies which evidence chain this belongs to
    chainId: {
      type: String,
      default: null,
      index: true
    },

    // Block number in the chain (sequential)
    blockNumber: {
      type: Number,
      default: 0
    },

    // ── Metadata & Timestamps ────────────────────────
    uploadDateTime: {
      type: Date,
      default: Date.now,
      immutable: true   // Cannot be changed
    },

    // Chain of custody - who accessed this and when
    chainOfCustody: [
      {
        user: mongoose.Schema.Types.ObjectId,
        action: String,  // 'viewed', 'verified', 'authenticated'
        timestamp: Date,
        ipAddress: String,
        _id: false
      }
    ],

    // Status of evidence
    status: {
      type: String,
      enum: ['uploaded', 'verified', 'sealed', 'invalidated'],
      default: 'uploaded'
    },

    // Is this evidence verified/authenticated
    isVerified: {
      type: Boolean,
      default: false
    },

    // Verification timestamp
    verifiedAt: {
      type: Date,
      default: null
    },

    // Who verified it (e.g., lawyer, judge)
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },

    // Notes from verification
    verificationNotes: {
      type: String,
      default: null
    },

    // ── Tags for searching ────────────────────────────
    tags: [
      {
        type: String,
        trim: true
      }
    ],

    // Visibility
    isPrivate: {
      type: Boolean,
      default: false
    },

    // Soft delete
    isDeleted: {
      type: Boolean,
      default: false
    }
  },
  {
    timestamps: true,    // createdAt, updatedAt
    collection: 'evidence'
  }
);

// ──────────────────────────────────────────────────
// Pre-save hook: Generate hash if content provided
// ──────────────────────────────────────────────────
EvidenceSchema.pre('save', async function(next) {
  try {
    // If fileContent is provided and contentHash not yet set, generate it
    if (this.fileContent && !this.contentHash) {
      const hash = crypto
        .createHash('sha256')
        .update(this.fileContent)
        .digest('hex');
      this.contentHash = hash;
    }

    // Generate chainId if not present
    if (!this.chainId && this.caseId) {
      this.chainId = `${this.caseId}-chain`;
    }

    // If this is not the first in chain, find previous hash
    if (!this.previousHash && !this.isNew) {
      const previousEvidence = await mongoose.model('Evidence').findOne(
        { caseId: this.caseId, _id: { $ne: this._id } },
        { contentHash: 1 },
        { sort: { blockNumber: -1 } }
      );
      if (previousEvidence) {
        this.previousHash = previousEvidence.contentHash;
      }
    }

    next();
  } catch (err) {
    next(err);
  }
});

// ──────────────────────────────────────────────────
// Instance Methods
// ──────────────────────────────────────────────────

// Verify content integrity
EvidenceSchema.methods.verifyIntegrity = function() {
  if (!this.fileContent) return null;
  const calculatedHash = crypto
    .createHash('sha256')
    .update(this.fileContent)
    .digest('hex');
  return calculatedHash === this.contentHash;
};

// Add custody record
EvidenceSchema.methods.addCustodyRecord = function(userId, action, ipAddress) {
  this.chainOfCustody.push({
    user: userId,
    action,
    timestamp: new Date(),
    ipAddress
  });
  return this.save();
};

// Seal the evidence (immutable)
EvidenceSchema.methods.seal = function() {
  this.status = 'sealed';
  this.isVerified = true;
  this.verifiedAt = new Date();
  return this.save();
};

module.exports = mongoose.model('Evidence', EvidenceSchema);
