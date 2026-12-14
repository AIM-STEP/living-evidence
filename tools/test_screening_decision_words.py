"""A saved prompt's own decision words (INCLUDE/EXCLUDE/UNCLEAR) are read as yes/no/maybe, not as invalid replies (synthetic, no network)."""
import io
import json
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import screening_ensemble as se


class Opener:
    def __init__(self, decision):
        self.decision = decision

    def open(self, request, timeout):
        content = json.dumps({'S': 'NO', 'P': 'NOT_ASSESSED', 'decision': self.decision, 'reason': 'Synthetic cross-sectional survey.'})
        return io.BytesIO(json.dumps({'model': 'm', 'choices': [{'message': {'content': content}}]}).encode())

    def __enter__(self):
        return self


connection = ('m', 'https://example.invalid/v1', 'k')
expected = {'EXCLUDE': 'no', 'Include': 'yes', 'UNCLEAR': 'maybe', 'uncertain': 'maybe', 'no': 'no', 'maybe': 'maybe'}
for word, decision in expected.items():
    se.urllib.request.build_opener = lambda *_a, w=word: Opener(w)
    result = se.reading(connection, {'prompt': 'p', 'criteria': []}, {'title': 't', 'abstract': 'a'}, 'deepseek')
    assert result['decision'] == decision and not result.get('invalid'), (word, result)
se.urllib.request.build_opener = lambda *_a: Opener('RETAIN')
assert se.reading(connection, {'prompt': 'p', 'criteria': []}, {'title': 't', 'abstract': 'a'}, 'deepseek').get('invalid')
print('PASS decision words: INCLUDE/EXCLUDE/UNCLEAR map to yes/no/maybe; unknown words stay invalid')
