import { useId, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  parseValorEdicaoEmLote,
  type AlteracoesLancamentosEmLote, type LancamentoEditavelEmLote,
} from '@/lib/edicaoLoteLancamentos';
import type { OpcaoSelect } from '@/types/comissionamento';
import { SearchableSelect } from './SearchableSelect';

interface Props {
  records: LancamentoEditavelEmLote[];
  opcoes: { unidade: OpcaoSelect[]; centro_de_custo: OpcaoSelect[]; plano_contas: OpcaoSelect[]; bancos: OpcaoSelect[] };
  onSave: (records: LancamentoEditavelEmLote[], changes: AlteracoesLancamentosEmLote) => Promise<number>;
  onClose: () => void;
  onSaved: (count: number) => void;
}

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const dateLabel = (date: string | null) => date ? date.slice(0, 10).split('-').reverse().join('/') : '-';

export function ComissionamentoBulkEditDialog({ records, opcoes, onSave, onClose, onSaved }: Props) {
  const prefix = useId();
  const [amountText, setAmountText] = useState('');
  const [fields, setFields] = useState({
    unidade_codigo: '', setor_codigo: '', plano_conta_id: '', banco_codigo: '',
  });
  const [editDescription, setEditDescription] = useState(false);
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const amount = parseValorEdicaoEmLote(amountText);
  const invalidAmount = amount === null && amountText.trim() !== '';
  const count = records.length;
  const oldTotal = records.reduce((sum, row) => sum + Math.round(Number(row.valor ?? 0) * 100), 0) / 100;
  const newTotal = amount === null ? null : Math.round(amount * 100) * count / 100;
  const hasChanges = amount !== null || Object.values(fields).some(Boolean) || editDescription;
  const selections = [
    { key: 'unidade_codigo', label: 'Unidade / Cidade', options: opcoes.unidade },
    { key: 'setor_codigo', label: 'Centro de Custo', options: opcoes.centro_de_custo },
    { key: 'plano_conta_id', label: 'Conta Analítica', options: opcoes.plano_contas },
    { key: 'banco_codigo', label: 'Banco', options: opcoes.bancos },
  ] as const;

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || !hasChanges || invalidAmount) return;
    const changes: AlteracoesLancamentosEmLote = {};
    for (const { key } of selections) {
      if (fields[key]) changes[key] = fields[key];
    }
    if (amount !== null) changes.valor = amount;
    if (editDescription) changes.descricao = description.trim();
    setSaving(true);
    setError('');
    try {
      onSaved(await onSave(records, changes));
    } catch (cause) {
      setError((cause as { message?: string })?.message || 'Não foi possível salvar a edição em lote.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
      <DialogContent
        className="max-h-[90svh] overflow-y-auto sm:max-w-3xl"
        onEscapeKeyDown={event => { if (saving) event.preventDefault(); }}
        onPointerDownOutside={event => { if (saving) event.preventDefault(); }}
      >
        <DialogHeader>
          <DialogTitle>Editar lançamentos em lote</DialogTitle>
          <DialogDescription>As datas, o status e os comprovantes dos lançamentos serão mantidos.</DialogDescription>
        </DialogHeader>

        <form className="min-w-0 space-y-4" onSubmit={handleSave}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0 space-y-1">
              <Label htmlFor={`${prefix}-valor`}>Valor por lançamento</Label>
              <Input
                id={`${prefix}-valor`}
                inputMode="decimal"
                placeholder="Manter atual"
                value={amountText}
                onChange={event => setAmountText(event.target.value)}
                aria-invalid={invalidAmount}
                aria-describedby={invalidAmount ? `${prefix}-valor-invalido` : undefined}
                disabled={saving}
              />
              {invalidAmount && <p id={`${prefix}-valor-invalido`} className="text-xs text-destructive">Informe um valor positivo, como 1.500,00.</p>}
            </div>
            {selections.map(({ key, label, options }) => (
              <SearchableSelect
                key={key}
                label={label}
                options={options}
                value={fields[key]}
                onChange={value => setFields(current => ({ ...current, [key]: value }))}
                required={false}
                placeholder="Manter atual"
                disabled={saving}
              />
            ))}
            <div className="flex items-center gap-2 self-end py-2">
              <Checkbox
                id={`${prefix}-alterar-observacao`}
                checked={editDescription}
                onCheckedChange={checked => setEditDescription(checked === true)}
                disabled={saving}
              />
              <Label htmlFor={`${prefix}-alterar-observacao`}>Alterar observação</Label>
            </div>
          </div>
          {editDescription && (
            <div className="space-y-1">
              <Label htmlFor={`${prefix}-observacao`}>Nova observação</Label>
              <Textarea
                id={`${prefix}-observacao`}
                placeholder="Em branco para remover a observação"
                value={description}
                onChange={event => setDescription(event.target.value)}
                maxLength={2000}
                rows={2}
                disabled={saving}
              />
            </div>
          )}

          <div className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1 text-sm">
              <strong>{count} lançamento(s) selecionado(s)</strong>
              <div className="flex flex-wrap gap-x-3 tabular-nums" aria-live="polite">
                <span className="text-muted-foreground">Total atual: {money.format(oldTotal)}</span>
                {newTotal !== null && <strong>Novo total: {money.format(newTotal)}</strong>}
              </div>
            </div>
            <div className="max-h-48 overflow-auto rounded-md border">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-muted">
                  <tr>
                    <th className="px-3 py-2" scope="col">Data / Parcela</th>
                    <th className="px-3 py-2" scope="col">Favorecido</th>
                    <th className="px-3 py-2" scope="col">Unidade</th>
                    <th className="whitespace-nowrap px-3 py-2 text-right" scope="col">Valor atual</th>
                  </tr>
                </thead>
                <tbody>
                  {records.map(row => (
                    <tr key={row.id} className="border-t">
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                        {dateLabel(row.data_lancamento)}
                        {row.parcela_numero && row.parcela_total && (
                          <span className="block text-muted-foreground">Parcela {row.parcela_numero}/{row.parcela_total}</span>
                        )}
                      </td>
                      <td className="min-w-24 break-words px-3 py-2">{row.favorecido || row.nome}</td>
                      <td className="min-w-20 break-words px-3 py-2">{row.unidade || '-'}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{money.format(row.valor ?? 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {error && <p className="rounded-md border border-destructive/40 p-3 text-sm text-destructive" role="alert">{error}</p>}
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={saving || !hasChanges || invalidAmount}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              {saving ? 'Salvando...' : `Salvar em ${count} lançamento(s)`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
