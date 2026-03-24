"""
Scratch Grader Desktop Application — Entry Point.
"""
import sys
import os

# Ensure src package is importable when running as script
if getattr(sys, 'frozen', False):
    # Running as PyInstaller bundle
    base_dir = sys._MEIPASS
else:
    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

if base_dir not in sys.path:
    sys.path.insert(0, base_dir)

from PySide6.QtWidgets import QApplication
from PySide6.QtGui import QFont
from PySide6.QtCore import QLocale

from src.gui.main_window import MainWindow


def main():
    app = QApplication(sys.argv)

    # Set application metadata
    app.setApplicationName("Scratch 競賽評分系統")
    app.setApplicationVersion("1.0.0")
    app.setOrganizationName("ScratchGrader")

    # Set default font for Chinese characters
    font = QFont("Microsoft JhengHei", 10)
    font.setStyleHint(QFont.StyleHint.SansSerif)
    app.setFont(font)

    # Apply a clean style
    app.setStyleSheet("""
        QMainWindow { background: #FAFAFA; }
        QGroupBox {
            font-weight: bold;
            border: 1px solid #BDBDBD;
            border-radius: 4px;
            margin-top: 8px;
            padding-top: 12px;
        }
        QGroupBox::title {
            subcontrol-origin: margin;
            left: 8px;
            padding: 0 4px;
        }
        QPushButton {
            background: #1976D2;
            color: white;
            border: none;
            border-radius: 3px;
            padding: 6px 12px;
            font-weight: bold;
        }
        QPushButton:hover { background: #1565C0; }
        QPushButton:pressed { background: #0D47A1; }
        QSlider::groove:horizontal {
            height: 6px;
            background: #E0E0E0;
            border-radius: 3px;
        }
        QSlider::handle:horizontal {
            background: #1976D2;
            width: 16px;
            height: 16px;
            margin: -5px 0;
            border-radius: 8px;
        }
        QSlider::sub-page:horizontal {
            background: #42A5F5;
            border-radius: 3px;
        }
        QTableWidget {
            gridline-color: #E0E0E0;
            selection-background-color: #BBDEFB;
        }
        QHeaderView::section {
            background: #E3F2FD;
            padding: 4px;
            border: 1px solid #BDBDBD;
            font-weight: bold;
        }
        QStatusBar { background: #E8EAF6; }
    """)

    window = MainWindow()
    window.show()

    sys.exit(app.exec())


if __name__ == "__main__":
    main()
