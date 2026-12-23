import { forwardRef } from 'react';
import { AlertCircle } from 'lucide-react';

type ValidacaoLinhas = {
  valido: boolean;
  pendencias: readonly { numero: number; mensagens: readonly string[] }[];
  errosGerais: readonly string[];
};

interface Props {
  validacaoRateios?: ValidacaoLinhas;
  validacaoDeducoes?: ValidacaoLinhas;
  errosLancamento?: readonly string[];
}

export const LancamentoValidationSummary = forwardRef<HTMLDivElement, Props>(({
  validacaoRateios,
  validacaoDeducoes,
  errosLancamento = [],
}, ref) => {
  const grupos = [
    { titulo: 'Pendências nos rateios', tipo: 'Rateio', validacao: validacaoRateios },
    { titulo: 'Pendências nas deduções', tipo: 'Dedução', validacao: validacaoDeducoes },
  ].filter(grupo => grupo.validacao && !grupo.validacao.valido);
  const temPendencias = errosLancamento.length > 0 || grupos.length > 0;

  return (
    <div
      ref={ref}
      role="status"
      aria-live="polite"
      tabIndex={temPendencias ? -1 : undefined}
      className={temPendencias
        ? 'min-w-0 space-y-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm'
        : 'sr-only'}
    >
      {!temPendencias && (validacaoRateios ? 'Todos os rateios estão válidos.' : 'Campos do lançamento válidos.')}

      {errosLancamento.length > 0 && (
        <div className="space-y-2">
          <p className="flex items-center gap-2 font-semibold text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            Pendências do lançamento
          </p>
          <ul className="space-y-1.5 break-words text-foreground">
            {errosLancamento.map(mensagem => <li key={mensagem}>{mensagem}.</li>)}
          </ul>
        </div>
      )}

      {grupos.map(({ titulo, tipo, validacao }) => validacao && (
        <div key={tipo} className="space-y-2">
          <p className="flex items-center gap-2 font-semibold text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {titulo}
          </p>
          <ul className="space-y-1.5 break-words text-foreground">
            {validacao.pendencias.map(({ numero, mensagens }) => (
              <li key={numero}>
                <strong>{tipo} {numero}:</strong> {mensagens.join('; ')}.
              </li>
            ))}
            {validacao.errosGerais.map(mensagem => (
              <li key={mensagem} className="text-destructive">{mensagem}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
});
LancamentoValidationSummary.displayName = 'LancamentoValidationSummary';
