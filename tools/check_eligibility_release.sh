#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

node --test tests/eligibility/*.cjs tests/search/*.cjs tools/test_eligibility_*.cjs \
  tools/test_search_*.cjs tools/test_screening_*.cjs tools/test_fulltext_*.cjs
python3 -B -m unittest discover -s tools -p 'test_eligibility_*.py'
python3 -B -m unittest discover -s tools -p 'test_search_*.py'
python3 -B -m unittest discover -s tools -p 'test_cochrane_*.py'
