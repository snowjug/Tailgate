"""Stand-ins for the Case Analyst's model: what a test wrote, never model output or evidence."""

import json

from tailgate.cases.text import clean

HOSPITAL = clean(
    "A hospital bed reservation system: two nurses may assign the last free bed at the same "
    "moment, and a transfer may be cancelled while an admission is confirmed."
)


class Canned:
    """A model that returns what the test wrote (a string) or raises it (an exception)."""

    source = "gemini"

    def __init__(self, *answers, model="first", fallback=None):
        self.answers = list(answers)
        self.model = model
        self.fallback = fallback
        self.requests = []

    def complete(self, messages, json_schema=None):
        self.requests.append(messages)
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer

    def close(self):
        pass


def answer(**changes):
    """A valid analysis as the model would write it, with `changes` laid over it."""
    given = {
        "restatement": "A hospital wants to assign beds without double booking.",
        "questions": [
            {
                "question": "How many nurses assign beds at once?",
                "suggestions": ["Two", "A few", "Not sure", "Many", "Dozens"],
            }
        ],
        "classes": [
            {
                "failure_class": "concurrent-allocation",
                "reason": "Two nurses can take the same bed.",
                "confidence": "high",
            }
        ],
        "world": {"world": "ticketing", "reason": "Beds behave like seats.", "fit": "strong"},
        "unknowns": ["How many beds there are."],
        "cannot_test": ["Clinical safety."],
    }
    return json.dumps({**given, **changes})
