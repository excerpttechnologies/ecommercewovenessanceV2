import json
import re
import sys

try:
    from openpyxl import load_workbook
except ImportError as exc:
    raise SystemExit("Install the workbook reader first: python -m pip install openpyxl") from exc


def cell_text(cell):
    value = cell.value
    if value is None:
        return ""
    if isinstance(value, str):
        return value
    if isinstance(value, (int, float)) and re.fullmatch(r"0+", cell.number_format or ""):
        return f"{int(value):0{len(cell.number_format)}d}"
    return str(value)


def main():
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python read-print-description-workbook.py <workbook.xlsx>")

    workbook = load_workbook(sys.argv[1], read_only=True, data_only=True)
    try:
        sheet = workbook["Item Wise Summary"]
        print_description_header = str(sheet.cell(1, 12).value or "").strip().casefold()
        barcode_header = str(sheet.cell(1, 13).value or "").strip().casefold()
        if print_description_header != "print description" or barcode_header != "barcode":
            raise SystemExit("Expected Print Description in column L and Barcode in column M.")

        rows = [
            {
                "rowNumber": row_number,
                "barcode": cell_text(barcode_cell),
                "printDescription": cell_text(description_cell),
            }
            for row_number, (description_cell, barcode_cell) in enumerate(
                sheet.iter_rows(min_row=2, min_col=12, max_col=13),
                start=2,
            )
        ]
        sys.stdout.write(json.dumps(rows, ensure_ascii=False))
    finally:
        workbook.close()


if __name__ == "__main__":
    main()
