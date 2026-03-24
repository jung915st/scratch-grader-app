"""Data model for a competition contestant."""
from dataclasses import dataclass, field
from typing import Optional


@dataclass
class Breakdown:
    planning: int = 0
    other_doc: int = 0
    completeness: int = 0
    creativity: int = 0
    interactivity: int = 0

    @property
    def doc_score(self) -> int:
        return self.planning + self.other_doc

    @property
    def prog_score(self) -> int:
        return self.completeness + self.creativity + self.interactivity

    @property
    def total(self) -> int:
        return self.doc_score + self.prog_score

    def to_dict(self) -> dict:
        return {
            "planning": self.planning,
            "other_doc": self.other_doc,
            "completeness": self.completeness,
            "creativity": self.creativity,
            "interactivity": self.interactivity,
        }

    @classmethod
    def from_dict(cls, d: dict) -> "Breakdown":
        return cls(
            planning=d.get("planning", 0),
            other_doc=d.get("other_doc", 0),
            completeness=d.get("completeness", 0),
            creativity=d.get("creativity", 0),
            interactivity=d.get("interactivity", 0),
        )


@dataclass
class Contestant:
    id: str = ""
    order: int = 0
    breakdown: Breakdown = field(default_factory=Breakdown)
    reasons: dict = field(default_factory=dict)
    doc_reasons: dict = field(default_factory=dict)
    note: str = ""
    sb3_path: Optional[str] = None
    doc_path: Optional[str] = None
    sb3_analysis: Optional[dict] = None
    doc_text: Optional[str] = None

    @property
    def total(self) -> int:
        return self.breakdown.total

    @property
    def doc_score(self) -> int:
        return self.breakdown.doc_score

    @property
    def prog_score(self) -> int:
        return self.breakdown.prog_score

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "total": self.total,
            "breakdown": self.breakdown.to_dict(),
            "reasons": self.reasons,
            "doc_reasons": self.doc_reasons,
            "note": self.note,
        }

    @classmethod
    def from_dict(cls, d: dict) -> "Contestant":
        return cls(
            id=str(d.get("id", "")),
            breakdown=Breakdown.from_dict(d.get("breakdown", {})),
            reasons=d.get("reasons", {}),
            doc_reasons=d.get("doc_reasons", {}),
            note=d.get("note", ""),
        )
