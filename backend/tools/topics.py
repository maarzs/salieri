"""Local topic evidence. Only the packaged synthetic examples are cached."""
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path
from memory import _keywords


def words(text):
    # Use the same filler filtering as local recall, without touching stored facts.
    tokens = _keywords(text.replace("’", "'"))
    # Indonesian possessives can attach directly to the noun.
    return {t[:-2] if len(t) >= 6 and t.endswith(("ku", "mu")) else t for t in tokens}


@lru_cache(maxsize=1)
def _weights():
    """Score terms by how consistently they distinguish one topic from others."""
    counts = defaultdict(Counter)
    try:
        for row in Path(__file__).with_suffix(".tsv").read_text(encoding="utf-8").splitlines():
            topic, example = row.split("\t")
            for word in words(example):
                counts[word][topic] += 1
    except (OSError, ValueError):
        return {}
    weights = {}
    for word, freq in counts.items():
        topic, hits = freq.most_common(1)[0]
        # Ignore common filler and discount incidental, single-example matches.
        if len(freq) == 1:
            weights[word] = topic, min(hits, 3 if topic == "chat" else 4)
    return weights


def evidence(text):
    scores = Counter()
    weights = _weights()
    for word in words(text):
        if word in weights:
            topic, weight = weights[word]
            scores[topic] += weight
    return scores
