begin;

do $$
begin
  perform set_config('test.obras_conta', (select id::text from public.plano_contas where codigo = '03-06-047'), true);
  perform set_config('test.obras_admin', (select id::text from public.profiles where approved and role = 'admin' order by id limit 1), true);
  perform set_config('test.obras_rh', (select id::text from public.profiles where approved and role = 'rh' order by id limit 1), true);
  if nullif(current_setting('test.obras_conta'), '') is null
    or nullif(current_setting('test.obras_admin'), '') is null
    or nullif(current_setting('test.obras_rh'), '') is null then
    raise exception 'Tests require the new account and approved admin/RH profiles.';
  end if;
end;
$$;

set local role authenticated;

do $$
declare
  account_id uuid := current_setting('test.obras_conta')::uuid;
  payment_id uuid;
  request_id uuid;
  payload jsonb;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('test.obras_admin'), 'role', 'authenticated')::text, true);
  perform public.validar_plano_conta_analitica(account_id);

  if not exists (
    select 1 from public.vw_plano_contas_relatorio
    where conta_id = account_id and conta_codigo = '03-06-047'
      and conta_descricao = 'OBRAS E REFORMAS' and conta_natureza = 'Despesa'
      and subgrupo_codigo = '03-06-000' and grupo_codigo = '03-00-000'
  ) then
    raise exception 'The new account is not available to the payment selectors.';
  end if;

  insert into public.lancamentos_pix (data_lancamento, nome, descricao, valor, plano_conta_id, status_pag)
  values ('2100-01-01', 'TEST_OBRAS_REFORMAS_ADMIN', 'TEST_OBRAS_REFORMAS_ADMIN', 123.45, account_id, 'PAGO')
  returning id into payment_id;

  if not exists (
    select 1 from public.vw_lancamentos_pix_com_conta_analitica
    where id = payment_id and conta_analitica_codigo = '03-06-047'
  ) then
    raise exception 'The payment did not resolve its analytical account.';
  end if;
  if not exists (
    select 1 from public.vw_movimentos_dre
    where origem_id = payment_id::text and origem = 'lancamentos_pix'
      and conta_codigo = '03-06-047' and conta_natureza = 'Despesa'
      and dre_linha_codigo = '03.01' and valor = -123.45
  ) then
    raise exception 'The new expense did not enter the DRE with a negative sign.';
  end if;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('test.obras_rh'), 'role', 'authenticated')::text, true);
  if not exists (select 1 from public.vw_plano_contas_relatorio where conta_id = account_id) then
    raise exception 'RH cannot select the new account.';
  end if;
  payload := jsonb_build_array(jsonb_build_object(
    'data_lancamento', '2100-01-01', 'nome', 'TEST_OBRAS_REFORMAS_RH',
    'descricao', 'TEST_OBRAS_REFORMAS_RH', 'valor', 45.60,
    'plano_conta_id', account_id, 'status_pag', 'PAGO'
  ));
  request_id := public.submit_financial_approval('lancamentos_pix', payload, null);
  if not exists (select 1 from public.financial_approval_requests where id = request_id and status = 'pending') then
    raise exception 'The RH submission did not remain pending.';
  end if;
  if exists (select 1 from public.lancamentos_pix where nome = 'TEST_OBRAS_REFORMAS_RH') then
    raise exception 'The RH submission bypassed approval.';
  end if;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('test.obras_admin'), 'role', 'authenticated')::text, true);
  if public.review_financial_approval(request_id, true, 'Account integration test') <> 1 then
    raise exception 'The RH submission could not be approved.';
  end if;
  if not exists (
    select 1 from public.vw_movimentos_dre
    where descricao = 'TEST_OBRAS_REFORMAS_RH' and origem = 'lancamentos_pix'
      and conta_codigo = '03-06-047' and dre_linha_codigo = '03.01' and valor = -45.60
  ) then
    raise exception 'The approved RH expense did not enter the DRE.';
  end if;
end;
$$;

reset role;
rollback;
