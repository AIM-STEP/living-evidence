"""Cochrane reference strategies: PubMed finds open-access reviews, the PMC Open Access dataset supplies the
search-strategy supplement or appendix, and only the blocks about the selected concepts are kept (synthetic, no network)."""
import json
import sys
import unittest
import urllib.error
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cochrane_reference as cr  # noqa: E402

SUPPLEMENT = '''<html><style>body{}</style><body><p>Supplementary material 1. Disclaimer text.</p>
<h2>MEDLINE (Ovid)</h2><table>
<tr><td>1</td><td>exp Arthritis, Psoriatic/</td></tr><tr><td>2</td><td>(psoria* adj5 arthr*).tw.</td></tr><tr><td>3</td><td>or/1-2</td></tr>
<tr><td>4</td><td>exp Arthritis, Rheumatoid/</td></tr><tr><td>5</td><td>(felty$ adj2 syndrome).tw.</td></tr><tr><td>6</td><td>or/4-5</td></tr>
<tr><td>7</td><td>randomized controlled trial.pt.</td></tr><tr><td>8</td><td>drug therapy.fs.</td></tr><tr><td>9</td><td>or/7-8</td></tr></table>
<h2>CENTRAL</h2><table><tr><td>1</td><td>exp Arthritis, Psoriatic/</td></tr><tr><td>2</td><td>psoriatic arthropath*.tw.</td></tr><tr><td>3</td><td>or/1-2</td></tr></table></body></html>'''
APPENDIX = '''<article><sec><title>Search methods</title><p>We searched MEDLINE and CENTRAL.</p></sec>
<app><title>Appendix 1. MEDLINE search strategy</title><p>1 exp Exercise Therapy/</p><p>2 (exercis* adj3 (therap* or train*)).tw.</p><p>3 or/1-2</p></app></article>'''


class Fake:
    def __init__(self, missing=()):
        self.urls, self.missing = [], set(missing)

    def __call__(self, url, timeout=None):
        self.urls.append(url)
        if 'esearch.fcgi' in url:
            if 'exercise' in url.lower() and 'psoriatic' in url.lower():
                return json.dumps({'esearchresult': {'count': '0', 'idlist': []}}).encode()
            ids = ['11'] if 'psoriatic' in url.lower() else ['22', '33']
            return json.dumps({'esearchresult': {'count': str(len(ids)), 'idlist': ids}}).encode()
        if 'esummary.fcgi' in url:
            return json.dumps({'result': {i: {'title': 'Synthetic review %s' % i, 'pubdate': '2025 Jan', 'articleids': [{'idtype': 'doi', 'value': '10.1002/x' + i}]}
                                          for i in ('11', '22', '33')}}).encode()
        if 'idconv' in url:
            return json.dumps({'records': [{'pmid': 11, 'pmcid': 'PMC11'}, {'pmid': 22, 'pmcid': 'PMC22'}, {'pmid': 33, 'pmcid': 'PMC33'}]}).encode()
        for pmc in self.missing:
            if pmc in url:
                raise urllib.error.URLError('not found')
        if 'list-type=2' in url:
            pmc = url.split('prefix=')[1].split('.')[0]
            return ('<ListBucketResult><CommonPrefixes><Prefix>%s.1/</Prefix></CommonPrefixes><CommonPrefixes><Prefix>%s.2/</Prefix></CommonPrefixes></ListBucketResult>' % (pmc, pmc)).encode()
        if url.endswith('PMC11.2/PMC11.2.json'):
            return json.dumps({'media_urls': ['s3://pmc-oa-opendata/PMC11.2/CD1-SUP-01-searchStrategy.html?md5=x'], 'xml_url': 's3://pmc-oa-opendata/PMC11.2/PMC11.2.xml'}).encode()
        if url.endswith('.json'):
            pmc = url.rsplit('/', 1)[1].split('.')[0]
            return json.dumps({'media_urls': [], 'xml_url': 's3://pmc-oa-opendata/%s.2/%s.2.xml?md5=y' % (pmc, pmc)}).encode()
        if url.endswith('searchStrategy.html'):
            return SUPPLEMENT.encode()
        if url.endswith('.xml'):
            return APPENDIX.encode()
        raise AssertionError(url)


class CochraneReference(unittest.TestCase):
    def setUp(self):
        cr._cache.clear()

    def test_reviews_for_all_concepts_then_each_dropped_concept_alone(self):
        fake = Fake()
        out = cr.find({'concepts': [['Psoriatic arthritis', 'psoriatic arthritis'], ['Exercise therapy']]}, fetch=fake)
        self.assertEqual([r['pmcid'] for r in out['reviews']], ['PMC11', 'PMC22'])
        self.assertIn('"pubmed pmc open access"[filter]', out['query'])
        first, second = out['reviews']
        self.assertEqual((first['id'], first['source'], first['doi'], first['year']), ('CR1', 'supplement', '10.1002/x11', '2025'))
        self.assertIn('(psoria* adj5 arthr*).tw.', first['text'])
        self.assertIn('psoriatic arthropath*.tw.', first['text'])
        self.assertNotIn('felty', first['text'], 'blocks about other concepts are left out')
        self.assertNotIn('drug therapy', first['text'], 'design filters are left out')
        self.assertNotIn('Disclaimer', first['text'])
        self.assertEqual(first['text'].count('exp Arthritis, Psoriatic/'), 1, 'a line repeated in another database is kept once')
        self.assertTrue(any('PMC11.2/' in u for u in fake.urls), 'the latest version is read')
        self.assertEqual((second['source'], second['id']), ('appendix', 'CR2'))
        self.assertIn('exercis* adj3', second['text'])
        self.assertNotIn('We searched', second['text'])
        calls = len(fake.urls)
        cr.find({'concepts': [['Psoriatic arthritis', 'psoriatic arthritis'], ['Exercise therapy']]}, fetch=fake)
        self.assertEqual(len(fake.urls), calls, 'the same concepts are answered from the cache')

    def test_unreadable_reviews_are_skipped_and_bad_input_refused(self):
        out = cr.find({'concepts': [['Exercise therapy']]}, fetch=Fake(missing={'PMC22'}))
        self.assertEqual([r['pmcid'] for r in out['reviews']], ['PMC33'])
        self.assertEqual(out['skipped'][0]['pmcid'], 'PMC22')
        for bad in ({}, {'concepts': []}, {'concepts': ['text']}, {'concepts': [['"*"']]}):
            with self.assertRaises(ValueError):
                cr.find(bad, fetch=Fake())


if __name__ == '__main__':
    unittest.main()
