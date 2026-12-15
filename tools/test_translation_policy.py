#!/usr/bin/env python3
"""Every translation runs on the local model (tools/translation_policy.py); synthetic, no network.

    python3 tools/test_translation_policy.py
"""
import json
import os
import sys
import tempfile
import unittest
from functools import partial
from http.server import ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import local_model_server as srv  # noqa: E402
import translation_policy as tp  # noqa: E402
from test_local_model_server import FakeOllama, start  # noqa: E402

LOCAL = 'gemma4:31b-it-q8_0'


def criteria(step):
    """An Eligibility request: its step travels in the JSON user message."""
    envelope = {'step': step, 'project_id': 'p', 'payload': {}}
    return {'provider': 'local', 'workflow': 'eligibility-criteria',
            'messages': [{'role': 'system', 'content': 's'}, {'role': 'user', 'content': json.dumps(envelope)}]}


class PolicyTest(unittest.TestCase):
    def refused(self, payload, model=LOCAL):
        with self.assertRaises(tp.TranslationPolicyError):
            tp.check(payload, model)

    def test_translation_is_recognised_by_action_task_or_step(self):
        for payload in ({'provider': 'typesafe', 'action': 'screening-translate'}, {'task': 'Translation'},
                        {'step': 'translate_criteria'}, criteria('translate_criteria')):
            self.assertTrue(tp.is_translation(payload), payload)
        for payload in (criteria('extract_elements'), {'provider': 'typesafe', 'action': 'screening-ensemble-run'},
                        {'messages': [{'role': 'user', 'content': 'please translate'}]}, None, []):
            self.assertFalse(tp.is_translation(payload), payload)

    def test_local_translation_is_allowed(self):
        tp.check({'provider': 'typesafe', 'action': 'screening-translate'}, LOCAL)
        tp.check(criteria('translate_criteria'), LOCAL)
        tp.check({'task': 'translation', 'messages': []}, LOCAL)

    def test_translation_never_goes_to_an_online_model(self):
        self.refused({'provider': 'typesafe', 'action': 'screening-ensemble-translate'})
        self.refused({'provider': 'typesafe', 'action': 'screen', 'task': 'translation'})
        self.refused(dict(criteria('translate_criteria'), provider='api'))
        self.refused(dict(criteria('translate_criteria'), apiKey='k'))
        self.refused(criteria('translate_criteria'), model='gpt-oss:120b-cloud')
        self.refused({'provider': 'typesafe', 'action': 'screening-translate'}, model='qwen3:cloud')
        self.refused(criteria('translate_criteria'), model='')

    def test_other_work_is_unaffected(self):
        tp.check(dict(criteria('extract_elements'), provider='api'), 'gpt-oss:120b-cloud')
        tp.check({'provider': 'typesafe', 'action': 'screening-ensemble-run'}, LOCAL)


class ServerTest(unittest.TestCase):
    """The model server applies the rule before any routing."""

    @classmethod
    def setUpClass(cls):
        cls.fake = start(ThreadingHTTPServer(('127.0.0.1', 0), FakeOllama))
        cls.root = tempfile.mkdtemp()

    @classmethod
    def tearDownClass(cls):
        cls.fake.shutdown()
        cls.fake.server_close()

    def serve(self, model):
        app = ThreadingHTTPServer(('127.0.0.1', 0), None)
        app.RequestHandlerClass = partial(srv.Handler, directory=self.root, model=model,
                                          ollama='http://127.0.0.1:%d' % self.fake.server_port,
                                          port=app.server_port, embed_model=model)
        self.addCleanup(app.server_close)
        self.addCleanup(app.shutdown)
        return start(app)

    def post(self, app, body):
        import http.client
        conn = http.client.HTTPConnection('127.0.0.1', app.server_port, timeout=10)
        conn.request('POST', '/api/eligibility/model', body=json.dumps(body),
                     headers={'Host': '127.0.0.1:%d' % app.server_port, 'Content-Type': 'application/json'})
        res = conn.getresponse()
        data = json.loads(res.read())
        conn.close()
        return res.status, data

    def setUp(self):
        FakeOllama.replies, FakeOllama.seen = [], []

    def test_screening_translation_runs_on_the_local_model(self):
        FakeOllama.replies = [json.dumps({'title': '标题'}, ensure_ascii=False)]
        status, body = self.post(self.serve(LOCAL), {'provider': 'typesafe', 'action': 'screening-translate', 'texts': {'title': 'Title'}})
        self.assertEqual((status, body['translations']), (200, {'title': '标题'}))
        self.assertEqual(FakeOllama.seen[0]['model'], LOCAL)

    def test_online_translation_is_refused_before_any_model_call(self):
        app = self.serve(LOCAL)
        for payload in ({'provider': 'typesafe', 'action': 'screening-gpt-translate', 'texts': {'title': 'Title'}},
                        dict(criteria('translate_criteria'), provider='api')):
            status, body = self.post(app, payload)
            self.assertEqual(status, 400)
            self.assertIn('local model', body['error'])
        cloud = self.serve('gpt-oss:120b-cloud')
        status, body = self.post(cloud, criteria('translate_criteria'))
        self.assertEqual(status, 400)
        self.assertEqual(FakeOllama.seen, [])


if __name__ == '__main__':
    unittest.main(verbosity=1)
