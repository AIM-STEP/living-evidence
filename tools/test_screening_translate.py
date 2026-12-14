"""Chinese translation uses the local Ollama model; requests are validated and only requested keys come back (synthetic, no network)."""
import io
import json
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import screening_ensemble as se

sent = []


def fake_urlopen(request, timeout):
    sent.append((request.full_url, json.loads(request.data)))
    content = json.dumps({'title': '标题', 'abstract': '摘要', 'extra': 'x'}, ensure_ascii=False)
    return io.BytesIO(json.dumps({'message': {'content': content}}).encode())


se.urllib.request.urlopen = fake_urlopen
result = se.translate({'texts': {'title': 'Title', 'abstract': 'Abstract', 'gpt': 'Reason'}}, 'http://127.0.0.1:11434', 'gemma-local')
assert result == {'model': 'gemma-local', 'translations': {'title': '标题', 'abstract': '摘要'}}, result
url, body = sent[0]
assert url == 'http://127.0.0.1:11434/api/chat' and body['model'] == 'gemma-local' and body['options']['temperature'] == 0, sent
for bad in ({'texts': {}}, {'texts': {'title': 1}}, {'texts': 'x'}, {'texts': {'a': 'x' * 70000}}):
    try:
        se.translate(bad, 'http://127.0.0.1:11434', 'gemma-local')
        raise AssertionError('invalid input accepted')
    except ValueError:
        pass
print('PASS translate: local Ollama chat, only requested keys returned; empty, non-text and oversized requests rejected')
