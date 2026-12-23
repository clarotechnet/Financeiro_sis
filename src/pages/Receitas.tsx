import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileEdit,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LoadingSpinner } from '@/components/comissionamento/LoadingSpinner';
import { LancamentoValidationSummary } from '@/components/comissionamento/LancamentoValidationSummary';
import { MonthPeriodNavigator } from '@/components/MonthPeriodNavigator';
import { useAuth } from '@/contexts/useAuth';
import { useReceitas } from '@/hooks/useReceitas';
import { Receita, ReceitaContaOpcao, ReceitaExclusaoRegistro, ReceitaFormPayload, ReceitaSetorOpcao, ReceitaUnidadeOpcao } from '@/types/receitas';
import { canManageExistingFinancialData } from '@/lib/profileRoles';
import { validarReceita } from '@/lib/validacaoReceitas';
import { ReceitaBatchFields, ReceitaRateioForm, createReceitaRateio } from '@/components/receitas/ReceitaBatchFields';
import { clampMonthlyOccurrences } from '@/utils/monthlyDates';
import { getReceitaDeducoes, getReceitaExclusao, getReceitaLote, groupReceitas, receitaCents } from '@/utils/receitaRateios';
import { useToast } from '@/hooks/use-toast';

const PAGE_SIZE = 50;

const fmtBRL = (value: number | null | undefined) =>
  (Number(value) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const fmtDate = (value: string | null | undefined) => {
  if (!value) return '-';
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
};

const fmtCurrencyDisplay = (digits: string): string => {
  const clean = digits.replace(/\D/g, '');
  if (!clean) return '';
  const padded = clean.padStart(3, '0');
  const intPart = padded.slice(0, -2);
  const decPart = padded.slice(-2);
  const formattedInt = parseInt(intPart, 10).toLocaleString('pt-BR');
  return `R$ ${formattedInt},${decPart}`;
};

const currencyDigitsFromValue = (value: number | null | undefined) => {
  if (value == null) return '';
  return String(Math.round(Number(value) * 100));
};

const normalizeNatureza = (value: string | null | undefined) =>
  (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

const uniqueOptions = (values: Array<string | null | undefined>) =>
  [...new Set(values.map(value => value?.trim()).filter((value): value is string => Boolean(value)))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));

interface MultiSelectProps {
  label: string;
  options: string[];
  selected: string[];
  onChange: (selected: string[]) => void;
}

const MultiSelect: React.FC<MultiSelectProps> = ({ label, options, selected, onChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const toggle = (option: string) => {
    if (selected.includes(option)) onChange(selected.filter(item => item !== option));
    else onChange([...selected, option]);
  };

  const filteredOptions = options.filter(option =>
    option.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="form-group" ref={ref} style={{ zIndex: isOpen ? 60 : 1, position: 'relative' }}>
      <Label className="form-label">{label}</Label>
      <div className="multi-select">
        <button
          type="button"
          className={`multi-select-button w-full ${isOpen ? 'open' : ''}`}
          onClick={() => setIsOpen(open => !open)}
        >
          <span className="multi-select-text">
            {selected.length === 0 ? 'Todos' : `${selected.length} selecionado(s)`}
          </span>
          {selected.length > 0 && <span className="selected-count">{selected.length}</span>}
          <ChevronDown className={`w-4 h-4 opacity-60 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        </button>

        {isOpen && (
          <div className="multi-select-dropdown open">
            <input
              type="text"
              className="w-full px-3 py-2 text-sm border-b border-border bg-background text-foreground outline-none placeholder:text-muted-foreground"
              placeholder="Buscar..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onClick={(event) => event.stopPropagation()}
            />
            {filteredOptions.map(option => (
              <button
                key={option}
                type="button"
                className="multi-select-option w-full text-left"
                onClick={() => toggle(option)}
              >
                <span className={`multi-select-checkbox ${selected.includes(option) ? 'checked' : ''}`} />
                <span>{option}</span>
              </button>
            ))}
            {filteredOptions.length === 0 && (
              <div className="px-3 py-2 text-sm text-muted-foreground">Nenhum resultado</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

const emptyForm = {
  data_recebimento: '',
  nome: '',
  cliente: '',
  valor: '',
  unidade_codigo: '',
  setor_codigo: '',
  plano_conta_id: '',
  banco: '',
  forma_recebimento: '',
  documento: '',
  descricao: '',
};

type ReceitaFormState = typeof emptyForm;

interface ReceitaDeducaoFormState {
  localId: string;
  plano_conta_id: string;
  valor: string;
  valorDisplay: string;
  descricao: string;
}

const createDeducaoItem = (): ReceitaDeducaoFormState => ({
  localId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
  plano_conta_id: '',
  valor: '',
  valorDisplay: '',
  descricao: '',
});

const createDeducaoItemFromReceita = (receita: Receita): ReceitaDeducaoFormState => {
  const digits = currencyDigitsFromValue(receita.valor);
  return {
    localId: receita.id,
    plano_conta_id: receita.plano_conta_id || '',
    valor: digits,
    valorDisplay: fmtCurrencyDisplay(digits),
    descricao: receita.descricao || '',
  };
};

interface ReceitaFormDialogProps {
  open: boolean;
  onClose: () => void;
  receita: Receita | null;
  editarLote: boolean;
  clonando: boolean;
  receitas: Receita[];
  opcoesContas: ReceitaContaOpcao[];
  opcoesUnidades: ReceitaUnidadeOpcao[];
  opcoesSetores: ReceitaSetorOpcao[];
  onSubmit: (payload: ReceitaFormPayload) => Promise<void>;
  onClone?: () => void;
  onDelete?: (registros: ReceitaExclusaoRegistro[]) => Promise<void>;
}

const ReceitaFormDialog: React.FC<ReceitaFormDialogProps> = ({
  open,
  onClose,
  receita: receitaOriginal,
  editarLote,
  clonando,
  receitas,
  opcoesContas,
  opcoesUnidades,
  opcoesSetores,
  onSubmit,
  onClone,
  onDelete,
}) => {
  const { profile, user } = useAuth();
  const loteItems = useMemo(() => getReceitaLote(receitaOriginal, receitas, editarLote), [receitaOriginal, receitas, editarLote]);
  const receita = useMemo(() => receitaOriginal && editarLote && receitaOriginal.rateio_lote_id
    ? { ...receitaOriginal, cliente: receitaOriginal.rateio_cliente_geral || receitaOriginal.cliente,
      valor: loteItems.reduce((total, item) => total + receitaCents(item.valor), 0) / 100 }
    : receitaOriginal, [receitaOriginal, editarLote, loteItems]);
  const userName = profile?.display_name || user?.email || '';
  const isEditing = Boolean(receita) && !clonando;
  const isDeducaoRow = normalizeNatureza(receita?.conta_natureza) === 'deducao';
  const canManageDeducoes = !receita || (!receita.receita_pai_id && !isDeducaoRow);
  const [form, setForm] = useState<ReceitaFormState>({ ...emptyForm, nome: userName });
  const [valorDisplay, setValorDisplay] = useState('');
  const [deducoes, setDeducoes] = useState<ReceitaDeducaoFormState[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmacaoExclusao, setConfirmacaoExclusao] = useState<ReturnType<typeof getReceitaExclusao> | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  const [usarMultiplasReceitas, setUsarMultiplasReceitas] = useState(false);
  const [quantidadeReceitas, setQuantidadeReceitas] = useState(2);
  const [usarRateio, setUsarRateio] = useState(false);
  const [rateios, setRateios] = useState<ReceitaRateioForm[]>([]);
  const resumoPendenciasRef = useRef<HTMLDivElement>(null);
  const loteOrigem = Boolean(editarLote && receitaOriginal?.rateio_lote_id);
  const loteExistente = isEditing && loteOrigem;
  const itemIndividual = isEditing && Boolean(receitaOriginal?.rateio_lote_id && !editarLote);
  const busy = submitting || deleting;
  const resetBatch = React.useCallback(() => {
    setUsarMultiplasReceitas(false);
    setQuantidadeReceitas(2);
    setUsarRateio(loteOrigem);
    setRateios(loteOrigem ? loteItems.map(item => createReceitaRateio({
      id: isEditing ? item.id : undefined, cliente: item.cliente, unidade_codigo: item.unidade_codigo || '',
      setor_codigo: item.setor_codigo || '', plano_conta_id: item.plano_conta_id,
      valor: currencyDigitsFromValue(item.valor),
    })) : []);
  }, [loteOrigem, loteItems, isEditing]);

  const contasReceita = useMemo(
    () => opcoesContas.filter(opcao => normalizeNatureza(opcao.natureza) === 'receita'),
    [opcoesContas]
  );

  const contasDeducao = useMemo(
    () => opcoesContas.filter(opcao => normalizeNatureza(opcao.natureza) === 'deducao'),
    [opcoesContas]
  );

  const contasPrincipais = canManageDeducoes ? contasReceita : receita?.receita_pai_id ? contasDeducao : opcoesContas;

  const deducoesVinculadas = useMemo(() => {
    return getReceitaDeducoes(loteItems, receitas);
  }, [loteItems, receitas]);

  const resetForm = React.useCallback(() => {
    setError('');
    setDeleteError('');
    setConfirmacaoExclusao(null);
    setSuccess(false);
    resetBatch();

    if (receita) {
      const digits = currencyDigitsFromValue(receita.valor);
      setForm({
        data_recebimento: clonando ? '' : receita.data_recebimento?.slice(0, 10) || '',
        nome: clonando ? userName : receita.nome || '',
        cliente: receita.cliente || '',
        valor: digits,
        unidade_codigo: receita.unidade_codigo || '',
        setor_codigo: receita.setor_codigo || '',
        plano_conta_id: receita.plano_conta_id || '',
        banco: receita.banco || '',
        forma_recebimento: receita.forma_recebimento || '',
        documento: receita.documento || '',
        descricao: receita.descricao || '',
      });
      setValorDisplay(fmtCurrencyDisplay(digits));
      setDeducoes(deducoesVinculadas.map(createDeducaoItemFromReceita));
      return;
    }

    setForm({ ...emptyForm, nome: userName });
    setValorDisplay('');
    setDeducoes([]);
  }, [clonando, deducoesVinculadas, receita, userName, resetBatch]);

  useEffect(() => {
    if (open) resetForm();
  }, [open, resetForm]);

  const set = (field: keyof ReceitaFormState, value: string) => {
    setForm(prev => ({ ...prev, [field]: value }));
  };

  const handleValorChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '');
    set('valor', digits);
    setValorDisplay(fmtCurrencyDisplay(digits));
  };

  const handleDeducaoChange = (
    localId: string,
    field: keyof Omit<ReceitaDeducaoFormState, 'localId' | 'valorDisplay'>,
    value: string
  ) => {
    setDeducoes(prev => prev.map(item => (
      item.localId === localId ? { ...item, [field]: value } : item
    )));
  };

  const handleDeducaoValorChange = (localId: string, raw: string) => {
    const digits = raw.replace(/\D/g, '');
    setDeducoes(prev => prev.map(item => (
      item.localId === localId
        ? { ...item, valor: digits, valorDisplay: fmtCurrencyDisplay(digits) }
        : item
    )));
  };

  const addDeducao = () => {
    setDeducoes(prev => [...prev, createDeducaoItem()]);
  };

  const removeDeducao = (localId: string) => {
    setDeducoes(prev => prev.filter(item => item.localId !== localId));
  };

  const validacao = validarReceita({
    form,
    rateios: usarRateio ? rateios : undefined,
    deducoes: canManageDeducoes ? deducoes : undefined,
    unidades: opcoesUnidades.map(option => option.codigo),
    setores: opcoesSetores.map(option => option.codigo),
    contasPrincipais: contasPrincipais.map(option => option.id),
    contasReceita: contasReceita.map(option => option.id),
    contasDeducao: contasDeducao.map(option => option.id),
  });
  const receitaBruta = validacao.valorTotalCents / 100;
  const totalDeducoes = validacao.totalDeducoesCents / 100;
  const receitaLiquida = (validacao.valorTotalCents - validacao.totalDeducoesCents) / 100;

  const mostrarPendencias = () => {
    resumoPendenciasRef.current?.focus({ preventScroll: true });
    resumoPendenciasRef.current?.scrollIntoView({ block: 'start' });
  };

  const solicitarExclusao = () => {
    setDeleteError('');
    setConfirmacaoExclusao(getReceitaExclusao(receitaOriginal, receitas, editarLote));
  };

  const confirmarExclusao = async () => {
    if (!onDelete || !confirmacaoExclusao?.registros.length || busy) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await onDelete(confirmacaoExclusao.registros);
      setConfirmacaoExclusao(null);
      onClose();
    } catch (err: unknown) {
      setDeleteError(err instanceof Error ? err.message : 'Erro ao excluir receita.');
    } finally {
      setDeleting(false);
    }
  };

  const handleSubmit = async () => {
    if (busy) return;
    if (!validacao.valido) {
      setError('');
      mostrarPendencias();
      return;
    }

    setSubmitting(true);
    setError('');

    try {
      await onSubmit({
        data_recebimento: form.data_recebimento,
        nome: form.nome.trim(),
        cliente: form.cliente.trim(),
        descricao: form.descricao.trim() || null,
        valor: receitaBruta,
        plano_conta_id: form.plano_conta_id,
        unidade_codigo: form.unidade_codigo,
        setor_codigo: form.setor_codigo,
        banco: form.banco.trim() || null,
        forma_recebimento: form.forma_recebimento.trim() || null,
        documento: form.documento.trim() || null,
        quantidade_receitas: usarMultiplasReceitas ? quantidadeReceitas : 1,
        editar_lote: isEditing && editarLote,
        rateios: usarRateio ? rateios.map(item => ({
          ...(isEditing && item.id ? { id: item.id } : {}), cliente: item.cliente.trim(),
          unidade_codigo: item.unidade_codigo, setor_codigo: item.setor_codigo,
          plano_conta_id: item.plano_conta_id, valor: Number(item.valor) / 100,
        })) : [],
        deducoes: canManageDeducoes ? deducoes.map(item => ({
          plano_conta_id: item.plano_conta_id,
          valor: parseFloat(item.valor.replace(/\D/g, '')) / 100,
          descricao: item.descricao.trim() || null,
        })) : [],
      });

      setSuccess(true);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar receita.');
    } finally {
      setSubmitting(false);
    }
  };

  const selectClass = "w-full bg-card border border-border rounded-lg px-3 py-2 text-foreground text-sm";

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!value && !busy) onClose(); }}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto" onInteractOutside={event => { if (busy) event.preventDefault(); }}>
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Editar Lançamento de Receita' : clonando ? 'Clonar Lançamento de Receita' : 'Novo Lançamento de Receita'}</DialogTitle>
          <DialogDescription className="sr-only">Informações, rateios e deduções do lançamento de receita.</DialogDescription>
          {loteExistente && <p className="text-sm text-muted-foreground">Edição do lote completo. Os campos gerais afetam todos os itens deste mês.</p>}
          {itemIndividual && <p className="text-sm text-muted-foreground">Edição somente deste item. Os demais rateios não serão alterados.</p>}
        </DialogHeader>

        {success ? (
          <div className="flex flex-col items-center gap-3 py-8">
            <CheckCircle className="w-12 h-12 text-success" />
            <p className="text-lg font-semibold text-foreground">
              {isEditing ? 'Receita atualizada com sucesso!' : clonando ? 'Cópia registrada com sucesso!' : 'Receita registrada com sucesso!'}
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
              <div className="space-y-1">
                <Label htmlFor="receita-data" className="text-sm font-medium">Data de Recebimento *</Label>
                <Input
                  id="receita-data"
                  type="date"
                  value={form.data_recebimento}
                  onChange={event => set('data_recebimento', event.target.value)}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="receita-nome" className="text-sm font-medium">Nome Do Lançador*</Label>
                <Input
                  id="receita-nome"
                  value={form.nome}
                  readOnly
                  className="bg-muted/50 cursor-not-allowed"
                  title="Preenchido automaticamente com o usuário logado"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="receita-cliente" className="text-sm font-medium">{usarRateio ? 'Cliente / Origem Geral *' : 'Cliente / Origem *'}</Label>
                <Input
                  id="receita-cliente"
                  placeholder="Ex: Cliente, contrato ou fonte da receita"
                  value={form.cliente}
                  onChange={event => set('cliente', event.target.value)}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="receita-valor" className="text-sm font-medium">Valor *</Label>
                <Input
                  id="receita-valor"
                  placeholder="R$ 0,00"
                  inputMode="decimal"
                  value={valorDisplay}
                  onChange={event => handleValorChange(event.target.value)}
                />
              </div>

              <div className="space-y-1 md:col-span-2">
                <Label htmlFor="receita-unidade" className="text-sm font-medium">Unidade *</Label>
                <select
                  id="receita-unidade"
                  className={selectClass}
                  value={form.unidade_codigo}
                  disabled={usarRateio}
                  onChange={event => set('unidade_codigo', event.target.value)}
                >
                  <option value="">Selecione...</option>
                  {opcoesUnidades.map(opcao => (
                    <option key={opcao.codigo} value={opcao.codigo}>
                      {opcao.codigo} - {opcao.unidade}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1 md:col-span-2">
                <Label htmlFor="receita-setor" className="text-sm font-medium">Centro de Custo *</Label>
                <select
                  id="receita-setor"
                  className={selectClass}
                  value={form.setor_codigo}
                  disabled={usarRateio}
                  onChange={event => set('setor_codigo', event.target.value)}
                >
                  <option value="">Selecione...</option>
                  {opcoesSetores.map(opcao => (
                    <option key={opcao.codigo} value={opcao.codigo}>
                      {opcao.setor}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1 md:col-span-2">
                <Label htmlFor="receita-conta" className="text-sm font-medium">Conta Analítica *</Label>
                <select
                  id="receita-conta"
                  className={selectClass}
                  value={form.plano_conta_id}
                  disabled={usarRateio}
                  onChange={event => set('plano_conta_id', event.target.value)}
                >
                  <option value="">Selecione...</option>
                  {contasPrincipais.map(opcao => (
                    <option key={opcao.id} value={opcao.id}>
                      {opcao.nome}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground">
                  {isEditing
                    ? 'Conta analítica já classificada no plano de contas.'
                    : 'Somente contas analíticas de natureza Receita aparecem aqui. Impostos entram abaixo como Dedução.'}
                </p>
              </div>

              <div className="space-y-1">
                <Label className="text-sm text-muted-foreground">Banco</Label>
                <Input
                  placeholder="Opcional"
                  value={form.banco}
                  onChange={event => set('banco', event.target.value)}
                />
              </div>

              <div className="space-y-1">
                <Label className="text-sm text-muted-foreground">Forma de Recebimento</Label>
                <Input
                  placeholder="PIX, boleto, transferência..."
                  value={form.forma_recebimento}
                  onChange={event => set('forma_recebimento', event.target.value)}
                />
              </div>



              <div className="space-y-1">
                <Label className="text-sm text-muted-foreground">Documento</Label>
                <Input
                  placeholder="NF, contrato, recibo..."
                  value={form.documento}
                  onChange={event => set('documento', event.target.value)}
                />
              </div>

              <div className="space-y-1">
                <Label className="text-sm text-muted-foreground">Observação</Label>
                <Input
                  placeholder="Observação opcional"
                  value={form.descricao}
                  onChange={event => set('descricao', event.target.value)}
                />
              </div>

              {canManageDeducoes && !itemIndividual && <ReceitaBatchFields
                multiple={usarMultiplasReceitas}
                onMultipleChange={setUsarMultiplasReceitas}
                quantity={quantidadeReceitas}
                onQuantityChange={value => setQuantidadeReceitas(Math.max(2, clampMonthlyOccurrences(value)))}
                startDate={form.data_recebimento}
                totalCents={validacao.valorTotalCents}
                split={usarRateio}
                lockedSplit={loteExistente}
                onSplitChange={checked => {
                  setUsarRateio(checked);
                  if (checked && rateios.length === 0) setRateios([
                    createReceitaRateio({ cliente: form.cliente, unidade_codigo: form.unidade_codigo, setor_codigo: form.setor_codigo, plano_conta_id: form.plano_conta_id, valor: form.valor }),
                    createReceitaRateio({ cliente: form.cliente, unidade_codigo: form.unidade_codigo, setor_codigo: form.setor_codigo, plano_conta_id: form.plano_conta_id }),
                  ]);
                }}
                items={rateios}
                onItemsChange={setRateios}
                seed={{ cliente: form.cliente, unidade_codigo: form.unidade_codigo, setor_codigo: form.setor_codigo, plano_conta_id: form.plano_conta_id }}
                contas={contasReceita} unidades={opcoesUnidades} setores={opcoesSetores} editing={isEditing}
                temPendencias={!validacao.validacaoRateios.valido}
                onVerPendencias={mostrarPendencias}
              />}

              {canManageDeducoes && (
                <div className="md:col-span-2 rounded-lg border border-border bg-muted/20 p-4 space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-foreground">Impostos / Deduções</h4>
                      <p className="text-xs text-muted-foreground">
                        {validacao.deducaoSemReceita
                          ? 'Receita zerada: as deduções serão vinculadas ao único destino selecionado.'
                          : usarRateio ? 'As deduções serão distribuídas proporcionalmente entre os rateios, com fechamento em centavos.' : 'Lance ISS, ICMS, PIS/COFINS ou outras deduções vinculadas a esta receita.'}
                      </p>
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={addDeducao} disabled={deducoes.length >= 100 || busy} className="gap-1">
                      <Plus className="h-4 w-4" />
                      Adicionar Dedução
                    </Button>
                  </div>

                  {deducoes.length > 0 && (
                    <div className="space-y-3">
                      {deducoes.map((deducao, index) => (
                        <fieldset
                          key={deducao.localId}
                          className="grid min-w-0 grid-cols-1 gap-3 rounded-lg border border-border bg-background/70 p-3 md:grid-cols-[minmax(0,1fr)_150px_minmax(0,1fr)_auto]"
                        >
                          <legend className="px-1 text-sm font-semibold">Dedução {index + 1}</legend>
                          <div className="space-y-1">
                            <Label htmlFor={`deducao-conta-${deducao.localId}`} className="text-xs text-muted-foreground">Conta de Dedução *</Label>
                            <select
                              id={`deducao-conta-${deducao.localId}`}
                              className={selectClass}
                              value={deducao.plano_conta_id}
                              onChange={event => handleDeducaoChange(deducao.localId, 'plano_conta_id', event.target.value)}
                            >
                              <option value="">Selecione...</option>
                              {contasDeducao.map(opcao => (
                                <option key={opcao.id} value={opcao.id}>
                                  {opcao.nome}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="space-y-1">
                            <Label htmlFor={`deducao-valor-${deducao.localId}`} className="text-xs text-muted-foreground">Valor *</Label>
                            <Input
                              id={`deducao-valor-${deducao.localId}`}
                              placeholder="R$ 0,00"
                              inputMode="decimal"
                              value={deducao.valorDisplay}
                              onChange={event => handleDeducaoValorChange(deducao.localId, event.target.value)}
                            />
                          </div>

                          <div className="space-y-1">
                            <Label className="text-xs text-muted-foreground">Observação</Label>
                            <Input
                              placeholder={`Dedução ${index + 1}`}
                              value={deducao.descricao}
                              onChange={event => handleDeducaoChange(deducao.localId, 'descricao', event.target.value)}
                            />
                          </div>

                          <div className="flex items-end">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-10 w-10 p-0 text-destructive hover:text-destructive"
                              onClick={() => removeDeducao(deducao.localId)}
                              title="Remover dedução"
                              aria-label={`Remover dedução ${index + 1}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </fieldset>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-lg border border-border bg-background/70 px-3 py-2">
                      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Receita Bruta</div>
                      <div className="font-bold text-emerald-500">{fmtBRL(receitaBruta)}</div>
                    </div>
                    <div className="rounded-lg border border-border bg-background/70 px-3 py-2">
                      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Total de Deduções</div>
                      <div className="font-bold text-red-500">{fmtBRL(totalDeducoes ? -totalDeducoes : 0)}</div>
                    </div>
                    <div className="rounded-lg border border-border bg-background/70 px-3 py-2">
                      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Receita Líquida</div>
                      <div className={`font-bold ${receitaLiquida < 0 ? 'text-red-500' : 'text-primary'}`}>
                        {fmtBRL(receitaLiquida)}
                      </div>
                    </div>
                  </div>

                  {!validacao.validacaoDeducoes.valido && (
                    <Button type="button" variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={mostrarPendencias}>
                      <AlertCircle className="h-4 w-4" />Ver pendências das deduções
                    </Button>
                  )}

                  {contasDeducao.length === 0 && (
                    <p className="text-xs text-destructive">
                      Nenhuma conta analítica de natureza Dedução foi encontrada no plano de contas.
                    </p>
                  )}
                </div>
              )}
            </div>

            <LancamentoValidationSummary
              ref={resumoPendenciasRef}
              errosLancamento={validacao.errosLancamento}
              validacaoRateios={usarRateio ? validacao.validacaoRateios : undefined}
              validacaoDeducoes={canManageDeducoes ? validacao.validacaoDeducoes : undefined}
            />
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}

            <DialogFooter className="flex gap-2 sm:justify-between sm:space-x-0">
              {isEditing && onDelete && <Button variant="destructive" onClick={solicitarExclusao} disabled={busy}>
                <Trash2 className="h-4 w-4" />{loteExistente ? 'Excluir Lote' : isDeducaoRow ? 'Excluir Dedução' : 'Excluir Receita'}
              </Button>}
              <div className="flex flex-wrap items-center justify-end gap-2 sm:ml-auto">
                {isEditing && onClone && canManageDeducoes && <Button variant="outline" onClick={onClone} disabled={busy}>
                  <Copy className="h-4 w-4" />Clonar Lançamento
                </Button>}
                <Button variant="ghost" onClick={onClose} disabled={busy}>Fechar</Button>
                <Button variant="outline" onClick={resetForm} disabled={busy}>
                  {isEditing || clonando ? 'Restaurar' : 'Limpar'}
                </Button>
                <Button onClick={handleSubmit} disabled={busy}>
                  {submitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                  {isEditing ? 'Salvar Alterações' : clonando ? 'Criar Cópia' : 'Salvar'}
                </Button>
              </div>
            </DialogFooter>
            <AlertDialog open={!!confirmacaoExclusao} onOpenChange={value => { if (!value && !deleting) setConfirmacaoExclusao(null); }}>
              <AlertDialogContent className="max-h-[90dvh] max-w-[calc(100vw-2rem)] overflow-y-auto sm:max-w-md" onEscapeKeyDown={event => { if (deleting) event.preventDefault(); }}>
                <AlertDialogHeader>
                  <AlertDialogTitle>{loteExistente ? 'Excluir lote de receitas?' : isDeducaoRow ? 'Excluir esta dedução?' : 'Excluir esta receita?'}</AlertDialogTitle>
                  <AlertDialogDescription>
                    {receita?.cliente} · {fmtDate(receita?.data_recebimento)} · {fmtBRL(isDeducaoRow ? -(receita?.valor || 0) : receita?.valor)}.
                    {' '}Serão excluídos {confirmacaoExclusao?.items.length || 0} registro(s)
                    {!!confirmacaoExclusao?.deducoes && ` e ${confirmacaoExclusao.deducoes} dedução(ões) vinculada(s)`}.
                    {' '}Outros lançamentos e meses não serão alterados. Esta ação não pode ser desfeita.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                {deleteError && <p className="text-sm text-destructive" role="alert">{deleteError}</p>}
                <AlertDialogFooter>
                  <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
                  <Button variant="destructive" onClick={confirmarExclusao} disabled={deleting || !confirmacaoExclusao?.registros.length}>
                    {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
                    Confirmar Exclusão
                  </Button>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};

const Receitas: React.FC = () => {
  const hook = useReceitas();
  const { profile } = useAuth();
  const { toast } = useToast();
  const canManageReceitas = canManageExistingFinancialData(profile?.role);
  const [formOpen, setFormOpen] = useState(false);
  const [editingReceita, setEditingReceita] = useState<Receita | null>(null);
  const [editarLote, setEditarLote] = useState(false);
  const [clonando, setClonando] = useState(false);
  const [expandedLotes, setExpandedLotes] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(0);

  useEffect(() => {
    hook.fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const opcoesContaAnalitica = useMemo(
    () => hook.opcoesContas.map(opcao => opcao.nome),
    [hook.opcoesContas]
  );

  const opcoesUnidades = useMemo(
    () => uniqueOptions(hook.opcoesUnidades.map(opcao => opcao.unidade)),
    [hook.opcoesUnidades]
  );

  const opcoesCentrosCusto = useMemo(
    () => uniqueOptions(hook.opcoesSetores.map(opcao => opcao.setor)),
    [hook.opcoesSetores]
  );

  const opcoesBancos = useMemo(
    () => uniqueOptions(hook.allData.map(row => row.banco)),
    [hook.allData]
  );

  const opcoesClientesOrigens = useMemo(
    () => uniqueOptions(hook.allData.flatMap(row => [row.cliente, row.rateio_cliente_geral || ''])),
    [hook.allData]
  );

  const opcoesFormas = useMemo(
    () => uniqueOptions(hook.allData.map(row => row.forma_recebimento)),
    [hook.allData]
  );

  const hasFilters = Boolean(
    hook.filters.dataInicio ||
    hook.filters.dataFim ||
    hook.filters.buscaGeral.trim() ||
    hook.filters.unidade.length > 0 ||
    hook.filters.centroCusto.length > 0 ||
    hook.filters.contaAnalitica.length > 0 ||
    hook.filters.banco.length > 0 ||
    hook.filters.clienteOrigem.length > 0 ||
    hook.filters.forma.length > 0
  );

  const sortedData = useMemo(() => {
    return groupReceitas([...hook.data].sort((a, b) =>
      (b.data_recebimento || '').localeCompare(a.data_recebimento || '')
    ));
  }, [hook.data]);

  const totalPages = Math.max(1, Math.ceil(sortedData.length / PAGE_SIZE));
  const pageData = sortedData.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const pageStart = sortedData.length === 0 ? 0 : page * PAGE_SIZE + 1;
  const pageEnd = Math.min((page + 1) * PAGE_SIZE, sortedData.length);

  useEffect(() => {
    setPage(0);
  }, [hook.filters]);

  useEffect(() => {
    setPage(currentPage => Math.min(currentPage, totalPages - 1));
  }, [totalPages]);

  const renderNatureza = (row: Receita) => {
    const isDeducao = row.conta_natureza === 'Dedução';
    return (
      <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${isDeducao
        ? 'bg-red-500/15 text-red-600 dark:text-red-400'
        : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
        }`}>
        {row.conta_natureza || '-'}
      </span>
    );
  };

  const handleCloseForm = () => {
    setFormOpen(false);
    setEditingReceita(null);
    setEditarLote(false);
    setClonando(false);
  };

  const handleOpenNew = () => {
    setEditingReceita(null);
    setEditarLote(false);
    setClonando(false);
    setFormOpen(true);
  };

  const handleOpenEdit = (row: Receita, lote: boolean) => {
    setEditingReceita(row);
    setEditarLote(lote);
    setClonando(false);
    setFormOpen(true);
  };

  const handleSubmitReceita = (payload: ReceitaFormPayload) => {
    if (editingReceita?.id && !clonando) {
      if (!canManageReceitas) throw new Error('Seu perfil pode lançar receitas, mas não pode editar registros existentes.');
      return hook.updateReceita(editingReceita.id, payload);
    }

    return hook.submitReceita(payload);
  };

  const handleDeleteReceita = async (registros: ReceitaExclusaoRegistro[]) => {
    if (!canManageReceitas || !editingReceita?.id || clonando) throw new Error('Seu perfil não pode excluir este lançamento.');
    await hook.deleteReceita(editingReceita.id, editarLote, registros);
    toast({ title: 'Lançamento excluído', description: `${registros.length} registro(s) removido(s).` });
  };

  return (
    <div className="min-h-full">
      <div className="max-w-[1400px] mx-auto p-4 md:p-8 space-y-4 md:space-y-6">
        <div className="flex items-center gap-3">
          <div
            className="w-11 h-11 rounded-xl flex items-center justify-center shadow-glow"
            style={{ background: 'linear-gradient(135deg, #22c55e 0%, #0f766e 100%)' }}
          >
            <TrendingUp className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-extrabold text-foreground">RECEITAS</h1>
            <p className="text-sm text-muted-foreground">Faturamento e recebimentos da empresa</p>
          </div>
        </div>

        {hook.error && (
          <div className="alert alert-error">
            <span>Erro ao carregar receitas: {hook.error}</span>
          </div>
        )}

        <div className="card" style={{ position: 'relative', zIndex: 40 }}>
          <div className="flex flex-wrap justify-between items-center mb-4 gap-3">
            <h3 className="text-lg font-bold text-foreground">Filtros</h3>
            <div className="flex items-center gap-3 flex-wrap">
              <Button variant="outline" size="sm" onClick={handleOpenNew} className="gap-1">
                <FileEdit className="w-4 h-4" /> Novo Lançamento
              </Button>
              <Button variant="outline" size="sm" onClick={hook.fetchData} className="gap-1">
                <RefreshCw className="w-4 h-4" /> Atualizar
              </Button>
              <span className="text-sm text-muted-foreground">
                Total: <strong className="text-foreground">{hook.data.length}</strong> registros
              </span>
              {hasFilters && (
                <Button variant="outline" size="sm" onClick={hook.clearFilters} className="gap-1">
                  <X className="w-3 h-3" /> Limpar
                </Button>
              )}
            </div>
          </div>

          <ReceitaFormDialog
            open={formOpen}
            onClose={handleCloseForm}
            receita={editingReceita}
            editarLote={editarLote}
            clonando={clonando}
            receitas={hook.allData}
            opcoesContas={hook.opcoesContas}
            opcoesUnidades={hook.opcoesUnidades}
            opcoesSetores={hook.opcoesSetores}
            onSubmit={handleSubmitReceita}
            onClone={canManageReceitas ? () => setClonando(true) : undefined}
            onDelete={canManageReceitas ? handleDeleteReceita : undefined}
          />

          <div className="filter-section">
            <div className="form-group md:col-span-2">
              <Label className="form-label">Buscar Geral</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  className="form-control w-full pl-9"
                  placeholder="Pesquisar cliente, unidade, centro de custo, banco, documento ou observação"
                  value={hook.filters.buscaGeral}
                  onChange={event => hook.setFilters({ buscaGeral: event.target.value })}
                />
              </div>
            </div>

            <MonthPeriodNavigator
              startDate={hook.filters.dataInicio}
              endDate={hook.filters.dataFim}
              onChange={period => hook.setFilters({
                dataInicio: period.startDate,
                dataFim: period.endDate,
              })}
            />

            <MultiSelect
              label="Unidade"
              options={opcoesUnidades}
              selected={hook.filters.unidade}
              onChange={selected => hook.setFilters({ unidade: selected })}
            />

            <div className="form-group">
              <Label className="form-label">Data Inicial</Label>
              <input
                type="date"
                className="form-control bg-card border border-border rounded-lg px-3 py-2 text-foreground w-full"
                value={hook.filters.dataInicio}
                onChange={event => hook.setFilters({ dataInicio: event.target.value })}
              />
            </div>

            <div className="form-group">
              <Label className="form-label">Data Final</Label>
              <input
                type="date"
                className="form-control bg-card border border-border rounded-lg px-3 py-2 text-foreground w-full"
                value={hook.filters.dataFim}
                onChange={event => hook.setFilters({ dataFim: event.target.value })}
              />
            </div>

            <MultiSelect
              label="Cliente / Origem"
              options={opcoesClientesOrigens}
              selected={hook.filters.clienteOrigem}
              onChange={selected => hook.setFilters({ clienteOrigem: selected })}
            />

            <MultiSelect
              label="Centro de Custo"
              options={opcoesCentrosCusto}
              selected={hook.filters.centroCusto}
              onChange={selected => hook.setFilters({ centroCusto: selected })}
            />

            <MultiSelect
              label="Conta Analítica"
              options={opcoesContaAnalitica}
              selected={hook.filters.contaAnalitica}
              onChange={(selected) => hook.setFilters({ contaAnalitica: selected })}
            />

            <MultiSelect
              label="Banco"
              options={opcoesBancos}
              selected={hook.filters.banco}
              onChange={selected => hook.setFilters({ banco: selected })}
            />

            <MultiSelect
              label="Forma"
              options={opcoesFormas}
              selected={hook.filters.forma}
              onChange={selected => hook.setFilters({ forma: selected })}
            />
          </div>
        </div>

        {hook.isLoading && hook.allData.length === 0 ? (
          <LoadingSpinner message="Carregando receitas..." />
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="card">
                <div className="text-xs text-muted-foreground uppercase tracking-wide">Receita Bruta</div>
                <div className="text-xl font-extrabold text-emerald-500 mt-1">{fmtBRL(hook.kpis.totalReceitas)}</div>
              </div>
              <div className="card">
                <div className="text-xs text-muted-foreground uppercase tracking-wide">Deduções</div>
                <div className="text-xl font-extrabold text-red-500 mt-1">{fmtBRL(hook.kpis.totalDeducoes ? -hook.kpis.totalDeducoes : 0)}</div>
              </div>
              <div className="card">
                <div className="text-xs text-muted-foreground uppercase tracking-wide">Receita Líquida</div>
                <div className={`text-xl font-extrabold mt-1 ${hook.kpis.receitaLiquida < 0 ? 'text-red-500' : 'text-primary'}`}>{fmtBRL(hook.kpis.receitaLiquida)}</div>
              </div>
            </div>

            <div className="card overflow-hidden">
              <div className="flex items-center justify-between gap-3 mb-4">
                <div>
                  <h3 className="text-lg font-bold text-foreground">Lançamentos de Receita</h3>
                  <p className="text-sm text-muted-foreground">
                    Entradas classificadas pelo plano de contas para compor a DRE.
                  </p>
                </div>
              </div>

              <div className="max-h-[620px] w-full overflow-auto [scrollbar-gutter:stable]">
                <table className="data-table w-full min-w-[1260px] table-fixed [&_th]:px-2 [&_th]:py-3 [&_th]:text-[11px] [&_td]:break-words [&_td]:px-2 [&_td]:py-3 [&_td]:text-[11px] [&_td]:align-top">
                  <colgroup>
                    {canManageReceitas && <col className="w-12" />}
                    <col className="w-[88px]" />
                    <col className="w-[132px]" />
                    <col className="w-[108px]" />
                    <col className="w-[132px]" />
                    <col className="w-[160px]" />
                    <col className="w-20" />
                    <col className="w-[88px]" />
                    <col className="w-[72px]" />
                    <col className="w-[105px]" />
                    <col className="w-[140px]" />
                    <col className="w-[112px]" />
                  </colgroup>
                  <thead>
                    <tr>
                      {canManageReceitas && <th>Ação</th>}
                      <th>Data</th>
                      <th>Cliente / Origem</th>
                      <th>Unidade</th>
                      <th>Centro de Custo</th>
                      <th>Conta Analítica</th>
                      <th>Natureza</th>
                      <th>Banco</th>
                      <th>Forma</th>
                      <th>Documento</th>
                      <th className="sticky right-[112px] z-20 border-l border-border bg-muted">Observação</th>
                      <th className="sticky right-0 z-20 bg-muted text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageData.map(group => (
                      <React.Fragment key={group.key}>
                        {group.isLote && <tr className="bg-muted/40">
                          <td colSpan={canManageReceitas ? 12 : 11}>
                            <div className="flex flex-wrap items-center gap-3">
                              <Button variant="ghost" size="icon" aria-label={expandedLotes.has(group.key) ? 'Recolher rateios' : 'Expandir rateios'} title={expandedLotes.has(group.key) ? 'Recolher rateios' : 'Expandir rateios'} aria-expanded={expandedLotes.has(group.key)} onClick={() => setExpandedLotes(previous => {
                                const next = new Set(previous);
                                if (next.has(group.key)) next.delete(group.key); else next.add(group.key);
                                return next;
                              })}>{expandedLotes.has(group.key) ? <ChevronDown /> : <ChevronRight />}</Button>
                              <span>{fmtDate(group.row.data_recebimento)}</span>
                              <strong>{group.row.rateio_cliente_geral || group.row.cliente}</strong>
                              <span>{group.items.length} rateio(s) nos filtros</span>
                              <strong>{fmtBRL(group.items.reduce((sum, row) => sum + receitaCents(row.valor), 0) / 100)}</strong>
                              {group.row.parcela_total && <span>Parcela {group.row.parcela_numero}/{group.row.parcela_total}</span>}
                              {canManageReceitas && <Button variant="outline" size="sm" className="gap-1" title="Editar lote completo, incluindo itens fora dos filtros" onClick={() => handleOpenEdit(group.row, true)}><Pencil className="h-3 w-3" />Editar lote completo</Button>}
                            </div>
                          </td>
                        </tr>}
                        {(!group.isLote || expandedLotes.has(group.key)) && group.items.map(row => (
                      <tr key={row.id} className="group">
                        {canManageReceitas && (
                          <td>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-6 w-6 p-0"
                              onClick={() => handleOpenEdit(row, false)}
                              title="Editar receita"
                            >
                              <Pencil className="w-3 h-3 text-muted-foreground hover:text-primary" />
                            </Button>
                          </td>
                        )}
                        <td className="whitespace-nowrap font-medium">{fmtDate(row.data_recebimento)}
                          {row.parcela_total && <div className="text-[10px] text-muted-foreground">Parcela {row.parcela_numero}/{row.parcela_total}</div>}
                        </td>
                        <td className="font-medium">{row.cliente || '-'}</td>
                        <td>{row.unidade_nome ? `${row.unidade_codigo} - ${row.unidade_nome}` : '-'}</td>
                        <td>{row.setor_nome || '-'}</td>
                        <td>
                          <div className="font-semibold">{row.conta_analitica || '-'}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {row.grupo_conta || '-'} / {row.subgrupo_conta || '-'}
                          </div>
                        </td>
                        <td>{renderNatureza(row)}</td>
                        <td>{row.banco || '-'}</td>
                        <td>{row.forma_recebimento || '-'}</td>
                        <td className="break-words">{row.documento || '-'}</td>
                        <td className="sticky right-[112px] z-[5] break-words border-l border-border bg-card group-hover:bg-muted">
                          {row.descricao || '-'}
                        </td>
                        <td className={`sticky right-0 z-[5] whitespace-nowrap bg-card text-right font-semibold group-hover:bg-muted ${row.conta_natureza === 'Dedução' ? 'text-red-500' : ''}`}>
                          {fmtBRL(row.conta_natureza === 'Dedução' ? -(Number(row.valor) || 0) : row.valor)}
                        </td>
                      </tr>
                        ))}
                      </React.Fragment>
                    ))}
                    {pageData.length === 0 && (
                      <tr>
                        <td colSpan={canManageReceitas ? 12 : 11} className="text-center py-8 text-muted-foreground">
                          Nenhuma receita encontrada.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {sortedData.length > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-4 mt-4 border-t border-border">
                  <span className="text-xs text-muted-foreground">
                    Mostrando {pageStart}-{pageEnd} de {sortedData.length} linha(s)
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-muted-foreground">
                      Página {page + 1} de {totalPages}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={page === 0}
                        onClick={() => setPage(current => Math.max(0, current - 1))}
                        title="Página anterior"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={page >= totalPages - 1}
                        onClick={() => setPage(current => Math.min(totalPages - 1, current + 1))}
                        title="Próxima página"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default Receitas;
