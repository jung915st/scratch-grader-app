"""
Top-right panel: SB3 analysis display.
Shows sprites, blocks, features, and categories for the selected contestant.
"""
from PySide6.QtWidgets import (
    QWidget, QVBoxLayout, QHBoxLayout, QLabel, QTextEdit, QGroupBox,
    QGridLayout,
)
from PySide6.QtCore import Qt

from src.models.contestant import Contestant


class AnalysisPanel(QWidget):
    """Displays .sb3 analysis results and doc text for a contestant."""

    def __init__(self, parent=None):
        super().__init__(parent)
        self._setup_ui()

    def _setup_ui(self):
        layout = QVBoxLayout(self)
        layout.setContentsMargins(4, 4, 4, 4)

        # SB3 Analysis Group
        sb3_group = QGroupBox("SB3 程式分析")
        sb3_layout = QVBoxLayout(sb3_group)

        # Stats grid
        self.stats_grid = QGridLayout()
        self.lbl_sprites = QLabel("—")
        self.lbl_blocks = QLabel("—")
        self.lbl_scripts = QLabel("—")
        self.lbl_costumes = QLabel("—")
        self.lbl_sounds = QLabel("—")
        self.lbl_variables = QLabel("—")

        labels = [
            ("角色數", self.lbl_sprites),
            ("積木總數", self.lbl_blocks),
            ("腳本數", self.lbl_scripts),
            ("造型數", self.lbl_costumes),
            ("音效數", self.lbl_sounds),
            ("變數數", self.lbl_variables),
        ]
        for i, (text, widget) in enumerate(labels):
            row, col = divmod(i, 3)
            self.stats_grid.addWidget(QLabel(f"{text}:"), row, col * 2)
            widget.setStyleSheet("font-weight: bold; color: #2196F3;")
            self.stats_grid.addWidget(widget, row, col * 2 + 1)

        sb3_layout.addLayout(self.stats_grid)

        # Features
        self.features_label = QLabel("功能特徵: —")
        self.features_label.setWordWrap(True)
        sb3_layout.addWidget(self.features_label)

        # Categories
        self.categories_label = QLabel("積木分類: —")
        self.categories_label.setWordWrap(True)
        sb3_layout.addWidget(self.categories_label)

        layout.addWidget(sb3_group)

        # Doc text group
        doc_group = QGroupBox("說明文件內容")
        doc_layout = QVBoxLayout(doc_group)
        self.doc_text = QTextEdit()
        self.doc_text.setReadOnly(True)
        self.doc_text.setMaximumHeight(120)
        self.doc_text.setPlaceholderText("尚未載入說明文件")
        doc_layout.addWidget(self.doc_text)
        layout.addWidget(doc_group)

    def update_display(self, contestant: Contestant):
        """Update the panel with data from the selected contestant."""
        analysis = contestant.sb3_analysis

        if analysis and analysis.get("valid"):
            summary = analysis.get("summary", {})
            self.lbl_sprites.setText(str(summary.get("total_sprites", 0)))
            self.lbl_blocks.setText(str(summary.get("total_blocks", 0)))
            self.lbl_scripts.setText(str(summary.get("total_scripts", 0)))
            self.lbl_costumes.setText(str(summary.get("total_costumes", 0)))
            self.lbl_sounds.setText(str(summary.get("total_sounds", 0)))
            self.lbl_variables.setText(str(summary.get("variable_count", 0)))

            # Features
            features = summary.get("features", {})
            active = [k.replace("has_", "") for k, v in features.items() if v]
            self.features_label.setText(
                f"功能特徵: {', '.join(active) if active else '無'}"
            )

            # Categories
            cats = summary.get("categories", {})
            cat_str = "  ".join(f"{k}:{v}" for k, v in cats.items())
            self.categories_label.setText(f"積木分類: {cat_str}")
        else:
            for lbl in [self.lbl_sprites, self.lbl_blocks, self.lbl_scripts,
                        self.lbl_costumes, self.lbl_sounds, self.lbl_variables]:
                lbl.setText("—")
            error = analysis.get("error", "未載入") if analysis else "未載入 SB3"
            self.features_label.setText(f"功能特徵: {error}")
            self.categories_label.setText("積木分類: —")

        # Doc text
        if contestant.doc_text:
            self.doc_text.setPlainText(contestant.doc_text[:3000])
        else:
            self.doc_text.setPlainText("")

    def clear_display(self):
        for lbl in [self.lbl_sprites, self.lbl_blocks, self.lbl_scripts,
                    self.lbl_costumes, self.lbl_sounds, self.lbl_variables]:
            lbl.setText("—")
        self.features_label.setText("功能特徵: —")
        self.categories_label.setText("積木分類: —")
        self.doc_text.setPlainText("")
