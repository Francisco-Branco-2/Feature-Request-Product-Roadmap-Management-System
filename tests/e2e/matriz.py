"""Gera a matriz Excel com o resultado real de cada caso Playwright executado."""
import csv
import json
from datetime import date
from pathlib import Path

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

ROOT = Path(__file__).resolve().parents[2]
RESULTS = ROOT / "test-results"
CATALOG = Path(__file__).with_name("criterios.json")
HEADERS = [
    "ID US",
    "User Story",
    "ID CA",
    "Critério de Aceitação (Dado / Quando / Então)",
    "ID Teste",
    "Tipo de Teste",
    "Execução",
    "Prioridade",
    "Estado",
    "Data de execução",
    "Executado por",
    "ID Defeito",
    "Evidência / Link",
    "Observações",
]

with (RESULTS / "execucao.csv").open(encoding="utf-8-sig", newline="") as stream:
    header, *rows = csv.reader(stream, delimiter=";")
if header != HEADERS:
    raise ValueError("O CSV de execução não corresponde às 14 colunas da matriz.")

catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
expected_ids = [case["id"] for case in catalog]
actual_ids = [row[4] for row in rows]
if len(expected_ids) != 96 or actual_ids != expected_ids:
    raise ValueError("A matriz tem de conter, na ordem oficial, os 96 casos distintos.")
if any(row[8] not in {"Passou", "Falhou", "Bloqueado", "Por executar"} for row in rows):
    raise ValueError("A execução contém um estado não reconhecido.")

book = Workbook()
matrix = book.active
matrix.title = "Matriz"
matrix.append(HEADERS)
state_colors = {
    "Passou": "DDEEDB",
    "Falhou": "F9D7D5",
    "Bloqueado": "FFEABD",
    "Por executar": "EAEFF4",
}

for row in rows:
    if row[9]:
        row[9] = date.fromisoformat(row[9])
    matrix.append(row)
    row_index = matrix.max_row
    matrix.cell(row_index, 10).number_format = "yyyy-mm-dd"
    if row[12]:
        evidence = matrix.cell(row_index, 13)
        evidence.hyperlink = row[12]
        evidence.value = "Abrir execução"
        evidence.style = "Hyperlink"
    matrix.cell(row_index, 9).fill = PatternFill("solid", fgColor=state_colors[row[8]])
    matrix.row_dimensions[row_index].height = min(
        390,
        max(72, 15 * (5 + len(row[3]) // 75)),
    )

widths = [11, 36, 12, 89, 13, 16, 17, 12, 16, 17, 25, 15, 20, 60]
for index, width in enumerate(widths, start=1):
    matrix.column_dimensions[get_column_letter(index)].width = width
for row in matrix.iter_rows():
    for cell in row:
        cell.font = Font(name="Arial", size=10, bold=cell.row == 1, color="FFFFFF" if cell.row == 1 else "000000")
        cell.alignment = Alignment(vertical="center", wrap_text=True)
for cell in matrix[1]:
    cell.fill = PatternFill("solid", fgColor="243C58")
matrix.row_dimensions[1].height = 32
matrix.freeze_panes = "D2"
matrix.auto_filter.ref = matrix.dimensions
matrix.sheet_view.showGridLines = False

summary = book.create_sheet("Resumo")
summary.append(["Resumo da execução", ""])
summary.append(["Estado", "Casos", "Percentagem"])
for state in state_colors:
    summary.append([
        state,
        f'=COUNTIF(Matriz!$I$2:$I$97,A{summary.max_row + 1})',
        f'=IFERROR(B{summary.max_row + 1}/COUNTA(Matriz!$E$2:$E$97),0)',
    ])
summary["A8"] = "Fonte"
summary["B8"] = "Especificação oficial: tests/e2e/criterios.json (96 critérios de aceitação)."
summary["A9"] = "Regra de estado"
summary["B9"] = "Só casos executados pelo Playwright podem ser Passou, Falhou ou Bloqueado; os restantes ficam Por executar."
summary["A10"] = "Gerado em"
summary["B10"] = date.today()
summary["B10"].number_format = "yyyy-mm-dd"
summary.column_dimensions["A"].width = 28
summary.column_dimensions["B"].width = 100
summary.column_dimensions["C"].width = 18
summary.freeze_panes = "A3"
summary.sheet_view.showGridLines = False
for row in summary.iter_rows():
    for cell in row:
        cell.font = Font(name="Arial", size=10, bold=cell.row <= 2 or cell.column == 1)
        cell.alignment = Alignment(vertical="top", wrap_text=True)
for cell in summary[1]:
    cell.fill = PatternFill("solid", fgColor="243C58")
    cell.font = Font(name="Arial", size=12, bold=True, color="FFFFFF")
for cell in summary[2]:
    cell.fill = PatternFill("solid", fgColor="D9E2F3")
for row_index in range(3, 7):
    summary.cell(row_index, 3).number_format = "0.0%"

target = RESULTS / "Matriz_ERPRMS.xlsx"
book.save(target)
check = load_workbook(target, read_only=False, data_only=False)
assert check["Matriz"].max_column == 14 and check["Matriz"].max_row == 97
assert check["Resumo"]["B3"].value.startswith("=COUNTIF(")
check.close()
print(f"Matriz criada: {target}")
