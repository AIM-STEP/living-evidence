"""Search strategy: the published search strategies of related Cochrane reviews, as a reference for the search-word model.

The Cochrane Library refuses automated access, so this module uses two other sources. PubMed finds open-access
Cochrane reviews (Cochrane Database of Systematic Reviews) that match the selected elements. The PubMed Central
Open Access dataset on AWS (pmc-oa-opendata) holds each review's files: since 2023 the search strategies are a
supplement named ...-SUP-NN-searchStrategy.html; older reviews carry them as appendices in the article XML. The
page cannot read these files itself (no CORS headers), so it asks this server. Only the strategy text is returned;
the page lets the model propose terms from it, and every term must quote a strategy line (app/search/pipeline.js).
"""
import html
import json
import re
import threading
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

VERSION = 'cochrane-reference-v1'
EUTILS = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/'
IDCONV = 'https://pmc.ncbi.nlm.nih.gov/tools/idconv/api/v1/articles/'
S3 = 'https://pmc-oa-opendata.s3.amazonaws.com/'
TOOL = 'aimstep_search_strategy'
JOURNAL = '"Cochrane Database Syst Rev"[ta]'
OPEN = '"pubmed pmc open access"[filter]'
MAX_REVIEWS = 3
MAX_TEXT = 8000
TIMEOUT = 30
_cache, _lock = {}, threading.Lock()


def _get(url, timeout=TIMEOUT):
    request = urllib.request.Request(url, headers={'User-Agent': 'AIM-STEP search strategy (living evidence)'})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.read()


def _phrase(text):
    text = re.sub(r'["()\[\]{}:*?\\]', ' ', str(text or ''))
    text = re.sub(r'\s+', ' ', text).strip()
    return text[:120] if len(text) >= 3 else ''


def query(concepts):
    """PubMed blocks: open-access Cochrane reviews whose title or abstract names the concept."""
    blocks = []
    for words in concepts:
        phrases = list(dict.fromkeys(p for p in (_phrase(w) for w in words) if p))[:4]
        if phrases:
            blocks.append('(' + ' OR '.join('"%s"[tiab]' % p for p in phrases) + ')')
    return blocks


def _search(blocks, size, get):
    """Reviews by relevance from PubMed, with their PMC IDs (NCBI ID converter). Europe PMC is slower and times out."""
    q = ' AND '.join([JOURNAL, OPEN] + blocks)
    found = json.loads(get(EUTILS + 'esearch.fcgi?' + urllib.parse.urlencode(
        {'db': 'pubmed', 'term': q, 'retmode': 'json', 'retmax': size, 'sort': 'relevance', 'tool': TOOL})))['esearchresult']
    ids = found.get('idlist') or []
    if not ids:
        return q, int(found.get('count') or 0), []
    summaries = json.loads(get(EUTILS + 'esummary.fcgi?' + urllib.parse.urlencode(
        {'db': 'pubmed', 'id': ','.join(ids), 'retmode': 'json', 'tool': TOOL})))['result']
    records = json.loads(get(IDCONV + '?' + urllib.parse.urlencode({'ids': ','.join(ids), 'format': 'json', 'tool': TOOL})))['records']
    pmc = {str(r.get('pmid')): r.get('pmcid') for r in records if r.get('pmcid')}
    results = [{'pmid': i, 'pmcid': pmc[i], 'title': summaries.get(i, {}).get('title', ''), 'pubYear': str(summaries.get(i, {}).get('pubdate', ''))[:4],
                'doi': next((a['value'] for a in summaries.get(i, {}).get('articleids', []) if a.get('idtype') == 'doi'), '')}
               for i in ids if i in pmc]
    return q, int(found.get('count') or 0), results


def _latest(pmcid, get):
    url = S3 + '?' + urllib.parse.urlencode({'list-type': '2', 'prefix': pmcid + '.', 'delimiter': '/'})
    root = ET.fromstring(get(url))
    versions = [int(m.group(1)) for el in root.iter() if el.tag.endswith('Prefix') and el.text
                for m in [re.fullmatch(re.escape(pmcid) + r'\.(\d+)/', el.text)] if m]
    if not versions:
        raise LookupError('not in the PMC Open Access dataset')
    return '%s.%d' % (pmcid, max(versions))


def _https(s3_url):
    return S3 + s3_url.split('s3://pmc-oa-opendata/', 1)[-1].split('?', 1)[0]


def text_of(markup):
    """Plain text of an HTML or XML fragment, one table row, paragraph or list item per line."""
    markup = re.sub(r'(?is)<(style|script)\b.*?</\1>', ' ', markup)
    markup = re.sub(r'(?i)<(?:br|/p|/tr|/li|/h\d|/title|/caption|/div|/table|/sec|/app)\b[^>]*>', '\n', markup)
    markup = re.sub(r'(?i)</t[dh]>', ' ', markup)
    text = html.unescape(re.sub(r'<[^>]+>', ' ', markup))
    lines = [re.sub(r'[ \t ]+', ' ', line).strip() for line in text.split('\n')]
    return '\n'.join(line for line in lines if line)


GENERIC = {'therap', 'treatm', 'trials', 'studie', 'diseas', 'random', 'contro', 'patien', 'adults', 'people', 'partic', 'interv',
           'compar', 'placeb', 'outcom', 'review', 'system', 'clinic', 'health', 'childr'}
STRATEGY_LINE = re.compile(r'(?i)\.(?:tw|ti|ab|mp|kf|sh|pt|fs)\.|\[(?:tiab|mh|mesh|tw)\b|MeSH descriptor|^\s*#?\d+\.?\s+exp\s', re.M)
COMBINE = re.compile(r'^\s*#?\d+\.?\s+(?:(?:or|and)/[\d,\- ]+|#?\d+(?:\s+(?:or|and|OR|AND)\s+#?\d+)+)\s*$')


def stems(concepts):
    """For each concept phrase, the six-letter stems of its words. A strategy block is about a concept when it names
    every stem of one of its phrases (psoriatic arthritis: psoria and arthri, so a rheumatoid arthritis block is not).
    Words common to every strategy (therapy, treatment, trial…) are left out."""
    out = []
    for c in concepts:
        for phrase in c:
            group = frozenset(w[:6] for w in re.findall(r'[a-z]{5,}', str(phrase).lower())) - GENERIC
            if group and group not in out:
                out.append(group)
    return out


def _names(block, group):
    """Whether a block names every stem of a group: a word starting with the stem, or a truncated word (arthr*,
    exercis$) that the stem continues."""
    tokens = re.findall(r'[a-z]+[*$?]?', block)
    def hit(stem):
        return any(t.startswith(stem) or t[-1] in '*$?' and len(t) > 4 and stem.startswith(t[:-1]) for t in tokens)
    return all(hit(stem) for stem in group)


def strategy_section(text, keep=()):
    """The strategy blocks about the concepts: a block is the run of lines up to a line that combines them
    (or/1-8, #1 OR #2). Blocks of every database are kept once; lines repeated in a later database are dropped."""
    match = re.search(r'(?im)^.*\b(MEDLINE|CENTRAL|Embase|PubMed|Cochrane Central)\b.*$', text)
    lines = (text[match.start():] if match else text).split('\n')
    blocks, block = [], []
    for line in lines:
        block.append(line)
        if COMBINE.match(line):
            blocks.append(block)
            block = []
    blocks.append(block)
    seen, out = set(), []
    for b in blocks:
        body = '\n'.join(b).lower()
        if keep and not any(_names(body, group) for group in keep):
            continue
        for line in b:
            norm = re.sub(r'^\s*#?\d+\.?\s+', '', line).strip().lower()
            if norm and norm not in seen and not COMBINE.match(line):
                seen.add(norm)
                out.append(line)
    return '\n'.join(out)[:MAX_TEXT]


def strategy(pmcid, get=_get, keep=()):
    """Return (text, source) for one review: the search-strategy supplement, else appendices that hold the strategy."""
    version = _latest(pmcid, get)
    meta = json.loads(get(S3 + '%s/%s.json' % (version, version)))
    media = [u for u in meta.get('media_urls') or [] if re.search(r'search[-_ ]?strateg', u, re.I)]
    if media:
        return strategy_section(text_of(get(_https(media[0])).decode('utf-8', 'replace')), keep), 'supplement'
    xml = get(_https(meta['xml_url'])).decode('utf-8', 'replace')
    parts = [p for p in re.findall(r'(?is)<(?:app|sec)\b[^>]*>.*?</(?:app|sec)>', xml)
             if re.search(r'(?i)<title>[^<]*search', p) and STRATEGY_LINE.search(text_of(p))]
    if not parts:
        raise LookupError('no search strategy in the review files')
    return strategy_section(text_of('\n'.join(parts)), keep), 'appendix'


def find(payload, fetch=None):
    """Return {version, query, hits, reviews:[{id, pmcid, pmid, doi, title, year, text, source}], skipped}."""
    concepts = payload.get('concepts') if isinstance(payload, dict) else None
    if not isinstance(concepts, list) or not 1 <= len(concepts) <= 12 or any(not isinstance(c, list) for c in concepts):
        raise ValueError('Invalid concepts for the Cochrane reference search.')
    blocks = query([[str(w) for w in c[:6]] for c in concepts])
    if not blocks:
        raise ValueError('No searchable concept for the Cochrane reference search.')
    key = json.dumps(blocks)
    with _lock:
        if key in _cache:
            return _cache[key]
    get = fetch or _get
    concepts = [[str(w) for w in c[:6]] for c in concepts]
    reviews, skipped = [], []

    def collect(results, limit, keep):
        added = 0
        for r in results:
            if added >= limit or len(reviews) >= MAX_REVIEWS + 2 or any(v['pmcid'] == r['pmcid'] for v in reviews):
                continue
            try:
                text, source = strategy(r['pmcid'], get, keep)
            except (LookupError, KeyError, ValueError, ET.ParseError, urllib.error.URLError, OSError) as error:
                skipped.append({'pmcid': r['pmcid'], 'reason': str(getattr(error, 'reason', error))[:200]})
                continue
            if len(text) < 40:
                skipped.append({'pmcid': r['pmcid'], 'reason': 'no strategy lines about these concepts'})
                continue
            reviews.append({'id': 'CR%d' % (len(reviews) + 1), 'pmcid': r['pmcid'], 'pmid': r.get('pmid', ''), 'doi': r.get('doi', ''),
                            'title': str(r.get('title') or '')[:300], 'year': str(r.get('pubYear') or ''), 'text': text, 'source': source})
            added += 1

    # All concepts first; when no review matches, the last concepts are dropped one at a time. A concept dropped
    # this way is then looked up on its own, so each concept has a reference where one exists.
    q, hits, results, n = '', 0, [], len(blocks)
    for n in range(len(blocks), 0, -1):
        q, hits, results = _search(blocks[:n], MAX_REVIEWS * 3, get)
        if results:
            break
    collect(results, MAX_REVIEWS, stems(concepts))
    queries = [q]
    for i in range(n, len(blocks)):
        qi, _hits, more = _search([blocks[i]], 4, get)
        queries.append(qi)
        collect(more, 1, stems([concepts[i]]))
    q = ' | '.join(queries)
    result = {'version': VERSION, 'query': q, 'hits': hits, 'reviews': reviews, 'skipped': skipped}
    with _lock:
        if len(_cache) > 200:
            _cache.clear()
        _cache[key] = result
    return result
