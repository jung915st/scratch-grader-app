"""
Bottom-right panel: Auto-generated note with rule indicator and char counter.
Note is editable but auto-regenerates when scores change.
"""
from PySide6.QtWidgets import (
    QWidget, QVBoxLayout, QHBoxLayout, QLabel, QTextEdit,
    QPushButton, QGroupBox,
)
from PySide6.QtCore import Signal

from src.models.contestant import Breakdown
from src.core.scoring_engine import generate_note, determine_rule, get_rule_description


class NotePanel(QWidget):
    """Note display/editor panel with auto-generation controls."""

    note_changed = Signal(str)

    def __init__(self, parent=None):
        super().__init__(parent)
        self._auto_mode = True
        self._setup_ui()

    def _setup_ui(self):
        layout = QVBoxLayout(self)
        layout.setContentsMargins(4, 4, 4, 4)

        group = QGroupBox("註記")
        group_layout = QVBoxLayout(group)

        # Info row: rule + char count
        info_row = QHBoxLayout()
        self.rule_label = QLabel("規則: —")
        self.rule_label.setStyleSheet("font-weight: bold;")
        info_row.addWidget(self.rule_label)

        info_row.addStretch()

        self.char_label = QLabel("字數: 0/100")
        info_row.addWidget(self.char_label)
        group_layout.addLayout(info_row)

        # Note text editor
        self.note_edit = QTextEdit()
        self.note_edit.setMaximumHeight(80)
        self.note_edit.setPlaceholderText("註記內容（自動產生或手動編輯）")
        self.note_edit.textChanged.connect(self._on_text_changed)
        group_layout.addWidget(self.note_edit)

        # Buttons
        btn_row = QHBoxLayout()
        self.btn_auto = QPushButton("自動產生")
        self.btn_auto.clicked.connect(self._request_regenerate)
        btn_row.addWidget(self.btn_auto)

        self.btn_clear = QPushButton("清除")
        self.btn_clear.clicked.connect(self._clear_note)
        btn_row.addWidget(self.btn_clear)

        self.auto_label = QLabel("✓ 自動模式")
        self.auto_label.setStyleSheet("color: green; font-size: 11px;")
        btn_row.addWidget(self.auto_label)

        btn_row.addStretch()
        group_layout.addLayout(btn_row)

        layout.addWidget(group)

        # Store callback for regeneration
        self._regenerate_callback = None

    def _on_text_changed(self):
        text = self.note_edit.toPlainText()
        char_count = len(text)
        self.char_label.setText(f"字數: {char_count}/100")

        if char_count > 100:
            self.char_label.setStyleSheet("color: red; font-weight: bold;")
        else:
            self.char_label.setStyleSheet("")

        self.note_changed.emit(text)

    def _request_regenerate(self):
        if self._regenerate_callback:
            self._regenerate_callback()

    def _clear_note(self):
        self.note_edit.setPlainText("")

    def set_regenerate_callback(self, callback):
        """Set a callback function that regenerates the note from current scores."""
        self._regenerate_callback = callback

    def update_note(self, breakdown: Breakdown, reasons: dict, doc_reasons: dict):
        """Auto-generate and display note based on current scores."""
        rule = determine_rule(breakdown)
        self.rule_label.setText(f"規則: {rule} — {get_rule_description(rule)}")

        # Color the rule
        colors = {"A": "#4CAF50", "B": "#FF9800", "C": "#FF9800", "D": "#F44336", "E": "#F44336"}
        self.rule_label.setStyleSheet(f"font-weight: bold; color: {colors.get(rule, '#333')};")

        note = generate_note(breakdown, reasons, doc_reasons, rule)

        # Block signals to avoid recursive updates
        self.note_edit.blockSignals(True)
        self.note_edit.setPlainText(note)
        self.note_edit.blockSignals(False)

        # Update char count
        self._on_text_changed()

    def set_note_text(self, text: str):
        """Set note text directly (e.g., from loaded data)."""
        self.note_edit.blockSignals(True)
        self.note_edit.setPlainText(text)
        self.note_edit.blockSignals(False)
        self._on_text_changed()

    def get_note_text(self) -> str:
        return self.note_edit.toPlainText()
