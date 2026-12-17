import type { LancamentoPix } from '@/types/comissionamento';

export const LIMITE_EDICAO_LOTE = 200;

export type LancamentoEditavelEmLote = LancamentoPix & { id: string; updated_at: string };

export interface AlteracoesLancamentosEmLote {
  valor?: number;
  unidade_codigo?: string;
  setor_codigo?: string;
  plano_conta_id?: string;
  banco_codigo?: string;
  descricao?: string;
}

export const isPaidStatus = (status: string | null | undefined) =>
  status?.trim().toUpperCase() === 'PAGO';

export const podeEditarLancamentoEmLote = (row: LancamentoPix): row is LancamentoEditavelEmLote => {
  const status = row.status_pag?.trim().toUpperCase();
  return Boolean(row.id && row.updated_at && !row.rateio_lote_id && (status === 'A PAGAR' || status === 'PAGO'));
};

export const parseValorEdicaoEmLote = (value: string): number | null => {
  const text = value.replace(/^\s*R\$/i, '').trim();
  let normalized: string;
  if (/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(text)) {
    normalized = text.replace(/\./g, '').replace(',', '.');
  } else if (/^\d+\.\d{1,2}$/.test(text)) {
    normalized = text;
  } else {
    return null;
  }
  const valor = Number(normalized);
  return Number.isFinite(valor) && valor >= 0.01 && valor <= 999999999999.99 ? valor : null;
};
