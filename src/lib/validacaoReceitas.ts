type CamposReceita = {
  cliente: string;
  unidade_codigo: string;
  setor_codigo: string;
  plano_conta_id: string;
  valor: string;
};

type CamposDeducao = { plano_conta_id: string; valor: string };
type Pendencia = { numero: number; mensagens: string[] };

interface ValidacaoReceitaInput {
  form: CamposReceita & { data_recebimento: string; nome: string };
  rateios?: readonly CamposReceita[];
  deducoes?: readonly CamposDeducao[];
  unidades: readonly string[];
  setores: readonly string[];
  contasPrincipais: readonly string[];
  contasReceita: readonly string[];
  contasDeducao: readonly string[];
}

const MAX_CENTS = 99999999999999; // numeric(14,2)

const parseCents = (digits: string): number | null => {
  if (!/^\d+$/.test(digits)) return null;
  const cents = Number(digits);
  return Number.isSafeInteger(cents) && cents <= MAX_CENTS ? cents : null;
};

const money = (cents: number) => (cents / 100).toLocaleString('pt-BR', {
  style: 'currency', currency: 'BRL',
});

const validarValor = (raw: string, aceitarZero: boolean, mensagemZero = 'Valor zerado') => {
  if (!raw.trim()) return 'Valor não preenchido';
  const cents = parseCents(raw);
  if (cents === null) return 'Valor inválido ou acima do limite';
  if (cents === 0 && !aceitarZero) return mensagemZero;
  return null;
};

const validarSelecao = (value: string, options: Set<string>, label: string, genero = 'a') =>
  !value ? `${label} não selecionad${genero}` : !options.has(value) ? `${label} não disponível` : null;

export const validarReceita = (input: ValidacaoReceitaInput) => {
  const { form, rateios, deducoes } = input;
  const unidades = new Set(input.unidades);
  const setores = new Set(input.setores);
  const contasPrincipais = new Set(input.contasPrincipais);
  const contasReceita = new Set(input.contasReceita);
  const contasDeducao = new Set(input.contasDeducao);
  const valorCents = parseCents(form.valor);
  const valorTotalCents = valorCents ?? 0;

  const pendenciasDeducoes: Pendencia[] = [];
  const errosDeducoes: string[] = [];
  let totalDeducoesCents = 0;
  deducoes?.forEach((item, index) => {
    const mensagens = [
      validarSelecao(item.plano_conta_id, contasDeducao, 'Conta de Dedução'),
      validarValor(item.valor, false),
    ].filter((mensagem): mensagem is string => mensagem !== null);
    totalDeducoesCents += parseCents(item.valor) ?? 0;
    if (mensagens.length) pendenciasDeducoes.push({ numero: index + 1, mensagens });
  });
  if ((deducoes?.length || 0) > 100) errosDeducoes.push('O limite é de 100 deduções por lançamento.');
  if (!Number.isSafeInteger(totalDeducoesCents)) errosDeducoes.push('O total de deduções ultrapassa o limite de valores.');
  if (valorCents !== null && valorCents > 0 && totalDeducoesCents > valorCents) {
    errosDeducoes.push('O total de impostos/deduções não pode ser maior que a receita bruta.');
  }
  const validacaoDeducoes = {
    valido: pendenciasDeducoes.length === 0 && errosDeducoes.length === 0,
    pendencias: pendenciasDeducoes,
    errosGerais: errosDeducoes,
  };
  const deducaoSemReceita = valorCents === 0 && totalDeducoesCents > 0 && validacaoDeducoes.valido;

  const validarClassificacao = (item: CamposReceita, contas: Set<string>) => [
    validarSelecao(item.unidade_codigo, unidades, 'Unidade/cidade'),
    validarSelecao(item.setor_codigo, setores, 'Centro de Custo', 'o'),
    validarSelecao(item.plano_conta_id, contas, 'Conta Analítica'),
  ].filter((mensagem): mensagem is string => mensagem !== null);

  const errosLancamento: string[] = [];
  if (!form.data_recebimento) errosLancamento.push('Data de recebimento não preenchida');
  if (!form.nome.trim()) errosLancamento.push('Nome do lançador não preenchido');
  if (!form.cliente.trim()) errosLancamento.push(rateios ? 'Cliente / Origem Geral não preenchido' : 'Cliente / Origem não preenchido');
  const erroValor = validarValor(form.valor, deducaoSemReceita,
    deducoes ? 'Valor zerado só é permitido com uma dedução válida' : 'Valor zerado');
  if (erroValor) errosLancamento.push(erroValor);
  if (!rateios) errosLancamento.push(...validarClassificacao(form, contasPrincipais));

  const pendenciasRateios: Pendencia[] = [];
  const errosRateios: string[] = [];
  let somaRateioCents = 0;
  rateios?.forEach((item, index) => {
    const mensagens = validarClassificacao(item, contasReceita);
    if (!item.cliente.trim()) mensagens.push('Cliente / Origem não preenchido');
    const erro = validarValor(item.valor, deducaoSemReceita);
    if (erro) mensagens.push(erro);
    somaRateioCents += parseCents(item.valor) ?? 0;
    if (mensagens.length) pendenciasRateios.push({ numero: index + 1, mensagens });
  });
  const diferencaRateioCents = valorTotalCents - somaRateioCents;
  if (rateios) {
    if (rateios.length === 0) errosRateios.push('Adicione pelo menos um rateio.');
    if (rateios.length > 100) errosRateios.push('O limite é de 100 rateios por lançamento.');
    if (deducaoSemReceita && rateios.length > 1) {
      errosRateios.push('Receita zerada com dedução precisa de um único destino. Mantenha apenas um rateio.');
    }
    if (diferencaRateioCents !== 0) {
      errosRateios.push(diferencaRateioCents > 0
        ? `Faltam ${money(diferencaRateioCents)} nos rateios para completar o Valor Geral.`
        : `A soma dos rateios ultrapassa o Valor Geral em ${money(-diferencaRateioCents)}.`);
    }
  }
  const validacaoRateios = {
    valido: pendenciasRateios.length === 0 && errosRateios.length === 0,
    pendencias: pendenciasRateios,
    errosGerais: errosRateios,
  };

  return {
    valido: errosLancamento.length === 0 && validacaoRateios.valido && validacaoDeducoes.valido,
    errosLancamento,
    validacaoRateios,
    validacaoDeducoes,
    valorTotalCents,
    totalDeducoesCents,
    deducaoSemReceita,
  };
};
