"""
Mid-right panel: 5 score sliders/spinboxes for grading each sub-item.
Emits signal when any score changes.
"""
from PySide6.QtWidgets import (
    QWidget, QVBoxLayout, QHBoxLayout, QLabel, QSlider, QSpinBox,
    QGroupBox, QGridLayout, QTextEdit, QPushButton,
)
from PySide6.QtCore import Signal, Qt

from src.models.contestant import Breakdown


# Sub-item definitions: (key, display_name, max_score)
SCORE_ITEMS = [
    ("completeness",  "功能完整性", 30),
    ("creativity",    "創意",       30),
    ("interactivity", "互動性",     25),
    ("planning",      "程序規劃",   10),
    ("other_doc",     "其他",        5),
]

REASON_KEYS_PROG = ("completeness", "creativity", "interactivity")
REASON_KEYS_DOC = ("planning", "other_doc")


class ScoringPanel(QWidget):
    """Scoring controls for 5 sub-items with sliders and reason text inputs."""

    scores_changed = Signal()  # emitted whenever any score or reason changes

    def __init__(self, parent=None):
        super().__init__(parent)
        self.sliders = {}
        self.spinboxes = {}
        self.reason_edits = {}
        self._updating = False
        self._setup_ui()

    def _setup_ui(self):
        layout = QVBoxLayout(self)
        layout.setContentsMargins(4, 4, 4, 4)

        # Program scores group
        prog_group = QGroupBox("程式作品 (85%)")
        prog_layout = QGridLayout(prog_group)

        row = 0
        for key, name, max_s in SCORE_ITEMS:
            if key not in REASON_KEYS_PROG:
                continue
            self._add_score_row(prog_layout, row, key, name, max_s)
            row += 1

        layout.addWidget(prog_group)

        # Doc scores group
        doc_group = QGroupBox("說明文件 (15%)")
        doc_layout = QGridLayout(doc_group)

        row = 0
        for key, name, max_s in SCORE_ITEMS:
            if key not in REASON_KEYS_DOC:
                continue
            self._add_score_row(doc_layout, row, key, name, max_s)
            row += 1

        layout.addWidget(doc_group)

        # Totals display
        totals_layout = QHBoxLayout()
        self.lbl_prog_total = QLabel("程式: 0/85")
        self.lbl_prog_total.setStyleSheet("font-weight: bold; font-size: 13px;")
        self.lbl_doc_total = QLabel("文件: 0/15")
        self.lbl_doc_total.setStyleSheet("font-weight: bold; font-size: 13px;")
        self.lbl_grand_total = QLabel("總分: 0/100")
        self.lbl_grand_total.setStyleSheet("font-weight: bold; font-size: 15px; color: #E65100;")
        totals_layout.addWidget(self.lbl_prog_total)
        totals_layout.addWidget(self.lbl_doc_total)
        totals_layout.addWidget(self.lbl_grand_total)
        layout.addLayout(totals_layout)

    def _add_score_row(self, grid: QGridLayout, row: int, key: str, name: str, max_s: int):
        # Label
        lbl = QLabel(f"{name} ({max_s})")
        grid.addWidget(lbl, row * 2, 0)

        # Slider
        slider = QSlider(Qt.Orientation.Horizontal)
        slider.setMinimum(0)
        slider.setMaximum(max_s)
        slider.setValue(0)
        grid.addWidget(slider, row * 2, 1)

        # SpinBox
        spin = QSpinBox()
        spin.setMinimum(0)
        spin.setMaximum(max_s)
        spin.setValue(0)
        spin.setFixedWidth(55)
        grid.addWidget(spin, row * 2, 2)

        # Reason text
        reason_edit = QTextEdit()
        reason_edit.setMaximumHeight(36)
        reason_edit.setPlaceholderText(f"{name} 扣分原因（選填）")
        grid.addWidget(reason_edit, row * 2 + 1, 0, 1, 3)

        # Connect signals
        slider.valueChanged.connect(lambda val, s=spin: self._sync_spin(s, val))
        spin.valueChanged.connect(lambda val, s=slider: self._sync_slider(s, val))
        slider.valueChanged.connect(self._on_score_changed)
        reason_edit.textChanged.connect(self._on_score_changed)

        self.sliders[key] = slider
        self.spinboxes[key] = spin
        self.reason_edits[key] = reason_edit

    def _sync_spin(self, spin: QSpinBox, val: int):
        if not self._updating:
            self._updating = True
            spin.setValue(val)
            self._updating = False

    def _sync_slider(self, slider: QSlider, val: int):
        if not self._updating:
            self._updating = True
            slider.setValue(val)
            self._updating = False

    def _on_score_changed(self):
        if self._updating:
            return
        # Update totals
        prog = sum(self.spinboxes[k].value() for k in REASON_KEYS_PROG)
        doc = sum(self.spinboxes[k].value() for k in REASON_KEYS_DOC)
        total = prog + doc

        self.lbl_prog_total.setText(f"程式: {prog}/85")
        self.lbl_doc_total.setText(f"文件: {doc}/15")
        self.lbl_grand_total.setText(f"總分: {total}/100")

        # Color coding
        if total >= 60:
            self.lbl_grand_total.setStyleSheet("font-weight: bold; font-size: 15px; color: #2E7D32;")
        else:
            self.lbl_grand_total.setStyleSheet("font-weight: bold; font-size: 15px; color: #C62828;")

        self.scores_changed.emit()

    def get_breakdown(self) -> Breakdown:
        return Breakdown(
            planning=self.spinboxes["planning"].value(),
            other_doc=self.spinboxes["other_doc"].value(),
            completeness=self.spinboxes["completeness"].value(),
            creativity=self.spinboxes["creativity"].value(),
            interactivity=self.spinboxes["interactivity"].value(),
        )

    def get_reasons(self) -> dict:
        reasons = {}
        for key in REASON_KEYS_PROG:
            text = self.reason_edits[key].toPlainText().strip()
            if text:
                reasons[key] = text
        return reasons

    def get_doc_reasons(self) -> dict:
        doc_reasons = {}
        for key in REASON_KEYS_DOC:
            text = self.reason_edits[key].toPlainText().strip()
            if text:
                doc_reasons[key] = text
        return doc_reasons

    def set_scores(self, breakdown: Breakdown, reasons: dict = None, doc_reasons: dict = None):
        """Populate the panel from a Contestant's data."""
        self._updating = True
        bd = breakdown.to_dict()
        for key, name, max_s in SCORE_ITEMS:
            val = bd.get(key, 0)
            self.sliders[key].setValue(val)
            self.spinboxes[key].setValue(val)

        if reasons is None:
            reasons = {}
        if doc_reasons is None:
            doc_reasons = {}

        for key in REASON_KEYS_PROG:
            self.reason_edits[key].setPlainText(reasons.get(key, ""))
        for key in REASON_KEYS_DOC:
            self.reason_edits[key].setPlainText(doc_reasons.get(key, ""))

        self._updating = False
        self._on_score_changed()

    def clear_scores(self):
        self._updating = True
        for key in self.sliders:
            self.sliders[key].setValue(0)
            self.spinboxes[key].setValue(0)
            self.reason_edits[key].setPlainText("")
        self._updating = False
        self.lbl_prog_total.setText("程式: 0/85")
        self.lbl_doc_total.setText("文件: 0/15")
        self.lbl_grand_total.setText("總分: 0/100")
