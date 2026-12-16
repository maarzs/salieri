"""Approximate token estimation for chat payloads (target: o200k_base-like).

Fast, dependency-free and deterministic heuristics.  No input is cached.
"""

import re

IMAGE_TOKENS = 1500
CJK = re.compile(r"[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff\u3000-\u303f\uff00-\uffef]")
EMOJI = re.compile(r"[\U0001f000-\U0001faff\u2600-\u27bf\ufe0f\u200d]")
WORD = re.compile(r"[^\W\d_]+|\d+|[^\s\w]|_+|\n+|[ \t]{4,}")


def _word_cost(word: str) -> int:
    if word.isdigit():
        return (len(word) + 2) // 3
    if word.isspace() or word.startswith('_'):
        return 1 + len(word) // 16
    if word.isascii():
        if word.isalpha() and not (word.islower() or word.istitle()):
            return (len(word) + 3) // 4
        return max(1, (len(word) + 5) // 7)
    return max(1, (len(word.encode('utf-8')) + 3) // 4)


def text_tokens(text: str) -> int:
    if not text:
        return 0
    total = 0
    if not text.isascii():
        text, asian = CJK.subn(" ", text)
        text, emoji = EMOJI.subn(" ", text)
        total = asian + 2 * emoji
    return total + sum(_word_cost(m.group()) for m in WORD.finditer(text))


def budget_prefix(text: str, budget: int) -> str:
    if budget <= 0:
        return ""
    text = text[:budget * 32]
    if text_tokens(text) <= budget:
        return text
    lo, hi = 0, len(text)
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if text_tokens(text[:mid]) <= budget:
            lo = mid
        else:
            hi = mid - 1
    prefix = text[:lo]
    cut = max(prefix.rfind(c) for c in " \n\t,.;:!?-/")
    if cut > lo // 2:
        prefix = prefix[:cut]
    while prefix and text_tokens(prefix) > budget:
        prefix = prefix[:-1]
    return prefix.rstrip()


def tokens(data) -> int:
    """Estimate content, chat framing and tools without scanning image data."""
    if isinstance(data, str):
        return text_tokens(data)
    if isinstance(data, (list, tuple)):
        return sum(tokens(item) for item in data)
    if isinstance(data, dict):
        if 'role' in data:
            return 4 + tokens(data.get('content')) + (IMAGE_TOKENS if data.get('images') else 0)
        if 'image_url' in data or 'images' in data:
            return IMAGE_TOKENS
        if data.get('type') == 'text':
            return tokens(data.get('text'))
        return sum(text_tokens(str(k)) + 2 + tokens(v) for k, v in data.items())
    return 0 if data is None else text_tokens(str(data))
