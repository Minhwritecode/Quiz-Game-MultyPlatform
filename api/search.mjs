const UNSAFE_PATTERNS =
  /\b(tình dục|khiêu dâm|sex|porn|prostitut|zoophilia|bestiality|erotic|hentai|xâm hại|cưỡng hiếp|18\+|nsfw|cờ bạc|sòng bạc|baccarat|casino|cá độ)\b/i;

const VIETNAMESE_QUERY_RE =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]|\b(vnexpress|vtv|vietnamnet|tuoitre|dantri|thanhnien|thoi|su|xe|bay|dien|tu|moi|hoc|tri|tue|cong|nghe|viet|nam|the|he|do|choi|tin|tuc|khoa|sinh|vien|truong|dai|lich|su|vat|ly|hoa|toan|kinh|te|giao|duc|y|te)\b/i;

const TECH_QUERY_RE =
  /\b(stackoverflow|stack overflow|code|bug|error|typescript|javascript|python|java|c\+\+|rust|golang|react|nextjs|node|sql|postgres|supabase|docker|kubernetes|git|linux|algorithm|thuật toán|lập trình|cấu trúc dữ liệu|api|css|html)\b/i;

const TOPIC_PHOTO_BANK = {
  ai_robotics: [
    'https://images.unsplash.com/photo-1677442136019-21780ecad995?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1485827404703-89b55fcc595e?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1620712943543-bcc4688e7485?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1555255707-c07966088b7b?auto=format&fit=crop&w=800&q=80',
  ],
  electronics_hardware: [
    'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1591799264318-7e6ef8ddb7ea?auto=format&fit=crop&w=800&q=80',
  ],
  aviation_mobility: [
    'https://images.unsplash.com/photo-1508614589041-895b88991e3e?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1527977966376-1c8408f9f108?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1593941707882-a5bba14938c7?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=800&q=80',
  ],
  university_education: [
    'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1541339907198-e08756dedf3f?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1524995997946-a1c2e315a42f?auto=format&fit=crop&w=800&q=80',
  ],
  science_lab: [
    'https://images.unsplash.com/photo-1532094349884-543bc11b234d?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1507413245164-6160d8298b31?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?auto=format&fit=crop&w=800&q=80',
  ],
  software_code: [
    'https://images.unsplash.com/photo-1461749280684-dccba630e2f6?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1504639725590-34d0984388bd?auto=format&fit=crop&w=800&q=80',
  ],
  current_affairs: [
    'https://images.unsplash.com/photo-1504711434969-e33886168f5c?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1495020689067-958852a7765e?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1457369804613-52c61a468e7d?auto=format&fit=crop&w=800&q=80',
  ],
  gadgets_design: [
    'https://images.unsplash.com/photo-1558655146-d09347e92766?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1566576912321-d58ddd7a6088?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1519389950473-47ba0277781c?auto=format&fit=crop&w=800&q=80',
    'https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=800&q=80',
  ],
};

/**
 * Daily Vietnamese Current Affairs, Education, Science & Global Learning RSS Feeds:
 * VNExpress, VTV News, VietNamNet, Tuổi Trẻ, Dân Trí, Thanh Niên, ScienceDaily, freeCodeCamp!
 */
const DAILY_KNOWLEDGE_AND_PRESS_FEEDS = [
  { source: 'VNExpress', category: 'Thời sự & Tin mới', url: 'https://vnexpress.net/rss/tin-moi-nhat.rss' },
  { source: 'VNExpress', category: 'Khoa học & Công nghệ', url: 'https://vnexpress.net/rss/khoa-hoc-cong-nghe.rss' },
  { source: 'VNExpress', category: 'Giáo dục & Học đường', url: 'https://vnexpress.net/rss/giao-duc.rss' },
  { source: 'VNExpress', category: 'Số hóa & Thiết bị', url: 'https://vnexpress.net/rss/so-hoa.rss' },
  { source: 'VTV News', category: 'Thời sự Trong nước', url: 'https://vtv.vn/rss/trong-nuoc.rss' },
  { source: 'VTV News', category: 'Giáo dục & Tri thức', url: 'https://vtv.vn/rss/giao-duc.rss' },
  { source: 'VTV News', category: 'Công nghệ mới', url: 'https://vtv.vn/rss/cong-nghe.rss' },
  { source: 'VietNamNet', category: 'Giáo dục & Tuyển sinh', url: 'https://vietnamnet.vn/rss/giao-duc.rss' },
  { source: 'VietNamNet', category: 'Công nghệ & Đổi mới', url: 'https://vietnamnet.vn/rss/cong-nghe.rss' },
  { source: 'Tuổi Trẻ', category: 'Nhịp sống số', url: 'https://tuoitre.vn/rss/nhip-song-so.rss' },
  { source: 'Tuổi Trẻ', category: 'Giáo dục', url: 'https://tuoitre.vn/rss/giao-duc.rss' },
  { source: 'Tuổi Trẻ', category: 'Khoa học thường thức', url: 'https://tuoitre.vn/rss/khoa-hoc.rss' },
  { source: 'Dân Trí', category: 'Giáo dục & Khuyến học', url: 'https://dantri.com.vn/rss/giao-duc.rss' },
  { source: 'Dân Trí', category: 'Công nghệ số', url: 'https://dantri.com.vn/rss/cong-nghe.rss' },
  { source: 'Thanh Niên', category: 'Giáo dục', url: 'https://thanhnien.vn/rss/giao-duc.rss' },
  { source: 'Thanh Niên', category: 'Thời sự & Đời sống', url: 'https://thanhnien.vn/rss/thoi-su.rss' },
  { source: 'ScienceDaily', category: 'Khám phá Khoa học mỗi ngày', url: 'https://www.sciencedaily.com/rss/top/science.xml' },
  { source: 'freeCodeCamp', category: 'Bài giảng Lập trình & CS', url: 'https://www.freecodecamp.org/news/rss/' },
];

let warmPressPoolCache = { items: [], fetchedAt: 0 };

function hashSeed(text = '') {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function selectTopicPhoto(id = '', title = '', category = '', query = '', source = '') {
  const hay = `${source} ${query} ${title} ${category}`.toLowerCase();
  let pool = TOPIC_PHOTO_BANK.gadgets_design;
  if (/(stack overflow|freecodecamp|dev\.to|hacker news|lập trình|phần mềm|code|javascript|typescript|python|react|sql|linux|github|algorithm|thuật toán)/i.test(hay)) {
    pool = TOPIC_PHOTO_BANK.software_code;
  } else if (/(sciencedaily|arxiv|openalex|lượng tử|vật lý|hóa học|sinh học|y học|gene|thí nghiệm|khoa học|physics)/i.test(hay)) {
    pool = TOPIC_PHOTO_BANK.science_lab;
  } else if (/(xe bay|evtol|drone|máy bay|hàng không|ô tô|xe điện|vũ trụ|tên lửa|space|aviation|flying)/i.test(hay)) {
    pool = TOPIC_PHOTO_BANK.aviation_mobility;
  } else if (/(điện tử|bán dẫn|vi mạch|chip|phần cứng|mạch|arduino|iot|semiconductor|hardware)/i.test(hay)) {
    pool = TOPIC_PHOTO_BANK.electronics_hardware;
  } else if (/(ai|trí tuệ nhân tạo|gemini|openai|gpt|llm|robot|machine learning|neural)/i.test(hay)) {
    pool = TOPIC_PHOTO_BANK.ai_robotics;
  } else if (/(sinh viên|đại học|trường|giáo dục|học bổng|thi|olympic|thủy lợi|bách khoa|tuyển sinh|ôn tập)/i.test(hay)) {
    pool = TOPIC_PHOTO_BANK.university_education;
  } else if (/(thời sự|trong nước|vtv|vnexpress|vietnamnet|tuổi trẻ|dân trí|thanh niên)/i.test(hay)) {
    pool = TOPIC_PHOTO_BANK.current_affairs;
  }
  return pool[hashSeed(`${id}::${title}`) % pool.length];
}

function stripVietnameseAccents(str = '') {
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

function decodeEntities(str = '') {
  return String(str)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function mapPublisherToSource(publisher = '') {
  const folded = stripVietnameseAccents(publisher);
  if (folded.includes('vnexpress')) return 'VNExpress';
  if (folded.includes('vtv')) return 'VTV News';
  if (folded.includes('vietnamnet')) return 'VietNamNet';
  if (folded.includes('tuoi tre') || folded.includes('tuoitre')) return 'Tuổi Trẻ';
  if (folded.includes('dan tri') || folded.includes('dantri')) return 'Dân Trí';
  if (folded.includes('thanh nien') || folded.includes('thanhnien')) return 'Thanh Niên';
  return 'Google News';
}

function ensureCompleteSummary(raw, title = '', publisher = 'Báo chí') {
  let clean = decodeEntities(raw)
    .replace(/\s+-\s+[^-]{2,45}$/, '')
    .trim();
  if (publisher && clean.endsWith(publisher)) {
    clean = clean.slice(0, clean.length - publisher.length).trim();
  }
  if (!clean || clean.length < 22 || clean.toLowerCase() === title.toLowerCase()) {
    const cleanTitle = title.replace(/[.!?…]+$/, '');
    return `Tổng hợp từ ${publisher}: "${cleanTitle}". Bạn có thể lưu làm tài liệu nguồn, tạo bộ đề trắc nghiệm AI hoặc chia sẻ lên Cộng đồng.`;
  }
  const sentences = clean
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 16);
  if (sentences.length > 0) {
    const joined = sentences.slice(0, 2).join(' ');
    return /[.!?…]$/.test(joined) ? joined : `${joined}.`;
  }
  return /[.!?…]$/.test(clean) ? clean : `${clean}.`;
}

function formatRelativeVi(pubDateStr) {
  if (!pubDateStr) return 'Vừa cập nhật';
  const ts = typeof pubDateStr === 'number' ? pubDateStr : Date.parse(pubDateStr);
  if (Number.isNaN(ts)) return 'Mới cập nhật';
  const diffMin = Math.max(1, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr} giờ trước`;
  const d = new Date(ts);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function isGenericPlaceholderImage(url = '') {
  return (
    !url ||
    !/^https?:\/\//i.test(url) ||
    url.includes('J6_coFbogxhRI9iM864NL_liGXvsQp2AupsKei7z0cNNfDvGUmWUy20nuUhkREQyrpY4bEeIBuc') ||
    (url.includes('googleusercontent.com/proxy/') && url.endsWith('=s0-w300')) ||
    url.endsWith('.svg') ||
    url.includes('data:image/gif')
  );
}

function extractRssThumbnail(block = '', desc = '') {
  const mediaContent = block.match(/<media:(?:content|thumbnail)[^>]+url=["']([^"']+)["']/i)?.[1];
  if (mediaContent && !isGenericPlaceholderImage(mediaContent)) return decodeEntities(mediaContent);
  const enclosure = block.match(/<enclosure[^>]+url=["']([^"']+)["']/i)?.[1];
  if (enclosure && !isGenericPlaceholderImage(enclosure)) return decodeEntities(enclosure);
  const dataOriginal = (desc || block).match(/data-(?:original|src)=["']([^"']+)["']/i)?.[1];
  if (dataOriginal && !isGenericPlaceholderImage(dataOriginal)) return decodeEntities(dataOriginal);
  const rawImg = (desc || block).match(/<img[^>]+src=["']([^"']+)["']/i)?.[1];
  if (rawImg && !isGenericPlaceholderImage(rawImg)) {
    return decodeEntities(rawImg);
  }
  return null;
}

function parseRssItems(xmlText, defaultCategory = 'Tin mới nhất', maxItems = 10, explicitSource = null) {
  const items = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let match;
  while ((match = itemRegex.exec(xmlText)) !== null && items.length < maxItems) {
    const block = match[1] || '';
    const rawTitle = (block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '').trim();
    const link = decodeEntities(block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || '');
    const desc = block.match(/<description>([\s\S]*?)<\/description>/i)?.[1] || '';
    const pubDate = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] || '';
    const sourceTag = decodeEntities(block.match(/<source[^>]*>([\s\S]*?)<\/source>/i)?.[1] || '');

    const cleanTitleFull = decodeEntities(rawTitle);
    const dashIdx = explicitSource ? -1 : cleanTitleFull.lastIndexOf(' - ');
    const title = dashIdx > 12 ? cleanTitleFull.slice(0, dashIdx).trim() : cleanTitleFull;
    const publisher =
      explicitSource ||
      sourceTag ||
      (dashIdx > 12 ? cleanTitleFull.slice(dashIdx + 3).trim() : 'Google News');
    const resolvedSource = explicitSource || mapPublisherToSource(publisher);

    if (!title || !link || UNSAFE_PATTERNS.test(title) || UNSAFE_PATTERNS.test(desc)) continue;

    items.push({
      id: `rss-${Buffer.from(link).toString('base64url').slice(0, 24)}`,
      source: resolvedSource,
      category: resolvedSource === publisher ? defaultCategory : `${publisher} · ${defaultCategory}`,
      title,
      summary: ensureCompleteSummary(desc, title, publisher),
      url: link,
      thumbnailUrl: extractRssThumbnail(block, desc),
      publishedLabel: formatRelativeVi(pubDate),
      publishedAtMs: Date.parse(pubDate) || Date.now(),
    });
  }
  return items;
}

/**
 * Parses arXiv Atom XML (`export.arxiv.org/api/query`) for daily research & academic study.
 */
function parseArxivAtomXml(xmlText = '', maxItems = 5) {
  const items = [];
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/gi;
  let match;
  while ((match = entryRegex.exec(xmlText)) !== null && items.length < maxItems) {
    const block = match[1] || '';
    const title = decodeEntities(block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '');
    const summaryRaw = decodeEntities(block.match(/<summary>([\s\S]*?)<\/summary>/i)?.[1] || '');
    const idUrl = decodeEntities(block.match(/<id>([\s\S]*?)<\/id>/i)?.[1] || '');
    const published = block.match(/<published>([\s\S]*?)<\/published>/i)?.[1] || '';
    const primaryCat = block.match(/<arxiv:primary_category[^>]+term=["']([^"']+)["']/i)?.[1] || 'CS · AI';
    if (!title || !idUrl || UNSAFE_PATTERNS.test(title)) continue;
    items.push({
      id: `arxiv-${Buffer.from(idUrl).toString('base64url').slice(-18)}`,
      source: 'arXiv Research',
      category: `Nghiên cứu Học thuật (${primaryCat})`,
      title,
      summary: ensureCompleteSummary(summaryRaw, title, 'arXiv'),
      url: idUrl,
      thumbnailUrl: null,
      publishedLabel: formatRelativeVi(published),
      publishedAtMs: Date.parse(published) || Date.now() - 43200000,
    });
  }
  return items;
}

/**
 * Parses Stack Overflow API v2.3 (`api.stackexchange.com`) for Q&A study & coding problem-solving.
 */
function parseStackOverflowJson(soJson, maxItems = 6) {
  if (!Array.isArray(soJson?.items)) return [];
  const out = [];
  for (const q of soJson.items.slice(0, maxItems)) {
    const title = decodeEntities(q?.title || '');
    if (!title || !q?.link || UNSAFE_PATTERNS.test(title)) continue;
    const tags = Array.isArray(q.tags) ? q.tags.slice(0, 3).map((t) => `#${t}`).join(' ') : '#programming';
    const bodyExcerpt = decodeEntities(q.body || '').slice(0, 280);
    const ansInfo = `${q.answer_count || 0} câu trả lời · ${q.score || 0} điểm`;
    const createdMs = q.creation_date ? Number(q.creation_date) * 1000 : Date.now() - 7200000;
    out.push({
      id: `so-${q.question_id}`,
      source: 'Stack Overflow',
      category: `${tags} (${ansInfo})`,
      title,
      summary: bodyExcerpt
        ? ensureCompleteSummary(bodyExcerpt, title, 'Stack Overflow')
        : `Câu hỏi & lời giải thực chiến trên Stack Overflow (${ansInfo}) cho chủ đề ${tags}.`,
      url: q.link,
      thumbnailUrl: null,
      publishedLabel: formatRelativeVi(createdMs),
      publishedAtMs: createdMs,
    });
  }
  return out;
}

/**
 * Direct Live VNExpress Search (`timkiem.vnexpress.net`) — parses live search HTML
 * with real `vnecdn.net` photojournalism thumbnails in ~250ms!
 */
function parseVnExpressSearchHtml(html = '', maxItems = 10) {
  const items = [];
  const articleRegex = /<article[^>]*class=["'][^"']*item-news[^"']*["'][\s\S]*?<\/article>/gi;
  let match;
  while ((match = articleRegex.exec(html)) !== null && items.length < maxItems) {
    const block = match[0] || '';
    const titleLinkMatch =
      block.match(/<h[23][^>]*class=["'][^"']*title-news[^"']*["'][^>]*>[\s\S]*?<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i) ||
      block.match(/<a[^>]+href=["'](https:\/\/vnexpress\.net\/[^"']+\.html)["'][^>]*title=["']([^"']+)["']/i);
    if (!titleLinkMatch) continue;
    const url = decodeEntities(titleLinkMatch[1] || '');
    const title = decodeEntities(titleLinkMatch[2] || '');
    if (!url.startsWith('http') || !title || title.length < 10 || UNSAFE_PATTERNS.test(title)) continue;

    const descRaw = block.match(/<p[^>]*class=["'][^"']*description[^"']*["'][^>]*>([\s\S]*?)<\/p>/i)?.[1] || '';
    const thumbRaw =
      block.match(/data-src=["'](https:\/\/[^"']+vnecdn\.net[^"']+)["']/i)?.[1] ||
      block.match(/src=["'](https:\/\/[^"']+vnecdn\.net[^"']+)["']/i)?.[1] ||
      null;

    items.push({
      id: `vne-${Buffer.from(url).toString('base64url').slice(0, 22)}`,
      source: 'VNExpress',
      category: 'Thời sự & Tri thức',
      title,
      summary: ensureCompleteSummary(descRaw, title, 'VNExpress'),
      url,
      thumbnailUrl: thumbRaw ? decodeEntities(thumbRaw) : null,
      publishedLabel: 'VNExpress',
      publishedAtMs: Date.now() - items.length * 60000,
    });
  }
  return items;
}

async function fetchWithTimeout(url, ms = 1850) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'application/json, application/rss+xml, application/atom+xml, text/xml, text/html, */*',
      },
    });
  } finally {
    clearTimeout(t);
  }
}

async function getWarmKnowledgeAndPressPool(forceFresh = false) {
  const now = Date.now();
  if (!forceFresh && warmPressPoolCache.items.length > 0 && now - warmPressPoolCache.fetchedAt < 90_000) {
    return warmPressPoolCache.items;
  }
  const settled = await Promise.allSettled(
    DAILY_KNOWLEDGE_AND_PRESS_FEEDS.map(async (feed) => {
      const r = await fetchWithTimeout(feed.url, 1750);
      if (!r.ok) return [];
      const xml = await r.text();
      return parseRssItems(xml, feed.category, 6, feed.source);
    })
  );
  const seen = new Set();
  const pool = [];
  for (const s of settled) {
    if (s.status !== 'fulfilled') continue;
    for (const item of s.value) {
      const key = stripVietnameseAccents(item.title).slice(0, 64);
      if (seen.has(key)) continue;
      seen.add(key);
      pool.push(item);
    }
  }
  pool.sort((a, b) => (b.publishedAtMs || 0) - (a.publishedAtMs || 0));
  if (pool.length > 0) {
    warmPressPoolCache = { items: pool.slice(0, 120), fetchedAt: now };
  }
  return warmPressPoolCache.items;
}

function finalizeThumbnailsInstant(items, queryText = '') {
  return items.map((it) => {
    if (it.thumbnailUrl && !isGenericPlaceholderImage(it.thumbnailUrl)) {
      return it;
    }
    return {
      ...it,
      thumbnailUrl: selectTopicPhoto(it.id, it.title, it.category, queryText, it.source),
    };
  });
}

const SEARCH_STOPWORDS = new Set([
  'cua',
  'va',
  'la',
  'cho',
  've',
  'trong',
  'voi',
  'nhung',
  'cac',
  'mot',
  'den',
  'tu',
  'khi',
  'the',
  'and',
  'for',
  'of',
  'in',
  'to',
  'on',
  'a',
  'an',
  'is',
]);

function escapeRegexLiteral(text = '') {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function tokenMatchesText(hay = '', token = '', allowSubstringForShort = false) {
  if (!token || !hay) return false;
  if (!allowSubstringForShort && token.length <= 3) {
    return token.length <= 2
      ? new RegExp(`(?:^|[^a-z0-9])${escapeRegexLiteral(token)}(?:$|[^a-z0-9])`, 'i').test(hay)
      : new RegExp(`(?:^|[^a-z0-9])${escapeRegexLiteral(token)}`, 'i').test(hay);
  }
  return hay.includes(token);
}

function tokenMatchesTitlePrefixOrWord(titleText = '', token = '') {
  if (!token || !titleText) return false;
  if (token.length <= 2) {
    const exactWord = new RegExp(`(?:^|[^a-z0-9])${escapeRegexLiteral(token)}(?:$|[^a-z0-9])`, 'i');
    const wordPrefix = new RegExp(`(?:^|[^a-z0-9])${escapeRegexLiteral(token)}`, 'i');
    return exactWord.test(titleText) || wordPrefix.test(titleText);
  }
  if (token.length === 3) {
    return new RegExp(`(?:^|[^a-z0-9])${escapeRegexLiteral(token)}`, 'i').test(titleText);
  }
  return titleText.includes(token);
}

function scoreItemRelevance(item, exactPhraseLower, exactPhraseFolded, tokensLower, tokensFolded) {
  const titleLower = (item.title || '').toLowerCase();
  const sumLower = (item.summary || '').toLowerCase();
  const srcLower = (item.source || '').toLowerCase();
  const catLower = `${srcLower} ${(item.category || '').toLowerCase()}`;
  const titleFolded = stripVietnameseAccents(item.title || '');
  const sumFolded = stripVietnameseAccents(item.summary || '');
  const srcFolded = stripVietnameseAccents(srcLower);
  const catFolded = stripVietnameseAccents(catLower);

  const isSourceLookup =
    srcFolded.includes(exactPhraseFolded) ||
    exactPhraseFolded.includes(srcFolded) ||
    (exactPhraseFolded.includes('stackoverflow') && srcFolded.includes('stack overflow'));

  let score = 0;

  if (titleLower.startsWith(exactPhraseLower)) score += 220;
  else if (titleFolded.startsWith(exactPhraseFolded)) score += 190;
  else if (
    exactPhraseFolded.length >= 3 ? titleLower.includes(exactPhraseLower) : tokenMatchesTitlePrefixOrWord(titleLower, exactPhraseLower)
  ) {
    score += 155;
  } else if (
    exactPhraseFolded.length >= 3 ? titleFolded.includes(exactPhraseFolded) : tokenMatchesTitlePrefixOrWord(titleFolded, exactPhraseFolded)
  ) {
    score += 130;
  }

  if (isSourceLookup) {
    score += 110;
  } else if (
    exactPhraseFolded.length >= 3 &&
    (catLower.includes(exactPhraseLower) || catFolded.includes(exactPhraseFolded))
  ) {
    score += 65;
  }

  if (
    exactPhraseFolded.length >= 3 &&
    (sumLower.includes(exactPhraseLower) || sumFolded.includes(exactPhraseFolded))
  ) {
    score += 32;
  }

  const pairedTokens = tokensLower.map((tl, idx) => ({ tl, tf: tokensFolded[idx] || tl }));
  const contentPairs = pairedTokens.filter((p) => !SEARCH_STOPWORDS.has(p.tf));
  const activePairs = contentPairs.length > 0 ? contentPairs : pairedTokens;

  let matchedTokens = 0;
  let titleMatchedTokens = 0;

  for (const { tl, tf } of activePairs) {
    const inTitleExact = tokenMatchesTitlePrefixOrWord(titleLower, tl);
    const inTitleFolded = !inTitleExact && tokenMatchesTitlePrefixOrWord(titleFolded, tf);
    const inCat = tokenMatchesTitlePrefixOrWord(catLower, tl) || tokenMatchesTitlePrefixOrWord(catFolded, tf);
    const inSum =
      tf.length >= 3
        ? tokenMatchesText(sumLower, tl, tf.length >= 4) || tokenMatchesText(sumFolded, tf, tf.length >= 4)
        : new RegExp(`(?:^|[^a-z0-9])${escapeRegexLiteral(tf)}(?:$|[^a-z0-9])`, 'i').test(sumFolded);

    if (inTitleExact || inTitleFolded) {
      matchedTokens += 1;
      titleMatchedTokens += 1;
      score += inTitleExact ? 42 : 28;
    } else if (inCat) {
      matchedTokens += 1;
      score += 18;
    } else if (inSum) {
      matchedTokens += 1;
      score += 8;
    }
  }

  if (!isSourceLookup) {
    if (activePairs.length === 1) {
      if (matchedTokens === 0) return -1;
      if (activePairs[0].tf.length === 1 && titleMatchedTokens === 0 && !catFolded.startsWith(activePairs[0].tf)) {
        return -1;
      }
    } else if (activePairs.length >= 2) {
      const minRequired =
        activePairs.length <= 3 ? activePairs.length : Math.ceil(activePairs.length * 0.75);
      if (matchedTokens < minRequired) {
        return -1;
      }
    }
  }

  if (
    item.source === 'VNExpress' ||
    item.source === 'VTV News' ||
    item.source === 'VietNamNet' ||
    item.source === 'Tuổi Trẻ' ||
    item.source === 'Dân Trí' ||
    item.source === 'Thanh Niên' ||
    item.source === 'Stack Overflow' ||
    item.source === 'ScienceDaily' ||
    item.source === 'freeCodeCamp'
  ) {
    score += 14;
  }
  if (item.thumbnailUrl && !isGenericPlaceholderImage(item.thumbnailUrl)) {
    score += 8;
  }

  const ageMs = Math.max(0, Date.now() - (item.publishedAtMs || 0));
  if (ageMs < 24 * 3600 * 1000) score += 16;
  else if (ageMs < 7 * 24 * 3600 * 1000) score += 8;

  return score;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const rawQ = typeof req.query?.q === 'string' ? req.query.q.trim() : '';
  const mode = typeof req.query?.mode === 'string' ? req.query.mode : rawQ ? 'search' : 'trending';
  const forceFresh = req.query?.fresh === '1';

  if (mode === 'search' || rawQ || forceFresh) {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
  } else {
    res.setHeader('Cache-Control', 's-maxage=45, stale-while-revalidate=90');
  }

  try {
    if (mode === 'trending' || !rawQ) {
      const now = new Date();
      const yyyy = now.getUTCFullYear();
      const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
      const dd = String(now.getUTCDate()).padStart(2, '0');

      const [pressPool, soHot, arxivLatest, wikiDailyFeatured, devToTop, hnLatest] = await Promise.allSettled([
        getWarmKnowledgeAndPressPool(forceFresh),
        fetchWithTimeout(
          'https://api.stackexchange.com/2.3/questions?order=desc&sort=hot&site=stackoverflow&pagesize=4&filter=withbody',
          1650
        ).then((r) => (r.ok ? r.json() : null)),
        fetchWithTimeout(
          'https://export.arxiv.org/api/query?search_query=cat:cs.AI+OR+cat:cs.SE&sortBy=submittedDate&sortOrder=descending&max_results=3',
          1700
        ).then((r) => (r.ok ? r.text() : '')),
        fetchWithTimeout(
          `https://vi.wikipedia.org/api/rest_v1/feed/featured/${yyyy}/${mm}/${dd}`,
          1600
        ).then((r) => (r.ok ? r.json() : null)),
        fetchWithTimeout('https://dev.to/api/articles?per_page=3&top=1', 1500).then((r) =>
          r.ok ? r.json() : null
        ),
        fetchWithTimeout(
          'https://hn.algolia.com/api/v1/search_by_date?tags=story&numericFilters=points>30&hitsPerPage=3',
          1500
        ).then((r) => (r.ok ? r.json() : null)),
      ]);

      const merged = [];

      // 1. Balanced Vietnamese Current Affairs & Daily Study Feeds (VNExpress, VTV, VietNamNet, Tuổi Trẻ, Dân Trí, Thanh Niên, ScienceDaily, freeCodeCamp)
      if (pressPool.status === 'fulfilled' && Array.isArray(pressPool.value)) {
        const bySourceCount = {};
        for (const p of pressPool.value) {
          const c = bySourceCount[p.source] || 0;
          if (c < 3) {
            bySourceCount[p.source] = c + 1;
            merged.push(p);
          }
        }
      }

      // 2. Stack Overflow Hot Engineering Q&A Today
      if (soHot.status === 'fulfilled' && soHot.value) {
        merged.push(...parseStackOverflowJson(soHot.value, 4));
      }

      // 3. Wikipedia VI Daily Featured Knowledge & Most-Read Today
      if (wikiDailyFeatured.status === 'fulfilled' && wikiDailyFeatured.value) {
        const tfa = wikiDailyFeatured.value.tfa;
        if (tfa?.titles?.normalized && !UNSAFE_PATTERNS.test(tfa.titles.normalized)) {
          merged.push({
            id: `viwiki-tfa-${tfa.pageid || yyyy + mm + dd}`,
            source: 'Wikipedia VI',
            category: 'Kiến thức chọn lọc hôm nay',
            title: String(tfa.titles.normalized),
            summary: ensureCompleteSummary(String(tfa.extract || ''), String(tfa.titles.normalized), 'Wikipedia'),
            url: tfa.content_urls?.desktop?.page || `https://vi.wikipedia.org/?curid=${tfa.pageid}`,
            thumbnailUrl: tfa.thumbnail?.source || null,
            publishedLabel: 'Kiến thức mỗi ngày',
            publishedAtMs: Date.now() - 900000,
          });
        }
        const mostRead = Array.isArray(wikiDailyFeatured.value.mostread?.articles)
          ? wikiDailyFeatured.value.mostread.articles.slice(0, 3)
          : [];
        for (const mr of mostRead) {
          const mrTitle = String(mr?.titles?.normalized || mr?.title || '');
          if (!mrTitle || UNSAFE_PATTERNS.test(mrTitle)) continue;
          merged.push({
            id: `viwiki-mr-${mr.pageid}`,
            source: 'Wikipedia VI',
            category: `Đọc nhiều hôm nay (${mr.views || 0} lượt)`,
            title: mrTitle,
            summary: ensureCompleteSummary(String(mr.extract || ''), mrTitle, 'Wikipedia'),
            url: mr.content_urls?.desktop?.page || `https://vi.wikipedia.org/?curid=${mr.pageid}`,
            thumbnailUrl: mr.thumbnail?.source || null,
            publishedLabel: 'Xu hướng tri thức hôm nay',
            publishedAtMs: Date.now() - 1800000,
          });
        }
      }

      // 4. arXiv Latest AI & Computer Science Research
      if (arxivLatest.status === 'fulfilled' && arxivLatest.value) {
        merged.push(...parseArxivAtomXml(arxivLatest.value, 3));
      }

      // 5. Dev.to & Hacker News
      if (devToTop.status === 'fulfilled' && Array.isArray(devToTop.value)) {
        for (const d of devToTop.value) {
          if (!d?.title || UNSAFE_PATTERNS.test(d.title)) continue;
          merged.push({
            id: `devto-${d.id}`,
            source: 'Dev.to Tech',
            category: d.tag_list?.[0] ? `#${d.tag_list[0]}` : 'Kỹ thuật Phần mềm',
            title: d.title,
            summary: ensureCompleteSummary(d.description || '', d.title, 'Dev.to'),
            url: d.url,
            thumbnailUrl: d.cover_image || d.social_image || null,
            publishedLabel: formatRelativeVi(d.published_timestamp),
            publishedAtMs: Date.parse(d.published_timestamp) || Date.now() - 2400000,
          });
        }
      }

      if (hnLatest.status === 'fulfilled' && Array.isArray(hnLatest.value?.hits)) {
        for (const h of hnLatest.value.hits) {
          if (!h?.title || UNSAFE_PATTERNS.test(h.title)) continue;
          merged.push({
            id: `hn-${h.objectID}`,
            source: 'Hacker News',
            category: `Xu hướng Kỹ thuật (${h.points || 0} pts)`,
            title: h.title,
            summary: `Bài thảo luận công nghệ & nghiên cứu mới nhất từ cộng đồng kỹ sư quốc tế (@${h.author || 'tech'}).`,
            url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
            thumbnailUrl: null,
            publishedLabel: formatRelativeVi(h.created_at),
            publishedAtMs: Date.parse(h.created_at) || Date.now() - 5400000,
          });
        }
      }

      merged.sort((a, b) => (b.publishedAtMs || 0) - (a.publishedAtMs || 0));
      const enrichedTrending = finalizeThumbnailsInstant(merged.slice(0, 30), '');
      return res.status(200).json({ items: enrichedTrending, updatedAt: new Date().toISOString() });
    }

    // INSTANT KEYSTROKE MULTI-SOURCE SEARCH ENGINE:
    // VNExpress + VTV + VietNamNet + Tuổi Trẻ + Dân Trí + Thanh Niên + Stack Overflow + freeCodeCamp + ScienceDaily + arXiv + Wikipedia Prefix + OpenAlex + HN
    const encoded = encodeURIComponent(rawQ);
    const isVietnameseQuery = VIETNAMESE_QUERY_RE.test(rawQ);
    const isTechOrStudyQuery = TECH_QUERY_RE.test(rawQ) || !isVietnameseQuery;
    const exactPhraseLower = rawQ.toLowerCase();
    const exactPhraseFolded = stripVietnameseAccents(rawQ);
    const tokensLower = exactPhraseLower.split(/\s+/).filter((w) => w.length >= 1);
    const tokensFolded = tokensLower.map((w) => stripVietnameseAccents(w));
    const cleanSoQuery = encodeURIComponent(rawQ.replace(/stack\s*overflow/gi, '').trim() || 'algorithm');

    const [
      pressPool,
      vneLiveHtml,
      vnNewsRss,
      stackOverflowSearch,
      arxivSearch,
      viWikiPrefix,
      viWikiFull,
      enWikiPrefix,
      hnByDate,
      openAlex,
    ] = await Promise.allSettled([
      getWarmKnowledgeAndPressPool(false),
      rawQ.length >= 2
        ? fetchWithTimeout(`https://timkiem.vnexpress.net/?q=${encoded}`, 1750).then((r) =>
            r.ok ? r.text() : ''
          )
        : Promise.resolve(''),
      rawQ.length >= 2
        ? fetchWithTimeout(
            `https://news.google.com/rss/search?q=${encoded}&hl=vi&gl=VN&ceid=VN:vi`,
            1750
          ).then((r) => (r.ok ? r.text() : ''))
        : Promise.resolve(''),
      rawQ.length >= 2
        ? fetchWithTimeout(
            `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${cleanSoQuery}&site=stackoverflow&pagesize=6&filter=withbody`,
            1650
          ).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
      rawQ.length >= 3 && isTechOrStudyQuery
        ? fetchWithTimeout(
            `https://export.arxiv.org/api/query?search_query=all:${encoded}&sortBy=relevance&max_results=4`,
            1650
          ).then((r) => (r.ok ? r.text() : ''))
        : Promise.resolve(''),
      fetchWithTimeout(
        `https://vi.wikipedia.org/w/api.php?action=query&prop=extracts|pageimages&exintro=1&explaintext=1&piprop=thumbnail&pithumbsize=800&generator=prefixsearch&gpssearch=${encoded}&gpslimit=5&format=json`,
        1500
      ).then((r) => (r.ok ? r.json() : null)),
      rawQ.length >= 2
        ? fetchWithTimeout(
            `https://vi.wikipedia.org/w/api.php?action=query&prop=extracts|pageimages&exintro=1&explaintext=1&piprop=thumbnail&pithumbsize=800&generator=search&gsrsearch=${encoded}&gsrlimit=5&format=json`,
            1600
          ).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
      !isVietnameseQuery
        ? fetchWithTimeout(
            `https://en.wikipedia.org/w/api.php?action=query&prop=extracts|pageimages&exintro=1&explaintext=1&piprop=thumbnail&pithumbsize=800&generator=prefixsearch&gpssearch=${encoded}&gpslimit=4&format=json`,
            1500
          ).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
      rawQ.length >= 2 && isTechOrStudyQuery
        ? fetchWithTimeout(
            `https://hn.algolia.com/api/v1/search_by_date?query=${encoded}&tags=story&hitsPerPage=4`,
            1500
          ).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
      rawQ.length >= 3
        ? fetchWithTimeout(
            `https://api.openalex.org/works?search=${encoded}&per-page=3&sort=publication_year:desc`,
            1650
          ).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
    ]);

    const candidates = [];

    if (vneLiveHtml.status === 'fulfilled' && vneLiveHtml.value) {
      candidates.push(...parseVnExpressSearchHtml(vneLiveHtml.value, 8));
    }

    if (stackOverflowSearch.status === 'fulfilled' && stackOverflowSearch.value) {
      candidates.push(...parseStackOverflowJson(stackOverflowSearch.value, 6));
    }

    if (arxivSearch.status === 'fulfilled' && arxivSearch.value) {
      candidates.push(...parseArxivAtomXml(arxivSearch.value, 4));
    }

    if (pressPool.status === 'fulfilled' && Array.isArray(pressPool.value)) {
      candidates.push(...pressPool.value);
    }

    if (vnNewsRss.status === 'fulfilled' && vnNewsRss.value) {
      candidates.push(...parseRssItems(vnNewsRss.value, 'Thời sự & Báo chí', 10));
    }

    const collectWikiPages = (wikiJson, langLabel, domain) => {
      const pagesObj = wikiJson?.query?.pages;
      if (!pagesObj) return;
      const pages = Object.values(pagesObj).sort((a, b) => (a.index || 99) - (b.index || 99));
      for (const p of pages) {
        const title = String(p.title || '');
        const extract = String(p.extract || '');
        if (!title || UNSAFE_PATTERNS.test(title) || UNSAFE_PATTERNS.test(extract)) continue;
        candidates.push({
          id: `${langLabel}-${p.pageid}`,
          source: langLabel === 'viwiki' ? 'Wikipedia VI' : 'Wikipedia EN',
          category: langLabel === 'viwiki' ? 'Bách khoa Toàn thư' : 'Global Encyclopedia',
          title,
          summary: ensureCompleteSummary(extract, title, 'Wikipedia'),
          url: `https://${domain}/?curid=${p.pageid}`,
          thumbnailUrl: p.thumbnail?.source || null,
          publishedLabel: 'Bách khoa Tri thức',
          publishedAtMs: Date.now() - 86400000,
        });
      }
    };

    if (viWikiPrefix.status === 'fulfilled' && viWikiPrefix.value) {
      collectWikiPages(viWikiPrefix.value, 'viwiki', 'vi.wikipedia.org');
    }
    if (viWikiFull.status === 'fulfilled' && viWikiFull.value) {
      collectWikiPages(viWikiFull.value, 'viwiki', 'vi.wikipedia.org');
    }
    if (enWikiPrefix.status === 'fulfilled' && enWikiPrefix.value) {
      collectWikiPages(enWikiPrefix.value, 'enwiki', 'en.wikipedia.org');
    }

    if (hnByDate.status === 'fulfilled' && Array.isArray(hnByDate.value?.hits)) {
      for (const h of hnByDate.value.hits) {
        if (!h?.title || UNSAFE_PATTERNS.test(h.title)) continue;
        candidates.push({
          id: `hn-${h.objectID}`,
          source: 'Hacker News',
          category: `Tin Công nghệ (${h.points || 0} pts)`,
          title: h.title,
          summary: ensureCompleteSummary(
            h.story_text || '',
            h.title,
            `Hacker News (@${h.author || 'developer'})`
          ),
          url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
          thumbnailUrl: null,
          publishedLabel: formatRelativeVi(h.created_at),
          publishedAtMs: Date.parse(h.created_at) || Date.now() - 3600000,
        });
      }
    }

    if (openAlex.status === 'fulfilled' && Array.isArray(openAlex.value?.results)) {
      for (const w of openAlex.value.results) {
        if (!w?.title || UNSAFE_PATTERNS.test(w.title)) continue;
        const year = w.publication_year ? ` (${w.publication_year})` : '';
        const venue = w.primary_location?.source?.display_name || 'OpenAlex Research';
        candidates.push({
          id: `oa-${String(w.id || '').split('/').pop()}`,
          source: 'OpenAlex Khoa Học',
          category: `${venue}${year}`,
          title: w.title,
          summary: `Công trình nghiên cứu học thuật xuất bản${year} tại ${venue} (${w.cited_by_count || 0} trích dẫn).`,
          url: w.doi || w.primary_location?.landing_page_url || w.id || 'https://openalex.org',
          thumbnailUrl: null,
          publishedLabel: w.publication_date || `Năm ${w.publication_year || 2026}`,
          publishedAtMs: Date.parse(w.publication_date) || Date.now() - 172800000,
        });
      }
    }

    const scored = [];
    const seenTitles = new Set();
    for (const item of candidates) {
      const key = stripVietnameseAccents(item.title).slice(0, 64);
      if (seenTitles.has(key)) continue;
      const rel = scoreItemRelevance(
        item,
        exactPhraseLower,
        exactPhraseFolded,
        tokensLower,
        tokensFolded
      );
      if (rel <= 0) continue;
      seenTitles.add(key);
      scored.push({ item, rel });
    }

    scored.sort((a, b) => {
      if (b.rel !== a.rel) return b.rel - a.rel;
      return (b.item.publishedAtMs || 0) - (a.item.publishedAtMs || 0);
    });

    const topItems = finalizeThumbnailsInstant(
      scored.slice(0, 22).map((entry) => entry.item),
      rawQ
    );

    return res.status(200).json({
      query: rawQ,
      items: topItems,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(200).json({
      query: rawQ,
      items: [],
      error: err instanceof Error ? err.message : 'Search error',
    });
  }
}
