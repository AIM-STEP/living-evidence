"""Eligibility criteria v2, step 3: GPT extraction with a pinned model, structured output and local fallback (synthetic, no network)."""
import json
import sys
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import eligibility_extract as ex  # noqa: E402
import typesafe_model as ts  # noqa: E402

FRAMES = [{'framework_id': 'pico', 'display_name': 'PICO', 'slots': [{'slot_id': s} for s in ('population', 'intervention', 'comparator', 'outcome')]}]
PAYLOAD = {'sources': [{'id': 'D001', 'name': 'Question', 'text': 'Adults aged 65 years or older. Exclude nursing home residents.'}],
           'frameworks': FRAMES, 'review_type': 'Systematic Review', 'hints': ['Keep exclusions.', 'Two.', 'Three.']}
ANSWER = {'framework': 'pico', 'review_topic': 'Older adults', 'source_language': 'en', 'candidates': [
    {'field': 'population', 'direction': 'include', 'role': 'eligibility', 'wording': 'Adults aged 65 years or older',
     'quote': 'Adults aged 65 years or older', 'verbatim': True, 'ambiguity': None}]}
CONNECTIONS = ({'gpt': ('gpt-6-luna', 'https://api.openai.com/v1/chat/completions', 'k'), 'deepseek': ('d', 'https://x', 'k')}, 'jev', 'k')


def reply(model='gpt-6-luna', content=None):
    return {'model': model, 'usage': {'total_tokens': 10}, 'choices': [{'message': {'content': json.dumps(ANSWER) if content is None else content}}]}


class ExtractTest(unittest.TestCase):
    def setUp(self):
        patcher = mock.patch.object(ex.se, 'configuration', return_value=CONNECTIONS)
        patcher.start(); self.addCleanup(patcher.stop)
        cfg = mock.patch.object(ex, 'file_configuration', return_value={})
        cfg.start(); self.addCleanup(cfg.stop)
        self.sent = []

    def local(self, messages, schema):
        self.sent.append(('local', schema))
        return {'model': 'gemma-local', 'message': {'content': json.dumps(ANSWER)}}

    def test_gpt_request_is_pinned_structured_and_carries_the_source(self):
        def post(url, key, body):
            self.sent.append(body)
            return reply()
        out = ex.extract(PAYLOAD, self.local, 'gemma-local', post=post)
        body = self.sent[0]
        self.assertEqual((out['provider'], out['model'], out['answer']), ('gpt', 'gpt-6-luna', ANSWER))
        self.assertEqual(body['model'], 'gpt-6-luna')
        self.assertEqual(body['reasoning_effort'], 'medium')
        self.assertNotIn('temperature', body)
        self.assertTrue(body['response_format']['json_schema']['strict'])
        enum = body['response_format']['json_schema']['schema']['properties']['candidates']['items']['properties']['field']['enum']
        self.assertEqual(enum, ['study_design', 'language', 'publication_date', 'other', 'population', 'intervention', 'comparator', 'outcome'])
        user = json.loads(body['messages'][1]['content'])
        self.assertEqual(user['sources'][0]['text'], PAYLOAD['sources'][0]['text'])
        self.assertIn('Notes from earlier runs: Keep exclusions. Two.', body['messages'][0]['content'])
        self.assertNotIn('Three.', body['messages'][0]['content'])
        self.assertIn('SAME LANGUAGE', body['messages'][0]['content'])

    def test_a_different_model_version_is_refused(self):
        with self.assertRaises(ts.ConfigurationError):
            ex.extract(PAYLOAD, self.local, 'gemma-local', post=lambda *a: reply(model='gpt-6-luna-2027'))

    def test_unreadable_output_is_retried_once_then_reported(self):
        calls = []
        def post(url, key, body):
            calls.append(1)
            return reply(content='{not json')
        with self.assertRaises(ex.ExtractionError):
            ex.extract(PAYLOAD, self.local, 'gemma-local', post=post)
        self.assertEqual(len(calls), 2)

    def test_gpt_unavailable_falls_back_to_the_local_model(self):
        for error in (urllib.error.URLError('down'), urllib.error.HTTPError('u', 503, 'x', {}, None)):
            def post(url, key, body, error=error):
                raise error
            out = ex.extract(PAYLOAD, self.local, 'gemma-local', post=post)
            self.assertEqual((out['provider'], out['model']), ('local', 'gemma-local'))
            self.assertTrue(out['fallback_reason'].startswith('gpt_'))

    def test_a_client_error_from_gpt_is_not_hidden_by_fallback(self):
        def post(url, key, body):
            raise urllib.error.HTTPError('u', 400, 'bad', {}, None)
        with self.assertRaises(urllib.error.HTTPError):
            ex.extract(PAYLOAD, self.local, 'gemma-local', post=post)

    def test_configured_local_extraction(self):
        with mock.patch.object(ex, 'file_configuration', return_value={'extractionProvider': 'local'}):
            out = ex.extract(PAYLOAD, self.local, 'gemma-local', post=lambda *a: self.fail('GPT must not be called'))
        self.assertEqual((out['provider'], out['fallback_reason']), ('local', 'configured_local'))

    def test_supplement_mode_lists_only_the_uncovered_clauses(self):
        body = {}
        def post(url, key, sent):
            body.update(sent)
            return reply()
        ex.extract({**PAYLOAD, 'mode': 'supplement', 'clauses': [{'id': 'C2', 'quote': 'Exclude nursing home residents.'}]}, self.local, 'g', post=post)
        self.assertEqual(json.loads(body['messages'][1]['content'])['clauses'], [{'id': 'C2', 'quote': 'Exclude nursing home residents.'}])
        self.assertIn('second, targeted pass', body['messages'][0]['content'])

    def test_bad_requests(self):
        for bad in ({}, {**PAYLOAD, 'sources': []}, {**PAYLOAD, 'sources': [{'id': 'D', 'text': 'x' * 27000}]},
                    {**PAYLOAD, 'mode': 'supplement'}, {**PAYLOAD, 'frameworks': []}):
            with self.assertRaises(ValueError):
                ex.extract(bad, self.local, 'g', post=lambda *a: reply())


if __name__ == '__main__':
    unittest.main(verbosity=1)
