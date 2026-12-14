"""Exporta as 14 colunas da folha de execução para Excel no runner do projeto."""
import csv
from datetime import date
from pathlib import Path
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

folder = Path("test-results")
with (folder / "execucao.csv").open(encoding="utf-8-sig", newline="") as stream:
    header, *rows = csv.reader(stream, delimiter=";")
if len(rows) != 96 or len({row[4] for row in rows}) != 96:
    raise ValueError("A matriz tem de conter os 96 casos distintos da especificação.")
book = Workbook()
sheet = book.active
sheet.title = "Matriz"
sheet.append(header)
for row in rows:
    if row[9]:
        row[9] = date.fromisoformat(row[9])
    lines = row[13].splitlines()
    if len(lines) > 4:
        row[13] = "\n".join(lines[:4]) + "\nConsultar o relatório da execução."
    sheet.append(row)
    i = sheet.max_row
    sheet.cell(i, 10).number_format = "yyyy-mm-dd"
    if row[12]:
        link = sheet.cell(i, 13)
        link.hyperlink = row[12]
        link.value = "Abrir execução"
        link.style = "Hyperlink"
    sheet.row_dimensions[i].height = min(390, max(85, 16 * (5 + len(row[3]) // 75)))
    state = sheet.cell(i, 9)
    colors = {"Passou":"DDEEDB","Falhou":"F9D7D5","Bloqueado":"FFEABD","Por executar":"EAEFF4"}
    state.fill = PatternFill("solid", fgColor=colors[row[8]])
for idx, width in enumerate([11,36,12,89,13,16,15,12,16,17,25,15,20,60], 1):
    sheet.column_dimensions[get_column_letter(idx)].width = width
for row in sheet.iter_rows():
    for cell in row:
        cell.alignment = Alignment(vertical="center", wrap_text=True)
for cell in sheet[1]:
    cell.font = Font(name="Calibri", bold=True, color="FFFFFF")
    cell.fill = PatternFill("solid", fgColor="243C58")
sheet.row_dimensions[1].height = 30
sheet.freeze_panes = "D2"
sheet.auto_filter.ref = sheet.dimensions
sheet.sheet_view.showGridLines = False
target = folder / "Matriz_ERPRMS.xlsx"
book.save(target)
check = load_workbook(target, read_only=True)
assert check.active.max_column == 14 and check.active.max_row == 97
check.close()
