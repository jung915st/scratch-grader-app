# -*- mode: python ; coding: utf-8 -*-
"""
PyInstaller spec file for Scratch Grader Desktop Application.

Build command (from project root):
    pyinstaller build/scratch-grader.spec

Output: dist/ScratchGrader/ScratchGrader.exe (one-folder mode)
"""
import sys
import os

block_cipher = None

# Project root (one level up from build/)
project_root = os.path.dirname(os.path.dirname(os.path.abspath(SPECPATH)))

a = Analysis(
    [os.path.join(project_root, 'src', 'main.py')],
    pathex=[project_root],
    binaries=[],
    datas=[],
    hiddenimports=[
        'PySide6.QtCore',
        'PySide6.QtGui',
        'PySide6.QtWidgets',
        'openpyxl',
        'odf',
        'odf.opendocument',
        'odf.teletype',
        'odf.text',
        'docx',
        'fitz',  # PyMuPDF
    ],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[
        'tkinter',
        'matplotlib',
        'numpy',
        'scipy',
        'pandas',
        'PIL',
        'pytest',
    ],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='ScratchGrader',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=False,  # No console window (GUI app)
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    # icon=os.path.join(project_root, 'resources', 'icon.ico'),
)

coll = COLLECT(
    exe,
    a.binaries,
    a.zipfiles,
    a.datas,
    strip=False,
    upx=True,
    upx_exclude=[],
    name='ScratchGrader',
)
