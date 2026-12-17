create or replace function public.editar_lancamentos_em_lote(
  p_ids uuid[],
  p_versoes timestamptz[],
  p_valor numeric default null,
  p_unidade_codigo text default null,
  p_setor_codigo text default null,
  p_plano_conta_id uuid default null,
  p_banco_codigo text default null,
  p_descricao text default null
)
returns integer
language plpgsql
security invoker
set search_path = ''
set lock_timeout = '5s'
as $$
declare
  v_total integer := coalesce(cardinality(p_ids), 0);
  v_afetados integer;
  v_banco text;
  v_altera_outros_campos boolean := num_nonnulls(p_valor, p_unidade_codigo, p_setor_codigo, p_banco_codigo, p_descricao) > 0;
  v_apenas_conta boolean := p_plano_conta_id is not null and not v_altera_outros_campos;
begin
  if auth.uid() is null or not public.has_profile_role(array['admin']) then
    raise exception 'Somente administrador pode editar lancamentos em lote.' using errcode = '42501';
  end if;
  if v_total not between 1 and 200
    or cardinality(p_versoes) is distinct from v_total
    or array_position(p_versoes, null) is not null
    or (select count(distinct id) from unnest(p_ids) as s(id)) <> v_total then
    raise exception 'Selecione de 1 a 200 lancamentos e atualize a lista antes de tentar novamente.' using errcode = '22023';
  end if;
  if not v_altera_outros_campos and p_plano_conta_id is null then
    raise exception 'Informe pelo menos um campo para alterar.' using errcode = '22023';
  end if;
  if p_valor is not null and (
    p_valor not between 0.01 and 999999999999.99 or p_valor <> round(p_valor, 2)
  ) then
    raise exception 'Informe um valor positivo por lancamento, com ate duas casas decimais.' using errcode = '22023';
  end if;
  if p_unidade_codigo is not null and not exists (
    select 1 from public.unidades where codigo = p_unidade_codigo and ativo
  ) then
    raise exception 'A unidade selecionada nao esta ativa.' using errcode = '22023';
  end if;
  if p_setor_codigo is not null and not exists (
    select 1 from public.setor where codigo = p_setor_codigo and ativo
  ) then
    raise exception 'O centro de custo selecionado nao esta ativo.' using errcode = '22023';
  end if;
  if p_banco_codigo is not null then
    select banco into v_banco from public.bancos where codigo = p_banco_codigo and ativo;
    if not found then
      raise exception 'O banco selecionado nao esta ativo.' using errcode = '22023';
    end if;
  end if;
  if char_length(p_descricao) > 2000 then
    raise exception 'A observacao deve ter ate 2000 caracteres.' using errcode = '22023';
  end if;

  -- Lock the exact versions the user reviewed, in a consistent order.
  perform 1
  from public.lancamentos_pix l
  join unnest(p_ids, p_versoes) as s(id, versao) on l.id = s.id
  where l.updated_at = s.versao and l.rateio_lote_id is null
    and (upper(btrim(l.status_pag)) = 'A PAGAR' or (v_apenas_conta and upper(btrim(l.status_pag)) = 'PAGO'))
  order by l.id
  for no key update of l;
  get diagnostics v_afetados = row_count;
  if v_afetados <> v_total then
    raise exception 'Algum lancamento mudou ou nao aceita os campos escolhidos. Para pagos, altere apenas a conta analitica. Nenhum foi alterado.' using errcode = '40001';
  end if;

  if v_altera_outros_campos then
    update public.lancamentos_pix l
    set valor = coalesce(p_valor, l.valor),
        unidade_codigo = coalesce(p_unidade_codigo, l.unidade_codigo),
        unidade_id = case when p_unidade_codigo is null then l.unidade_id else null end,
        setor_codigo = coalesce(p_setor_codigo, l.setor_codigo),
        centro_de_custo_id = case when p_setor_codigo is null then l.centro_de_custo_id else null end,
        banco_codigo = coalesce(p_banco_codigo, l.banco_codigo),
        banco = coalesce(v_banco, l.banco),
        descricao = case when p_descricao is null then l.descricao else nullif(btrim(p_descricao), '') end
    where l.id = any(p_ids);
    get diagnostics v_afetados = row_count;
    if v_afetados <> v_total then
      raise exception 'Nao foi possivel atualizar toda a selecao. Nenhum lancamento foi alterado.' using errcode = '40001';
    end if;
  end if;

  -- Only invoke account validation when the account is being changed.
  if p_plano_conta_id is not null then
    update public.lancamentos_pix l set plano_conta_id = p_plano_conta_id where l.id = any(p_ids);
    get diagnostics v_afetados = row_count;
    if v_afetados <> v_total then
      raise exception 'Nao foi possivel atualizar toda a selecao. Nenhum lancamento foi alterado.' using errcode = '40001';
    end if;
  end if;

  return v_total;
end;
$$;

revoke all on function public.editar_lancamentos_em_lote(uuid[],timestamptz[],numeric,text,text,uuid,text,text) from public, anon, authenticated;
grant execute on function public.editar_lancamentos_em_lote(uuid[],timestamptz[],numeric,text,text,uuid,text,text) to authenticated;

notify pgrst, 'reload schema';
