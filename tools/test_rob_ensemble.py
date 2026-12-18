import json
import unittest
from unittest.mock import patch, MagicMock
import rob_ensemble as rob
import screening_ensemble as se
import typesafe_model as ts
import usage_ledger


def jev_choice(selected, options):
    return {'type': 'choice', 'choice': selected, 'confidence': 1,
            'probabilities': {c: float(c == selected) for c in options}}


class RobEnsembleTest(unittest.TestCase):
    def setUp(self):
        self.connections = {'gpt': ('gpt-6-luna', 'https://gpt.example/v1/chat', 'k1'),
                            'deepseek': ('deepseek-flash', 'https://ds.example/v1/chat', 'k2')}
        self.jev = 'jev-latest'
        self.payload = {'action': 'rob-ensemble-run',
                        'models': {'gpt': 'gpt-6-luna', 'deepseek': 'deepseek-flash', 'jev': 'jev-latest'},
                        'version': rob.VERSION,
                        'system': 'Assess risk of bias.',
                        'toolName': 'RoB 2',
                        'target': 'Mortality at 12 months',
                        'report': {'title': 'A synthetic trial', 'year': 2024},
                        'questions': [
                            {'id': '1.1', 'domain': 'Randomisation', 'text': 'Was the allocation sequence random?',
                             'options': ['DY', 'PY', 'PN', 'DN', 'NI']},
                            {'id': '2.1', 'domain': 'Deviations', 'text': 'Were participants aware of assignment?',
                             'options': ['DY', 'PY', 'PN', 'DN', 'NI']}],
                        'passages': [{'id': 'p1', 'text': 'Randomisation used a computer sequence.'}]}

    def openai_reply(self, model, answers):
        reply = {'model': model, 'usage': {'input_tokens': 10, 'output_tokens': 5},
                 'choices': [{'message': {'content': json.dumps({'answers': answers})}}]}
        opener = MagicMock()
        ctx = MagicMock()
        ctx.read.return_value = json.dumps(reply).encode()
        opener.open.return_value.__enter__.return_value = ctx
        return opener

    def run_handle(self, gpt_answers, ds_answers, jev_answers):
        openers = {'gpt-6-luna': self.openai_reply('gpt-6-luna', gpt_answers),
                   'deepseek-flash': self.openai_reply('deepseek-flash', ds_answers)}

        def fake_build_opener(*a, **k):
            # Pick the opener by which URL the next .open receives.
            picker = MagicMock()

            def open_(req, timeout=None):
                url = req.full_url if hasattr(req, 'full_url') else req.get_full_url()
                model = 'gpt-6-luna' if 'gpt.example' in url else 'deepseek-flash'
                return openers[model].open.return_value
            picker.open.side_effect = open_
            return picker

        def fake_ts_request(path, key, body, timeout=None, ledger=True):
            self.assertEqual(path, '/systemone')
            self.assertEqual(body['model'], self.jev)
            answers = {}
            for qk, q in body['questions'].items():
                item_id = {'i%d' % i: qq['id'] for i, qq in enumerate(self.payload['questions'])}[qk]
                answers[qk] = jev_choice(jev_answers[item_id], list(q['criteria']))
            return {'model': self.jev, 'answers': answers}

        with patch.object(se, 'configuration', return_value=(self.connections, self.jev, 'typesafe-key')), \
             patch.object(rob.urllib.request, 'build_opener', side_effect=fake_build_opener), \
             patch.object(ts, 'request', side_effect=fake_ts_request), \
             patch.object(usage_ledger, 'record', return_value=usage_ledger.normalize(None)), \
             patch.object(usage_ledger, 'prices', return_value={}), \
             patch.object(usage_ledger, 'cost', return_value=None):
            return rob.handle(self.payload)

    def test_config_reports_the_three_models(self):
        with patch.object(se, 'configuration', return_value=(self.connections, self.jev, 'typesafe-key')):
            config = rob.handle({'action': 'rob-ensemble-config'})
        self.assertEqual(config['models'], {'gpt': 'gpt-6-luna', 'deepseek': 'deepseek-flash', 'jev': 'jev-latest'})
        self.assertEqual(config['version'], rob.VERSION)

    def test_three_models_each_answer_every_item(self):
        result = self.run_handle(
            gpt_answers=[{'id': '1.1', 'answer': 'DY', 'reason': 'Computer sequence.'},
                         {'id': '2.1', 'answer': 'PN', 'reason': 'Open label.'}],
            ds_answers=[{'id': '1.1', 'answer': 'DY', 'reason': 'Random sequence.'},
                        {'id': '2.1', 'answer': 'NI', 'reason': 'Not reported.'}],
            jev_answers={'1.1': 'DY', '2.1': 'PN'})
        for role in ('gpt', 'deepseek', 'jev'):
            self.assertIn('1.1', result[role]['answers'])
            self.assertIn('2.1', result[role]['answers'])
        self.assertEqual(result['gpt']['answers']['1.1']['answer'], 'DY')
        self.assertEqual(result['deepseek']['answers']['2.1']['answer'], 'NI')
        self.assertEqual(result['jev']['answers']['2.1']['answer'], 'PN')
        self.assertIn('confidence', result['jev']['answers']['1.1'])
        self.assertEqual(result['models']['jev'], 'jev-latest')

    def test_stale_models_are_refused(self):
        self.payload['version'] = 'rob-ensemble-v0'
        with patch.object(se, 'configuration', return_value=(self.connections, self.jev, 'typesafe-key')):
            with self.assertRaises(ts.ConfigurationError):
                rob.handle(self.payload)

    def test_invalid_item_is_rejected(self):
        self.payload['questions'][0]['options'] = []
        with patch.object(se, 'configuration', return_value=(self.connections, self.jev, 'typesafe-key')):
            with self.assertRaises(ValueError):
                rob.handle(self.payload)

    def test_pilot_notes_are_synthesised_from_reviewed_items(self):
        captured = {}

        def fake_openai_json(system, content, effort):
            captured['system'] = system
            captured['content'] = content
            return {'notes': ['Require an explicit randomisation method before Definitely yes.',
                              '  ', 'Treat open-label trials as high awareness unless blinded outcome assessment is described.']}, 'gpt-6-luna', {}

        with patch.object(se, 'configuration', return_value=(self.connections, self.jev, 'typesafe-key')), \
             patch.object(se, 'openai_json', side_effect=fake_openai_json):
            result = rob.handle({'action': 'rob-pilot-notes', 'toolName': 'RoB 2',
                                 'reviewed': [{'item': '1.1 sequence random', 'final': 'DY', 'corrected': 'PY',
                                               'reviewerNote': 'Method not stated, downgrade.'}]})
        self.assertEqual(len(result['notes']), 2)  # the blank bullet is dropped
        self.assertTrue(result['text'].startswith('• '))
        self.assertIn('RoB 2', captured['system'])

    def test_pilot_notes_reject_empty_reviewed(self):
        with patch.object(se, 'configuration', return_value=(self.connections, self.jev, 'typesafe-key')):
            with self.assertRaises(ValueError):
                rob.handle({'action': 'rob-pilot-notes', 'toolName': 'RoB 2', 'reviewed': []})

    def test_notes_reach_gpt_user_content(self):
        self.payload['notes'] = 'Require an explicit randomisation method before Definitely yes.'
        captured = {}
        orig = rob._user_content
        with patch.object(rob, '_user_content', side_effect=lambda p: captured.setdefault('uc', orig(p))):
            self.run_handle(
                gpt_answers=[{'id': '1.1', 'answer': 'DY', 'reason': 'x'}, {'id': '2.1', 'answer': 'PN', 'reason': 'y'}],
                ds_answers=[{'id': '1.1', 'answer': 'DY', 'reason': 'x'}, {'id': '2.1', 'answer': 'PN', 'reason': 'y'}],
                jev_answers={'1.1': 'DY', '2.1': 'PN'})
        self.assertIn('assessmentNotes', captured['uc'])
        self.assertIn('randomisation method', captured['uc'])


if __name__ == '__main__':
    unittest.main()
