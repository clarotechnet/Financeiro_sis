import assert from 'node:assert/strict';
import test from 'node:test';
import { validarReceita } from '../src/lib/validacaoReceitas.ts';
import { getReceitaExclusao } from '../src/utils/receitaRateios.ts';

const rateio = {
  cliente: 'Cliente ficticio', unidade_codigo: '1', setor_codigo: '2',
  plano_conta_id: 'receita', valor: '100000',
};
const form = { ...rateio, nome: 'Usuario teste', data_recebimento: '2026-12-24' };
const options = {
  form, unidades: ['1'], setores: ['2'], contasPrincipais: ['receita'],
  contasReceita: ['receita'], contasDeducao: ['deducao'], deducoes: [],
};
const deducao = { plano_conta_id: 'deducao', valor: '6591841' };

test('accepts ordinary positive receipts and proportional splits with valid deductions', () => {
  assert.equal(validarReceita(options).valido, true);
  const result = validarReceita({ ...options, rateios: [
    { ...rateio, valor: '60000' }, { ...rateio, valor: '40000' },
  ], deducoes: [{ ...deducao, valor: '20000' }] });
  assert.equal(result.valido, true);
  assert.equal(result.valorTotalCents - result.totalDeducoesCents, 80000);
});

test('identifies missing or invalid fields on specific revenue allocations and deductions', () => {
  const result = validarReceita({ ...options, rateios: [
    { ...rateio, valor: '100000' },
    { ...rateio, cliente: '', unidade_codigo: '', setor_codigo: 'inactive', plano_conta_id: '', valor: '' },
    { ...rateio, valor: '0' },
  ], deducoes: [{ plano_conta_id: '', valor: '' }] });
  assert.equal(result.valido, false);
  assert.deepEqual(result.validacaoRateios.pendencias, [
    { numero: 2, mensagens: ['Unidade/cidade não selecionada', 'Centro de Custo não disponível', 'Conta Analítica não selecionada', 'Cliente / Origem não preenchido', 'Valor não preenchido'] },
    { numero: 3, mensagens: ['Valor zerado'] },
  ]);
  assert.deepEqual(result.validacaoDeducoes.pendencias, [
    { numero: 1, mensagens: ['Conta de Dedução não selecionada', 'Valor não preenchido'] },
  ]);
});

test('permits an explicitly zero gross with a positive deduction, but not an empty or ordinary zero receipt', () => {
  const result = validarReceita({ ...options, form: { ...form, valor: '0' }, deducoes: [deducao] });
  assert.equal(result.valido, true);
  assert.equal(result.deducaoSemReceita, true);
  assert.equal(result.valorTotalCents - result.totalDeducoesCents, -6591841);
  for (const input of [
    { ...options, form: { ...form, valor: '' }, deducoes: [deducao] },
    { ...options, form: { ...form, valor: '0' } },
    { ...options, form: { ...form, valor: '0' }, deducoes: [{ ...deducao, valor: '0' }] },
    { ...options, form: { ...form, valor: '0' }, deducoes: [{ ...deducao, plano_conta_id: 'receita' }] },
    { ...options, form: { ...form, valor: '100' }, deducoes: [deducao] },
  ]) assert.equal(validarReceita(input).valido, false);
});

test('requires a single classification destination for a deduction-only receipt', () => {
  const zero = { ...rateio, valor: '0' };
  const input = { ...options, form: { ...form, valor: '0' }, deducoes: [deducao] };
  assert.equal(validarReceita({ ...input, rateios: [zero] }).valido, true);
  const result = validarReceita({ ...input, rateios: [zero, zero] });
  assert.equal(result.valido, false);
  assert.match(result.validacaoRateios.errosGerais[0], /único destino/);
});

test('the deletion scope is limited to the selected item or monthly batch and its children', () => {
  const make = (id, lote, pai = null) => ({ id, rateio_lote_id: lote, receita_pai_id: pai, updated_at: '2026-12-23T12:00:00Z' });
  const first = make('a', 'lote1');
  const second = make('b', 'lote1');
  const otherMonth = make('c', 'lote2');
  const childA = make('ded-a', null, 'a');
  const childB = make('ded-b', null, 'b');
  const childC = make('ded-c', null, 'c');
  const rows = [first, second, otherMonth, childA, childB, childC];
  const ids = result => result.registros.map(r => r.id).sort();
  assert.deepEqual(ids(getReceitaExclusao(first, rows, false)), ['a', 'ded-a']);
  assert.deepEqual(ids(getReceitaExclusao(first, rows, true)), ['a', 'b', 'ded-a', 'ded-b']);
  assert.deepEqual(ids(getReceitaExclusao(childA, rows, false)), ['ded-a']);
  assert.equal(getReceitaExclusao(first, rows, true).deducoes, 2);
});
