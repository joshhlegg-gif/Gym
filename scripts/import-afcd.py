#!/usr/bin/env python3
"""Rebuild the separate AFCD reference projection using Python's standard library."""
import argparse
import hashlib
import json
from pathlib import Path
import re
from xml.etree import ElementTree as ET
from zipfile import ZipFile

URL = 'https://www.foodstandards.gov.au/sites/default/files/2025-12/AFCD%20Release%203%20-%20Nutrient%20profiles.xlsx'
NS = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
parser = argparse.ArgumentParser()
parser.add_argument('--input', type=Path, required=True, help='AFCD Release 3 nutrient profiles workbook from the source URL')
parser.add_argument('--output', type=Path, required=True)
args = parser.parse_args()
raw = args.input.read_bytes()
checksum = hashlib.sha256(raw).hexdigest()
if checksum != '14cb3e73dbf58987b440e6299624c0fefd7a4e61591fc1f753995d9534e0efc9':
    raise ValueError('Workbook differs from the reviewed AFCD Release 3 input. Review mapping and license before updating the checksum.')
with ZipFile(args.input) as archive:
    strings = [''.join(t.text or '' for t in si.findall('.//s:t', NS)) for si in ET.fromstring(archive.read('xl/sharedStrings.xml')).findall('s:si', NS)]
    foods = []
    for sheet, unit in [('sheet2.xml', 'g'), ('sheet3.xml', 'mL')]:
        rows = []
        for row in ET.fromstring(archive.read('xl/worksheets/' + sheet)).findall('s:sheetData/s:row', NS):
            values = {}
            for cell in row.findall('s:c', NS):
                value = cell.find('s:v', NS)
                text = value.text if value is not None else ''
                if cell.attrib.get('t') == 's':
                    text = strings[int(text)]
                values[re.sub(r'\d+', '', cell.attrib['r'])] = text
            rows.append(values)
        headers = rows[2]
        expected = {'A': 'Public Food Key', 'D': 'Food Name', 'E': 'Energy with dietary fibre', 'H': 'Protein', 'J': 'Fat, total', 'AN': 'Available carbohydrate, with sugar alcohols', 'BU': 'Sodium (Na)'}
        for column, label in expected.items():
            if not headers.get(column, '').startswith(label):
                raise ValueError(f'Unexpected {sheet} column {column}. Refusing an unreviewed mapping.')
        def number(value):
            if value in ('', None):
                return None
            try:
                result = float(value)
            except ValueError:
                raise ValueError(f'Unrecognized nutrient value {value!r}')
            if result < 0 or not result < float('inf'):
                raise ValueError('Invalid nutrient')
            return result
        for row in rows[3:]:
            if not row.get('A'):
                continue
            foods.append({'source_id': row['A'] + ':' + unit, 'name': row['D'], 'basis_amount': 100, 'basis_unit': unit,
                          'energy_kj': number(row.get('E')), 'protein_g': number(row.get('H')), 'carbs_g': number(row.get('AN')),
                          'fat_g': number(row.get('J')), 'sodium_mg': number(row.get('BU'))})
result = {'source': 'AFCD', 'version': 'Release 3 (2025-12)', 'source_url': URL, 'sha256': checksum,
          'mapping': 'Energy with dietary fibre; available carbohydrate with sugar alcohols; published per-100g and per-100mL sheets kept distinct.',
          'foods': foods}
args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
print(f'{len(foods)} reference rows, SHA256 {checksum}')
