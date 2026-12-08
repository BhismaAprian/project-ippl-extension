'use strict';

const axios = require('axios');
const { sanitizeQuery, buildNormalizedCandidate, parsePrice } = require('./base-client.js');

const EXA_SEARCH_URL = 'https://api.exa.ai/search';

function parseExaResponse(responseData, fallbackMarketplace = 'unknown') {
    const results = Array.isArray(responseData?.results) ? responseData.results : [];
    const candidates = [];

    for (const item of results) {
        if (!item || typeof item !== 'object') continue;
        let marketplace = fallbackMarketplace;
        try {
            const hostname = new URL(item.url).hostname.toLowerCase();
            if (hostname.includes('shopee.')) marketplace = 'shopee';
            else if (hostname.includes('tokopedia.')) marketplace = 'tokopedia';
            else if (hostname.includes('lazada.')) marketplace = 'lazada';
            else if (hostname.includes('blibli.')) marketplace = 'blibli';
        } catch (_) { }

        const text = [item.text, item.highlight, ...(Array.isArray(item.highlights) ? item.highlights : [])]
            .filter(value => typeof value === 'string')
            .join(' ');
        const priceMatch = text.match(/(?:Rp\.?\s*)[\d.,]+/i);
        const imageUrl = item.image || item.imageUrl || item.thumbnail || item.extras?.imageLinks?.[0] || null;
        const candidate = buildNormalizedCandidate({
            source: marketplace,
            url: item.url,
            title: item.title,
            price: item.price ?? (priceMatch ? parsePrice(priceMatch[0]) : null),
            imageUrl,
            raw: { ...item, text }
        });
        if (!candidate) continue;
        candidate.provenance = 'exa-cloud-api';
        candidate.snippet = text;
        candidates.push(candidate);
    }
    return candidates;
}

async function searchWithExa(marketplace, query, options = {}) {
    const apiKey = String(options.apiKey ?? process.env.EXA_API_KEY ?? '').trim();
    const cleanQuery = sanitizeQuery(query, 12);
    if (!apiKey || !cleanQuery) return [];

    try {
        const response = await (options.httpPost || axios.post)(options.apiUrl || EXA_SEARCH_URL, {
            query: cleanQuery,
            type: 'neural',
            numResults: options.limit || 20,
            contents: { text: { maxCharacters: 1000 }, highlights: { numSentences: 2 } }
        }, {
            headers: {
                'x-api-key': apiKey,
                'Content-Type': 'application/json'
            },
            timeout: options.timeoutMs || 15000
        });
        return parseExaResponse(response?.data, marketplace);
    } catch (err) {
        console.warn(`[ExaProvider] Request gagal (${err.message}); tidak ada provider cloud berikutnya.`);
        return [];
    }
}

module.exports = { EXA_SEARCH_URL, parseExaResponse, searchWithExa };
