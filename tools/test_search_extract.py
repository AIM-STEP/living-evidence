"""Search strategy v2, step 1: one GPT extraction with a pinned model, strict structure, one retry and local fallback (synthetic, no network)."""
import json
import sys
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import eligibility_extract as ee  # noqa: E402
import search_extract as sx  # noqa: E402
import typesafe_model as ts  # noqa: E402

PAYLOAD = {'question': 'Secukinumab for psoriatic arthritis', 'framework': 'PICO',
           'criteria': [{'id': 'R-K1', 'field': 'population', 'direction': 'include', 'text': 'adults with psoriatic arthritis'},
                        {'id': 'R-K2', 'field': 'intervention', 'direction': 'include', 'text': 'secukinumab'}],
           'author_terms': [{'id': 'A1', 'element': 'intervention', 'term': 'AIN457'}],
           'seed_records': [{'id': 'S1', 'title': 'Synthetic seed', 'abstract': 'synthetic', 'index_terms': ['Arthritis, Psoriatic']}],
           'validation': [{'pmid': '1'}]}
ANSWER = {'source_language': 'en', 'relations': [], 'elements': [
    {'element_id': 'E1', 'field': 'population', 'label': 'Psoriatic arthritis', 'direction': 'include', 'criterion_ids': ['R-K1'], 'quote': 'psoriatic arthritis'}],
    'terms': [{'element_id': 'E1', 'term': 'psoriatic arthritis', 'language': 'en', 'relation': 'source_wording', 'vocabulary': 'free_text',
               'source_id': 'R-K1', 'quote': 'adults with psoriatic arthritis', 'ambiguity': None}]}
CONNECTIONS = ({'gpt': ('gpt-6-luna', 'https://api.openai.com/v1/chat/completions', 'k'), 'deepseek': ('d', 'https://x', 'k')}, 'jev', 'k')


def reply(model='gpt-6-luna', content=None):
    return {'model': model, 'usage': {'total_tokens': 10}, 'choices': [{'message': {'content': json.dumps(ANSWER) if content is None else content}}]}


class SearchExtractTest(unittest.TestCase):
    def setUp(self):
        patcher = mock.patch.object(ee.se, 'configuration', return_value=CONNECTIONS)
        patcher.start(); self.addCleanup(patcher.stop)
        cfg = mock.patch.object(sx, 'file_configuration', return_value={})
        cfg.start(); self.addCleanup(cfg.stop)
        self.sent = []

    def local(self, messages, schema):
        self.sent.append(('local', messages, schema))
        return {'model': 'gemma-local', 'message': {'content': json.dumps(ANSWER)}}

    def test_one_pinned_structured_call_without_validation_reports(self):
        def post(url, key, body):
            self.sent.append(body)
            return reply()
        out = sx.extract(PAYLOAD, self.local, 'gemma-local', post=post)
        body = self.sent[0]
        self.assertEqual(len(self.sent), 1)
        self.assertEqual((out['provider'], out['model'], out['requested_model'], out['answer']), ('gpt', 'gpt-6-luna', 'gpt-6-luna', ANSWER))
        self.assertEqual((body['model'], body['reasoning_effort']), ('gpt-6-luna', 'medium'))
        self.assertNotIn('temperature', body)
        self.assertTrue(body['response_format']['json_schema']['strict'])
        user = json.loads(body['messages'][1]['content'])
        self.assertEqual([c['id'] for c in user['criteria']], ['R-K1', 'R-K2'])
        self.assertEqual(user['author_terms'][0]['term'], 'AIN457')
        self.assertEqual(user['seed_records'][0]['index_terms'], ['Arthritis, Psoriatic'])
        self.assertNotIn('validation', user, 'validation reports never reach the model')
        self.assertIn('Do not translate', body['messages'][0]['content'])
        relations = body['response_format']['json_schema']['schema']['properties']['terms']['items']['properties']['relation']['enum']
        self.assertNotIn('translation', relations)

    def test_unreadable_output_is_retried_once_then_fails(self):
        calls = []
        def post(url, key, body):
            calls.append(1)
            return reply(content='not json') if len(calls) == 1 else reply()
        self.assertEqual(sx.extract(PAYLOAD, self.local, 'gemma-local', post=post)['answer'], ANSWER)
        self.assertEqual(len(calls), 2)
        with self.assertRaises(ee.ExtractionError):
            sx.extract(PAYLOAD, self.local, 'gemma-local', post=lambda *a: reply(content='{}'))

    def test_a_different_model_version_is_a_configuration_error(self):
        with self.assertRaises(ts.ConfigurationError):
            sx.extract(PAYLOAD, self.local, 'gemma-local', post=lambda *a: reply(model='gpt-6-luna-2027'))

    def test_retryable_failures_fall_back_to_the_local_model_with_the_reason(self):
        for error, reason in ((urllib.error.HTTPError('u', 429, 'busy', {}, None), 'gpt_http_429'),
                              (urllib.error.HTTPError('u', 503, 'down', {}, None), 'gpt_http_503'),
                              (urllib.error.URLError('offline'), 'gpt_unreachable')):
            def post(*_a, error=error):
                raise error
            out = sx.extract(PAYLOAD, self.local, 'gemma-local', post=post)
            self.assertEqual((out['provider'], out['model'], out['fallback_reason']), ('local', 'gemma-local', reason))
        with self.assertRaises(urllib.error.HTTPError):
            sx.extract(PAYLOAD, self.local, 'gemma-local', post=lambda *a: (_ for _ in ()).throw(urllib.error.HTTPError('u', 400, 'bad', {}, None)))

    def test_configured_local_and_supplement_mode(self):
        with mock.patch.object(sx, 'file_configuration', return_value={'extractionProvider': 'local'}):
            out = sx.extract({**PAYLOAD, 'mode': 'supplement', 'targets': ['R-K2']}, self.local, 'gemma-local', post=lambda *a: self.fail('no GPT'))
        self.assertEqual((out['provider'], out['fallback_reason']), ('local', 'configured_local'))
        system, user = self.sent[-1][1][0]['content'], json.loads(self.sent[-1][1][1]['content'])
        self.assertIn('second, targeted pass', system)
        self.assertEqual(user['targets'], ['R-K2'])
        with self.assertRaises(ValueError):
            sx.request_body({**PAYLOAD, 'mode': 'supplement'})
        with self.assertRaises(ValueError):
            sx.request_body({**PAYLOAD, 'criteria': []})

    def test_reference_mode_reads_cochrane_strategies_for_the_listed_elements(self):
        refs = [{'id': 'CR1', 'title': 'Synthetic review', 'text': '1 exp Arthritis, Psoriatic/\n2 (psoria* adj5 arthr*).tw.', 'pmcid': 'PMC1'}]
        elements = [{'element_id': 'E1', 'field': 'population', 'label': 'Psoriatic arthritis', 'terms': ['psoriatic arthritis']}]
        system, content, _schema = sx.request_body({**PAYLOAD, 'mode': 'reference', 'elements': elements, 'reference_strategies': refs})
        self.assertIn('Cochrane reviews', system)
        self.assertEqual(content['reference_strategies'], [{'id': 'CR1', 'title': 'Synthetic review', 'text': refs[0]['text']}])
        self.assertEqual(content['elements'][0]['terms'], ['psoriatic arthritis'])
        with self.assertRaises(ValueError):
            sx.request_body({**PAYLOAD, 'mode': 'reference', 'elements': elements})


if __name__ == '__main__':
    unittest.main()
