"""
Main application window — assembles all panels into the 4-panel layout.
"""
from PySide6.QtWidgets import (
    QMainWindow, QWidget, QHBoxLayout, QVBoxLayout, QSplitter,
    QMenuBar, QMenu, QMessageBox, QStatusBar, QFileDialog,
)
from PySide6.QtCore import Qt
from PySide6.QtGui import QAction

from src.gui.contestant_panel import ContestantPanel
from src.gui.analysis_panel import AnalysisPanel
from src.gui.scoring_panel import ScoringPanel
from src.gui.note_panel import NotePanel
from src.core.scoring_engine import generate_note, determine_rule


class MainWindow(QMainWindow):
    """Main application window with 4-panel layout."""

    def __init__(self):
        super().__init__()
        self.setWindowTitle("Scratch 競賽評分系統")
        self.setMinimumSize(1100, 700)
        self._current_index = -1
        self._setup_ui()
        self._setup_menu()
        self._connect_signals()

    def _setup_ui(self):
        central = QWidget()
        self.setCentralWidget(central)
        main_layout = QHBoxLayout(central)
        main_layout.setContentsMargins(4, 4, 4, 4)

        # Main splitter: left panel | right panels
        splitter = QSplitter(Qt.Orientation.Horizontal)

        # Left: contestant list
        self.contestant_panel = ContestantPanel()
        self.contestant_panel.setMinimumWidth(220)
        self.contestant_panel.setMaximumWidth(350)
        splitter.addWidget(self.contestant_panel)

        # Right: vertical stack of analysis + scoring + note
        right_widget = QWidget()
        right_layout = QVBoxLayout(right_widget)
        right_layout.setContentsMargins(0, 0, 0, 0)

        # Right splitter: analysis top | scoring+note bottom
        right_splitter = QSplitter(Qt.Orientation.Vertical)

        self.analysis_panel = AnalysisPanel()
        right_splitter.addWidget(self.analysis_panel)

        # Scoring + Note in a combined widget
        score_note_widget = QWidget()
        score_note_layout = QVBoxLayout(score_note_widget)
        score_note_layout.setContentsMargins(0, 0, 0, 0)

        self.scoring_panel = ScoringPanel()
        score_note_layout.addWidget(self.scoring_panel)

        self.note_panel = NotePanel()
        score_note_layout.addWidget(self.note_panel)

        right_splitter.addWidget(score_note_widget)
        right_splitter.setStretchFactor(0, 2)
        right_splitter.setStretchFactor(1, 3)

        right_layout.addWidget(right_splitter)
        splitter.addWidget(right_widget)

        splitter.setStretchFactor(0, 1)
        splitter.setStretchFactor(1, 3)

        main_layout.addWidget(splitter)

        # Status bar
        self.statusBar().showMessage("就緒 — 請載入 SB3 資料夾或 scores.json 開始評分")

    def _setup_menu(self):
        menubar = self.menuBar()

        # File menu
        file_menu = menubar.addMenu("檔案(&F)")

        act_load_sb3 = QAction("載入 SB3 資料夾...", self)
        act_load_sb3.triggered.connect(self.contestant_panel._load_sb3_folder)
        file_menu.addAction(act_load_sb3)

        act_load_doc = QAction("載入說明文件資料夾...", self)
        act_load_doc.triggered.connect(self.contestant_panel._load_doc_folder)
        file_menu.addAction(act_load_doc)

        file_menu.addSeparator()

        act_load_json = QAction("載入 scores.json...", self)
        act_load_json.triggered.connect(self.contestant_panel._load_scores_json)
        file_menu.addAction(act_load_json)

        act_save_json = QAction("儲存 scores.json...", self)
        act_save_json.triggered.connect(self.contestant_panel._save_scores_json)
        file_menu.addAction(act_save_json)

        file_menu.addSeparator()

        act_load_excel = QAction("載入 Excel 範本...", self)
        act_load_excel.triggered.connect(self.contestant_panel._load_excel_template)
        file_menu.addAction(act_load_excel)

        act_export = QAction("匯出成績 Excel...", self)
        act_export.triggered.connect(self.contestant_panel._export_excel)
        file_menu.addAction(act_export)

        file_menu.addSeparator()

        act_quit = QAction("離開(&Q)", self)
        act_quit.triggered.connect(self.close)
        file_menu.addAction(act_quit)

        # Help menu
        help_menu = menubar.addMenu("說明(&H)")
        act_about = QAction("關於...", self)
        act_about.triggered.connect(self._show_about)
        help_menu.addAction(act_about)

    def _connect_signals(self):
        # Contestant selection → update right panels
        self.contestant_panel.contestant_selected.connect(self._on_contestant_selected)

        # Score changes → update note + save back to model
        self.scoring_panel.scores_changed.connect(self._on_scores_changed)

        # Note panel regenerate button
        self.note_panel.set_regenerate_callback(self._regenerate_note)

        # Note manual edit → save back to model
        self.note_panel.note_changed.connect(self._on_note_changed)

    def _on_contestant_selected(self, index: int):
        # Save current contestant before switching
        self._save_current_to_model()

        self._current_index = index
        contestants = self.contestant_panel.contestants

        if 0 <= index < len(contestants):
            c = contestants[index]
            self.analysis_panel.update_display(c)
            self.scoring_panel.set_scores(c.breakdown, c.reasons, c.doc_reasons)
            if c.note:
                self.note_panel.set_note_text(c.note)
            else:
                self._regenerate_note()
            self.statusBar().showMessage(f"編號 {c.id} — 總分 {c.total}")
        else:
            self.analysis_panel.clear_display()
            self.scoring_panel.clear_scores()
            self.note_panel.set_note_text("")

    def _on_scores_changed(self):
        """Called when sliders/spinboxes change. Auto-regenerate note."""
        self._regenerate_note()

    def _regenerate_note(self):
        """Generate note from current scoring panel values."""
        bd = self.scoring_panel.get_breakdown()
        reasons = self.scoring_panel.get_reasons()
        doc_reasons = self.scoring_panel.get_doc_reasons()
        self.note_panel.update_note(bd, reasons, doc_reasons)

    def _on_note_changed(self, text: str):
        """Save note text back to model when manually edited."""
        self._save_current_to_model()

    def _save_current_to_model(self):
        """Write current panel state back to the contestant model."""
        contestants = self.contestant_panel.contestants
        if 0 <= self._current_index < len(contestants):
            c = contestants[self._current_index]
            c.breakdown = self.scoring_panel.get_breakdown()
            c.reasons = self.scoring_panel.get_reasons()
            c.doc_reasons = self.scoring_panel.get_doc_reasons()
            c.note = self.note_panel.get_note_text()
            # Refresh table to show updated total
            self.contestant_panel._refresh_table()

    def _show_about(self):
        QMessageBox.about(
            self,
            "關於 Scratch 競賽評分系統",
            "Scratch 程式設計競賽評分桌面應用程式\n\n"
            "版本: 1.0.0\n\n"
            "功能:\n"
            "• 批次載入 .sb3 程式檔案並自動分析\n"
            "• 載入 ODT/DOCX/PDF 說明文件\n"
            "• 5 項子評分（功能完整性、創意、互動性、程序規劃、其他）\n"
            "• 自動產生註記（規則 A-E，100 字限制）\n"
            "• 匯出成績 Excel",
        )

    def closeEvent(self, event):
        """Save current contestant before closing."""
        self._save_current_to_model()
        event.accept()
