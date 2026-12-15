"""Toolset rule: every translation runs on the local model.

User decision, 2026-12-15: any translation work in the AIM-STEP tools, of any
kind, is done by the local large language model (Ollama on the AIM-STEP
server), never by an online or paid model. The model server applies this rule
to every request before routing it, so a new tool that sends translation to
another provider is refused rather than silently sent online.

A request counts as translation when it says so: an action, task or step whose
name contains "translat" (for example the screening action
"screening-translate" or the Eligibility step "translate_criteria"). New
translation features must use such a name so that this rule applies to them.
"""
import json
import re

# TypeSafe-route actions that this server answers with its own local model.
LOCAL_TRANSLATION_ACTIONS = frozenset({'screening-translate'})

_TRANSLATION = re.compile(r'translat', re.I)
# Ollama can proxy hosted models; their names end in ":cloud" or "-cloud".
_CLOUD_MODEL = re.compile(r'(?::|-)cloud(?:$|[-_:])', re.I)


class TranslationPolicyError(ValueError):
    """A translation request that would not run on the local model."""


def _named(value):
    return isinstance(value, str) and bool(_TRANSLATION.search(value))


def _message_step(payload):
    """The step of an Eligibility request, carried in its JSON user message."""
    for message in reversed(payload.get('messages') or []):
        if not isinstance(message, dict) or message.get('role') != 'user':
            continue
        content = message.get('content')
        if not isinstance(content, str) or not content.lstrip().startswith('{'):
            return None
        try:
            envelope = json.loads(content)
        except ValueError:
            return None
        return envelope.get('step') if isinstance(envelope, dict) else None
    return None


def is_translation(payload):
    if not isinstance(payload, dict):
        return False
    return any(_named(payload.get(key)) for key in ('action', 'task', 'step')) or _named(_message_step(payload))


def is_local_model(name):
    return isinstance(name, str) and bool(name.strip()) and not _CLOUD_MODEL.search(name)


def check(payload, local_model):
    """Raise TranslationPolicyError unless a translation request will run on the local model."""
    if not is_translation(payload):
        return
    if not is_local_model(local_model):
        raise TranslationPolicyError('Translation runs only on the local model, and the configured model is not local.')
    if payload.get('provider') == 'typesafe':
        if payload.get('action') not in LOCAL_TRANSLATION_ACTIONS:
            raise TranslationPolicyError('Translation runs only on the local model.')
    elif payload.get('provider', 'local') != 'local' or 'apiKey' in payload:
        raise TranslationPolicyError('Translation runs only on the local model.')
