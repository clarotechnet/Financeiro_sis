import { useState } from 'react';
import { Loader2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { previewDecimoTerceiro } from '@/hooks/useFolhaDecimoTerceiro';
import { formatImportOutcome, type ImportOutcome } from '@/lib/financialApprovals';
import type { DecimoTerceiroImportacao } from '@/lib/folhaDecimoTerceiro';

interface Props {
  defaultDate: string;
  requiresApproval: boolean;
  onImport: (rows: DecimoTerceiroImportacao[], fileName: string) => Promise<ImportOutcome>;
  onImported: () => void;
}

const money = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function FolhaImportDecimoTerceiro({ defaultDate, requiresApproval, onImport, onImported }: Props) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(defaultDate);
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<DecimoTerceiroImportacao[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ImportOutcome | null>(null);

  const resetPreview = () => {
    setRows([]);
    setError('');
    setResult(null);
  };
  const changeOpen = (next: boolean) => {
    if (busy) return;
    if (next) {
      setDate(defaultDate);
      setFile(null);
      resetPreview();
    }
    setOpen(next);
  };
  const submit = async () => {
    if (!file || !date) return;
    setBusy(true);
    setError('');
    try {
      if (!rows.length) setRows(await previewDecimoTerceiro(file, date));
      else {
        const outcome = await onImport(rows, file.name);
        setResult(outcome);
        onImported();
      }
    } catch (cause) {
      setError((cause as { message?: string })?.message || 'Não foi possível importar o 13º salário.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <Button variant="outline" size="sm" onClick={() => changeOpen(true)} className="gap-1 border-primary/40 text-primary hover:bg-primary/10">
        <Upload className="h-4 w-4" /> Importar 13º salário
      </Button>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Importar 13º salário</DialogTitle>
          <DialogDescription>Selecione a data do pagamento e uma planilha com CPF e Valor.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="decimo-data">Data do pagamento *</Label>
            <Input id="decimo-data" type="date" required value={date} disabled={busy} onChange={event => {
              setDate(event.target.value);
              resetPreview();
            }} />
          </div>
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="decimo-arquivo">Arquivo Excel *</Label>
            <Input id="decimo-arquivo" type="file" accept=".xlsx,.xls" disabled={busy} onChange={event => {
              setFile(event.target.files?.[0] || null);
              resetPreview();
            }} />
          </div>
        </div>
        {rows.length > 0 && (
          <div className="min-w-0 space-y-2">
            <p className="text-sm font-semibold">{rows.length} colaborador(es) vinculado(s) · {money(rows.reduce((sum, row) => sum + row.valor, 0))}</p>
            <div className="max-h-48 overflow-auto rounded-md border">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-muted">
                  <tr>{['CPF', 'Nome', 'Unidade', 'Setor', 'Valor'].map(label => <th key={label} scope="col" className="px-3 py-2">{label}</th>)}</tr>
                </thead>
                <tbody>
                  {rows.slice(0, 8).map(row => (
                    <tr key={row.cpf} className="border-t">
                      <td className="px-3 py-2 tabular-nums">{row.cpf}</td>
                      <td className="px-3 py-2">{row.nome}</td>
                      <td className="px-3 py-2">{row.unidade_nome}</td>
                      <td className="px-3 py-2">{row.setor_nome}</td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">{money(row.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length > 8 && <p className="text-xs text-muted-foreground">Mostrando 8 de {rows.length} colaboradores.</p>}
          </div>
        )}
        {error && <p role="alert" className="max-h-36 overflow-y-auto whitespace-pre-line rounded-md border border-destructive/40 p-3 text-sm text-destructive">{error}</p>}
        {result && <p role="status" className="rounded-md border bg-muted/30 p-3 text-sm">{formatImportOutcome(result)}</p>}
        <DialogFooter className="gap-2">
          <Button variant="outline" disabled={busy} onClick={() => changeOpen(false)}>Fechar</Button>
          <Button disabled={busy || !date || !file || Boolean(result)} onClick={submit}>
            {busy && <Loader2 aria-hidden className="mr-2 h-4 w-4 animate-spin" />}
            {!rows.length ? 'Conferir planilha' : requiresApproval ? 'Enviar para aprovação' : 'Confirmar importação'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
