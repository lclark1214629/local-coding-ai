"""Additional local, read-only assistant tools."""
from collections import Counter
from datetime import date
import json
import math
import random
import re
import statistics

NAMES = {"percentage", "number_summary", "split_bill", "duration", "days_between",
         "format_json", "unique_lines", "word_frequency", "change_case", "replace_text",
         "reading_time", "choose"}


def numbers(text):
    try:
        values = [float(x) for x in re.split(r"[,\s]+", text.strip()) if x]
    except ValueError as exc:
        raise ValueError("Enter numbers separated by commas or spaces.") from exc
    if not values or len(values) > 1000 or any(not math.isfinite(x) or abs(x) > 1e15 for x in values):
        raise ValueError("Enter up to 1,000 finite numbers.")
    return values


def execute(name, argument):
    text = str(argument or "")[:10000]
    if name == "percentage":
        match = re.fullmatch(r"\s*(-?\d+(?:\.\d+)?)\s*%?\s+of\s+(-?\d+(?:\.\d+)?)\s*", text, re.I)
        if not match:
            raise ValueError('Use "15% of 240".')
        a, b = numbers(match[1] + " " + match[2])
        return f"{a:g}% of {b:g} = {a * b / 100:.10g}"
    if name == "number_summary":
        values = numbers(text)
        return (f"Count: {len(values)}\nMean: {statistics.mean(values):.10g}\n"
                f"Median: {statistics.median(values):.10g}\nMin: {min(values):.10g}\n"
                f"Max: {max(values):.10g}\nSum: {sum(values):.10g}")
    if name == "split_bill":
        parts = text.split("|")
        if len(parts) not in (2, 3):
            raise ValueError('Use "120 | 4 | 15" for total, people and optional tip percent.')
        vals = numbers(" ".join(parts))
        total, people = vals[:2]
        tip = vals[2] if len(vals) == 3 else 0
        if total < 0 or people < 1 or people != int(people) or tip < 0 or tip > 100:
            raise ValueError("Use a nonnegative total, whole people count and tip from 0 to 100.")
        return f"Total with tip: {total * (1 + tip / 100):.2f}\nPer person: {total * (1 + tip / 100) / people:.2f}"
    if name == "duration":
        vals = numbers(text)
        if len(vals) != 1 or vals[0] < 0 or vals[0] != int(vals[0]):
            raise ValueError("Enter a whole number of seconds.")
        hours, rest = divmod(int(vals[0]), 3600)
        minutes, seconds = divmod(rest, 60)
        return f"{hours}h {minutes}m {seconds}s"
    if name == "days_between":
        parts = text.split("|")
        if len(parts) != 2:
            raise ValueError('Use "2026-01-01 | 2026-01-08".')
        first, second = (date.fromisoformat(p.strip()) for p in parts)
        return f"{(second - first).days} days"
    if name == "format_json":
        try:
            obj = json.loads(text, parse_constant=lambda _: (_ for _ in ()).throw(ValueError("Invalid JSON number.")))
            return json.dumps(obj, ensure_ascii=False, indent=2, allow_nan=False)
        except (ValueError, RecursionError) as exc:
            raise ValueError("Invalid JSON: " + str(exc)) from exc
    if name == "unique_lines":
        return "\n".join(dict.fromkeys(text.splitlines()))
    if name == "word_frequency":
        counts = Counter(re.findall(r"[^\W\d_]+", text.lower(), re.UNICODE))
        return "\n".join(f"{word}: {count}" for word, count in counts.most_common(20)) or "No words."
    if name == "change_case":
        mode, sep, value = text.partition("|")
        if not sep or mode.strip().lower() not in ("upper", "lower", "title"):
            raise ValueError('Use "upper | text", "lower | text" or "title | text".')
        value = value.strip()
        return {"upper": str.upper, "lower": str.lower, "title": str.title}[mode.strip().lower()](value)
    if name == "replace_text":
        parts = text.split("|", 2)
        if len(parts) != 3 or not parts[0].strip():
            raise ValueError('Use "old | new | text".')
        return parts[2].strip().replace(parts[0].strip(), parts[1].strip())
    if name == "reading_time":
        count = len(text.split())
        return f"{count} words · about {max(1, math.ceil(count / 200)) if count else 0} minute(s) at 200 words/min"
    if name == "choose":
        options = [x.strip() for x in text.split("|") if x.strip()]
        if len(options) < 2:
            raise ValueError('Use "option A | option B".')
        return random.choice(options)
    raise ValueError("Unknown tool.")
