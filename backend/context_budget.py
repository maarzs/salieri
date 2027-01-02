from token_estimate import budget_prefix, text_tokens, tokens

MEMORY_HEADER = 'Relevant context from past conversations:'
MEMORY_PREFIX = '- Remembered: '
MEMORY_BUDGET = 150


def _pair(row):
    user, assistant, _ = row
    return [{'role': 'user', 'content': user}, {'role': 'assistant', 'content': assistant}]


def select_history(rows, voice=False, linked=False):
    budget = 400 if voice else 800
    keep, used, local_used = [], 0, 0
    for idx, row in enumerate(rows):
        # Keep a short chain of recent local results so "those two" can refer
        # to a task and note even after a conversational response.
        cost = tokens(_pair(row))
        if row[2] == 'local' and idx > 0:
            if not linked or idx > 3 or local_used + cost > (64 if voice else 120):
                continue
            local_used += cost
        if used + cost > budget:
            break
        used += cost
        keep.append(row)
    result = []
    for row in reversed(keep):
        result.extend(_pair(row))
    return result


def _norm(text):
    return ' '.join(text.strip().lower().split())


def select_memories(memories, profile, summaries):
    """Prefer known profile values and ranked facts over old summaries."""
    budget = MEMORY_BUDGET - 2
    clipped = budget_prefix(profile, budget)
    budget -= text_tokens(clipped)
    seen = {_norm(part.rsplit(':', 1)[-1].rstrip('.')) for part in clipped.split(';')}
    # A nickname change keeps the historical memory editable. Only the current
    # profile name should be presented as a fact on subsequent turns.
    has_name = clipped.removeprefix("What you know about the user: ").startswith("Name: ")
    facts = []
    for mem in memories:
        if has_name and mem.get('category') == 'name':
            continue
        content = mem['content']
        key = _norm(content)
        if not key or key in seen:
            continue
        if mem.get('category') in ('name','age','occupation','location') and any(
                v and key.endswith(' ' + v) for v in seen):
            continue
        header = '' if facts else MEMORY_HEADER + '\n'
        cost = text_tokens(header + MEMORY_PREFIX + content + '\n')
        if cost > budget:
            continue
        seen.add(key)
        budget -= cost
        facts.append(mem)
    kept_summaries = []
    for summary in summaries:
        key = _norm(summary['content'])
        cost = tokens(summary)
        if key and key not in seen and cost <= budget:
            seen.add(key)
            budget -= cost
            kept_summaries.append(summary)
    return facts, clipped, kept_summaries
