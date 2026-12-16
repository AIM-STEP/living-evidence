"""A model service that refuses one record marks only that model's reading invalid; outages still fail (synthetic, no network)."""
import io
import json
import sys
import urllib.error
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import screening_ensemble as se


def refused(code):
    return urllib.error.HTTPError('https://example.invalid/v1', code, 'Synthetic refusal', {}, io.BytesIO(b'{}'))


class Opener:
    def __init__(self, failures):
        self.failures = failures

    def open(self, request, timeout):
        model = json.loads(request.data)['model']
        if model in self.failures:
            raise self.failures[model]
        content = json.dumps({'decision': 'yes', 'reason': 'Synthetic adults with the condition.'})
        return io.BytesIO(json.dumps({'model': model, 'choices': [{'message': {'content': content}}]}).encode())

    def __enter__(self):
        return self


connections = {'gpt': ('g', 'https://example.invalid/v1', 'k'), 'deepseek': ('d', 'https://example.invalid/v1', 'k')}
se.configuration = lambda: (connections, 'j', 'k')
se.ts.choice = lambda answer, allowed: answer
jev_failure = []


def jev(path, key, body=None, timeout=180, ledger=True):
    if jev_failure:
        raise jev_failure[0]
    return {'model': 'j', 'answers': {name: {'choice': next(iter(q['criteria']))} for name, q in body['questions'].items()}}


se.ts.request = jev
protocol = {'prompt': 'p', 'criteria': [{'dimension': 'Population', 'inclusionRule': 'adults', 'exclusionRule': 'children'}]}
payload = {'action': 'screening-ensemble-run', 'version': se.VERSION, 'models': {'gpt': 'g', 'deepseek': 'd', 'jev': 'j'},
           'protocol': protocol, 'record': {'title': 'Synthetic trial', 'abstract': 'Synthetic adults.'}}

# DeepSeek refuses the record (e.g. content moderation): its reading is invalid, the others stand.
se.urllib.request.build_opener = lambda *_a: Opener({'d': refused(400)})
result = se.handle(payload)
assert result['deepseek']['invalid'] and result['deepseek']['decision'] == 'maybe', result['deepseek']
assert 'DeepSeek service refused this record (HTTP 400)' in result['deepseek']['reason']
assert result['gpt']['decision'] == 'yes' and not result['gpt'].get('invalid')
assert result['usage']['deepseek']['input'] == 0

# JEV refuses it: JEV's reading is invalid.
se.urllib.request.build_opener = lambda *_a: Opener({})
jev_failure.append(refused(422))
result = se.handle(payload)
assert result['jev']['invalid'] and 'JEV service refused this record (HTTP 422)' in result['jev']['reason'], result['jev']
jev_failure.clear()

# An outage or an unusable key is not the record's problem: the request still fails, so the page retries or stops.
for code in (500, 503, 401, 429):
    se.urllib.request.build_opener = lambda *_a, c=code: Opener({'g': refused(c)})
    try:
        se.handle(payload)
    except urllib.error.HTTPError as e:
        assert e.code == code
    else:
        raise AssertionError('HTTP %d must not be treated as a refusal of the record' % code)
print('PASS a record refused by one model marks only that reading invalid (goes to Unclear); outages and key errors still fail')
