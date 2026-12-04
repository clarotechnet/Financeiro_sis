import * as XLSX from 'xlsx';

export const DECIMO_TERCEIRO_SOURCE = 'folha_decimo_terceiro';
export const DECIMO_TERCEIRO_CONTAS = {
  operacional: '02-02-008',
  administrativo: '03-01-008',
} as const;

export interface DecimoTerceiroLinha {
  cpf: string;
  valor: number;
  linha: number;
}

export interface DecimoTerceiroImportacao {
  data: string;
  cpf: string;
  valor: number;
  nome: string;
  unidade_codigo: string;
  unidade_nome: string;
  setor_codigo: string;
  setor_nome: string;
}

export interface DecimoTerceiroRegistro extends DecimoTerceiroImportacao {
  id: string;
}

const header = (value: unknown) => String(value ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036fº°]/g, '')
  .trim()
  .replace(/\s+/g, ' ')
  .toUpperCase();

const cpfHeaders = new Set(['CPF', 'CPF DO COLABORADOR']);
const valorHeaders = new Set(['VALOR', 'VALOR TOTAL', 'VALOR A PAGAR', 'VALOR DO 13 SALARIO', '13 SALARIO', 'DECIMO TERCEIRO']);

const parseCpf = (value: unknown) => {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 && value <= 99999999999
      ? String(value).padStart(11, '0')
      : null;
  }
  const text = String(value ?? '').trim();
  if (!/^[\d.\-\s]+$/.test(text)) return null;
  const digits = text.replace(/\D/g, '');
  return digits.length === 11 ? digits : null;
};

const parseValor = (value: unknown) => {
  let amount: number;
  if (typeof value === 'number') amount = value;
  else {
    const text = String(value ?? '').replace(/^\s*R\$/i, '').trim();
    if (/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(text)) {
      amount = Number(text.replace(/\./g, '').replace(',', '.'));
    } else if (/^\d+\.\d{1,2}$/.test(text)) amount = Number(text);
    else return null;
  }
  const cents = Math.round(amount * 100);
  return Number.isSafeInteger(cents) && cents > 0 && cents <= 99999999999999
    && Math.abs(amount - cents / 100) < 1e-8 ? cents / 100 : null;
};

export function parseDecimoTerceiroWorkbook(buffer: ArrayBuffer | Uint8Array): DecimoTerceiroLinha[] {
  const workbook = XLSX.read(buffer, { type: 'array' });
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null });
    const headersIndex = rows.findIndex(row => {
      const keys = row.map(header);
      return keys.some(key => cpfHeaders.has(key)) && keys.some(key => valorHeaders.has(key));
    });
    if (headersIndex === -1) continue;

    const headers = rows[headersIndex].map(header);
    const cpfIndex = headers.findIndex(key => cpfHeaders.has(key));
    const valorIndex = headers.findIndex(key => valorHeaders.has(key));
    const firstRow = sheet['!ref'] ? XLSX.utils.decode_range(sheet['!ref']).s.r + 1 : 1;
    const cpfs = new Set<string>();
    const result: DecimoTerceiroLinha[] = [];
    const errors: string[] = [];
    for (let i = headersIndex + 1; i < rows.length; i++) {
      const row = rows[i];
      if ([row[cpfIndex], row[valorIndex]].every(value => String(value ?? '').trim() === '')) continue;
      const linha = firstRow + i;
      const cpf = parseCpf(row[cpfIndex]);
      const valor = parseValor(row[valorIndex]);
      if (!cpf || valor === null) errors.push(`Linha ${linha}: confira o CPF e o valor positivo.`);
      else if (cpfs.has(cpf)) errors.push(`Linha ${linha}: CPF repetido na mesma data de pagamento.`);
      else {
        cpfs.add(cpf);
        result.push({ cpf, valor, linha });
      }
    }
    if (errors.length) throw new Error(errors.slice(0, 8).join('\n') + (errors.length > 8 ? `\nMais ${errors.length - 8} linha(s) com erro.` : ''));
    if (!result.length) throw new Error('A planilha não contém valores de 13º salário.');
    if (result.length > 20000) throw new Error('Importe até 20.000 linhas por planilha.');
    return result;
  }
  throw new Error('Não encontramos as colunas CPF e Valor na planilha.');
}

export const contaDecimoTerceiro = (contaFolha: string) => {
  if (contaFolha.startsWith('02-')) return DECIMO_TERCEIRO_CONTAS.operacional;
  if (contaFolha.startsWith('03-')) return DECIMO_TERCEIRO_CONTAS.administrativo;
  return null;
};

export const chaveRelatorioDecimoTerceiro = (data: string, unidade: string, setor: string) =>
  [DECIMO_TERCEIRO_SOURCE, data, unidade, setor].map(encodeURIComponent).join(':');
