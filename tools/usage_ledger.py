"""Token ledger for paid model calls (GPT, DeepSeek, TypeSafe/JEV, the text-generation API).

Every call appends one line to private/model-usage.jsonl: time, provider, model, action and the
token counts the provider reported. No prompt, record or key is written. Costs use the prices in
private/model-prices.json (US dollars per million tokens), so a price change never rewrites history:
  {"gpt-6-luna": {"input": 1.25, "cachedInput": 0.125, "output": 10}, ...}

Report: python3 tools/usage_ledger.py [--since 2026-12-17] [--until 2026-12-31]
"""
import argparse
import json
import os
import threading
import time
from pathlib import Path

PRIVATE = Path(__file__).resolve().parents[2] / 'private'
LEDGER_PATH = Path(os.environ.get('AIMSTEP_USAGE_LEDGER') or PRIVATE / 'model-usage.jsonl')
PRICES_PATH = Path(os.environ.get('AIMSTEP_MODEL_PRICES') or PRIVATE / 'model-prices.json')
_lock = threading.Lock()
# Only the running model server writes the ledger (it calls enable()), so tests that import these modules never do.
ENABLED = False


def enable():
    global ENABLED
    ENABLED = True


def _int(value):
    return value if isinstance(value, int) and not isinstance(value, bool) and value >= 0 else 0


def normalize(usage):
    """Input, cached input, output and reasoning tokens from OpenAI, DeepSeek or TypeSafe usage objects."""
    usage = usage if isinstance(usage, dict) else {}
    details = usage.get('prompt_tokens_details') or usage.get('input_tokens_details') or {}
    out_details = usage.get('completion_tokens_details') or usage.get('output_tokens_details') or {}
    cached = _int(details.get('cached_tokens') if isinstance(details, dict) else 0) or _int(usage.get('prompt_cache_hit_tokens'))
    return {'input': _int(usage.get('prompt_tokens')) or _int(usage.get('input_tokens')),
            'cached': cached,
            'output': _int(usage.get('completion_tokens')) or _int(usage.get('output_tokens')),
            'reasoning': _int(out_details.get('reasoning_tokens') if isinstance(out_details, dict) else 0)}


def prices():
    try:
        data = json.loads(PRICES_PATH.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def cost(model, tokens, table=None):
    """US dollars, or None when no price is set for the model. Reasoning tokens are billed within output."""
    table = prices() if table is None else table
    # A dated snapshot (gpt-x-2026-12-01) takes the price of its model name.
    price = table.get(model) or next((table[k] for k in sorted(table, key=len, reverse=True) if model.startswith(k + '-')), None)
    if not isinstance(price, dict) or not all(isinstance(price.get(k), (int, float)) for k in ('input', 'output')):
        return None
    cached_price = price.get('cachedInput', price['input'])
    cached = min(tokens['cached'], tokens['input'])
    return ((tokens['input'] - cached) * price['input'] + cached * cached_price + tokens['output'] * price['output']) / 1e6


def record(provider, model, action, usage):
    """Append one call to the ledger and return its normalized tokens. A ledger failure never stops the call."""
    tokens = normalize(usage)
    line = {'at': time.strftime('%Y-%m-%dT%H:%M:%S%z'), 'provider': provider, 'model': str(model or ''),
            'action': action, **tokens, 'reported': bool(usage)}
    if not ENABLED:
        return tokens
    try:
        with _lock:
            LEDGER_PATH.parent.mkdir(exist_ok=True)
            with LEDGER_PATH.open('a', encoding='utf-8') as f:
                f.write(json.dumps(line) + '\n')
    except OSError:
        pass
    return tokens


def summary(since='', until=''):
    """Totals per model between two dates (YYYY-MM-DD, inclusive), with cost where a price is set."""
    table, models = prices(), {}
    try:
        lines = LEDGER_PATH.read_text(encoding='utf-8').splitlines()
    except OSError:
        lines = []
    for text in lines:
        try:
            row = json.loads(text)
        except ValueError:
            continue
        day = str(row.get('at', ''))[:10]
        if (since and day < since) or (until and day > until):
            continue
        m = models.setdefault(row.get('model', ''), {'provider': row.get('provider', ''), 'calls': 0, 'unreported': 0,
                                                    'input': 0, 'cached': 0, 'output': 0, 'reasoning': 0})
        m['calls'] += 1
        m['unreported'] += 0 if row.get('reported') else 1
        for k in ('input', 'cached', 'output', 'reasoning'):
            m[k] += _int(row.get(k))
    for name, m in models.items():
        m['cost'] = cost(name, m, table)
    priced = [m['cost'] for m in models.values() if m['cost'] is not None]
    return {'since': since, 'until': until, 'models': models,
            'input': sum(m['input'] for m in models.values()), 'output': sum(m['output'] for m in models.values()),
            'cost': sum(priced) if priced else None, 'unpriced': sorted(n for n, m in models.items() if m['cost'] is None)}


def main():
    ap = argparse.ArgumentParser(description='Token use and cost of paid model calls.')
    ap.add_argument('--since', default='')
    ap.add_argument('--until', default='')
    s = summary(**vars(ap.parse_args()))
    print('%-24s %8s %14s %14s %14s %10s' % ('model', 'calls', 'input', 'cached input', 'output', 'USD'))
    for name, m in sorted(s['models'].items()):
        print('%-24s %8d %14d %14d %14d %10s' % (name, m['calls'], m['input'], m['cached'], m['output'],
                                                 '-' if m['cost'] is None else '%.2f' % m['cost']))
    print('%-24s %8s %14d %14s %14d %10s' % ('total', '', s['input'], '', s['output'], '-' if s['cost'] is None else '%.2f' % s['cost']))
    if s['unpriced']:
        print('No price in private/model-prices.json for: ' + ', '.join(s['unpriced']))


if __name__ == '__main__':
    main()
