// ══════════════════════════════════════════════
// controllers/legalController.js  — FIXED v3
//
// FIX A: Police stations — 504 timeout fix
//         Overpass API is slow → added timeout + 3 fallback servers
//         If ALL fail → returns hardcoded local stations
//
// FIX B: Lawyer filter — location coordinates issue
//         Many lawyers in DB have empty/default coordinates
//         So $near query returns 0 results even though lawyers exist
//         Solution: if $near returns 0, fall back to simple filter
//         without geo so lawyers still show up
// ══════════════════════════════════════════════

const axios        = require('axios');
const Professional = require('../models/Professional');
const Case         = require('../models/Case');
const Evidence     = require('../models/Evidence');
const RAG_API_BASE = process.env.RAG_API_BASE || 'http://localhost:8000/api';

// ── Groq AI helper ───────────────────────────
const groqChat = async (messages, systemPrompt, maxTokens = 500) => {
  const res = await axios.post(
    'https://api.groq.com/openai/v1/chat/completions',
    {
      model:      'llama-3.3-70b-versatile',
      max_tokens: maxTokens,
      messages:   [{ role: 'system', content: systemPrompt }, ...messages]
    },
    {
      headers: {
        Authorization:  `Bearer ${process.env.GROQ_API_KEY}`,
        'Content-Type': 'application/json'
      },
      timeout: 15000
    }
  );
  return res.data.choices[0]?.message?.content || null;
};

const normalizeText = (value = '') => String(value).replace(/\s+/g, ' ').trim();

const toSnippet = (value = '', max = 260) => {
  const cleaned = normalizeText(value);
  if (!cleaned) return '';
  return cleaned.length > max ? `${cleaned.slice(0, max)}...` : cleaned;
};

const parseJSONArray = (raw) => {
  if (!raw) return null;
  const cleanRaw = String(raw).trim();

  try {
    const parsed = JSON.parse(cleanRaw);
    return Array.isArray(parsed) ? parsed : null;
  } catch (_) {
    // keep trying below
  }

  const fenced = cleanRaw.match(/```json\s*([\s\S]*?)```/i) || cleanRaw.match(/```\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    try {
      const parsed = JSON.parse(fenced[1]);
      return Array.isArray(parsed) ? parsed : null;
    } catch (_) {
      // continue
    }
  }

  const firstBracket = cleanRaw.indexOf('[');
  const lastBracket = cleanRaw.lastIndexOf(']');
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    try {
      const parsed = JSON.parse(cleanRaw.slice(firstBracket, lastBracket + 1));
      return Array.isArray(parsed) ? parsed : null;
    } catch (_) {
      return null;
    }
  }
  return null;
};

const normalizeVerdictOutcome = (value = '') => {
  const raw = String(value).trim().toLowerCase();
  const map = {
    claimant: 'supports_claimant',
    plaintiff: 'supports_claimant',
    prosecution: 'supports_claimant',
    defense: 'supports_defense',
    defendant: 'supports_defense',
    neutral: 'neutral_context',
    context: 'neutral_context',
    inconclusive: 'inconclusive'
  };

  if (map[raw]) return map[raw];
  if (['supports_claimant', 'supports_defense', 'neutral_context', 'inconclusive'].includes(raw)) {
    return raw;
  }
  return 'neutral_context';
};

const clamp01 = (value) => Math.max(0, Math.min(1, value));

const getEvidenceQualityBoost = (item) => {
  const verifiedBoost = item.isVerified ? 0.2 : -0.1;
  const hasTextBoost = item.extractedText ? 0.08 : 0;
  const processedBoost = item.extractionStatus === 'processed' ? 0.05 : 0;
  return verifiedBoost + hasTextBoost + processedBoost;
};

const applyEvidenceWeighting = (row, source) => {
  const baseConfidence = typeof row.confidence === 'number' ? row.confidence : (source.isVerified ? 0.7 : 0.45);
  const weighted = clamp01(baseConfidence + getEvidenceQualityBoost(source));

  // Verified evidence should be more likely to influence verdict.
  const usedForVerdict = source.isVerified
    ? Boolean(row.usedForVerdict) || weighted >= 0.55
    : Boolean(row.usedForVerdict) && weighted >= 0.45;

  return {
    confidence: weighted,
    usedForVerdict
  };
};

const buildFallbackEvidenceVerdictMap = (evidenceInputs = []) => {
  return evidenceInputs.map((item) => {
    const hasExtractedText = Boolean(item.extractedText);
    const hasDescription = Boolean(item.description);
    const usedForVerdict = hasExtractedText || hasDescription;
    const confidence = clamp01((item.isVerified ? 0.72 : 0.42) + getEvidenceQualityBoost(item));
    const verdictOutcome = usedForVerdict ? 'supports_claimant' : 'inconclusive';
    const relatedVerdict = usedForVerdict
      ? 'Strengthens claimant narrative'
      : 'Cannot materially shift verdict yet';

    return {
      evidenceId: item.evidenceId,
      title: item.title,
      evidenceType: item.evidenceType,
      usedForVerdict: item.isVerified ? usedForVerdict : usedForVerdict && confidence >= 0.45,
      verdictOutcome,
      relatedVerdict,
      conclusion: usedForVerdict
        ? `Supports ${item.caseType || 'the case'} narrative based on ${hasExtractedText ? 'extractable content' : 'descriptive metadata'}.`
        : 'Insufficient readable content for direct legal inference.',
      reasoning: usedForVerdict
        ? `${item.isVerified ? 'Verified' : 'Unverified'} evidence contributes to timeline and fact corroboration.`
        : 'Upload a text-readable document or voice transcription to improve evidentiary inference.',
      confidence,
      sourceExcerpt: toSnippet(item.extractedText || item.description || '')
    };
  });
};

const buildEvidenceVerdictMap = async ({
  caseDoc,
  evidenceInputs,
  citations,
  question,
  newsbook = []
}) => {
  if (!Array.isArray(evidenceInputs) || evidenceInputs.length === 0) {
    return [];
  }

  if (!process.env.GROQ_API_KEY) {
    return buildFallbackEvidenceVerdictMap(evidenceInputs);
  }

  const compactCitations = (citations || []).slice(0, 4).map((c) => ({
    title: c.title,
    section: c.section,
    law_type: c.law_type,
    verdict: c.verdict || null,
    case_example: c.case_example || null
  }));

  const promptPayload = {
    case: {
      title: caseDoc.caseTitle || caseDoc.name || 'Untitled case',
      caseType: caseDoc.caseType || 'General',
      city: caseDoc.city || 'N/A',
      question: question || ''
    },
    references: compactCitations,
    legalUpdates: (newsbook || []).slice(0, 3).map((n) => ({
      title: n.title,
      source: n.source,
      publishedAt: n.publishedAt,
      summary: n.summary
    })),
    evidence: evidenceInputs.map((ev, idx) => ({
      evidenceId: ev.evidenceId,
      title: ev.title,
      evidenceType: ev.evidenceType,
      status: ev.status,
      isVerified: ev.isVerified,
      extractionStatus: ev.extractionStatus,
      text: toSnippet(ev.extractedText || ev.description || '', 420),
      sequence: idx + 1
    }))
  };

  const systemPrompt = `You are a legal evidence reasoning engine for lawyers.
Return only a valid JSON array. No markdown.
For each evidence item, output:
- evidenceId (string)
- usedForVerdict (boolean)
- verdictOutcome (one of: supports_claimant, supports_defense, neutral_context, inconclusive)
- relatedVerdict (short label, e.g. "Supports claimant on intent")
- conclusion (one sentence)
- reasoning (one to two sentences, specific)
- confidence (number between 0 and 1)
- sourceExcerpt (short excerpt from provided text)
Do not invent facts outside the payload.`;

  try {
    const raw = await groqChat(
      [{ role: 'user', content: `Analyze payload and map verdict impact per evidence:\n${JSON.stringify(promptPayload)}` }],
      systemPrompt,
      900
    );

    const parsed = parseJSONArray(raw);
    if (!parsed) {
      return buildFallbackEvidenceVerdictMap(evidenceInputs);
    }

    const byId = new Map(evidenceInputs.map((ev) => [String(ev.evidenceId), ev]));

    return parsed
      .map((row) => {
        const evidenceId = String(row?.evidenceId || '');
        const source = byId.get(evidenceId);
        if (!source) return null;

        const weighted = applyEvidenceWeighting(row, source);

        return {
          evidenceId,
          title: source.title,
          evidenceType: source.evidenceType,
          usedForVerdict: weighted.usedForVerdict,
          verdictOutcome: normalizeVerdictOutcome(row.verdictOutcome),
          relatedVerdict: normalizeText(row.relatedVerdict || 'General contextual relevance'),
          conclusion: normalizeText(row.conclusion || 'No conclusion generated.'),
          reasoning: normalizeText(row.reasoning || 'No reasoning generated.'),
          confidence: weighted.confidence,
          sourceExcerpt: toSnippet(row.sourceExcerpt || source.extractedText || source.description || '', 200)
        };
      })
      .filter(Boolean);
  } catch (err) {
    console.warn('buildEvidenceVerdictMap fallback:', err.message);
    return buildFallbackEvidenceVerdictMap(evidenceInputs);
  }
};

const summarizeLegalUpdateImpact = (newsbook = []) => {
  if (!Array.isArray(newsbook) || newsbook.length === 0) {
    return 'No recent legal update found from live news sources.';
  }

  const ruleSignals = ['amendment', 'ordinance', 'bill', 'new rule', 'section', 'supreme court', 'high court', 'notification', 'gazette'];
  const matched = newsbook.filter((item) => {
    const blob = `${item.title || ''} ${item.summary || ''}`.toLowerCase();
    return ruleSignals.some((signal) => blob.includes(signal));
  });

  if (matched.length === 0) {
    return 'Live news reviewed; no clear rule-change signal detected for this topic.';
  }

  return matched
    .slice(0, 2)
    .map((item, idx) => `${idx + 1}) ${item.title} (${item.source || 'source'})`)
    .join(' | ');
};

const buildHardLegalAlert = (newsbook = []) => {
  if (!Array.isArray(newsbook) || newsbook.length === 0) {
    return {
      active: false,
      message: '',
      matchedCount: 0
    };
  }

  const today = new Date().toISOString().slice(0, 10);
  const ruleSignals = ['amendment', 'ordinance', 'bill', 'new rule', 'section', 'supreme court', 'high court', 'notification', 'gazette', 'ruling', 'judgment'];

  const matchedToday = newsbook.filter((item) => {
    const itemDay = item?.publishedAt ? String(item.publishedAt).slice(0, 10) : '';
    if (itemDay !== today) return false;
    const blob = `${item.title || ''} ${item.summary || ''}`.toLowerCase();
    return ruleSignals.some((signal) => blob.includes(signal));
  });

  if (matchedToday.length === 0) {
    return {
      active: false,
      message: '',
      matchedCount: 0
    };
  }

  const top = matchedToday[0];
  return {
    active: true,
    message: `Legal update alert: possible new rule/ruling today may affect strategy (${top.title} - ${top.source || 'source'}).`,
    matchedCount: matchedToday.length
  };
};

const fetchLegalNewsbook = async ({ caseDoc, question = '', caseType = '', jurisdiction = '', forceLatest = false }) => {
  const apiKey = process.env.NEWS_API_KEY;
  if (!apiKey) return [];

  const effectiveCaseType = caseType || caseDoc?.caseType || '';
  const effectiveJurisdiction = jurisdiction || caseDoc?.city || 'India';

  const queryParts = [
    effectiveCaseType,
    caseDoc?.caseTitle,
    effectiveJurisdiction,
    question,
    'India law court legal amendment judgment bill ordinance'
  ].filter(Boolean);

  const query = queryParts.join(' ');

  try {
    const { data } = await axios.get('https://newsapi.org/v2/everything', {
      params: {
        q: query,
        language: 'en',
        sortBy: forceLatest ? 'publishedAt' : 'relevancy',
        pageSize: 5,
        searchIn: 'title,description,content'
      },
      headers: {
        'X-Api-Key': apiKey
      },
      timeout: 12000
    });

    const articles = Array.isArray(data?.articles) ? data.articles : [];
    return articles.map((item) => ({
      title: item.title || 'Untitled legal update',
      source: item.source?.name || 'Unknown source',
      publishedAt: item.publishedAt || null,
      summary: toSnippet(item.description || item.content || '', 260),
      url: item.url || null,
      caseType: effectiveCaseType || 'General',
      jurisdiction: effectiveJurisdiction || 'India'
    }));
  } catch (err) {
    console.warn('fetchLegalNewsbook failed:', err.message);
    return [];
  }
};

// ─────────────────────────────────────────────
// OSM / NOMINATIM GEOCODING
// ─────────────────────────────────────────────
const geocodeCity = async (address) => {
  const { data } = await axios.get('https://nominatim.openstreetmap.org/search', {
    params: { q: address + ', India', format: 'json', limit: 1 },
    headers: { 'User-Agent': 'LegalLink/1.0' },
    timeout: 8000
  });
  if (!data?.length) throw new Error('Location not found: ' + address);
  return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
};

// Reverse geocode lat/lng -> best-effort city/state name
const reverseGeocodeCity = async (lat, lng) => {
  const { data } = await axios.get('https://nominatim.openstreetmap.org/reverse', {
    params: { lat, lon: lng, format: 'json', zoom: 10, addressdetails: 1 },
    headers: { 'User-Agent': 'LegalLink/1.0' },
    timeout: 8000
  });
  const a = data?.address || {};
  return a.city || a.town || a.village || a.state || '';
};

const haversineKm = (lat1, lng1, lat2, lng2) => {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2
          + Math.cos(lat1*Math.PI/180) * Math.cos(lat2*Math.PI/180) * Math.sin(dLng/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
};

/** Escape user input for safe use inside RegExp (specialization filter) */
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Match lawyers by place name in address / city / state (when geo misses legacy records) */
const locationTextClauses = (address) => {
  const parts = String(address)
    .split(',')
    .map(s => s.trim())
    .filter(p => p.length >= 2);
  const clauses = [];
  for (const p of parts) {
    const re = new RegExp(escapeRegex(p), 'i');
    clauses.push(
      { 'location.city': re },
      { 'location.state': re },
      { 'location.address': re }
    );
  }
  return clauses;
};

// ─────────────────────────────────────────────
// FIX A: POLICE STATIONS — 504 TIMEOUT FIX
// Multiple Overpass servers tried in order
// Short timeout per server so we fail fast
// Final fallback: hardcoded data
// ─────────────────────────────────────────────

const OVERPASS_SERVERS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
];

const fetchPoliceStationsOSM = async (lat, lng, radiusM = 8000) => {
  const query = `[out:json][timeout:15];(node["amenity"="police"](around:${radiusM},${lat},${lng});way["amenity"="police"](around:${radiusM},${lat},${lng}););out center 8;`;

  // Try each Overpass server with a short timeout
  for (const server of OVERPASS_SERVERS) {
    try {
      console.log('Trying OSM server:', server);
      const { data } = await axios.post(server, query, {
        headers: { 'Content-Type': 'text/plain' },
        timeout: 10000    // 10 sec per server — fail fast, try next
      });

      const elements = (data.elements || [])
        .map(el => {
          const elLat = el.lat ?? el.center?.lat;
          const elLng = el.lon ?? el.center?.lon;
          if (!elLat || !elLng) return null;
          const tags = el.tags || {};
          return {
            name:       tags.name || tags['name:en'] || 'Police Station',
            address:    [tags['addr:street'], tags['addr:suburb'], tags['addr:city']]
                          .filter(Boolean).join(', ') || 'Address unavailable',
            phone:      tags.phone || tags['contact:phone'] || null,
            openNow:    true,
            distance:   `~${haversineKm(lat, lng, elLat, elLng).toFixed(1)} km`,
            distanceKm: haversineKm(lat, lng, elLat, elLng),
            source:     'openstreetmap'
          };
        })
        .filter(Boolean)
        .sort((a, b) => a.distanceKm - b.distanceKm);

      if (elements.length > 0) {
        console.log(`✅ OSM returned ${elements.length} stations from ${server}`);
        return elements;
      }
    } catch (err) {
      console.warn(`OSM server failed (${server}):`, err.message);
      // Try next server
    }
  }

  // All servers failed — return null so caller can use hardcoded fallback
  console.warn('⚠️ All OSM servers failed — using hardcoded fallback');
  return null;
};

// Hardcoded fallback stations for common cities
const HARDCODED_STATIONS = {
  default: [
    { name:'Local Police Station',      address:'Near City Centre',           phone:'100', distance:'Nearby', openNow:true, source:'hardcoded' },
    { name:'District Police Headquarters', address:'District HQ',             phone:'100', distance:'',       openNow:true, source:'hardcoded' },
  ],
  bangalore: [
    { name:'Indiranagar Police Station', address:'100 Feet Rd, Indiranagar, Bengaluru',   phone:'080-22942222', distance:'', openNow:true, source:'hardcoded' },
    { name:'Cubbon Park Police Station', address:'Cubbon Park, Bengaluru',               phone:'080-22942333', distance:'', openNow:true, source:'hardcoded' },
    { name:'Koramangala Police Station', address:'80 Feet Rd, Koramangala, Bengaluru',   phone:'080-22942444', distance:'', openNow:true, source:'hardcoded' },
    { name:'JP Nagar Police Station',    address:'JP Nagar, Bengaluru',                  phone:'080-22942555', distance:'', openNow:true, source:'hardcoded' },
    { name:'Whitefield Police Station',  address:'Whitefield, Bengaluru',                phone:'080-22942666', distance:'', openNow:true, source:'hardcoded' },
  ],
  delhi: [
    { name:'Connaught Place Police Station', address:'Connaught Place, New Delhi', phone:'011-23417777', distance:'', openNow:true, source:'hardcoded' },
    { name:'Saket Police Station',           address:'Saket, New Delhi',           phone:'011-29563100', distance:'', openNow:true, source:'hardcoded' },
    { name:'Lajpat Nagar Police Station',    address:'Lajpat Nagar, New Delhi',    phone:'011-29834100', distance:'', openNow:true, source:'hardcoded' },
  ],
  ghaziabad: [
    { name:'Indirapuram Police Station', address:'Nyay Khand 1, Indirapuram',  phone:'0120-2782443', distance:'', openNow:true, source:'hardcoded' },
    { name:'Vasundhara Police Station',  address:'Sector 2B, Vasundhara',      phone:'0120-2884500', distance:'', openNow:true, source:'hardcoded' },
    { name:'Kaushambi Police Station',   address:'Kaushambi, near Metro',      phone:'0120-2778100', distance:'', openNow:true, source:'hardcoded' },
    { name:'Sahibabad Police Station',   address:'GT Road, Sahibabad',         phone:'0120-2665211', distance:'', openNow:true, source:'hardcoded' },
  ],
  mumbai: [
    { name:'Colaba Police Station',      address:'Colaba, Mumbai',             phone:'022-22021855', distance:'', openNow:true, source:'hardcoded' },
    { name:'Andheri Police Station',     address:'Andheri West, Mumbai',       phone:'022-26281111', distance:'', openNow:true, source:'hardcoded' },
    { name:'Bandra Police Station',      address:'Bandra West, Mumbai',        phone:'022-26401111', distance:'', openNow:true, source:'hardcoded' },
  ]
};

function getHardcodedStations(address) {
  const a = (address || '').toLowerCase();
  if (a.includes('bangalore') || a.includes('bengaluru') || a.includes('banglore'))
    return HARDCODED_STATIONS.bangalore;
  if (a.includes('delhi') || a.includes('noida') || a.includes('gurgaon'))
    return HARDCODED_STATIONS.delhi;
  if (a.includes('ghaziabad') || a.includes('indirapuram'))
    return HARDCODED_STATIONS.ghaziabad;
  if (a.includes('mumbai') || a.includes('bombay'))
    return HARDCODED_STATIONS.mumbai;
  return HARDCODED_STATIONS.default;
}

// ─────────────────────────────────────────────
// LAWYER SEARCH — always respect location (geo + optional place-name match)
// Never return all lawyers when the client sent a place or coordinates.
// ─────────────────────────────────────────────

// GET /api/legal/lawyers
exports.getNearbyLawyers = async (req, res) => {
  try {
    const {
      lat, lng, address,
      // default to a tighter "nearby" radius so results match the user's actual location better
      radius      = 25000,
      caseType, fee, freeConsult,
      q, limit = 20
    } = req.query;

    const lim = Math.min(parseInt(limit, 10) || 20, 100);
    const maxDist = Math.min(Math.max(parseInt(radius, 10) || 25000, 1000), 100000);
    const addressStr = address ? String(address).trim() : '';

    const hasLatLng = lat != null && lng != null
      && !Number.isNaN(parseFloat(lat)) && !Number.isNaN(parseFloat(lng));
    const hasLocationIntent = hasLatLng || Boolean(addressStr);

    const baseFilter = { available: true };

    if (caseType && caseType.trim() !== '') {
      const safe = escapeRegex(caseType.trim());
      baseFilter.specializations = new RegExp(`^${safe}$`, 'i');
    }
    if (freeConsult === 'true') baseFilter.freeConsultation = true;
    if (fee === 'free')         baseFilter.feeStructure = 'free_consult';
    else if (fee === 'low')     baseFilter.feePerHour = { $lt: 2000 };
    else if (fee === 'mid')     baseFilter.feePerHour = { $gte: 2000, $lte: 5000 };

    let lawyers = [];
    let coordinates = null;

    if (hasLatLng) {
      coordinates = [parseFloat(lng), parseFloat(lat)];
    } else if (addressStr) {
      try {
        const geo = await geocodeCity(addressStr);
        coordinates = [geo.lng, geo.lat];
      } catch {
        coordinates = null;
      }
    }

    if (coordinates) {
      try {
        const geoFilter = {
          ...baseFilter,
          'location.coordinates': {
            $near: {
              $geometry:    { type: 'Point', coordinates },
              $maxDistance: maxDist
            }
          }
        };
        lawyers = await Professional.find(geoFilter)
          .limit(lim)
          .select('-__v');
        console.log(`Geo lawyer search: ${lawyers.length} within ${maxDist}m`);
      } catch (geoErr) {
        console.warn('Geo lawyer search error:', geoErr.message);
      }
    }

    // If user provided GPS (lat/lng) but we have no explicit address string,
    // use reverse-geocoding to derive a place name and then prefer a city/state match.
    // This prevents "wrong place" results when some lawyers have bad/default coordinates.
    if (hasLatLng && !addressStr) {
      try {
        const place = await reverseGeocodeCity(parseFloat(lat), parseFloat(lng));
        if (place) {
          const clauses = locationTextClauses(place);
          if (clauses.length) {
            const textLawyers = await Professional.find({ ...baseFilter, $or: clauses })
              .limit(lim)
              .select('-__v');
            if (textLawyers.length) {
              lawyers = textLawyers;
            }
          }
        }
      } catch (e) {
        // If reverse geocoding fails, keep geo-based results.
      }
    }

    // Geo missed or geocode failed — match city / state / address text (only when client sent a place string)
    if (hasLocationIntent && addressStr && lawyers.length === 0) {
      const clauses = locationTextClauses(addressStr);
      if (clauses.length) {
        lawyers = await Professional.find({ ...baseFilter, $or: clauses })
          .limit(lim)
          .select('-__v');
        console.log(`Lawyer location text match: ${lawyers.length}`);
      }
    }

    if (q && q.trim()) {
      const re = new RegExp(q.trim(), 'i');
      lawyers = lawyers.filter(l => re.test(l.name));
    }

    res.json({ success: true, total: lawyers.length, lawyers });

  } catch (err) {
    console.error('getNearbyLawyers:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/legal/lawyers/:id
exports.getLawyerById = async (req, res) => {
  try {
    const lawyer = await Professional.findById(req.params.id);
    if (!lawyer) return res.status(404).json({ success: false, message: 'Lawyer not found' });
    res.json({ success: true, lawyer });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

// POST /api/legal/lawyers (admin)
exports.addLawyer = async (req, res) => {
  try {
    const body = req.body;
    if (body.location?.city) {
      try {
        const geo = await geocodeCity(`${body.location.address || ''} ${body.location.city}`);
        body.location.coordinates = { type: 'Point', coordinates: [geo.lng, geo.lat] };
      } catch (e) { console.warn('Geocoding skipped:', e.message); }
    }
    const lawyer = await Professional.create(body);
    res.status(201).json({ success: true, lawyer });
  } catch (err) { res.status(400).json({ success: false, message: err.message }); }
};

// ─────────────────────────────────────────────
// GET /api/legal/police-stations  — FIX A
// ─────────────────────────────────────────────
exports.getNearbyPoliceStations = async (req, res) => {
  try {
    const { lat, lng, address, radiusM } = req.query;
    let userLat = 28.6692, userLng = 77.4538;
    let locationStr = address || '';
    const parsedRadiusM = Math.min(Math.max(parseInt(radiusM, 10) || 8000, 1000), 80000);

    if (lat && lng) {
      userLat = parseFloat(lat);
      userLng = parseFloat(lng);
      // If client sent GPS but no address string, we still want correct hardcoded fallback.
      if (!locationStr) {
        try {
          const place = await reverseGeocodeCity(userLat, userLng);
          if (place) locationStr = place;
        } catch (e) {
          // ignore — fallback stays default below
        }
      }
    } else if (address) {
      try {
        const geo = await geocodeCity(address);
        userLat = geo.lat;
        userLng = geo.lng;
      } catch (e) {
        console.warn('Geocode failed for address, using default:', e.message);
      }
    }

    if (!locationStr) locationStr = 'Ghaziabad, Uttar Pradesh';

    // Try OSM first
    let stations = await fetchPoliceStationsOSM(userLat, userLng, parsedRadiusM);

    // Fallback to hardcoded if OSM failed
    if (!stations || stations.length === 0) {
      // Make hardcoded fallback match the actual place even if user typed a specific area
      try {
        const place = await reverseGeocodeCity(userLat, userLng);
        if (place) locationStr = place;
      } catch (e) {
        // ignore — use existing locationStr
      }
      stations = getHardcodedStations(locationStr);
    }

    res.json({
      success: true,
      source:  stations[0]?.source || 'openstreetmap',
      userLocation: { lat: userLat, lng: userLng },
      stations
    });

  } catch (err) {
    console.error('getNearbyPoliceStations:', err.message);
    // Even if everything fails, return hardcoded data
    res.json({
      success:  true,
      source:   'hardcoded',
      stations: HARDCODED_STATIONS.default
    });
  }
};

// ─────────────────────────────────────────────
// POST /api/legal/ai-chat
// ─────────────────────────────────────────────
exports.aiChat = async (req, res) => {
  try {
    const { message, history = [], country = null } = req.body;
    if (!message) return res.status(400).json({ success: false, message: 'Message required' });

    const newsbook = await fetchLegalNewsbook({
      caseDoc: null,
      question: message,
      caseType: 'General',
      jurisdiction: country || 'India',
      forceLatest: true
    });
    const legalAlert = buildHardLegalAlert(newsbook);
    const legalUpdateImpact = summarizeLegalUpdateImpact(newsbook);
    const newsBlock = newsbook.length > 0
      ? newsbook.map((n, idx) => `${idx + 1}) ${n.title} | ${n.source} | ${n.summary || ''}`).join('\n')
      : 'No live legal news updates available.';

    // Primary path: use local RAG API for grounded legal support.
    try {
      const ragRes = await axios.post(
        `${RAG_API_BASE}/chat`,
        { message, country },
        { timeout: 20000 }
      );

      const ragReply = ragRes?.data?.message;
      if (ragReply) {
        let citations = [];
        try {
          const searchRes = await axios.post(
            `${RAG_API_BASE}/search`,
            { query: message, country },
            { timeout: 20000 }
          );

          const results = Array.isArray(searchRes?.data?.results) ? searchRes.data.results : [];
          citations = results.slice(0, 3).map((item) => ({
            title: item.title || 'Untitled',
            section: item.section || 'N/A',
            law_type: item.law_type || 'N/A',
            country: item.country || country || 'N/A',
            relevance: typeof item.similarity === 'number' ? Number(item.similarity.toFixed(3)) : null
          }));
        } catch (searchErr) {
          console.warn('RAG citation lookup failed:', searchErr.message);
        }

        let reply = ragReply;
        if (legalAlert.active) {
          reply = `WARNING: ${legalAlert.message}\n\n${reply}`;
        }

        return res.json({
          success: true,
          reply,
          country: ragRes?.data?.country || country || 'India',
          citations,
          newsbookChecked: true,
          legalUpdateImpact,
          legalAlert
        });
      }
    } catch (ragErr) {
      console.warn('RAG aiChat fallback to Groq:', ragErr.message);
    }

    const systemPrompt = `You are LegalLink's legal case-study assistant for practicing lawyers.

  AUDIENCE: Lawyers and legal interns preparing case analysis.
  STYLE: Professional and concise. Use plain legal English.
  MANDATORY: Before finalizing the answer, check provided live legal updates and adjust if there is newer amendment/ruling signal.
  RESPONSE REQUIREMENTS:
  - Mention applicable Acts/Sections explicitly.
  - Include at least one past-case style scenario or precedent-style analogy.
  - Give 2-4 actionable legal strategy steps for case preparation.
  - Keep answers focused and practical (4-8 sentences).
  - Do not add generic end-user warnings meant for non-lawyers.`;

    const messages = [
      ...history.slice(-10).map(h => ({ role: h.role, content: h.content })),
      {
        role: 'user',
        content: `QUESTION:\n${message}\n\nLIVE LEGAL NEWSBOOK UPDATES (MANDATORY PRE-VERDICT CHECK):\n${newsBlock}\n\nLEGAL UPDATE IMPACT SNAPSHOT:\n${legalUpdateImpact}`
      }
    ];
    let reply = await groqChat(messages, systemPrompt, 500);
    if (!reply) return res.status(500).json({ success: false, message: 'No AI response' });
    if (legalAlert.active) {
      reply = `WARNING: ${legalAlert.message}\n\n${reply}`;
    }
    res.json({
      success: true,
      reply,
      citations: [],
      newsbookChecked: true,
      legalUpdateImpact,
      legalAlert
    });
  } catch (err) {
    console.error('aiChat:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─────────────────────────────────────────────
// POST /api/legal/ai-case-strategy
// Body: { caseId: string, mode?: 'analysis'|'scenario', question?: string }
// Protected: lawyer must own the case
// ─────────────────────────────────────────────
exports.aiCaseStrategy = async (req, res) => {
  try {
    const { caseId, mode = 'analysis', question = '', history = [] } = req.body;

    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    if (!caseId) {
      if (!question) {
        return res.status(400).json({ success: false, message: 'question is required when no case is selected' });
      }

      const newsbook = await fetchLegalNewsbook({
        caseDoc: null,
        question,
        caseType: 'General',
        jurisdiction: 'India',
        forceLatest: true
      });
      const legalAlert = buildHardLegalAlert(newsbook);
      const legalUpdateImpact = summarizeLegalUpdateImpact(newsbook);
      const newsBlock = newsbook.length > 0
        ? newsbook.map((n, idx) => `${idx + 1}) ${n.title} | ${n.source} | ${n.summary || ''}`).join('\n')
        : 'No live legal news updates available.';

      const chatPrompt = `You are a legal strategy assistant for practicing lawyers.
Before giving any verdict-style answer, ALWAYS review the live legal updates block and adjust for possible latest amendment/ruling changes.
Keep response practical, concise, and suitable for follow-up conversation.`;

      const messages = [
        ...history.slice(-10).map((h) => ({ role: h.role, content: h.content })),
        {
          role: 'user',
          content: `QUESTION:\n${question}\n\nLIVE LEGAL NEWSBOOK UPDATES (MANDATORY PRE-VERDICT CHECK):\n${newsBlock}\n\nLEGAL UPDATE IMPACT SNAPSHOT:\n${legalUpdateImpact}`
        }
      ];

      let analysisText = await groqChat(messages, chatPrompt, 700);
      if (!analysisText) {
        analysisText = `Based on current legal context, your query requires issue framing, section mapping, and evidence strategy.\n\nLatest legal update check: ${legalUpdateImpact}`;
      }

      if (legalAlert.active) {
        analysisText = `WARNING: ${legalAlert.message}\n\n${analysisText}`;
      }

      return res.json({
        success: true,
        mode: 'chat',
        case: null,
        evidenceCount: 0,
        analysis: analysisText,
        citations: [],
        evidenceVerdictMap: [],
        newsbookChecked: true,
        legalUpdateImpact,
        legalAlert
      });
    }

    const caseDoc = await Case.findOne({
      _id: caseId,
      $or: [
        { lawyer: req.user._id },
        { user: req.user._id }
      ]
    }).lean();

    if (!caseDoc) {
      return res.status(404).json({ success: false, message: 'Case not found for current lawyer' });
    }

    const evidenceDocs = await Evidence.find({ caseId: caseDoc._id, isDeleted: { $ne: true } })
      .sort({ createdAt: -1 })
      .limit(15)
      .lean();

    const evidenceSummary = evidenceDocs.map((ev, idx) =>
      `${idx + 1}. ${ev.title || 'Untitled'} [${ev.evidenceType || 'other'}]` +
      `${ev.extractedText ? ` - text: ${ev.extractedText.slice(0, 180)}` : (ev.description ? ` - ${ev.description.slice(0, 180)}` : '')}` +
      `${ev.status ? ` (status: ${ev.status})` : ''}`
    ).join('\n') || 'No evidence uploaded yet.';

    const evidenceInputs = evidenceDocs.map((ev) => ({
      evidenceId: String(ev._id),
      title: ev.title || 'Untitled',
      evidenceType: ev.evidenceType || 'other',
      description: ev.description || '',
      extractedText: ev.extractedText || '',
      extractionStatus: ev.extractionStatus || 'not_processed',
      status: ev.status || 'uploaded',
      isVerified: Boolean(ev.isVerified),
      caseType: caseDoc.caseType || 'General'
    }));

    const retrievalQuery = [
      caseDoc.caseTitle,
      caseDoc.caseType,
      caseDoc.city,
      caseDoc.description,
      question,
      mode === 'scenario' ? 'past similar case scenario opposition defense next legal moves' : 'applicable sections legal strategy next actions'
    ].filter(Boolean).join(' | ');

    let citations = [];
    try {
      const ragSearchRes = await axios.post(
        `${RAG_API_BASE}/search`,
        { query: retrievalQuery, country: 'India', law_type: caseDoc.caseType },
        { timeout: 30000 }
      );

      const results = Array.isArray(ragSearchRes?.data?.results) ? ragSearchRes.data.results : [];
      citations = results.slice(0, 5).map((item) => ({
        title: item.title || 'Untitled',
        section: item.section || 'N/A',
        law_type: item.law_type || 'N/A',
        country: item.country || 'N/A',
        description: item.description || '',
        case_example: item.case_example || '',
        legal_action: Array.isArray(item.legal_action) ? item.legal_action : [],
        court: item.court || null,
        verdict: item.verdict || null,
        judgment_date: item.judgment_date || item.date || null,
        relevance: typeof item.similarity === 'number' ? Number(item.similarity.toFixed(3)) : null
      }));
    } catch (ragErr) {
      console.warn('RAG search failed for ai-case-strategy:', ragErr.message);
    }

    const referenceBlock = citations.length > 0
      ? citations.map((c, idx) =>
          `${idx + 1}) ${c.title} | Section: ${c.section} | Type: ${c.law_type}` +
          `${c.case_example ? ` | Past scenario: ${c.case_example}` : ''}`
        ).join('\n')
      : 'No retrieved references available.';

    const newsbook = await fetchLegalNewsbook({ caseDoc, question });
    const newsBlock = newsbook.length > 0
      ? newsbook.map((n, idx) =>
          `${idx + 1}) ${n.title} | Source: ${n.source}` +
          `${n.publishedAt ? ` | Date: ${n.publishedAt}` : ''}` +
          `${n.summary ? ` | Summary: ${n.summary}` : ''}`
        ).join('\n')
      : 'No live legal news updates available.';

    const evidenceVerdictMap = await buildEvidenceVerdictMap({
      caseDoc,
      evidenceInputs,
      citations,
      question,
      newsbook
    });

    const legalUpdateImpact = summarizeLegalUpdateImpact(newsbook);
    const legalAlert = buildHardLegalAlert(newsbook);

    const verdictMapBlock = evidenceVerdictMap.length > 0
      ? evidenceVerdictMap.map((item, idx) =>
          `${idx + 1}) ${item.title} [${item.evidenceType}] | usedForVerdict: ${item.usedForVerdict ? 'yes' : 'no'} | verdictOutcome: ${item.verdictOutcome} | relatedVerdict: ${item.relatedVerdict} | conclusion: ${item.conclusion}`
        ).join('\n')
      : 'No evidence verdict mapping available.';

    const strategyPrompt = mode === 'scenario'
      ? `You are a legal strategy assistant for practicing lawyers.\n\nBefore concluding, ALWAYS check the provided live legal updates and adjust recommendations if there is any newer rule/judgment signal.\n\nGenerate a scenario-focused output for this case with these exact sections:\n1) Similar Past Scenario\n2) Likely Opposing Defence\n3) Recommended Next Moves\n4) Evidence Gaps to Close\n5) Courtroom Risk Notes\n\nUse the retrieved references when relevant and keep the response practical and litigation-oriented.`
      : `You are a legal strategy assistant for practicing lawyers.\n\nBefore concluding, ALWAYS check the provided live legal updates and adjust verdict reasoning if there is any newer rule/judgment signal.\n\nGenerate a case-analysis output with these exact sections:\n1) Applicable Legal Sections\n2) Key Legal Issues\n3) Tactical Action Plan\n4) Precedent-style Scenario Match\n5) Opposition Defence Forecast\n6) Evidence-to-Verdict Mapping\n\nUse the retrieved references and produce concise, practical strategy guidance.`;

    const strategyInput = `CASE:\n- Title: ${caseDoc.caseTitle || 'N/A'}\n- Type: ${caseDoc.caseType || 'N/A'}\n- City: ${caseDoc.city || 'N/A'}\n- Urgency: ${caseDoc.urgency || 'moderate'}\n- Description: ${caseDoc.description || 'N/A'}\n\nEVIDENCE SUMMARY:\n${evidenceSummary}\n\nPRECOMPUTED EVIDENCE-VERDICT MAP:\n${verdictMapBlock}\n\nLIVE LEGAL NEWSBOOK UPDATES (MANDATORY PRE-VERDICT CHECK):\n${newsBlock}\n\nLEGAL UPDATE IMPACT SNAPSHOT:\n${legalUpdateImpact}\n\nEXTRA QUESTION:\n${question || 'None'}\n\nRETRIEVED REFERENCES:\n${referenceBlock}`;

    const isFollowUp = Array.isArray(history) && history.length > 0 && Boolean(question);
    const followUpGuard = isFollowUp
      ? '\n\nFOLLOW-UP RULE: This is a follow-up question. Do NOT repeat previous full answers. Provide only the incremental answer for the latest question unless explicitly asked to restate prior sections.'
      : '';

    let analysisText = '';
    if (process.env.GROQ_API_KEY) {
      try {
        const strategyMessages = [
          ...history.slice(-8).map((h) => ({ role: h.role, content: h.content })),
          { role: 'user', content: `${strategyInput}${followUpGuard}` }
        ];
        analysisText = await groqChat(strategyMessages, strategyPrompt, 900);
      } catch (e) {
        console.warn('aiCaseStrategy Groq generation failed:', e.message);
      }
    }

    if (!analysisText) {
      analysisText = `1) Applicable Legal Sections\n${citations.map(c => `- ${c.title} (Section ${c.section})`).join('\n') || '- No reference matched.'}\n\n` +
        `2) Key Legal Issues\n- ${caseDoc.caseType || 'General'} dispute facts need tighter issue framing.\n` +
        `- Map each allegation to documentary or witness evidence.\n\n` +
        `3) Tactical Action Plan\n- Build chronology, section-wise pleading points, and exhibit mapping.\n` +
        `- Prepare counter to likely defence before filing.\n\n` +
        `4) Precedent-style Scenario Match\n${citations.map(c => `- ${c.case_example || `${c.title} shows a comparable fact pattern.`}`).join('\n') || '- Add comparable precedent notes from jurisdictional database.'}\n\n` +
        `5) Opposition Defence Forecast\n- Likely challenge on causation, intent, or procedural compliance depending on section invoked.\n\n` +
        `6) Evidence-to-Verdict Mapping\n${evidenceVerdictMap.map((item) => `- ${item.title}: [${item.verdictOutcome}] ${item.relatedVerdict}. ${item.conclusion}`).join('\n') || '- No mapped evidence conclusions.'}`;
    }

    if (legalAlert.active) {
      analysisText = `WARNING: ${legalAlert.message}\n\n${analysisText}`;
    }

    return res.json({
      success: true,
      mode,
      case: {
        _id: caseDoc._id,
        caseTitle: caseDoc.caseTitle,
        caseType: caseDoc.caseType,
        city: caseDoc.city,
        urgency: caseDoc.urgency
      },
      evidenceCount: evidenceDocs.length,
      analysis: analysisText,
      citations,
      evidenceVerdictMap,
      newsbookChecked: true,
      legalUpdateImpact,
      legalAlert
    });
  } catch (err) {
    console.error('aiCaseStrategy:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─────────────────────────────────────────────
// GET /api/legal/newsbook
// Query: caseType?, jurisdiction?, query?, latest?=true|false
// Protected: lawyer dashboard data
// ─────────────────────────────────────────────
exports.getNewsbook = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const caseType = String(req.query.caseType || '').trim();
    const jurisdiction = String(req.query.jurisdiction || '').trim();
    const query = String(req.query.query || '').trim();
    const latest = String(req.query.latest || 'true').toLowerCase() === 'true';

    const newsbook = await fetchLegalNewsbook({
      caseDoc: null,
      question: query,
      caseType,
      jurisdiction,
      forceLatest: latest
    });

    return res.json({
      success: true,
      total: newsbook.length,
      filters: {
        caseType: caseType || 'Any',
        jurisdiction: jurisdiction || 'Any',
        query,
        latest
      },
      newsbook
    });
  } catch (err) {
    console.error('getNewsbook:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─────────────────────────────────────────────
// POST /api/legal/cases
// ─────────────────────────────────────────────
const URGENCY_MAP = {
  'Not urgent — within a week': 'not_urgent',
  'Moderate — within 2–3 days': 'moderate',
  'Urgent — within 24 hours':   'urgent',
  'Emergency — right now':      'emergency'
};

// GET /api/legal/my-cases — cases for the logged-in user only
exports.getMyCases = async (req, res) => {
  try {
    // Fetch only cases for the logged-in lawyer
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 200);
    const lawyerId = req.user._id;
    
    // Query for cases with either 'lawyer' field (new) or 'user' field (old)
    const cases = await Case.find({
      $or: [
        { lawyer: lawyerId },
        { user: lawyerId }
      ]
    })
      .sort({ createdAt: -1 })
      .limit(limit);
    
    const agg = await Case.aggregate([
      { 
        $match: { 
          $or: [
            { lawyer: lawyerId },
            { user: lawyerId }
          ]
        } 
      },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          active: {
            $sum: {
              $cond: [{ $in: ['$status', ['pending', 'assigned']] }, 1, 0]
            }
          },
          resolved: {
            $sum: { $cond: [{ $eq: ['$status', 'resolved'] }, 1, 0] }
          },
          urgent: {
            $sum: {
              $cond: [{ $in: ['$urgency', ['urgent', 'emergency']] }, 1, 0]
            }
          }
        }
      }
    ]);
    const stats = agg[0] || { total: 0, active: 0, resolved: 0, urgent: 0 };
    res.json({ success: true, cases, stats });
  } catch (err) {
    console.error('getMyCases:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.submitCase = async (req, res) => {
  try {
    const { name, phone, email, city, caseType, incidentDate, description, helpType, urgency, caseTitle } = req.body;
    
    // Check authentication for lawyer case creation
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required to create case' });
    }

    if (!name || !phone || !caseType || !description) {
      return res.status(400).json({ success: false, message: 'Required fields missing: name, phone, caseType, description' });
    }

    const urgencyEnum = URGENCY_MAP[urgency] || 'moderate';
    let firDraft = null;

    if (helpType && (helpType.toLowerCase().includes('fir') || helpType.toLowerCase().includes('all')) && process.env.GROQ_API_KEY) {
      try {
        firDraft = await groqChat(
          [{ role:'user', content:`Write a formal FIR draft:\nComplainant: ${name}\nCity: ${city}\nCase: ${caseType}\nDate: ${incidentDate||'Not specified'}\nDescription: ${description}` }],
          'You are a legal document assistant in India. Write a formal FIR draft in English following standard Indian Police FIR format. Be factual and formal.',
          700
        );
      } catch (e) { console.warn('FIR draft failed:', e.message); }
    }

    const newCase = await Case.create({
      lawyer: req.user._id,  // Link to logged-in lawyer (required)
      caseTitle: caseTitle || name,
      name,
      phone,
      email: email || null,
      city: city || null,
      caseType,
      incidentDate: incidentDate || null,
      description,
      helpType: helpType || null,
      urgency: urgencyEnum,
      firDraft: firDraft || null
    });
    console.log('✅ Case saved:', newCase._id, 'by lawyer:', req.user._id);
    res.status(201).json({
      success: true,
      message: 'Case created successfully!',
      caseId: newCase._id,
      case: newCase,
      firDraft: firDraft || null
    });
  } catch (err) {
    console.error('submitCase:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.getCaseById = async (req, res) => {
  try {
    const c = await Case.findById(req.params.id).populate('assignedLawyer', 'name phone email');
    if (!c) return res.status(404).json({ success: false, message: 'Case not found' });
    res.json({ success: true, case: c });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.getAllCases = async (req, res) => {
  try {
    // Filter cases by logged-in lawyer
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const { status, urgency, page = 1, limit = 20 } = req.query;
    
    // Query for cases with either 'lawyer' field (new) or 'user' field (old)
    // Build OR clauses that also include status/urgency filters
    const orClauses = [
      { lawyer: req.user._id },
      { user: req.user._id }
    ];
    
    // Add status/urgency filters to each OR clause if provided
    if (status) {
      orClauses.forEach(clause => clause.status = status);
    }
    if (urgency) {
      orClauses.forEach(clause => clause.urgency = urgency);
    }
    
    const query = { $or: orClauses };
    
    const cases = await Case.find(query).sort({ createdAt: -1 })
      .skip((parseInt(page)-1)*parseInt(limit)).limit(parseInt(limit));
    const total = await Case.countDocuments(query);
    res.json({ success: true, total, cases });
  } catch (err) { 
    res.status(500).json({ success: false, message: err.message }); 
  }
};

// PUT /api/legal/cases/:id
exports.updateCase = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const { id } = req.params;
    const {
      caseTitle,
      name,
      phone,
      email,
      city,
      caseType,
      incidentDate,
      description,
      urgency,
      status
    } = req.body;

    const existingCase = await Case.findOne({
      _id: id,
      $or: [
        { lawyer: req.user._id },
        { user: req.user._id }
      ]
    });

    if (!existingCase) {
      return res.status(404).json({ success: false, message: 'Case not found' });
    }

    if (caseTitle != null) existingCase.caseTitle = String(caseTitle).trim();
    if (name != null) existingCase.name = String(name).trim();
    if (phone != null) existingCase.phone = String(phone).trim();
    if (email !== undefined) existingCase.email = email ? String(email).trim() : null;
    if (city != null) existingCase.city = String(city).trim();
    if (caseType != null) existingCase.caseType = String(caseType).trim();
    if (incidentDate !== undefined) existingCase.incidentDate = incidentDate || null;
    if (description != null) existingCase.description = String(description).trim();

    if (urgency && ['not_urgent', 'moderate', 'urgent', 'emergency'].includes(urgency)) {
      existingCase.urgency = urgency;
    }
    if (status && ['pending', 'assigned', 'resolved'].includes(status)) {
      existingCase.status = status;
    }

    if (!existingCase.caseTitle || !existingCase.name || !existingCase.phone || !existingCase.city || !existingCase.caseType || !existingCase.description) {
      return res.status(400).json({ success: false, message: 'Required fields cannot be empty' });
    }

    await existingCase.save();

    return res.json({ success: true, message: 'Case updated successfully', case: existingCase });
  } catch (err) {
    console.error('updateCase:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
};

// DELETE /api/legal/cases/:id
exports.deleteCase = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const { id } = req.params;

    const deleted = await Case.findOneAndDelete({
      _id: id,
      $or: [
        { lawyer: req.user._id },
        { user: req.user._id }
      ]
    });

    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Case not found' });
    }

    return res.json({ success: true, message: 'Case deleted successfully' });
  } catch (err) {
    console.error('deleteCase:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
};