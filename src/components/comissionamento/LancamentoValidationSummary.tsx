import { forwardRef } from 'react';
import { AlertCircle } from 'lucide-react';
import type { validarRateios } from '@/lib/validacaoRateios';

interface Props {
  validacaoRateios?: ReturnType<typeof validarRateios>;
  errosLancamento?: readonly string[];
}

export const LancamentoValidationSummary = forwardRef<HTMLDivElement, Props>(({
  validacaoRateios,
  errosLancamento = [],
}, ref) => {
  const temPendenciasRateios = Boolean(validacaoRateios && !validacaoRateios.valido);
  const temPendencias = errosLancamento.length > 0 || temPendenciasRateios;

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

      {temPendenciasRateios && validacaoRateios && (
        <div className="space-y-2">
          <p className="flex items-center gap-2 font-semibold text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            Pendências nos rateios
          </p>
          <ul className="space-y-1.5 break-words text-foreground">
            {validacaoRateios.pendencias.map(({ numero, mensagens }) => (
              <li key={numero}>
                <strong>Rateio {numero}:</strong> {mensagens.join('; ')}.
              </li>
            ))}
            {validacaoRateios.errosGerais.map(mensagem => (
              <li key={mensagem} className="text-destructive">{mensagem}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
});
LancamentoValidationSummary.displayName = 'LancamentoValidationSummary';
