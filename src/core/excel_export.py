"""
Excel export module — writes scores into the competition Excel template.

Output format: 6 columns
  A: 排序  B: 編號  C: 說明文件(15%)  D: 功能(程式)(85%)  E: 成績欄位  F: 註記
"""
import json
import os
from typing import List

from openpyxl import load_workbook, Workbook
from openpyxl.styles import Font, Alignment, Border, Side

from src.models.contestant import Contestant
from src.core.scoring_engine import generate_note, determine_rule


def export_scores(
    template_path: str,
    contestants: List[Contestant],
    output_path: str,
) -> dict:
    """
    Write scores into the Excel template and save.
    Returns a result dict with success status and stats.
    """
    id_to_contestant = {c.id: c for c in contestants}

    wb = load_workbook(template_path)
    ws = wb.active

    # Styling
    header_font = Font(bold=True, size=11)
    header_align = Alignment(horizontal="center", vertical="center", wrap_text=True)
    center_align = Alignment(horizontal="center", vertical="center")
    wrap_align = Alignment(wrap_text=True, vertical="center")
    thin_border = Border(
        left=Side(style="thin"), right=Side(style="thin"),
        top=Side(style="thin"), bottom=Side(style="thin"),
    )

    # Insert 2 columns after B (編號)
    ws.insert_cols(3, 2)

    # Write headers
    headers = {
        "A1": "排序",
        "B1": "編號",
        "C1": "說明文件\n(15%)",
        "D1": "功能(程式)\n(85%)",
        "E1": "成績欄位",
        "F1": "註記",
    }
    for cell_ref, text in headers.items():
        cell = ws[cell_ref]
        cell.value = text
        cell.font = header_font
        cell.alignment = header_align
        cell.border = thin_border

    ws.column_dimensions["A"].width = 6
    ws.column_dimensions["B"].width = 10
    ws.column_dimensions["C"].width = 14
    ws.column_dimensions["D"].width = 14
    ws.column_dimensions["E"].width = 12
    ws.column_dimensions["F"].width = 80

    matched = 0
    unmatched_ids = []

    for row in range(2, ws.max_row + 1):
        cell_val = ws.cell(row=row, column=2).value
        if cell_val is None:
            continue
        row_id = str(int(cell_val) if isinstance(cell_val, float) else cell_val).strip()

        ws.cell(row=row, column=1).border = thin_border
        ws.cell(row=row, column=2).border = thin_border

        if row_id not in id_to_contestant:
            unmatched_ids.append(row_id)
            continue

        c = id_to_contestant[row_id]
        bd = c.breakdown

        # C: 說明文件
        cell_c = ws.cell(row=row, column=3, value=bd.doc_score)
        cell_c.alignment = center_align
        cell_c.border = thin_border

        # D: 功能(程式)
        cell_d = ws.cell(row=row, column=4, value=bd.prog_score)
        cell_d.alignment = center_align
        cell_d.border = thin_border

        # E: 成績欄位（總分）
        cell_e = ws.cell(row=row, column=5, value=c.total)
        cell_e.alignment = center_align
        cell_e.border = thin_border

        # F: 註記
        note = c.note
        if not note:
            note = generate_note(bd, c.reasons, c.doc_reasons)
        if note:
            cell_f = ws.cell(row=row, column=6, value=note)
            cell_f.alignment = wrap_align
            cell_f.border = thin_border

        matched += 1

    wb.save(output_path)
    return {
        "success": True,
        "matched": matched,
        "total_rows": ws.max_row - 1,
        "unmatched_ids": unmatched_ids,
        "output": output_path,
    }


def save_scores_json(contestants: List[Contestant], output_path: str):
    """Save all scores to a JSON file."""
    data = {"scores": [c.to_dict() for c in contestants]}
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def load_scores_json(filepath: str) -> List[Contestant]:
    """Load scores from a JSON file."""
    with open(filepath, "r", encoding="utf-8") as f:
        data = json.load(f)
    return [Contestant.from_dict(s) for s in data.get("scores", [])]
