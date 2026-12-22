import assert from 'node:assert/strict';
import test from 'node:test';
import { validarCamposEdicaoLancamento, validarRateios } from '../src/lib/validacaoRateios.ts';

const rateio = {
  unidade_id: '1',
  centro_de_custo_id: '2',
  plano_conta_id: '3',
  favorecido: 'Fornecedor teste',
  status_pag: 'A PAGAR',
  valor: '15000',
};

const lancamento = {
  ...rateio,
  data_lancamento: '2026-12-30',
  nome: 'Usuario teste',
};

test('identifies the exact missing fields of a regular payment being edited', () => {
  assert.deepEqual(validarCamposEdicaoLancamento(lancamento, '100000', false), []);
  assert.deepEqual(validarCamposEdicaoLancamento({
    ...lancamento,
    data_lancamento: '',
    nome: ' ',
    favorecido: '',
    unidade_id: '',
    centro_de_custo_id: '',
    plano_conta_id: '',
  }, '', false), [
    'Data para pagamento não preenchida',
    'Nome do lançador não preenchido',
    'Favorecido não preenchido',
    'Unidade/cidade não selecionada',
    'Centro de Custo não selecionado',
    'Conta Analítica não selecionada',
    'Valor não preenchido',
  ]);
  assert.deepEqual(validarCamposEdicaoLancamento(lancamento, '000', false), ['Valor zerado']);
});

test('keeps general payment fields separate from individual allocations during editing', () => {
  const withSplits = {
    ...lancamento,
    unidade_id: '',
    centro_de_custo_id: '',
    plano_conta_id: '',
  };
  assert.deepEqual(validarCamposEdicaoLancamento(withSplits, '30000', true), []);
  assert.deepEqual(validarCamposEdicaoLancamento({ ...withSplits, favorecido: '' }, '', true), [
    'Favorecido Geral não preenchido',
  ]);
  assert.equal(validarRateios([rateio, { ...rateio, valor: '15000' }], 30000).valido, true);
});

test('accepts complete allocations whose sum matches the total in cents', () => {
  const result = validarRateios([rateio, { ...rateio, valor: '5025', status_pag: 'PAGO' }], 20025);
  assert.equal(result.valido, true);
  assert.equal(result.somaRateioCents, 20025);
  assert.equal(result.diferencaRateioCents, 0);
  assert.deepEqual(result.pendencias, []);
  assert.deepEqual(result.errosGerais, []);
});

test('reports all missing fields by their allocation number even when the sum matches', () => {
  const result = validarRateios([rateio, {
    unidade_id: '',
    centro_de_custo_id: '',
    plano_conta_id: '',
    favorecido: '   ',
    status_pag: '',
    valor: '15000',
  }], 30000);
  assert.equal(result.valido, false);
  assert.deepEqual(result.pendencias, [{
    numero: 2,
    mensagens: [
      'Unidade/cidade não selecionada',
      'Centro de Custo não selecionado',
      'Conta Analítica não selecionada',
      'Favorecido não preenchido',
      'Status do pagamento não selecionado',
    ],
  }]);
  assert.deepEqual(result.errosGerais, []);
});

test('distinguishes missing and zero amounts and keeps the numbers aligned with displayed rows', () => {
  const rows = [rateio, { ...rateio, valor: '' }, rateio, { ...rateio, valor: '000' }];
  const result = validarRateios(rows, 30000);
  assert.equal(result.valido, false);
  assert.deepEqual(result.pendencias, [
    { numero: 2, mensagens: ['Valor não preenchido'] },
    { numero: 4, mensagens: ['Valor zerado'] },
  ]);
  assert.deepEqual(validarRateios(rows.slice(1), 15000).pendencias, [
    { numero: 1, mensagens: ['Valor não preenchido'] },
    { numero: 3, mensagens: ['Valor zerado'] },
  ]);
});

test('removes individual messages as fields are corrected', () => {
  const missing = { ...rateio, unidade_id: '', valor: '' };
  assert.equal(validarRateios([rateio, missing], 30000).pendencias[0].mensagens.length, 2);
  assert.deepEqual(validarRateios([rateio, { ...missing, unidade_id: '1' }], 30000).pendencias, [
    { numero: 2, mensagens: ['Valor não preenchido'] },
  ]);
  assert.equal(validarRateios([rateio, { ...missing, unidade_id: '1', valor: '15000' }], 30000).valido, true);
});

test('identifies a shortage or surplus separately from per-row errors', () => {
  const shortage = validarRateios([rateio], 15001);
  assert.equal(shortage.valido, false);
  assert.equal(shortage.diferencaRateioCents, 1);
  assert.deepEqual(shortage.pendencias, []);
  assert.match(shortage.errosGerais[0], /^Faltam R\$\s0,01/);

  const surplus = validarRateios([rateio], 14999);
  assert.equal(surplus.valido, false);
  assert.equal(surplus.diferencaRateioCents, -1);
  assert.match(surplus.errosGerais[0], /ultrapassa o Valor Geral em R\$\s0,01/);
});

test('requires a positive general amount and at least one allocation', () => {
  const result = validarRateios([], 0);
  assert.equal(result.valido, false);
  assert.deepEqual(result.errosGerais, [
    'Adicione pelo menos um rateio.',
    'O Valor Geral precisa ser maior que zero.',
  ]);
});
