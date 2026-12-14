"""Translation requests are validated and only requested keys come back (synthetic data, no network)."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import screening_ensemble as se

se.openai_json = lambda system, content, effort: ({'translations': {'title': '标题', 'abstract': '摘要', 'extra': 'x'}}, 'gpt-synthetic', {})
result = se.translate({'texts': {'title': 'Title', 'abstract': 'Abstract', 'gpt': 'Reason'}})
assert result['translations'] == {'title': '标题', 'abstract': '摘要'}, result
for bad in ({'texts': {}}, {'texts': {'title': 1}}, {'texts': 'x'}, {'texts': {'a': 'x' * 70000}}):
    try:
        se.translate(bad)
        raise AssertionError('invalid input accepted')
    except ValueError:
        pass
print('PASS translate: only requested keys are returned; empty, non-text and oversized requests are rejected')
