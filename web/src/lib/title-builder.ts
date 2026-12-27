export type KeywordKind = 'phrase' | 'spec' | 'keyword';

export interface TitleBuilderKeywordRow {
  keyword: string;
  freq: number;
  selected: boolean;
  isPrimary: boolean;
  kind?: KeywordKind;
  firstPos?: number;
}

export interface TitleBuilderPricingBand {
  p25: number;
  median: number;
  min: number;
  max: number;
  sampleCount: number;
  recommendationText: string;
}

export interface ComposedSeoTitleResult {
  title: string;
  charCount: number;
  minChars: number;
  maxChars: number;
  status: 'short' | 'ideal' | 'over';
  statusLabel: string;
  usedKeywordsCount: number;
}

export interface TitleAffixPresets {
  prefix: string[];
  infix: string[];
  suffix: string[];
}

export interface SeoTitleVariant {
  label: string;
  title: string;
  focus: string;
}

const STOPWORDS_ID = new Set([
  'dan', 'yang', 'untuk', 'dengan', 'di', 'ke', 'dari', 'ini', 'itu', 'atau',
  'pada', 'adalah', 'sebagai', 'oleh', 'agar', 'bisa', 'akan', 'the', 'for',
  'with', 'and', 'in', 'to', 'of', 'by', 'free', 'gratis', 'promo', 'diskon',
  'sale', 'flash', 'best', 'seller', 'bestseller', 'produk', 'barang', 'toko',
  'official', 'store', 'shop', 'mall', 'star', 'super', 'terbaru', '2023',
  '2024', '2025', '2026', '2027', 'isi', 'pcs', 'pack', 'set', 'buah', 'rp',
  'rb', 'jt', 'yg', 'utk', 'dgn', 'cod', 'murah', 'termurah', 'terlaris',
  'ori', 'original', 'ready', 'stock', 'stok', 'realpict', 'bayar', 'ditempat',
  'ongkir', 'grosir', 'ecer', 'kekinian', 'viral', 'terbaik', 'kualitas',
  'harga', 'import', 'impor', 'berkualitas', 'new', 'hot', 'top', 'asli'
]);

const ORPHAN_MODIFIERS = new Set([
  'anti', 'tidak', 'tanpa', 'tahan', 'bahan', 'kemasan', 'garansi', 'segi',
  'laser', 'jahit', 'food', 'stainless', 'queen', 'king', 'single', 'double',
  'size', 'cut', 'tepi', 'empat', 'grade', 'finish', 'series', 'print',
  'per', 'tahun', 'thn', 'jam', 'kecepatan', 'speed', 'mode', 'tingkat',
  'warna', 'motif', 'model', 'tipe', 'type', 'varian', 'ukuran'
]);

const UNIT_WORDS = new Set([
  'tahun', 'thn', 'jam', 'kecepatan', 'speed', 'tingkat', 'warna', 'mode',
  'lapis', 'layer', 'liter', 'ml', 'cm', 'mm', 'kg', 'gram', 'gr', 'watt',
  'mah', 'inch', 'inci', 'gb', 'tb', 'lubang', 'roda', 'susun', 'tingkat',
  'bantal', 'guling', 'sisi', 'arah', 'hari', 'bulan', 'bln'
]);

const PREFIX_BINDERS = new Set([
  'anti', 'tidak', 'tanpa', 'tahan', 'bahan', 'kemasan', 'garansi', 'motif', 'warna'
]);

const KNOWN_COMPOUND_PHRASES = new Set([
  'hijab voal', 'kerudung voal', 'jilbab voal', 'segi empat', 'laser cut',
  'jahit tepi', 'syari jumbo', 'kemasan box', 'exclusive hardbox', 'katun ringan',
  'tumbler vacuum', 'tumbler kopi', 'tumbler handle', 'botol minum', 'stainless steel',
  'sedotan lipat', 'matte finish', 'food grade', 'kipas angin', 'angin kencang',
  'kasur springbed', 'spring bed', 'kasur busa', 'queen size', 'king size',
  'single size', 'sepatu lari', 'sepatu olahraga', 'tas selempang', 'tas ransel',
  'lampu tidur', 'power bank', 'rice cooker', 'air fryer', 'earphone bluetooth',
  'headset gaming', 'kemeja flanel', 'kaos polos', 'gamis syari', 'celana cargo',
  'jaket parasut', 'baju koko', 'sarung bantal', 'meja belajar', 'kursi kantor',
  'rak sepatu', 'lemari pakaian', 'hair dryer', 'catokan rambut', 'serum wajah',
  'sunscreen wajah', 'sabun cuci', 'pelembab wajah', 'baterai awet', 'fast charging'
]);

const UPPERCASE_ACRONYMS = new Set([
  'usb', 'usb-c', 'led', 'hd', 'fhd', 'uhd', '4k', '5g', '4g', 'wifi', 'cod',
  'sni', 'bpom', 'spf', 'rgb', 'tws', 'ram', 'ssd', 'hdd', 'ddr4', 'ddr5',
  'hdmi', 'uv', 'ipx7', 'ip67', 'ip68', 'ac', 'dc', 'tv', 'pc', 'lcd', 'amoled',
  'oled', 'cnc', 'abs', 'pvc', 'tpu', 'pu', 'xl', 'xxl', 'xxxl', 'xs'
]);

const SPEC_TOKEN_REGEX = /^(?:\d+(?:[.,]\d+)?(?:x\d+(?:[.,]\d+)?)?(?:cm|mm|m|ml|l|kg|gr|g|w|watt|mah|v|a|gb|tb|mb|hz|khz|inch|in|oz|nm|fps|mp|mm)|(?:usb|ddr|pcie|sata|bt|ipx?|spf|pa)\-?[a-z0-9+]+|\d+in\d+|\d+x\d+|\d+k)$/i;

function cleanRawToken(raw: string): string {
  return String(raw || '')
    .replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '')
    .replace(/[^a-zA-Z0-9\-/+]/g, '')
    .trim();
}

function formatSmartWord(raw: string): string {
  const cleaned = cleanRawToken(raw);
  if (!cleaned) return '';
  const low = cleaned.toLowerCase();
  if (UPPERCASE_ACRONYMS.has(low)) return low.toUpperCase();
  if (/^\d+x\d+$/i.test(low)) return low;
  if (/^\d+(?:[.,]\d+)?(?:ml|cm|mm|kg|gr|g|w|gb|tb|mah)$/i.test(low)) {
    return low.replace(/mah$/i, 'mAh').replace(/gb$/i, 'GB').replace(/tb$/i, 'TB').replace(/w$/i, 'W');
  }
  return low.charAt(0).toUpperCase() + low.slice(1);
}

function formatSmartPhrase(phrase: string): string {
  return String(phrase || '')
    .replace(/—/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map(formatSmartWord)
    .filter(Boolean)
    .join(' ');
}

function tokenizeTitle(rawTitle: string): string[] {
  const cleaned = String(rawTitle || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[()|/,!?.•·—*_~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned
    .split(' ')
    .map(cleanRawToken)
    .filter((w) => w.length >= 1);
}

function isPureNumber(token: string): boolean {
  return /^\d+(?:[.,]\d+)?$/.test(token);
}

function isSpecToken(token: string): boolean {
  return SPEC_TOKEN_REGEX.test(token);
}

function isValidStandaloneWord(low: string): boolean {
  if (!low || low.length < 2) return false;
  if (STOPWORDS_ID.has(low)) return false;
  if (isPureNumber(low)) return false;
  if (ORPHAN_MODIFIERS.has(low)) return false;
  return true;
}

/**
 * Memecah satu judul produk menjadi unit semantik (frasa terikat, spesifikasi berunit, dan kata inti)
 * sambil menjaga urutan kemunculan alami dari kiri ke kanan.
 */
function extractTitleUnits(rawTitle: string): Array<{
  key: string;
  display: string;
  kind: KeywordKind;
  pos: number;
  isLeadingCore: boolean;
}> {
  const tokens = tokenizeTitle(rawTitle);
  const units: Array<{
    key: string;
    display: string;
    kind: KeywordKind;
    pos: number;
    isLeadingCore: boolean;
  }> = [];

  // 1. Deteksi frasa inti pembuka (2 kata pertama bermakna dari judul)
  const leadingWords: Array<{ low: string; raw: string; idx: number }> = [];
  for (let idx = 0; idx < tokens.length && leadingWords.length < 3; idx++) {
    const low = tokens[idx].toLowerCase();
    if (STOPWORDS_ID.has(low) || isPureNumber(low) || isSpecToken(low) || low.length < 2) continue;
    if (PREFIX_BINDERS.has(low)) break;
    leadingWords.push({ low, raw: tokens[idx], idx });
  }

  let leadingCoreConsumedEnd = -1;
  if (leadingWords.length >= 2 && leadingWords[1].idx === leadingWords[0].idx + 1) {
    const coreSlice = leadingWords.slice(0, 2);
    const coreKey = coreSlice.map((w) => w.low).join(' ');
    units.push({
      key: coreKey,
      display: formatSmartPhrase(coreSlice.map((w) => w.raw).join(' ')),
      kind: 'phrase',
      pos: coreSlice[0].idx,
      isLeadingCore: true
    });
    leadingCoreConsumedEnd = coreSlice[coreSlice.length - 1].idx;
  }

  // 2. Pindai seluruh token secara berurutan untuk membentuk frasa terikat & spesifikasi
  let i = 0;
  while (i < tokens.length) {
    if (i <= leadingCoreConsumedEnd && leadingCoreConsumedEnd >= 0) {
      // Lewati kata yang sudah tercakup di frasa inti pembuka
      if (i >= leadingWords[0].idx) {
        i += 1;
        continue;
      }
    }

    const cur = tokens[i];
    const low = cur.toLowerCase();
    const next = tokens[i + 1];
    const nextLow = next ? next.toLowerCase() : '';

    // Angka + satuan (mis. "10 Tahun", "3 Kecepatan", "12 Jam")
    if (next && isPureNumber(low) && UNIT_WORDS.has(nextLow)) {
      const key = `${low} ${nextLow}`;
      units.push({
        key,
        display: `${cur} ${formatSmartWord(next)}`,
        kind: 'spec',
        pos: i,
        isLeadingCore: false
      });
      i += 2;
      continue;
    }

    // Frasa terikat berawalan modifier (mis. "Anti Letoy", "Tidak Nerawang", "Bahan Adem")
    if (next && PREFIX_BINDERS.has(low) && nextLow.length >= 2 && !STOPWORDS_ID.has(nextLow) && !isPureNumber(nextLow)) {
      const key = `${low} ${nextLow}`;
      units.push({
        key,
        display: formatSmartPhrase(`${cur} ${next}`),
        kind: 'phrase',
        pos: i,
        isLeadingCore: false
      });
      i += 2;
      continue;
    }

    // Frasa 2-kata e-commerce dikenal (mis. "Laser Cut", "Segi Empat", "Queen Size")
    if (next && KNOWN_COMPOUND_PHRASES.has(`${low} ${nextLow}`)) {
      const key = `${low} ${nextLow}`;
      units.push({
        key,
        display: formatSmartPhrase(`${cur} ${next}`),
        kind: 'phrase',
        pos: i,
        isLeadingCore: false
      });
      i += 2;
      continue;
    }

    // Token spesifikasi tunggal (mis. "115x115", "600ml", "160x200", "USB-C")
    if (isSpecToken(low)) {
      units.push({
        key: low,
        display: formatSmartWord(cur),
        kind: 'spec',
        pos: i,
        isLeadingCore: false
      });
      i += 1;
      continue;
    }

    // Kata bermakna biasa (bukan stopword, bukan angka yatim, bukan potongan modifier)
    if (isValidStandaloneWord(low)) {
      units.push({
        key: low,
        display: formatSmartWord(cur),
        kind: 'keyword',
        pos: i,
        isLeadingCore: false
      });
    }

    i += 1;
  }

  return units;
}

/**
 * Menyaring daftar judul kompetitor agar hanya judul serumpun dengan `focusTitle`
 * yang ikut dihitung (mencegah kontaminasi kata kunci dari produk berbeda dalam folder campuran).
 */
function filterRelevantTitles(titles: string[], focusTitle?: string): string[] {
  const cleanTitles = (titles || []).map((t) => String(t || '').trim()).filter(Boolean);
  const focus = String(focusTitle || '').trim();
  if (!focus) return cleanTitles;

  const focusCoreTokens = new Set(
    tokenizeTitle(focus)
      .map((t) => t.toLowerCase())
      .filter((t) => isValidStandaloneWord(t) && !isSpecToken(t))
  );

  if (focusCoreTokens.size === 0) return cleanTitles.length > 0 ? cleanTitles : [focus];

  const matched = cleanTitles.filter((t) => {
    if (t.toLowerCase() === focus.toLowerCase()) return true;
    const words = tokenizeTitle(t).map((w) => w.toLowerCase());
    return words.some((w) => focusCoreTokens.has(w));
  });

  if (!matched.some((t) => t.toLowerCase() === focus.toLowerCase())) {
    matched.unshift(focus);
  }
  return matched;
}

/**
 * Mengekstrak frasa inti, spesifikasi, dan kata kunci kompetitor secara phrase-aware
 * dengan urutan alami (position-aware, bebas angka yatim dan bebas potongan frasa rusak).
 * @param titles - Daftar judul produk kompetitor / sesi riset.
 * @param maxCount - Batas maksimal baris kata kunci yang dikembalikan (default 24).
 * @param focusTitle - Judul produk fokus (opsional) untuk prioritas urutan & anti-kontaminasi folder.
 * @returns Daftar `TitleBuilderKeywordRow` siap pakai dengan kata kunci `UTAMA` dan pilihan awal optimal.
 */
export function extractCompetitorKeywords(
  titles: string[],
  maxCount = 24,
  focusTitle?: string
): TitleBuilderKeywordRow[] {
  const relevantTitles = filterRelevantTitles(titles, focusTitle);
  if (relevantTitles.length === 0) return [];

  const focusNormalized = String(focusTitle || '').trim().toLowerCase();
  const focusKeys = new Set<string>();
  if (focusNormalized) {
    for (const u of extractTitleUnits(focusTitle || '')) {
      focusKeys.add(u.key);
    }
  }

  const stats = new Map<
    string,
    {
      key: string;
      display: string;
      freq: number;
      kind: KeywordKind;
      firstPos: number;
      leadingScore: number;
      inFocus: boolean;
    }
  >();

  relevantTitles.forEach((rawTitle, titleIdx) => {
    const units = extractTitleUnits(rawTitle);
    const seenInTitle = new Set<string>();
    const isFocusRow = Boolean(focusNormalized) && rawTitle.toLowerCase() === focusNormalized;

    for (const u of units) {
      if (seenInTitle.has(u.key)) continue;
      seenInTitle.add(u.key);

      const prev = stats.get(u.key);
      if (prev) {
        prev.freq += 1;
        prev.firstPos = Math.min(prev.firstPos, u.pos + (isFocusRow ? 0 : titleIdx * 0.05));
        if (u.isLeadingCore) prev.leadingScore += isFocusRow ? 5 : 2;
        if (u.kind === 'phrase') prev.kind = 'phrase';
        if (isFocusRow) prev.inFocus = true;
      } else {
        stats.set(u.key, {
          key: u.key,
          display: u.display,
          freq: 1,
          kind: u.kind,
          firstPos: isFocusRow ? u.pos : u.pos + (titleIdx + 1) * 0.1,
          leadingScore: u.isLeadingCore ? (isFocusRow ? 6 : 2) : 0,
          inFocus: isFocusRow || focusKeys.has(u.key)
        });
      }
    }
  });

  const allEntries = Array.from(stats.values());
  if (allEntries.length === 0) return [];

  // Pilih kandidat UTAMA terbaik: prioritaskan frasa inti pembuka (bukan spesifikasi / angka)
  const primaryCandidate = [...allEntries].sort((a, b) => {
    const scoreA =
      (a.leadingScore > 0 ? 100 : 0) +
      (a.inFocus ? 40 : 0) +
      (a.kind === 'phrase' ? 30 : a.kind === 'keyword' ? 10 : -40) +
      a.freq * 12 +
      a.leadingScore * 10 -
      a.firstPos * 3;
    const scoreB =
      (b.leadingScore > 0 ? 100 : 0) +
      (b.inFocus ? 40 : 0) +
      (b.kind === 'phrase' ? 30 : b.kind === 'keyword' ? 10 : -40) +
      b.freq * 12 +
      b.leadingScore * 10 -
      b.firstPos * 3;
    return scoreB - scoreA || a.firstPos - b.firstPos;
  })[0];

  const primaryWordSet = new Set(primaryCandidate.key.split(' '));

  // Buang unigram yang sudah sepenuhnya tercakup di dalam frasa inti utama agar daftar tidak duplikat
  const dedupedRest = allEntries
    .filter((entry) => {
      if (entry.key === primaryCandidate.key) return false;
      const parts = entry.key.split(' ');
      if (parts.length === 1 && primaryWordSet.has(parts[0])) return false;
      return true;
    })
    .sort((a, b) => {
      const rankA = (a.inFocus ? 50 : 0) + a.freq * 10 + (a.kind === 'phrase' ? 6 : a.kind === 'spec' ? 4 : 0);
      const rankB = (b.inFocus ? 50 : 0) + b.freq * 10 + (b.kind === 'phrase' ? 6 : b.kind === 'spec' ? 4 : 0);
      if (rankB !== rankA) return rankB - rankA;
      // Tie-breaker berdasarkan posisi alami kemunculan, BUKAN abjad
      return a.firstPos - b.firstPos;
    });

  const ordered = [primaryCandidate, ...dedupedRest].slice(0, maxCount);

  // Pilih otomatis secukupnya hingga panjang judul awal mendekati 105-150 karakter aktual
  let estimatedLen = 0;
  const usedWords = new Set<string>();
  return ordered.map((entry, idx) => {
    const words = entry.key.split(' ');
    const novelWords = words.filter((w) => !usedWords.has(w));
    const novelLen = novelWords.join(' ').length;
    const shouldSelect =
      idx === 0 ||
      (novelWords.length > 0 &&
        (entry.inFocus || estimatedLen < 115) &&
        idx < 12 &&
        estimatedLen + novelLen + 1 <= 165);

    if (shouldSelect) {
      estimatedLen += (estimatedLen > 0 ? 1 : 0) + novelLen;
      for (const w of words) usedWords.add(w);
    }

    return {
      keyword: entry.display,
      freq: entry.freq,
      selected: shouldSelect,
      isPrimary: idx === 0,
      kind: entry.kind,
      firstPos: entry.firstPos
    };
  });
}

/**
 * Menyusun judul SEO secara natural dengan struktur:
 * `[Kata Awalan] + [UTAMA] + [Atribut Inti] + [Kata Sisipan] + [Atribut Pendukung] + [Kata Akhiran]`.
 * Menjaga deduplikasi token lintas frasa, urutan posisi alami, dan batas karakter 95-255.
 * @param params - Daftar kata kunci, awalan/sisipan/akhiran, serta batas karakter minimum/maksimum.
 * @returns Objek `ComposedSeoTitleResult` beserta jumlah karakter dan status keterpenuhan batas.
 */
export function composeSeoTitle(params: {
  keywords: TitleBuilderKeywordRow[];
  prefix?: string;
  infix?: string;
  suffix?: string;
  minChars?: number;
  maxChars?: number;
}): ComposedSeoTitleResult {
  const minChars = params.minChars ?? 95;
  const maxChars = params.maxChars ?? 255;

  const selected = (params.keywords || []).filter((k) => k.selected && k.keyword.trim());
  const primary = selected.find((k) => k.isPrimary) || null;
  const secondary = selected
    .filter((k) => k !== primary)
    .sort((a, b) => (a.firstPos ?? 999) - (b.firstPos ?? 999));

  const orderedKeywords = primary ? [primary, ...secondary] : [...secondary];

  const seenTokens = new Set<string>();
  const pushUniquePhrase = (phrase: string | undefined, target: string[], preserveExact = false) => {
    const cleaned = String(phrase || '')
      .replace(/—/g, '-')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) return;
    const parts = cleaned.split(' ').filter(Boolean);
    const kept: string[] = [];
    for (const part of parts) {
      const key = part.toLowerCase().replace(/[^a-z0-9\-/+]/g, '');
      if (key && seenTokens.has(key)) continue;
      if (key) seenTokens.add(key);
      kept.push(preserveExact ? part : formatSmartWord(part) || part);
    }
    // Hindari sisa 1 kata modifier yatim bila frasa terpotong oleh deduplikasi
    if (kept.length === 1 && !preserveExact && ORPHAN_MODIFIERS.has(kept[0].toLowerCase())) {
      return;
    }
    if (kept.length > 0) target.push(kept.join(' '));
  };

  const segments: string[] = [];

  // 1. Kata Awalan benar-benar di depan bila diisi pengguna
  pushUniquePhrase(params.prefix, segments, true);

  // 2. Kata Kunci UTAMA di posisi terdepan (karakter #1 bila Kata Awalan kosong)
  if (primary) {
    pushUniquePhrase(primary.keyword, segments);
  }

  // 3. Kelompok atribut/spesifikasi inti + Kata Sisipan + atribut pendukung
  const splitIdx = secondary.length > 2 ? Math.min(3, Math.ceil(secondary.length / 2)) : secondary.length;
  for (let i = 0; i < splitIdx; i++) {
    pushUniquePhrase(secondary[i].keyword, segments);
  }
  pushUniquePhrase(params.infix, segments, true);
  for (let i = splitIdx; i < secondary.length; i++) {
    pushUniquePhrase(secondary[i].keyword, segments);
  }

  // 4. Kata Akhiran di ujung judul
  pushUniquePhrase(params.suffix, segments, true);

  let title = segments
    .join(' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,./-])\s+/g, ' $1 ')
    .trim();

  if (title.length > maxChars) {
    // Potong di batas kata agar tidak memotong kata di tengah
    const sliced = title.slice(0, maxChars);
    const lastSpace = sliced.lastIndexOf(' ');
    title = (lastSpace > maxChars - 25 ? sliced.slice(0, lastSpace) : sliced).trim();
  }

  const charCount = title.length;
  let status: ComposedSeoTitleResult['status'] = 'ideal';
  let statusLabel = 'ideal';
  if (charCount < minChars) {
    status = 'short';
    statusLabel = `kurang ${minChars - charCount} char`;
  } else if (charCount > maxChars) {
    status = 'over';
    statusLabel = `lebih ${charCount - maxChars} char`;
  }

  return {
    title,
    charCount,
    minChars,
    maxChars,
    status,
    statusLabel,
    usedKeywordsCount: orderedKeywords.length
  };
}

/**
 * Menghasilkan preset chip cepat untuk Kata Awalan, Kata Sisipan, dan Kata Akhiran
 * yang ramah algoritma SEO marketplace modern (tanpa spam jadul).
 * @param focusTitle - Judul produk fokus (opsional) untuk konteks tambahan.
 * @returns Kumpulan preset `prefix`, `infix`, dan `suffix`.
 */
export function buildSmartAffixPresets(focusTitle?: string): TitleAffixPresets {
  const low = String(focusTitle || '').toLowerCase();
  const isFashion = /(hijab|kerudung|jilbab|gamis|kemeja|kaos|celana|jaket|sepatu|tas|baju)/.test(low);
  const isElectronic = /(kipas|lampu|usb|bluetooth|headset|earphone|charger|power|laptop|ram|ssd|led|hair)/.test(low);
  const isHome = /(kasur|springbed|tumbler|botol|rak|meja|kursi|bantal|sprei|lemari)/.test(low);

  return {
    prefix: ['[Bisa COD]', 'Original', 'Resmi'],
    infix: isFashion
      ? ['Nyaman Dipakai Seharian', 'Jahitan Rapi', 'Pilihan Warna Lengkap']
      : isElectronic
        ? ['Hemat Daya & Praktis', 'Desain Ringkas Modern', 'Mudah Digunakan']
        : isHome
          ? ['Bahan Awet & Kokoh', 'Nyaman untuk Rumah', 'Mudah Dibersihkan']
          : ['Kualitas Pilihan', 'Praktis untuk Harian', 'Desain Modern'],
    suffix: isFashion
      ? ['Cocok untuk Harian & Acara Resmi', 'Siap Kirim Packing Rapi', 'Pilihan Kado Elegan']
      : isElectronic
        ? ['Garansi Toko & Packing Aman', 'Cocok untuk Kantor & Traveling', 'Siap Pakai & Siap Kirim']
        : ['Packing Aman & Siap Kirim', 'Cocok untuk Kebutuhan Harian', 'Garansi Pengemasan Aman']
  };
}

/**
 * Menyusun judul cadangan alami + 3 variasi terstruktur secara deterministik
 * apabila layanan AI (Gemini & Groq) sedang tidak tersedia, tanpa mengembalikan teks mentah yang rusak.
 * @param params - Konteks produk, kata kunci terpilih, awalan/sisipan/akhiran, dan marketplace.
 * @returns Judul utama hasil susunan alami beserta 3 opsi variasi siap pilih.
 */
export function buildNaturalFallbackTitle(params: {
  productTitle?: string;
  primaryKeyword?: string;
  selectedKeywords?: string[];
  prefix?: string;
  infix?: string;
  suffix?: string;
  marketplace?: string;
}): {
  rewrittenTitle: string;
  variants: SeoTitleVariant[];
  suggestedPrefix: string;
  suggestedInfix: string;
  suggestedSuffix: string;
} {
  const presets = buildSmartAffixPresets(params.productTitle || params.primaryKeyword);
  const rawList = (params.selectedKeywords || []).filter(Boolean);
  const primary = formatSmartPhrase(params.primaryKeyword || rawList[0] || params.productTitle || '');

  const rows: TitleBuilderKeywordRow[] = [];
  if (primary) {
    rows.push({ keyword: primary, freq: 2, selected: true, isPrimary: true, firstPos: 0 });
  }
  rawList.forEach((kw, idx) => {
    const clean = formatSmartPhrase(kw);
    if (!clean || clean.toLowerCase() === primary.toLowerCase()) return;
    rows.push({ keyword: clean, freq: 1, selected: true, isPrimary: false, firstPos: idx + 1 });
  });

  const base = composeSeoTitle({
    keywords: rows,
    prefix: params.prefix,
    infix: params.infix,
    suffix: params.suffix,
    minChars: 95,
    maxChars: 255
  }).title;

  const balanced = composeSeoTitle({
    keywords: rows,
    prefix: params.prefix,
    infix: params.infix || presets.infix[0],
    suffix: params.suffix || presets.suffix[0],
    minChars: 95,
    maxChars: 210
  }).title;

  const benefitFocused = composeSeoTitle({
    keywords: rows,
    prefix: params.prefix,
    infix: params.infix || presets.infix[1],
    suffix: params.suffix || presets.suffix[1],
    minChars: 95,
    maxChars: 210
  }).title;

  const mobileCompact = composeSeoTitle({
    keywords: rows.slice(0, 6),
    prefix: params.prefix,
    infix: params.infix,
    suffix: params.suffix || presets.suffix[0],
    minChars: 95,
    maxChars: 135
  }).title;

  const mainTitle = balanced.length >= base.length ? balanced : base;

  return {
    rewrittenTitle: mainTitle,
    variants: [
      {
        label: 'SEO Seimbang',
        title: balanced,
        focus: 'Menggabungkan frasa inti, spesifikasi, dan konteks pemakaian untuk indeks pencarian.'
      },
      {
        label: 'Fokus Manfaat',
        title: benefitFocused,
        focus: 'Menonjolkan keunggulan produk dan kenyamanan pembeli untuk menaikkan klik.'
      },
      {
        label: 'Ringkas Mobile',
        title: mobileCompact,
        focus: 'Padat di 58 karakter pertama agar langsung terbaca utuh di layar ponsel.'
      }
    ],
    suggestedPrefix: params.prefix || '',
    suggestedInfix: params.infix || presets.infix[0],
    suggestedSuffix: params.suffix || presets.suffix[0]
  };
}

/**
 * Menghitung pita harga kompetitif (Persentil 25 hingga Median pasar) dari sampel harga kompetitor.
 * @param prices - Array harga produk kompetitor dalam Rupiah.
 * @returns Objek `TitleBuilderPricingBand` berisi `p25`, `median`, `min`, `max`, dan saran teks.
 */
export function computeCompetitivePriceBand(prices: number[]): TitleBuilderPricingBand {
  const valid = (prices || [])
    .map((p) => Math.round(Number(p) || 0))
    .filter((p) => Number.isFinite(p) && p >= 1000)
    .sort((a, b) => a - b);

  if (valid.length === 0) {
    return {
      p25: 0,
      median: 0,
      min: 0,
      max: 0,
      sampleCount: 0,
      recommendationText:
        'Belum ada sampel harga pasar cukup. Isi beberapa produk kompetitor agar persentil 25 - median pasar terhitung otomatis.'
    };
  }

  const p25 = valid[Math.min(valid.length - 1, Math.floor(valid.length * 0.25))];
  const mid = Math.floor(valid.length / 2);
  const median =
    valid.length % 2 === 1 ? valid[mid] : Math.round((valid[mid - 1] + valid[mid]) / 2);

  return {
    p25,
    median,
    min: valid[0],
    max: valid[valid.length - 1],
    sampleCount: valid.length,
    recommendationText:
      'Kisaran kompetitif (persentil 25 - median pasar). Pasang sedikit di bawah rata-rata agar lebih mudah menang di pencarian.'
  };
}
