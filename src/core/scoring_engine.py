"""
Scoring engine with note generation rules A-E.

Note Generation Rules (all notes ≤ 100 Chinese characters):
  Rule A: total ≥ 60, no significant gap → scores only, no reasons
  Rule B: total ≥ 60, prog/doc rate gap > 30% → scores + low-side reasons
  Rule C: doc_score ≤ 7/15 → doc items get reasons
  Rule D: prog_score ≤ 42/85 → program items get reasons
  Rule E: total < 60 → all 5 items get reasons

Priority: E > D ≈ C > B > A
"""
from src.models.contestant import Breakdown


# Maximum characters for note field
MAX_NOTE_CHARS = 100

# Score thresholds
SCORE_ITEMS = [
    ("completeness",  "功能完整性", 30),
    ("creativity",    "創意",       30),
    ("interactivity", "互動性",     25),
    ("planning",      "程序規劃",   10),
    ("other_doc",     "其他",        5),
]


def determine_rule(breakdown: Breakdown) -> str:
    """Determine which note rule applies. Returns 'A', 'B', 'C', 'D', or 'E'."""
    total = breakdown.total
    prog = breakdown.prog_score
    doc = breakdown.doc_score

    if total < 60:
        return "E"

    # Check D and C (can co-exist, take the stricter)
    need_d = prog <= 42
    need_c = doc <= 7

    if need_d and need_c:
        return "E"  # Both halves low → treat as full explanation
    if need_d:
        return "D"
    if need_c:
        return "C"

    # Check B: gap > 30 percentage points
    prog_rate = prog / 85.0
    doc_rate = doc / 15.0
    if abs(prog_rate - doc_rate) > 0.30:
        return "B"

    return "A"


def generate_note(
    breakdown: Breakdown,
    reasons: dict = None,
    doc_reasons: dict = None,
    rule: str = None,
) -> str:
    """
    Generate the note string according to the determined rule.
    Returns a string ≤ 100 Chinese characters.
    """
    if reasons is None:
        reasons = {}
    if doc_reasons is None:
        doc_reasons = {}
    if rule is None:
        rule = determine_rule(breakdown)

    bd = breakdown.to_dict()

    if rule == "A":
        return _build_rule_a(bd)
    elif rule == "B":
        return _build_rule_b(bd, reasons, doc_reasons, breakdown)
    elif rule == "C":
        return _build_rule_c(bd, reasons, doc_reasons)
    elif rule == "D":
        return _build_rule_d(bd, reasons, doc_reasons)
    else:  # E
        return _build_rule_e(bd, reasons, doc_reasons)


def _build_rule_a(bd: dict) -> str:
    """Rule A: scores only, no reasons."""
    parts = []
    for key, name, max_s in SCORE_ITEMS:
        parts.append(f"{name}({bd.get(key, 0)}/{max_s})")
    return "、".join(parts)


def _build_rule_b(bd: dict, reasons: dict, doc_reasons: dict, breakdown: Breakdown) -> str:
    """Rule B: scores + reasons for the low-rate side."""
    prog_rate = breakdown.prog_score / 85.0
    doc_rate = breakdown.doc_score / 15.0
    low_side = "doc" if doc_rate < prog_rate else "prog"

    parts = []
    for key, name, max_s in SCORE_ITEMS:
        score_str = f"{name}({bd.get(key, 0)}/{max_s})"
        is_doc_item = key in ("planning", "other_doc")

        if low_side == "doc" and is_doc_item:
            r = doc_reasons.get(key, reasons.get(key, ""))
            if r:
                score_str += f"：{r}"
        elif low_side == "prog" and not is_doc_item:
            r = reasons.get(key, "")
            if r:
                score_str += f"：{r}"
        parts.append(score_str)

    note = "；".join(parts)
    return _trim_to_limit(note, bd, reasons, doc_reasons)


def _build_rule_c(bd: dict, reasons: dict, doc_reasons: dict) -> str:
    """Rule C: doc items get reasons, program items scores only."""
    parts = []
    for key, name, max_s in SCORE_ITEMS:
        score_str = f"{name}({bd.get(key, 0)}/{max_s})"
        if key in ("planning", "other_doc"):
            r = doc_reasons.get(key, reasons.get(key, ""))
            if r:
                score_str += f"：{r}"
        parts.append(score_str)

    note = "；".join(parts)
    return _trim_to_limit(note, bd, reasons, doc_reasons)


def _build_rule_d(bd: dict, reasons: dict, doc_reasons: dict) -> str:
    """Rule D: program items get reasons, doc items scores only."""
    parts = []
    for key, name, max_s in SCORE_ITEMS:
        score_str = f"{name}({bd.get(key, 0)}/{max_s})"
        if key not in ("planning", "other_doc"):
            r = reasons.get(key, "")
            if r:
                score_str += f"：{r}"
        parts.append(score_str)

    note = "；".join(parts)
    return _trim_to_limit(note, bd, reasons, doc_reasons)


def _build_rule_e(bd: dict, reasons: dict, doc_reasons: dict) -> str:
    """Rule E: all 5 items get reasons."""
    parts = []
    for key, name, max_s in SCORE_ITEMS:
        score_str = f"{name}({bd.get(key, 0)}/{max_s})"
        if key in ("planning", "other_doc"):
            r = doc_reasons.get(key, reasons.get(key, ""))
        else:
            r = reasons.get(key, "")
        if r:
            score_str += f"：{r}"
        parts.append(score_str)

    note = "；".join(parts)
    return _trim_to_limit(note, bd, reasons, doc_reasons)


def _trim_to_limit(note: str, bd: dict, reasons: dict, doc_reasons: dict) -> str:
    """Trim note to MAX_NOTE_CHARS by progressively shortening reasons."""
    if len(note) <= MAX_NOTE_CHARS:
        return note

    # Strategy: rebuild with shorter separators (、instead of ；)
    # then truncate individual reasons
    for max_reason_len in [8, 6, 4, 2]:
        parts = []
        for key, name, max_s in SCORE_ITEMS:
            score_str = f"{name}({bd.get(key, 0)}/{max_s})"
            if key in ("planning", "other_doc"):
                r = doc_reasons.get(key, reasons.get(key, ""))
            else:
                r = reasons.get(key, "")
            if r:
                r_trimmed = r[:max_reason_len]
                score_str += f"：{r_trimmed}"
            parts.append(score_str)

        note = "；".join(parts)
        if len(note) <= MAX_NOTE_CHARS:
            return note

    # Last resort: scores only
    return _build_rule_a(bd)


def get_rule_description(rule: str) -> str:
    """Return a human-readable description of the rule."""
    descriptions = {
        "A": "≥60分 無落差 → 僅列分數",
        "B": "≥60分 程式/文件落差>30% → 低分方補原因",
        "C": "說明文件≤7/15 → 文件項補原因",
        "D": "程式作品≤42/85 → 程式項補原因",
        "E": "<60分 → 全項補原因",
    }
    return descriptions.get(rule, "Unknown rule")
