export type RateioCampos = {
  unidade_id: string;
  centro_de_custo_id: string;
  plano_conta_id: string;
  favorecido: string;
  status_pag: string;
  valor: string;
};

export type PendenciaRateio = {
  numero: number;
  mensagens: string[];
};

export const extractDigits = (raw: string): string => raw.replace(/\D/g, '');

export const centsFromDigits = (raw: string): number => {
  const digits = extractDigits(raw);
  return digits ? parseInt(digits, 10) : 0;
};

type CamposEdicaoLancamento = Partial<Pick<RateioCampos,
  'unidade_id' | 'centro_de_custo_id' | 'plano_conta_id' | 'favorecido'
> & { data_lancamento: string; nome: string }>;

export const validarCamposEdicaoLancamento = (
  form: CamposEdicaoLancamento,
  valorDigits: string,
  usarRateio: boolean,
): string[] => {
  const mensagens: string[] = [];

  if (!form.data_lancamento) mensagens.push('Data para pagamento não preenchida');
  if (!form.nome?.trim()) mensagens.push('Nome do lançador não preenchido');
  if (!form.favorecido?.trim()) mensagens.push(usarRateio
    ? 'Favorecido Geral não preenchido'
    : 'Favorecido não preenchido');

  // With splits enabled, their validator already checks the total and allocations.
  if (!usarRateio) {
    if (!form.unidade_id) mensagens.push('Unidade/cidade não selecionada');
    if (!form.centro_de_custo_id) mensagens.push('Centro de Custo não selecionado');
    if (!form.plano_conta_id) mensagens.push('Conta Analítica não selecionada');
    if (!extractDigits(valorDigits)) mensagens.push('Valor não preenchido');
    else if (!(centsFromDigits(valorDigits) > 0)) mensagens.push('Valor zerado');
  }

  return mensagens;
};

export const validarRateios = (rateios: readonly RateioCampos[], valorTotalCents: number) => {
  const pendencias: PendenciaRateio[] = [];
  const errosGerais: string[] = [];
  let somaRateioCents = 0;

  rateios.forEach((rateio, index) => {
    const mensagens: string[] = [];
    const valorCents = centsFromDigits(rateio.valor);
    somaRateioCents += valorCents;

    if (!rateio.unidade_id) mensagens.push('Unidade/cidade não selecionada');
    if (!rateio.centro_de_custo_id) mensagens.push('Centro de Custo não selecionado');
    if (!rateio.plano_conta_id) mensagens.push('Conta Analítica não selecionada');
    if (!rateio.favorecido.trim()) mensagens.push('Favorecido não preenchido');
    if (!rateio.status_pag) mensagens.push('Status do pagamento não selecionado');
    if (!extractDigits(rateio.valor)) mensagens.push('Valor não preenchido');
    else if (!(valorCents > 0)) mensagens.push('Valor zerado');

    if (mensagens.length > 0) pendencias.push({ numero: index + 1, mensagens });
  });

  const diferencaRateioCents = valorTotalCents - somaRateioCents;

  if (rateios.length === 0) errosGerais.push('Adicione pelo menos um rateio.');
  if (!(valorTotalCents > 0)) errosGerais.push('O Valor Geral precisa ser maior que zero.');
  if (diferencaRateioCents !== 0) {
    const valor = (Math.abs(diferencaRateioCents) / 100).toLocaleString('pt-BR', {
      style: 'currency', currency: 'BRL',
    });
    errosGerais.push(diferencaRateioCents > 0
      ? `Faltam ${valor} nos rateios para completar o Valor Geral.`
      : `A soma dos rateios ultrapassa o Valor Geral em ${valor}.`);
  }

  return {
    valido: pendencias.length === 0 && errosGerais.length === 0,
    pendencias,
    errosGerais,
    somaRateioCents,
    diferencaRateioCents,
  };
};
