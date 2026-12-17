import assert from 'node:assert/strict';
import test from 'node:test';
import { isPaidStatus, parseValorEdicaoEmLote, podeEditarLancamentoEmLote } from '../src/lib/edicaoLoteLancamentos.ts';

test('payable and paid records with an id and version, and without a cost split, can be edited in bulk', () => {
  const pending = { id: 'id', updated_at: '2026-12-04T12:00:00Z', status_pag: ' A PAGAR ' };
  assert.ok(podeEditarLancamentoEmLote(pending));
  assert.ok(podeEditarLancamentoEmLote({ ...pending, status_pag: ' pago ' }));
  assert.ok(isPaidStatus(' pago '));
  assert.ok(!isPaidStatus(pending.status_pag));
  assert.ok(!podeEditarLancamentoEmLote({ ...pending, status_pag: 'PAGO', rateio_lote_id: 'rateio' }));
  assert.ok(!podeEditarLancamentoEmLote({ ...pending, status_pag: null }));
  assert.ok(!podeEditarLancamentoEmLote({ ...pending, rateio_lote_id: 'rateio' }));
  assert.ok(!podeEditarLancamentoEmLote({ ...pending, updated_at: undefined }));
  assert.ok(!podeEditarLancamentoEmLote({ ...pending, id: undefined }));
});

test('reads a value per payment with or without Brazilian currency formatting', () => {
  assert.equal(parseValorEdicaoEmLote('R$ 1.500,23'), 1500.23);
  assert.equal(parseValorEdicaoEmLote('1500,2'), 1500.2);
  assert.equal(parseValorEdicaoEmLote('1500'), 1500);
  assert.equal(parseValorEdicaoEmLote('1500.23'), 1500.23);
  assert.equal(parseValorEdicaoEmLote('1.500'), 1500);
  for (const invalid of ['', ' ', '0,00', '-1,00', '1,005', '9e5', '1000000000000', '12a,50']) {
    assert.equal(parseValorEdicaoEmLote(invalid), null, invalid);
  }
});
