"""Token ledger: provider usage is normalized, written only by the running server, summed per model and costed (synthetic, no network)."""
import io
import json
import os
import sys
import tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import usage_ledger as ul
import screening_ensemble as se

tmp = Path(tempfile.mkdtemp())
ul.LEDGER_PATH, ul.PRICES_PATH = tmp / 'usage.jsonl', tmp / 'prices.json'

# OpenAI reports cached and reasoning tokens in details; DeepSeek reports cache hits at the top level.
openai = {'prompt_tokens': 1000, 'completion_tokens': 300, 'prompt_tokens_details': {'cached_tokens': 400},
          'completion_tokens_details': {'reasoning_tokens': 200}}
assert ul.normalize(openai) == {'input': 1000, 'cached': 400, 'output': 300, 'reasoning': 200}
assert ul.normalize({'prompt_tokens': 900, 'completion_tokens': 50, 'prompt_cache_hit_tokens': 600})['cached'] == 600
assert ul.normalize({'input_tokens': 7, 'output_tokens': 2}) == {'input': 7, 'cached': 0, 'output': 2, 'reasoning': 0}
assert ul.normalize(None) == {'input': 0, 'cached': 0, 'output': 0, 'reasoning': 0}

# Importing the modules (as every test does) never writes the ledger; the server enables it.
ul.record('gpt', 'g', 'screening', openai)
assert not ul.LEDGER_PATH.exists()
ul.enable()

ul.PRICES_PATH.write_text(json.dumps({'g': {'input': 2, 'cachedInput': 0.5, 'output': 10}}))
# 600 uncached x 2 + 400 cached x 0.5 + 300 output x 10, per million tokens.
assert abs(ul.cost('g', ul.normalize(openai)) - (600 * 2 + 400 * .5 + 300 * 10) / 1e6) < 1e-12
assert ul.cost('g-2026-12-01', ul.normalize(openai)) == ul.cost('g', ul.normalize(openai)), 'a dated snapshot takes its model price'
assert ul.cost('unknown', ul.normalize(openai)) is None

# A screening run: GPT and DeepSeek replies carry usage; JEV's TypeSafe replies may not (counted as unreported calls).
class Opener:
    def open(self, request, timeout):
        content = json.dumps({'decision': 'no', 'reason': 'Synthetic animal study.'})
        return io.BytesIO(json.dumps({'model': json.loads(request.data)['model'], 'usage': {'prompt_tokens': 500, 'completion_tokens': 40},
                                      'choices': [{'message': {'content': content}}]}).encode())

    def __enter__(self):
        return self


connections = {'gpt': ('g', 'https://example.invalid/v1', 'k'), 'deepseek': ('d', 'https://example.invalid/v1', 'k')}
se.configuration = lambda: (connections, 'j', 'k')
se.urllib.request.build_opener = lambda *_a: Opener()
se.ts.request = lambda path, key, body=None, timeout=180, ledger=True: {
    'model': 'j', 'answers': {name: {'type': 'choice', 'choice': next(iter(q['criteria'])), 'probabilities': {c: 1 / len(q['criteria']) for c in q['criteria']}, 'confidence': .9}
                              for name, q in body['questions'].items()}}
se.ts.choice = lambda answer, allowed: answer
protocol = {'prompt': 'p', 'criteria': [{'dimension': 'Population', 'inclusionRule': 'humans', 'exclusionRule': 'animals'}]}
result = se.handle({'action': 'screening-ensemble-run', 'version': se.VERSION, 'models': {'gpt': 'g', 'deepseek': 'd', 'jev': 'j'},
                    'protocol': protocol, 'record': {'title': 't', 'abstract': 'Rats were studied.'}})
usage = result['usage']
assert usage['gpt']['input'] == 500 and usage['deepseek']['output'] == 40, usage
assert usage['jev']['calls'] >= 2 and usage['jev']['input'] == 0, usage
assert usage['cost'] is None, 'd and j have no price, so the record is not costed'
assert 'usage' not in result['gpt'] and 'usage' not in result['deepseek']

s = ul.summary()
assert s['models']['g']['calls'] == 1 and s['models']['g']['input'] == 500, s['models']['g']
assert s['models']['j']['unreported'] == s['models']['j']['calls'] >= 2
assert s['unpriced'] == ['d', 'j'] and abs(s['cost'] - s['models']['g']['cost']) < 1e-12
lines = ul.LEDGER_PATH.read_text().splitlines()
assert all(set(json.loads(l)) == {'at', 'provider', 'model', 'action', 'input', 'cached', 'output', 'reasoning', 'reported'} for l in lines), 'no prompt, record or key in the ledger'
assert ul.summary(since='2999-01-01')['models'] == {}
print('PASS usage ledger: normalized usage, server-only writes, per-record usage in the run reply, per-model totals and cost')
