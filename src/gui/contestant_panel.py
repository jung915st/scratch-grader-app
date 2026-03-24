"""
Left panel: Contestant list with load buttons.
Displays all contestants with their ID, total score, and grading status.
"""
import os
import glob
from typing import List, Optional

from PySide6.QtWidgets import (
    QWidget, QVBoxLayout, QHBoxLayout, QPushButton, QTableWidget,
    QTableWidgetItem, QHeaderView, QFileDialog, QLabel, QMessageBox,
)
from PySide6.QtCore import Signal, Qt
from PySide6.QtGui import QColor

from src.models.contestant import Contestant, Breakdown
from src.core.sb3_analyzer import analyze_sb3
from src.core.doc_reader import read_document
from src.core.excel_export import load_scores_json


class ContestantPanel(QWidget):
    """Left panel showing contestant list and file loading controls."""

    contestant_selected = Signal(int)  # emits index in contestants list
    contestants_loaded = Signal()

    def __init__(self, parent=None):
        super().__init__(parent)
        self.contestants: List[Contestant] = []
        self._setup_ui()

    def _setup_ui(self):
        layout = QVBoxLayout(self)
        layout.setContentsMargins(4, 4, 4, 4)

        # Title
        title = QLabel("參賽者列表")
        title.setStyleSheet("font-weight: bold; font-size: 14px;")
        layout.addWidget(title)

        # Contestant table
        self.table = QTableWidget()
        self.table.setColumnCount(4)
        self.table.setHorizontalHeaderLabels(["編號", "總分", "文件", "程式"])
        self.table.horizontalHeader().setSectionResizeMode(0, QHeaderView.ResizeMode.Stretch)
        self.table.horizontalHeader().setSectionResizeMode(1, QHeaderView.ResizeMode.Fixed)
        self.table.horizontalHeader().setSectionResizeMode(2, QHeaderView.ResizeMode.Fixed)
        self.table.horizontalHeader().setSectionResizeMode(3, QHeaderView.ResizeMode.Fixed)
        self.table.setColumnWidth(1, 50)
        self.table.setColumnWidth(2, 40)
        self.table.setColumnWidth(3, 40)
        self.table.setSelectionBehavior(QTableWidget.SelectionBehavior.SelectRows)
        self.table.setSelectionMode(QTableWidget.SelectionMode.SingleSelection)
        self.table.cellClicked.connect(self._on_row_clicked)
        layout.addWidget(self.table)

        # Buttons
        btn_layout = QVBoxLayout()

        btn_sb3 = QPushButton("載入 SB3 資料夾")
        btn_sb3.clicked.connect(self._load_sb3_folder)
        btn_layout.addWidget(btn_sb3)

        btn_doc = QPushButton("載入說明文件資料夾")
        btn_doc.clicked.connect(self._load_doc_folder)
        btn_layout.addWidget(btn_doc)

        btn_excel = QPushButton("載入 Excel 範本")
        btn_excel.clicked.connect(self._load_excel_template)
        btn_layout.addWidget(btn_excel)

        btn_json = QPushButton("載入 scores.json")
        btn_json.clicked.connect(self._load_scores_json)
        btn_layout.addWidget(btn_json)

        row2 = QHBoxLayout()
        btn_save = QPushButton("儲存 JSON")
        btn_save.clicked.connect(self._save_scores_json)
        row2.addWidget(btn_save)

        btn_export = QPushButton("匯出 Excel")
        btn_export.clicked.connect(self._export_excel)
        row2.addWidget(btn_export)
        btn_layout.addLayout(row2)

        layout.addLayout(btn_layout)

        # Status
        self.status_label = QLabel("尚未載入")
        layout.addWidget(self.status_label)

        # Store paths
        self.excel_template_path: Optional[str] = None

    def _on_row_clicked(self, row, col):
        if 0 <= row < len(self.contestants):
            self.contestant_selected.emit(row)

    def _load_sb3_folder(self):
        folder = QFileDialog.getExistingDirectory(self, "選擇 SB3 檔案資料夾")
        if not folder:
            return

        sb3_files = glob.glob(os.path.join(folder, "*.sb3"))
        if not sb3_files:
            QMessageBox.warning(self, "找不到檔案", "該資料夾中沒有 .sb3 檔案")
            return

        # Create or update contestants
        existing_ids = {c.id: i for i, c in enumerate(self.contestants)}

        for sb3_path in sb3_files:
            file_id = os.path.splitext(os.path.basename(sb3_path))[0]
            analysis = analyze_sb3(sb3_path)

            if file_id in existing_ids:
                idx = existing_ids[file_id]
                self.contestants[idx].sb3_path = sb3_path
                self.contestants[idx].sb3_analysis = analysis
            else:
                c = Contestant(id=file_id, sb3_path=sb3_path, sb3_analysis=analysis)
                self.contestants.append(c)
                existing_ids[file_id] = len(self.contestants) - 1

        self._refresh_table()
        self.contestants_loaded.emit()
        self.status_label.setText(f"已載入 {len(sb3_files)} 個 SB3 檔案")

    def _load_doc_folder(self):
        folder = QFileDialog.getExistingDirectory(self, "選擇說明文件資料夾")
        if not folder:
            return

        doc_exts = ("*.odt", "*.docx", "*.pdf", "*.txt")
        doc_files = []
        for ext in doc_exts:
            doc_files.extend(glob.glob(os.path.join(folder, ext)))

        if not doc_files:
            QMessageBox.warning(self, "找不到檔案", "該資料夾中沒有支援的說明文件")
            return

        existing_ids = {c.id: i for i, c in enumerate(self.contestants)}
        matched = 0

        for doc_path in doc_files:
            file_id = os.path.splitext(os.path.basename(doc_path))[0]
            if file_id in existing_ids:
                idx = existing_ids[file_id]
                self.contestants[idx].doc_path = doc_path
                self.contestants[idx].doc_text = read_document(doc_path)
                matched += 1
            else:
                c = Contestant(id=file_id, doc_path=doc_path, doc_text=read_document(doc_path))
                self.contestants.append(c)
                existing_ids[file_id] = len(self.contestants) - 1
                matched += 1

        self._refresh_table()
        self.status_label.setText(f"已配對 {matched} 個說明文件")

    def _load_excel_template(self):
        path, _ = QFileDialog.getOpenFileName(
            self, "選擇 Excel 範本", "", "Excel Files (*.xlsx)"
        )
        if path:
            self.excel_template_path = path
            self.status_label.setText(f"Excel 範本: {os.path.basename(path)}")

    def _load_scores_json(self):
        path, _ = QFileDialog.getOpenFileName(
            self, "選擇 scores.json", "", "JSON Files (*.json)"
        )
        if not path:
            return

        try:
            loaded = load_scores_json(path)
            existing_ids = {c.id: i for i, c in enumerate(self.contestants)}

            for lc in loaded:
                if lc.id in existing_ids:
                    idx = existing_ids[lc.id]
                    # Merge: keep sb3/doc data, update scores
                    self.contestants[idx].breakdown = lc.breakdown
                    self.contestants[idx].reasons = lc.reasons
                    self.contestants[idx].doc_reasons = lc.doc_reasons
                    self.contestants[idx].note = lc.note
                else:
                    self.contestants.append(lc)
                    existing_ids[lc.id] = len(self.contestants) - 1

            self._refresh_table()
            self.contestants_loaded.emit()
            self.status_label.setText(f"已載入 {len(loaded)} 筆評分資料")
        except Exception as e:
            QMessageBox.critical(self, "載入失敗", str(e))

    def _save_scores_json(self):
        from src.core.excel_export import save_scores_json
        path, _ = QFileDialog.getSaveFileName(
            self, "儲存 scores.json", "scores.json", "JSON Files (*.json)"
        )
        if path:
            save_scores_json(self.contestants, path)
            self.status_label.setText(f"已儲存 {len(self.contestants)} 筆至 {os.path.basename(path)}")

    def _export_excel(self):
        if not self.excel_template_path:
            QMessageBox.warning(self, "缺少範本", "請先載入 Excel 範本檔案")
            return

        path, _ = QFileDialog.getSaveFileName(
            self, "匯出 Excel", "成績匯入結果.xlsx", "Excel Files (*.xlsx)"
        )
        if not path:
            return

        try:
            from src.core.excel_export import export_scores
            result = export_scores(self.excel_template_path, self.contestants, path)
            msg = f"匯出完成：{result['matched']} 筆已配對"
            if result["unmatched_ids"]:
                msg += f"\n未配對編號：{', '.join(result['unmatched_ids'])}"
            QMessageBox.information(self, "匯出成功", msg)
            self.status_label.setText(f"已匯出至 {os.path.basename(path)}")
        except Exception as e:
            QMessageBox.critical(self, "匯出失敗", str(e))

    def _refresh_table(self):
        self.contestants.sort(key=lambda c: c.id)
        self.table.setRowCount(len(self.contestants))

        for i, c in enumerate(self.contestants):
            # ID
            id_item = QTableWidgetItem(c.id)
            id_item.setFlags(id_item.flags() & ~Qt.ItemFlag.ItemIsEditable)
            self.table.setItem(i, 0, id_item)

            # Total score
            total_item = QTableWidgetItem(str(c.total))
            total_item.setTextAlignment(Qt.AlignmentFlag.AlignCenter)
            total_item.setFlags(total_item.flags() & ~Qt.ItemFlag.ItemIsEditable)
            if c.total > 0:
                if c.total >= 60:
                    total_item.setBackground(QColor(200, 255, 200))
                else:
                    total_item.setBackground(QColor(255, 220, 200))
            self.table.setItem(i, 1, total_item)

            # Doc status
            doc_item = QTableWidgetItem("✓" if c.doc_path else "—")
            doc_item.setTextAlignment(Qt.AlignmentFlag.AlignCenter)
            doc_item.setFlags(doc_item.flags() & ~Qt.ItemFlag.ItemIsEditable)
            self.table.setItem(i, 2, doc_item)

            # SB3 status
            sb3_item = QTableWidgetItem("✓" if c.sb3_path else "—")
            sb3_item.setTextAlignment(Qt.AlignmentFlag.AlignCenter)
            sb3_item.setFlags(sb3_item.flags() & ~Qt.ItemFlag.ItemIsEditable)
            self.table.setItem(i, 3, sb3_item)

    def get_selected_index(self) -> int:
        rows = self.table.selectionModel().selectedRows()
        if rows:
            return rows[0].row()
        return -1
