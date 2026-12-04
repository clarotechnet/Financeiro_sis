import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import {
  DECIMO_TERCEIRO_SOURCE, chaveRelatorioDecimoTerceiro, contaDecimoTerceiro, parseDecimoTerceiroWorkbook,
} from '../src/lib/folhaDecimoTerceiro.ts';
import { buildOperationalReport } from '../src/lib/operationalReports.ts';

function workbook(rows) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['13º salário']]), 'Capa');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Valores');
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
}

test('imports CPF and Valor with or without formatting, including leading zeros', () => {
  const buffer = workbook([
    ['Décimo terceiro'],
    ['CPF', 'Valor'],
    [1234567890, 100.18],
    ['002.345.678- 90', 'R$ 1.234,56'],
  ]);
  assert.deepEqual(parseDecimoTerceiroWorkbook(buffer), [
    { cpf: '01234567890', valor: 100.18, linha: 3 },
    { cpf: '00234567890', valor: 1234.56, linha: 4 },
  ]);
});

test('rejects incomplete files instead of sending a partial batch', () => {
  assert.throws(() => parseDecimoTerceiroWorkbook(workbook([['CPF', 'Total'], ['01234567890', 100]])), /CPF e Valor/);
  assert.throws(() => parseDecimoTerceiroWorkbook(workbook([['CPF', 'Valor'], ['01234567890', 0]])), /Linha 2/);
  assert.throws(() => parseDecimoTerceiroWorkbook(workbook([['CPF', 'Valor'], ['01234567890', '1,023']])), /Linha 2/);
  assert.throws(() => parseDecimoTerceiroWorkbook(workbook([
    ['CPF', 'Valor'], ['01234567890', 20], ['012.345.678-90', 30],
  ])), /Linha 3: CPF repetido/);
});

test('13º is a separate operational report and uses salary accounts, not INSS', () => {
  assert.equal(contaDecimoTerceiro('02-02-001'), '02-02-008');
  assert.equal(contaDecimoTerceiro('03-01-001'), '03-01-008');
  assert.equal(contaDecimoTerceiro('03-05-001'), '03-01-008');
  assert.equal(contaDecimoTerceiro('01-01-001'), null);
  const grupo = { date: '2026-12-04', unitCode: '2', unitName: 'Natal', costCenterCode: '99', costCenterName: 'Técnica' };
  const { rows, ignored } = buildOperationalReport(DECIMO_TERCEIRO_SOURCE, [
    { ...grupo, value: 20.1 },
    { ...grupo, value: 30.02 },
    { ...grupo, date: '2026-12-20', value: 100 },
  ]);
  assert.equal(ignored, 0);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].sourceLabel, '13º SALÁRIO');
  assert.equal(rows[0].quantity, 2);
  assert.equal(rows[0].value, 50.12);
  const key = row => chaveRelatorioDecimoTerceiro(row.date, row.unitCode, row.costCenterCode);
  assert.notEqual(key(rows[0]), key(rows[1]));
  assert.equal(key(rows[0]), key({ ...rows[0], reportId: 'outro-relatorio' }));
});
