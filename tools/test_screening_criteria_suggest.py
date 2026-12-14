"""Criteria suggestions keep only valid, real changes to known criteria (synthetic data, no network)."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import screening_ensemble as se

criteria = [{'id': 'el-design', 'dimension': 'Study design', 'inclusionRule': 'Randomised controlled trials', 'exclusionRule': 'Conference abstracts'}]
rounds = [{'round': 1, 'missed': 3, 'summary': 'Synthetic.'}]
se.openai_json = lambda system, content, effort: ({'changes': [
    {'id': 'el-design', 'field': 'exclusion', 'proposed': 'Conference abstracts without trial results', 'reason': 'Synthetic reason.'},
    {'id': 'el-design', 'field': 'exclusion', 'proposed': 'Duplicate for the same rule', 'reason': 'x'},
    {'id': 'unknown', 'field': 'inclusion', 'proposed': 'Anything', 'reason': 'x'},
    {'id': 'el-design', 'field': 'inclusion', 'proposed': 'Randomised controlled trials', 'reason': 'unchanged'},
    {'id': 'el-design', 'field': 'definition', 'proposed': 'Bad field', 'reason': 'x'}]}, 'gpt-synthetic', {})
result = se.suggest_criteria({'rounds': rounds, 'criteria': criteria})
assert result['changes'] == [{'id': 'el-design', 'dimension': 'Study design', 'field': 'exclusion', 'current': 'Conference abstracts',
                              'proposed': 'Conference abstracts without trial results', 'reason': 'Synthetic reason.'}], result['changes']
for bad in ({'rounds': [], 'criteria': criteria}, {'rounds': rounds, 'criteria': [{'dimension': 'No id'}]}):
    try:
        se.suggest_criteria(bad)
        raise AssertionError('invalid input accepted')
    except ValueError:
        pass
print('PASS criteria suggestions: unknown criteria, duplicates, unchanged wording and invalid fields are dropped')
