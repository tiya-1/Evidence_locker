// ══════════════════════════════════════════════════════════════════
// controllers/evidenceController.js
// Handles blockchain-backed evidence management
// ══════════════════════════════════════════════════════════════════

const Evidence = require('../models/Evidence');
const Case = require('../models/Case');
const crypto = require('crypto');
const axios = require('axios');
const fs = require('fs');
const os = require('os');
const path = require('path');
const FormData = require('form-data');

let pdfParse = null;
let mammoth = null;

try {
  pdfParse = require('pdf-parse');
} catch (_) {
  pdfParse = null;
}

try {
  mammoth = require('mammoth');
} catch (_) {
  mammoth = null;
}

const MAX_EXTRACTED_CHARS = 6000;

const normalizeEvidenceType = (type) => {
  if (!type) return type;
  const lower = String(type).trim().toLowerCase();
  if (lower === 'audio') return 'voice';
  return lower;
};

const normalizeExtractedText = (text = '') =>
  String(text)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_EXTRACTED_CHARS);

const decodeBase64ToUtf8 = (base64Content) => {
  const decoded = Buffer.from(base64Content, 'base64').toString('utf8');
  return decoded.replace(/\u0000/g, '');
};

const decodeBase64ToBuffer = (base64Content) => Buffer.from(base64Content, 'base64');

const tryExtractDocumentText = async ({ fileContent, mimeType = '', fileName = '' }) => {
  const resolvedMime = String(mimeType).toLowerCase();
  const resolvedName = String(fileName).toLowerCase();
  const pdfLike = resolvedMime.includes('pdf') || /\.pdf$/i.test(resolvedName);
  const docxLike =
    resolvedMime.includes('wordprocessingml') ||
    resolvedMime.includes('msword') ||
    /\.(docx|doc)$/i.test(resolvedName);
  const textLike =
    resolvedMime.startsWith('text/') ||
    resolvedMime.includes('json') ||
    resolvedMime.includes('xml') ||
    resolvedMime.includes('csv') ||
    resolvedMime.includes('javascript') ||
    /\.(txt|md|json|csv|xml|html?|js|ts)$/i.test(resolvedName);

  if (!pdfLike && !docxLike && !textLike) {
    return {
      extractedText: '',
      extractionStatus: 'unsupported_format',
      extractionMethod: 'document-extractor',
      extractionError: 'Unsupported document format for direct text extraction.'
    };
  }

  try {
    let text = '';
    let extractionMethod = 'document-text';

    if (pdfLike) {
      if (!pdfParse) {
        return {
          extractedText: '',
          extractionStatus: 'unavailable',
          extractionMethod: 'document-pdf-parse',
          extractionError: 'pdf-parse dependency is not installed.'
        };
      }

      const parsed = await pdfParse(decodeBase64ToBuffer(fileContent));
      text = parsed?.text || '';
      extractionMethod = 'document-pdf-parse';
    } else if (docxLike) {
      if (!mammoth) {
        return {
          extractedText: '',
          extractionStatus: 'unavailable',
          extractionMethod: 'document-docx-mammoth',
          extractionError: 'mammoth dependency is not installed for DOCX extraction.'
        };
      }

      const parsed = await mammoth.extractRawText({ buffer: decodeBase64ToBuffer(fileContent) });
      text = parsed?.value || '';
      extractionMethod = 'document-docx-mammoth';
    } else {
      text = decodeBase64ToUtf8(fileContent);
      extractionMethod = 'document-text';
    }

    text = normalizeExtractedText(text);

    if (!text) {
      return {
        extractedText: '',
        extractionStatus: 'failed',
        extractionMethod,
        extractionError: 'Extracted content is empty.'
      };
    }

    return {
      extractedText: text,
      extractionStatus: 'processed',
      extractionMethod,
      extractionError: null
    };
  } catch (err) {
    return {
      extractedText: '',
      extractionStatus: 'failed',
      extractionMethod: 'document-extractor',
      extractionError: err.message
    };
  }
};

const getExtensionFromMime = (mimeType = '') => {
  const map = {
    'audio/mpeg': '.mp3',
    'audio/mp3': '.mp3',
    'audio/wav': '.wav',
    'audio/x-wav': '.wav',
    'audio/mp4': '.m4a',
    'audio/x-m4a': '.m4a',
    'audio/webm': '.webm',
    'audio/ogg': '.ogg',
    'audio/flac': '.flac'
  };
  return map[String(mimeType).toLowerCase()] || '.wav';
};

const transcribeVoiceWithGroq = async ({ fileContent, mimeType = '', fileName = '' }) => {
  if (!process.env.GROQ_API_KEY) {
    return {
      extractedText: '',
      extractionStatus: 'unavailable',
      extractionMethod: 'voice-groq-whisper',
      extractionError: 'GROQ_API_KEY is not configured for voice transcription.'
    };
  }

  const tempName = `${Date.now()}-${Math.round(Math.random() * 1e6)}${getExtensionFromMime(mimeType)}`;
  const tempPath = path.join(os.tmpdir(), tempName);

  try {
    fs.writeFileSync(tempPath, Buffer.from(fileContent, 'base64'));

    const form = new FormData();
    form.append('file', fs.createReadStream(tempPath), fileName || tempName);
    form.append('model', 'whisper-large-v3-turbo');
    form.append('response_format', 'verbose_json');

    const { data } = await axios.post(
      'https://api.groq.com/openai/v1/audio/transcriptions',
      form,
      {
        headers: {
          Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
          ...form.getHeaders()
        },
        timeout: 60000,
        maxBodyLength: Infinity
      }
    );

    const text = normalizeExtractedText(data?.text || '');
    if (!text) {
      return {
        extractedText: '',
        extractionStatus: 'failed',
        extractionMethod: 'voice-groq-whisper',
        extractionError: 'Transcription API returned empty text.'
      };
    }

    return {
      extractedText: text,
      extractionStatus: 'processed',
      extractionMethod: 'voice-groq-whisper',
      extractionError: null
    };
  } catch (err) {
    return {
      extractedText: '',
      extractionStatus: 'failed',
      extractionMethod: 'voice-groq-whisper',
      extractionError: err.message
    };
  } finally {
    if (fs.existsSync(tempPath)) {
      fs.unlinkSync(tempPath);
    }
  }
};

/**
 * Upload new evidence to a case
 * POST /api/legal/evidence
 * Body: { caseId, title, description, evidenceType, fileContent, fileName, mimeType }
 */
exports.uploadEvidence = async (req, res) => {
  try {
    const {
      caseId,
      title,
      description,
      evidenceType,
      fileContent,      // base64 encoded
      fileName,
      mimeType,
      tags
    } = req.body;

    // Validate case exists
    const caseExists = await Case.findById(caseId);
    if (!caseExists) {
      return res.status(404).json({ success: false, message: 'Case not found' });
    }

    // Validate required fields
    if (!title || !evidenceType || !fileContent) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields: title, evidenceType, fileContent'
      });
    }

    // Calculate file size from base64
    const fileSize = Buffer.byteLength(fileContent, 'base64');
    const normalizedEvidenceType = normalizeEvidenceType(evidenceType);

    let extractionResult = {
      extractedText: '',
      extractionStatus: 'not_processed',
      extractionMethod: 'none',
      extractionError: null
    };

    if (normalizedEvidenceType === 'document') {
      extractionResult = await tryExtractDocumentText({ fileContent, mimeType, fileName });
    } else if (normalizedEvidenceType === 'voice') {
      extractionResult = await transcribeVoiceWithGroq({ fileContent, mimeType, fileName });
    } else if (normalizedEvidenceType === 'text') {
      const text = normalizeExtractedText(decodeBase64ToUtf8(fileContent));
      extractionResult = {
        extractedText: text,
        extractionStatus: text ? 'processed' : 'failed',
        extractionMethod: 'plain-text',
        extractionError: text ? null : 'Could not decode text evidence.'
      };
    }

    // Find previous evidence in chain
    const lastEvidence = await Evidence.findOne({ caseId })
      .sort({ blockNumber: -1 });

    const blockNumber = lastEvidence ? lastEvidence.blockNumber + 1 : 0;
    const previousHash = lastEvidence ? lastEvidence.contentHash : null;

    // Create new evidence entry
    const newEvidence = new Evidence({
      caseId,
      uploadedBy: req.user?._id || null,
      title,
      description,
      evidenceType: normalizedEvidenceType,
      fileName: fileName || `evidence-${Date.now()}`,
      fileSize,
      mimeType: mimeType || 'application/octet-stream',
      fileContent,
      extractedText: extractionResult.extractedText,
      extractionStatus: extractionResult.extractionStatus,
      extractionMethod: extractionResult.extractionMethod,
      blockNumber,
      previousHash,
      tags: tags || [],
      chainId: `${caseId}-chain`,
      // Generate hash explicitly here
      contentHash: crypto
        .createHash('sha256')
        .update(fileContent)
        .digest('hex')
    });

    // Save and auto-generate hash
    await newEvidence.save();

    // Add to chain of custody
    await newEvidence.addCustodyRecord(
      req.user?._id,
      'uploaded',
      req.ip
    );

    res.status(201).json({
      success: true,
      message: 'Evidence uploaded successfully',
      data: {
        evidenceId: newEvidence._id,
        title: newEvidence.title,
        evidenceType: newEvidence.evidenceType,
        contentHash: newEvidence.contentHash,
        blockNumber: newEvidence.blockNumber,
        uploadDateTime: newEvidence.uploadDateTime,
        status: newEvidence.status,
        extractionStatus: newEvidence.extractionStatus,
        extractionMethod: newEvidence.extractionMethod,
        extractionError: extractionResult.extractionError
      }
    });
  } catch (err) {
    console.error('Upload Evidence Error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Get all evidence for a specific case
 * GET /api/legal/evidence?caseId=xxx
 */
exports.getCaseEvidence = async (req, res) => {
  try {
    const { caseId } = req.query;

    if (!caseId) {
      return res.status(400).json({
        success: false,
        message: 'caseId query parameter required'
      });
    }

    const evidenceList = await Evidence.find({ caseId, isDeleted: false })
      .select('-fileContent')  // Don't send large binary data in list
      .sort({ blockNumber: -1 })
      .populate('uploadedBy', 'name email')
      .populate('verifiedBy', 'name email');

    res.status(200).json({
      success: true,
      count: evidenceList.length,
      data: evidenceList
    });
  } catch (err) {
    console.error('Get Evidence Error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Get specific evidence by ID
 * GET /api/legal/evidence/:id
 */
exports.getEvidenceById = async (req, res) => {
  try {
    const { id } = req.params;

    const evidence = await Evidence.findById(id)
      .populate('uploadedBy', 'name email phone')
      .populate('verifiedBy', 'name email phone')
      .populate('caseId', 'name city caseType');

    if (!evidence) {
      return res.status(404).json({
        success: false,
        message: 'Evidence not found'
      });
    }

    // Add to chain of custody when viewed
    await evidence.addCustodyRecord(
      req.user?._id,
      'viewed',
      req.ip
    );

    res.status(200).json({
      success: true,
      data: evidence
    });
  } catch (err) {
    console.error('Get Evidence Error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Verify evidence integrity (check hash)
 * POST /api/legal/evidence/:id/verify
 */
exports.verifyEvidence = async (req, res) => {
  try {
    const { id } = req.params;

    const evidence = await Evidence.findById(id);
    if (!evidence) {
      return res.status(404).json({
        success: false,
        message: 'Evidence not found'
      });
    }

    // Verify integrity
    const isIntact = evidence.verifyIntegrity();

    if (isIntact) {
      // Mark as verified
      evidence.isVerified = true;
      evidence.status = 'verified';
      evidence.verifiedAt = new Date();
      evidence.verifiedBy = req.user?._id || null;

      await evidence.save();
      await evidence.addCustodyRecord(
        req.user?._id,
        'verified',
        req.ip
      );

      res.status(200).json({
        success: true,
        message: 'Evidence integrity verified ✅',
        data: {
          isValid: true,
          contentHash: evidence.contentHash,
          verifiedAt: evidence.verifiedAt,
          blockNumber: evidence.blockNumber
        }
      });
    } else {
      evidence.status = 'invalidated';
      await evidence.save();

      res.status(200).json({
        success: false,
        message: '❌ Evidence has been tampered with!',
        data: {
          isValid: false,
          storedHash: evidence.contentHash,
          currentContent: evidence.fileContent ? 'modified' : 'missing'
        }
      });
    }
  } catch (err) {
    console.error('Verify Evidence Error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Download evidence file
 * GET /api/legal/evidence/:id/download
 */
exports.downloadEvidence = async (req, res) => {
  try {
    const { id } = req.params;

    const evidence = await Evidence.findById(id);
    if (!evidence) {
      return res.status(404).json({
        success: false,
        message: 'Evidence not found'
      });
    }

    if (!evidence.fileContent) {
      return res.status(400).json({
        success: false,
        message: 'No file content available'
      });
    }

    // Add to chain of custody
    await evidence.addCustodyRecord(
      req.user?._id,
      'downloaded',
      req.ip
    );

    // Convert base64 to buffer and send
    const buffer = Buffer.from(evidence.fileContent, 'base64');

    res.setHeader('Content-Disposition', `attachment; filename="${evidence.fileName}"`);
    res.setHeader('Content-Type', evidence.mimeType);
    res.setHeader('X-Content-Hash', evidence.contentHash);
    res.setHeader('X-Block-Number', evidence.blockNumber);

    res.send(buffer);
  } catch (err) {
    console.error('Download Evidence Error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Get evidence chain for a case (blockchain view)
 * GET /api/legal/evidence/chain/:caseId
 */
exports.getEvidenceChain = async (req, res) => {
  try {
    const { caseId } = req.params;

    const chain = await Evidence.find({ caseId, isDeleted: false })
      .select('blockNumber contentHash previousHash title status verifiedAt')
      .sort({ blockNumber: 1 });

    // Verify chain integrity
    let chainValid = true;
    for (let i = 1; i < chain.length; i++) {
      if (chain[i].previousHash !== chain[i - 1].contentHash) {
        chainValid = false;
        break;
      }
    }

    res.status(200).json({
      success: true,
      chainValid,
      totalBlocks: chain.length,
      data: chain
    });
  } catch (err) {
    console.error('Get Chain Error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Seal evidence (make immutable)
 * POST /api/legal/evidence/:id/seal
 */
exports.sealEvidence = async (req, res) => {
  try {
    const { id } = req.params;

    const evidence = await Evidence.findById(id);
    if (!evidence) {
      return res.status(404).json({
        success: false,
        message: 'Evidence not found'
      });
    }

    await evidence.seal();
    await evidence.addCustodyRecord(
      req.user?._id,
      'sealed',
      req.ip
    );

    res.status(200).json({
      success: true,
      message: 'Evidence sealed successfully 🔒',
      data: {
        evidenceId: evidence._id,
        status: 'sealed',
        contentHash: evidence.contentHash,
        sealedAt: evidence.verifiedAt
      }
    });
  } catch (err) {
    console.error('Seal Evidence Error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Get chain of custody
 * GET /api/legal/evidence/:id/custody
 */
exports.getChainOfCustody = async (req, res) => {
  try {
    const { id } = req.params;

    const evidence = await Evidence.findById(id)
      .populate('chainOfCustody.user', 'name email role');

    if (!evidence) {
      return res.status(404).json({
        success: false,
        message: 'Evidence not found'
      });
    }

    res.status(200).json({
      success: true,
      title: evidence.title,
      contentHash: evidence.contentHash,
      custody: evidence.chainOfCustody
    });
  } catch (err) {
    console.error('Get Custody Error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Delete evidence (soft delete)
 * DELETE /api/legal/evidence/:id
 */
exports.deleteEvidence = async (req, res) => {
  try {
    const { id } = req.params;

    const evidence = await Evidence.findById(id);
    if (!evidence) {
      return res.status(404).json({
        success: false,
        message: 'Evidence not found'
      });
    }

    evidence.isDeleted = true;
    await evidence.save();
    await evidence.addCustodyRecord(
      req.user?._id,
      'deleted',
      req.ip
    );

    res.status(200).json({
      success: true,
      message: 'Evidence deleted successfully'
    });
  } catch (err) {
    console.error('Delete Evidence Error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Update evidence metadata (title, description, tags)
 * PUT /api/legal/evidence/:id
 * Body: { title, description, tags }
 */
exports.updateEvidence = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, description, tags } = req.body;

    const evidence = await Evidence.findById(id);
    if (!evidence) {
      return res.status(404).json({
        success: false,
        message: 'Evidence not found'
      });
    }

    // Prevent modification of sealed evidence
    if (evidence.status === 'sealed') {
      return res.status(403).json({
        success: false,
        message: 'Cannot modify sealed evidence. It is now immutable.'
      });
    }

    // Only allow updating these fields (not file content or hashes)
    if (title) evidence.title = title;
    if (description) evidence.description = description;
    if (tags && Array.isArray(tags)) evidence.tags = tags;

    await evidence.save();

    // Add custody record for audit trail
    await evidence.addCustodyRecord(
      req.user?._id,
      'modified',
      req.ip
    );

    res.status(200).json({
      success: true,
      message: 'Evidence updated successfully',
      data: {
        evidenceId: evidence._id,
        title: evidence.title,
        description: evidence.description,
        tags: evidence.tags
      }
    });
  } catch (err) {
    console.error('Update Evidence Error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};
