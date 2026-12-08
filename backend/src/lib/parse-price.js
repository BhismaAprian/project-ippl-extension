/**
 * Parses numeric or Rupiah-formatted price strings into integer IDR (>= 100),
 * or returns null when parsing fails (without discarding the candidate).
 * @param {number|string|null|undefined} priceInput
 * @returns {number|null}
 */
function parsePrice(priceInput) {
    if (priceInput === null || priceInput === undefined || priceInput === '') {
        return null;
    }
    if (typeof priceInput === 'number') {
        if (isNaN(priceInput) || priceInput <= 0) return null;
        const normalized = priceInput > 100000000 ? Math.round(priceInput / 100000) : Math.round(priceInput);
        return normalized >= 100 ? normalized : null;
    }
    if (typeof priceInput !== 'string') return null;

    const clean = priceInput
        .trim()
        .toLowerCase()
        .replace(/\u00a0/g, ' ');

    if (!clean) return null;

    const jtMatch = clean.match(/(?:rp|idr)?\s*(\d+(?:[.,]\d+)?)\s*(?:jt|juta)\b/i);
    if (jtMatch && jtMatch[1]) {
        const floatVal = parseFloat(jtMatch[1].replace(',', '.'));
        if (!isNaN(floatVal) && floatVal > 0) {
            return Math.round(floatVal * 1000000);
        }
    }

    const firstPart = clean
        .split(/[-–]/)[0]
        .replace(/^(?:rp|idr)\s*/i, '')
        .replace(/([.,]00|,-)\s*$/i, '')
        .trim();

    const digitsOnly = firstPart.replace(/[^\d]/g, '');
    if (!digitsOnly) return null;

    let num = parseInt(digitsOnly, 10);
    if (isNaN(num) || num <= 0) return null;
    if (num > 100000000) num = Math.round(num / 100000);
    return num >= 100 ? num : null;
}

module.exports = { parsePrice };
