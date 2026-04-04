// ═══════════════════════════════════════════════════════════════
// evidence-manager.js
// Frontend logic for blockchain-backed evidence management
// ═══════════════════════════════════════════════════════════════

const API_BASE = 'http://localhost:5000/api';
let selectedCaseId = null;
let allEvidence = [];

// ─────────────────────────────────────────────────────────────
// INITIALIZATION
// ─────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', async () => {
    await loadCases();
    setupEventListeners();
    lucide.createIcons();
});

// ─────────────────────────────────────────────────────────────
// LOAD CASES
// ─────────────────────────────────────────────────────────────

async function loadCases() {
    try {
        const response = await fetch(`${API_BASE}/legal/my-cases`, {
            headers: {
                'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
            }
        });

        if (!response.ok) {
            // Try without authentication for demo
            const allCasesRes = await fetch(`${API_BASE}/legal/cases`);
            if (!allCasesRes.ok) throw new Error('Failed to load cases');
            
            const data = await allCasesRes.json();
            displayCases(data.data || []);
        } else {
            const data = await response.json();
            displayCases(data.data || []);
        }
    } catch (err) {
        console.error('Error loading cases:', err);
        document.getElementById('casesList').innerHTML = 
            '<p class="loading">Unable to load cases. Try selecting a case ID manually.</p>';
    }
}

function displayCases(cases) {
    const casesList = document.getElementById('casesList');
    casesList.innerHTML = '';

    if (cases.length === 0) {
        casesList.innerHTML = '<p class="loading">No cases found</p>';
        return;
    }

    cases.forEach(caseItem => {
        const caseEl = document.createElement('div');
        caseEl.className = 'case-item';
        caseEl.textContent = `${caseItem.name} - ${caseItem.caseType}`;
        caseEl.onclick = () => selectCase(caseItem._id, caseItem.name, caseEl);
        casesList.appendChild(caseEl);
    });
}

function selectCase(caseId, caseName, selectedElement) {
    selectedCaseId = caseId;
    
    // Update UI
    document.querySelectorAll('.case-item').forEach(item => {
        item.classList.remove('active');
    });
    if (selectedElement) {
        selectedElement.classList.add('active');
    }

    // Show form
    document.getElementById('noCase').style.display = 'none';
    document.getElementById('evidenceForm').style.display = 'flex';
    document.getElementById('selectedCaseDisplay').textContent = `Case: ${caseName}`;

    // Load evidence
    loadEvidence(caseId);
}

// ─────────────────────────────────────────────────────────────
// LOAD EVIDENCE
// ─────────────────────────────────────────────────────────────

async function loadEvidence(caseId) {
    try {
        const response = await fetch(`${API_BASE}/legal/evidence?caseId=${caseId}`);
        const data = await response.json();

        allEvidence = data.data || [];
        displayEvidence(allEvidence);
    } catch (err) {
        console.error('Error loading evidence:', err);
        document.getElementById('evidenceList').innerHTML = 
            '<p class="empty-state">Error loading evidence</p>';
    }
}

function displayEvidence(evidenceList) {
    const evidenceGrid = document.getElementById('evidenceList');
    
    if (evidenceList.length === 0) {
        evidenceGrid.innerHTML = '<p class="empty-state"><i data-lucide="inbox"></i> No evidence uploaded yet</p>';
        lucide.createIcons();
        return;
    }

    evidenceGrid.innerHTML = evidenceList.map(evidence => `
        <div class="evidence-card">
            <div class="evidence-card-header">
                <div class="evidence-icon">${getEvidenceIcon(evidence.evidenceType)}</div>
                <span class="evidence-status status-${evidence.status}">${evidence.status}</span>
            </div>
            <div class="evidence-card-title">${evidence.title}</div>
            <div class="evidence-card-meta">
                <div>📅 ${new Date(evidence.uploadDateTime).toLocaleDateString()}</div>
                <div>🔐 Hash: ${evidence.contentHash.substring(0, 16)}...</div>
                <div>Block: #${evidence.blockNumber}</div>
                ${evidence.isVerified ? '<div class="badge-verified">✓ Verified</div>' : ''}
            </div>
            <div class="evidence-card-actions">
                <button class="action-btn" onclick="viewEvidence('${evidence._id}')">
                    👁️ View
                </button>
                <button class="action-btn" onclick="verifyEvidence('${evidence._id}')">
                    ✓ Verify
                </button>
                <button class="action-btn" onclick="downloadEvidence('${evidence._id}')">
                    ⬇️ Download
                </button>
                <button class="action-btn" onclick="sealEvidence('${evidence._id}')">
                    🔒 Seal
                </button>
                <button class="action-btn" onclick="viewCustody('${evidence._id}')">
                    📜 Custody
                </button>
                <button class="action-btn danger" onclick="deleteEvidence('${evidence._id}')">
                    🗑️ Delete
                </button>
            </div>
        </div>
    `).join('');

    lucide.createIcons();
}

function getEvidenceIcon(type) {
    const icons = {
        document: '📄',
        photo: '📷',
        video: '🎥',
        audio: '🎙️',
        text: '📝',
        email: '✉️',
        contract: '📋',
        other: '📦',
        voice: '🎙️'
    };
    return icons[type] || '📦';
}

// ─────────────────────────────────────────────────────────────
// UPLOAD EVIDENCE
// ─────────────────────────────────────────────────────────────

function setupEventListeners() {
    document.getElementById('evidenceForm').addEventListener('submit', uploadEvidence);
    document.getElementById('evidenceFile').addEventListener('change', handleFileSelect);
    document.getElementById('searchEvidence').addEventListener('keyup', filterEvidence);
    document.getElementById('filterStatus').addEventListener('change', filterEvidence);
}

function handleFileSelect(e) {
    const file = e.target.files[0];
    if (file) {
        const size = (file.size / 1024 / 1024).toFixed(2);
        document.getElementById('fileInfo').textContent = 
            `📦 ${file.name} (${size}MB)`;
    }
}

async function uploadEvidence(e) {
    e.preventDefault();

    if (!selectedCaseId) {
        alert('❌ Please select a case first');
        return;
    }

    const title = document.getElementById('evidenceTitle').value;
    const description = document.getElementById('evidenceDescription').value;
    const evidenceType = document.getElementById('evidenceType').value;
    const file = document.getElementById('evidenceFile').files[0];
    const tags = document.getElementById('evidenceTags').value
        .split(',')
        .map(t => t.trim())
        .filter(t => t);

    if (!title || !evidenceType || !file) {
        alert('❌ Please fill all required fields');
        return;
    }

    try {
        // Show loading state
        const submitBtn = document.querySelector('#evidenceForm .btn-primary');
        submitBtn.disabled = true;
        submitBtn.textContent = '⏳ Uploading...';

        // Convert file to base64
        const fileContent = await fileToBase64(file);

        // Upload
        const response = await fetch(`${API_BASE}/legal/evidence`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
            },
            body: JSON.stringify({
                caseId: selectedCaseId,
                title,
                description,
                evidenceType,
                fileContent,
                fileName: file.name,
                mimeType: file.type,
                tags
            })
        });

        const data = await response.json();

        if (data.success) {
            alert(`✅ Evidence uploaded!\n\nHash: ${data.data.contentHash.substring(0, 32)}...`);
            resetForm();
            await loadEvidence(selectedCaseId);
        } else {
            alert(`❌ Upload failed: ${data.message}`);
        }

        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i data-lucide="upload"></i> Upload Evidence';
        lucide.createIcons();
    } catch (err) {
        console.error('Upload error:', err);
        alert('❌ Error uploading evidence: ' + err.message);
    }
}

function fileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            // Extract base64 part (remove data:...;base64, prefix)
            const base64 = reader.result.split(',')[1];
            resolve(base64);
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

function resetForm() {
    document.getElementById('evidenceForm').reset();
    document.getElementById('fileInfo').textContent = '';
}

// ─────────────────────────────────────────────────────────────
// VIEW EVIDENCE
// ─────────────────────────────────────────────────────────────

async function viewEvidence(evidenceId) {
    try {
        const response = await fetch(`${API_BASE}/legal/evidence/${evidenceId}`);
        const data = await response.json();
        const evidence = data.data;

        const modal = document.getElementById('evidenceModal');
        const modalBody = document.getElementById('modalBody');

        modalBody.innerHTML = `
            <div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1.5rem; margin-bottom: 1.5rem;">
                    <div>
                        <label style="font-weight: 600;">Title:</label>
                        <p>${evidence.title}</p>
                    </div>
                    <div>
                        <label style="font-weight: 600;">Type:</label>
                        <p>${evidence.evidenceType.toUpperCase()}</p>
                    </div>
                    <div>
                        <label style="font-weight: 600;">Status:</label>
                        <p>${evidence.status}</p>
                    </div>
                    <div>
                        <label style="font-weight: 600;">Block #:</label>
                        <p>${evidence.blockNumber}</p>
                    </div>
                </div>

                ${evidence.description ? `
                    <div style="margin-bottom: 1.5rem;">
                        <label style="font-weight: 600;">Description:</label>
                        <p>${evidence.description}</p>
                    </div>
                ` : ''}

                <div style="background: #f8fafc; border-radius: 8px; padding: 1rem; margin-bottom: 1.5rem;">
                    <label style="font-weight: 600; display: block; margin-bottom: 0.5rem;">Content Hash:</label>
                    <code style="word-break: break-all; font-size: 0.75rem;">${evidence.contentHash}</code>
                </div>

                ${evidence.previousHash ? `
                    <div style="background: #f8fafc; border-radius: 8px; padding: 1rem; margin-bottom: 1.5rem;">
                        <label style="font-weight: 600; display: block; margin-bottom: 0.5rem;">Previous Hash (Chain Link):</label>
                        <code style="word-break: break-all; font-size: 0.75rem;">${evidence.previousHash}</code>
                    </div>
                ` : ''}

                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem;">
                    <div>
                        <label style="font-weight: 600;">Uploaded:</label>
                        <p>${new Date(evidence.uploadDateTime).toLocaleString()}</p>
                    </div>
                    ${evidence.verifiedAt ? `
                        <div>
                            <label style="font-weight: 600;">Verified:</label>
                            <p>${new Date(evidence.verifiedAt).toLocaleString()}</p>
                        </div>
                    ` : ''}
                </div>

                ${evidence.tags && evidence.tags.length > 0 ? `
                    <div style="margin-top: 1.5rem;">
                        <label style="font-weight: 600;">Tags:</label>
                        <div style="display: flex; gap: 0.5rem; flex-wrap: wrap; margin-top: 0.5rem;">
                            ${evidence.tags.map(tag => `<span style="background: #dbeafe; color: #1e40af; padding: 0.25rem 0.75rem; border-radius: 20px; font-size: 0.85rem;">${tag}</span>`).join('')}
                        </div>
                    </div>
                ` : ''}
            </div>
        `;

        modal.classList.add('open');
    } catch (err) {
        console.error('Error viewing evidence:', err);
        alert('❌ Error loading evidence details');
    }
}

// ─────────────────────────────────────────────────────────────
// VERIFY EVIDENCE
// ─────────────────────────────────────────────────────────────

async function verifyEvidence(evidenceId) {
    try {
        const response = await fetch(`${API_BASE}/legal/evidence/${evidenceId}/verify`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
            }
        });

        const data = await response.json();
        const isValid = data.success && data.data.isValid;

        const modal = document.getElementById('verificationModal');
        const modalBody = document.getElementById('verificationBody');

        modalBody.innerHTML = `
            <div class="verification-result">
                <div class="verification-icon ${isValid ? 'success' : 'error'}">
                    ${isValid ? '✅' : '❌'}
                </div>
                <div class="verification-message">
                    ${isValid ? 'Evidence integrity verified!' : 'Evidence has been tampered with!'}
                </div>
                <div class="verification-details">
                    <div class="detail-item">
                        <div class="detail-label">Content Hash:</div>
                        <div class="detail-value">${data.data.contentHash}</div>
                    </div>
                    <div class="detail-item">
                        <div class="detail-label">Block Number:</div>
                        <div class="detail-value">#${data.data.blockNumber}</div>
                    </div>
                    <div class="detail-item">
                        <div class="detail-label">Verified At:</div>
                        <div class="detail-value">${new Date(data.data.verifiedAt).toLocaleString()}</div>
                    </div>
                    <div class="detail-item">
                        <div class="detail-label">Status:</div>
                        <div class="detail-value">${isValid ? 'VALID ✓' : 'INVALID ✗'}</div>
                    </div>
                </div>
            </div>
        `;

        modal.classList.add('open');
        await loadEvidence(selectedCaseId);
    } catch (err) {
        console.error('Error verifying evidence:', err);
        alert('❌ Error verifying evidence');
    }
}

// ─────────────────────────────────────────────────────────────
// DOWNLOAD EVIDENCE
// ─────────────────────────────────────────────────────────────

async function downloadEvidence(evidenceId) {
    try {
        const response = await fetch(`${API_BASE}/legal/evidence/${evidenceId}/download`, {
            headers: {
                'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
            }
        });

        if (!response.ok) throw new Error('Download failed');

        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = response.headers.get('content-disposition')?.split('filename=')[1] || 'evidence';
        a.click();

        alert('✅ File downloaded! \n\n🔐 Hash: ' + response.headers.get('x-content-hash'));
    } catch (err) {
        console.error('Error downloading:', err);
        alert('❌ Error downloading evidence');
    }
}

// ─────────────────────────────────────────────────────────────
// SEAL EVIDENCE
// ─────────────────────────────────────────────────────────────

async function sealEvidence(evidenceId) {
    if (!confirm('Are you sure? Sealing will make evidence immutable.')) return;

    try {
        const response = await fetch(`${API_BASE}/legal/evidence/${evidenceId}/seal`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
            }
        });

        const data = await response.json();

        if (data.success) {
            alert(`✅ Evidence sealed! 🔒\n\nHash: ${data.data.contentHash.substring(0, 32)}...`);
            await loadEvidence(selectedCaseId);
        } else {
            alert(`❌ Seal failed: ${data.message}`);
        }
    } catch (err) {
        console.error('Error sealing:', err);
        alert('❌ Error sealing evidence');
    }
}

// ─────────────────────────────────────────────────────────────
// CHAIN OF CUSTODY
// ─────────────────────────────────────────────────────────────

async function viewCustody(evidenceId) {
    try {
        const response = await fetch(`${API_BASE}/legal/evidence/${evidenceId}/custody`);
        const data = await response.json();

        const modal = document.getElementById('evidenceModal');
        const modalBody = document.getElementById('modalBody');

        modalBody.innerHTML = `
            <div>
                <h3 style="margin-bottom: 1rem; color: #1e3a8a;">Chain of Custody</h3>
                <div style="background: #f8fafc; border-radius: 8px; padding: 1rem; margin-bottom: 1.5rem;">
                    <label style="font-weight: 600; display: block; margin-bottom: 0.5rem;">Evidence:</label>
                    <p style="margin-bottom: 0.5rem;">${data.title}</p>
                    <code style="word-break: break-all; font-size: 0.75rem;">${data.contentHash}</code>
                </div>

                <h4 style="margin-bottom: 1rem; font-weight: 600;">Access History:</h4>
                ${data.custody.length === 0 ? 
                    '<p>No custody records</p>' : 
                    `<div style="display: flex; flex-direction: column; gap: 0.75rem;">
                        ${data.custody.map(record => `
                            <div style="background: white; border: 1px solid #e2e8f0; border-radius: 6px; padding: 0.75rem;">
                                <div style="display: flex; justify-content: space-between; margin-bottom: 0.5rem;">
                                    <strong>${record.action.toUpperCase()}</strong>
                                    <span style="color: #64748b; font-size: 0.85rem;">${new Date(record.timestamp).toLocaleString()}</span>
                                </div>
                                ${record.user ? `<div style="color: #64748b; font-size: 0.85rem;">By: ${record.user.name || 'Unknown'}</div>` : ''}
                                ${record.ipAddress ? `<div style="color: #64748b; font-size: 0.75rem;">IP: ${record.ipAddress}</div>` : ''}
                            </div>
                        `).join('')}
                    </div>`
                }
            </div>
        `;

        modal.classList.add('open');
    } catch (err) {
        console.error('Error loading custody:', err);
        alert('❌ Error loading custody records');
    }
}

// ─────────────────────────────────────────────────────────────
// DELETE EVIDENCE
// ─────────────────────────────────────────────────────────────

async function deleteEvidence(evidenceId) {
    if (!confirm('Are you sure? This will soft-delete the evidence.')) return;

    try {
        const response = await fetch(`${API_BASE}/legal/evidence/${evidenceId}`, {
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
            }
        });

        const data = await response.json();

        if (data.success) {
            alert('✅ Evidence deleted');
            await loadEvidence(selectedCaseId);
        } else {
            alert(`❌ Delete failed: ${data.message}`);
        }
    } catch (err) {
        console.error('Error deleting:', err);
        alert('❌ Error deleting evidence');
    }
}

// ─────────────────────────────────────────────────────────────
// FILTERING
// ─────────────────────────────────────────────────────────────

function filterEvidence() {
    const searchTerm = document.getElementById('searchEvidence').value.toLowerCase();
    const statusFilter = document.getElementById('filterStatus').value;

    const filtered = allEvidence.filter(evidence => {
        const matchesSearch = evidence.title.toLowerCase().includes(searchTerm) ||
                             evidence.description?.toLowerCase().includes(searchTerm);
        const matchesStatus = !statusFilter || evidence.status === statusFilter;
        return matchesSearch && matchesStatus;
    });

    displayEvidence(filtered);
}

// ─────────────────────────────────────────────────────────────
// MODAL MANAGEMENT
// ─────────────────────────────────────────────────────────────

function closeModal() {
    document.getElementById('evidenceModal').classList.remove('open');
}

function closeVerificationModal() {
    document.getElementById('verificationModal').classList.remove('open');
}

// Close modal on background click
document.getElementById('evidenceModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'evidenceModal') closeModal();
});

document.getElementById('verificationModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'verificationModal') closeVerificationModal();
});
