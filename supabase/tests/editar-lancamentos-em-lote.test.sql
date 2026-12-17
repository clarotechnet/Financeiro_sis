begin;
set local statement_timeout = '25s';

do $$
begin
  if (select count(distinct role) from public.profiles where approved and role in ('admin', 'rh', 'assistente_financeiro')) <> 3 then
    raise exception 'Tests require approved Admin, RH and Assistente Financeiro profiles.';
  end if;
  if not exists (select 1 from public.unidades where ativo)
    or not exists (select 1 from public.bancos where ativo)
    or not exists (select 1 from public.plano_contas where ativo and e_analitica) then
    raise exception 'Tests require active units, banks and analytical accounts.';
  end if;
  perform set_config('test.admin', (select id::text from public.profiles where approved and role = 'admin' limit 1), true);
  perform set_config('test.rh', (select id::text from public.profiles where approved and role = 'rh' limit 1), true);
  perform set_config('test.assistant', (select id::text from public.profiles where approved and role = 'assistente_financeiro' limit 1), true);
end $$;

set local role authenticated;
do $$
declare
  primeira uuid;
  segunda uuid;
  paga uuid;
  paga_2 uuid;
  rateio uuid;
  outra uuid;
  ids uuid[];
  versoes timestamptz[];
  unidade_nova text;
  banco_novo text;
  conta_nova uuid;
  ids_reclassificacao uuid[];
  versoes_reclassificacao timestamptz[];
  antes_reclassificacao jsonb;
  papel text;
  bloqueado boolean;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('test.admin'), 'role', 'authenticated')::text, true);

  insert into public.lancamentos_pix(data_lancamento, nome, descricao, valor, status_pag, parcela_numero, parcela_total)
    values ('2101-01-31','LOTE_TESTE','Primeira observacao',100,'A PAGAR',1,2) returning id into primeira;
  insert into public.lancamentos_pix(data_lancamento, nome, descricao, valor, status_pag, parcela_numero, parcela_total)
    values ('2101-02-28','LOTE_TESTE','Segunda observacao',200,'A PAGAR',2,2) returning id into segunda;
  insert into public.lancamentos_pix(data_lancamento, nome, valor, status_pag)
    values ('2101-03-31','LOTE_TESTE',300,'PAGO') returning id into paga;
  insert into public.lancamentos_pix(data_lancamento, nome, descricao, valor, status_pag, parcela_numero, parcela_total)
    values ('2101-04-30','LOTE_TESTE','Observacao preservada',350,'PAGO',2,2) returning id into paga_2;
  insert into public.lancamentos_pix(data_lancamento, nome, valor, status_pag, rateio_lote_id, rateio_item_ordem)
    values ('2101-04-30','LOTE_TESTE',400,'A PAGAR',gen_random_uuid(),1) returning id into rateio;
  insert into public.lancamentos_pix(data_lancamento, nome, valor, status_pag)
    values ('2101-05-31','LOTE_TESTE',500,'A PAGAR') returning id into outra;

  ids := array[primeira, segunda];
  select array_agg(l.updated_at order by s.ordem) into versoes
    from unnest(ids) with ordinality as s(id,ordem) join public.lancamentos_pix l on l.id = s.id;
  select codigo into unidade_nova from public.unidades where ativo order by codigo limit 1;
  select codigo into banco_novo from public.bancos where ativo order by codigo limit 1;
  select id into conta_nova from public.plano_contas where ativo and e_analitica order by id limit 1;

  foreach papel in array array['rh','assistant'] loop
    perform set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('test.' || papel), 'role', 'authenticated')::text, true);
    bloqueado := false;
    begin
      perform public.editar_lancamentos_em_lote(
        array[paga], array[(select updated_at from public.lancamentos_pix where id = paga)], p_plano_conta_id => conta_nova);
    exception when insufficient_privilege then bloqueado := true;
    end;
    if not bloqueado then raise exception 'Non-admin role edited a payment batch'; end if;
  end loop;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('test.admin'), 'role', 'authenticated')::text, true);
  bloqueado := false;
  begin
    perform public.editar_lancamentos_em_lote(ids, array[versoes[1], versoes[2] - interval '1 second'], p_valor => 150);
  exception when serialization_failure then bloqueado := true;
  end;
  if not bloqueado then raise exception 'Stale row did not reject the whole batch'; end if;

  bloqueado := false;
  begin
    perform public.editar_lancamentos_em_lote(
      array[primeira, paga], array[versoes[1], (select updated_at from public.lancamentos_pix where id = paga)],
      p_valor => 150, p_plano_conta_id => conta_nova);
  exception when serialization_failure then bloqueado := true;
  end;
  if not bloqueado then raise exception 'Paid row did not reject a batch changing more than the account'; end if;

  bloqueado := false;
  begin
    perform public.editar_lancamentos_em_lote(
      array[primeira, rateio], array[versoes[1], (select updated_at from public.lancamentos_pix where id = rateio)], p_valor => 150);
  exception when serialization_failure then bloqueado := true;
  end;
  if not bloqueado then raise exception 'Cost split row did not reject the whole batch'; end if;
  if (select valor from public.lancamentos_pix where id = primeira) <> 100 then raise exception 'A rejected batch partially changed a row'; end if;

  if public.editar_lancamentos_em_lote(ids, versoes, p_valor => 150.25, p_unidade_codigo => unidade_nova,
       p_banco_codigo => banco_novo, p_plano_conta_id => conta_nova) <> 2 then
    raise exception 'Expected exactly two updated payments';
  end if;
  if (select count(*) from public.lancamentos_pix where id = any(ids) and valor = 150.25 and unidade_codigo = unidade_nova
      and banco_codigo = banco_novo and plano_conta_id = conta_nova and status_pag = 'A PAGAR') <> 2 then
    raise exception 'Requested changes were not applied correctly';
  end if;
  if not exists (select 1 from public.lancamentos_pix where id = primeira and data_lancamento = '2101-01-31'
       and parcela_numero = 1 and parcela_total = 2 and descricao = 'Primeira observacao')
    or not exists (select 1 from public.lancamentos_pix where id = segunda and data_lancamento = '2101-02-28'
       and parcela_numero = 2 and parcela_total = 2 and descricao = 'Segunda observacao')
    or (select sum(valor) from public.lancamentos_pix where id in (paga,rateio,outra)) <> 1200 then
    raise exception 'The batch changed an unselected row or an untouched field';
  end if;

  ids_reclassificacao := array[paga, paga_2, outra];
  select array_agg(l.updated_at order by s.ordem) into versoes_reclassificacao
    from unnest(ids_reclassificacao) with ordinality as s(id,ordem) join public.lancamentos_pix l on l.id = s.id;
  select jsonb_agg(to_jsonb(l) - array['plano_conta_id','updated_at'] order by l.id)
    into antes_reclassificacao from public.lancamentos_pix l where l.id = any(ids_reclassificacao);

  if public.editar_lancamentos_em_lote(
       ids_reclassificacao, versoes_reclassificacao, p_plano_conta_id => conta_nova) <> 3 then
    raise exception 'Expected the account to be updated for the paid and payable records';
  end if;
  if (select count(*) from public.lancamentos_pix where id = any(ids_reclassificacao) and plano_conta_id = conta_nova) <> 3 then
    raise exception 'New account was not applied to all selected records';
  end if;
  if (select jsonb_agg(to_jsonb(l) - array['plano_conta_id','updated_at'] order by l.id)
      from public.lancamentos_pix l where l.id = any(ids_reclassificacao)) is distinct from antes_reclassificacao then
    raise exception 'Reclassification changed a field other than the account or version';
  end if;
end $$;

reset role;
do $$
begin
  if has_function_privilege('anon','public.editar_lancamentos_em_lote(uuid[],timestamptz[],numeric,text,text,uuid,text,text)','EXECUTE') then
    raise exception 'Anonymous users can run batch updates';
  end if;
end $$;
rollback;
