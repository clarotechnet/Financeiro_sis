begin;
set local statement_timeout = '30s';
do $$
begin
  perform set_config('test.admin', (select id::text from public.profiles where approved and role = 'admin' limit 1), true);
  perform set_config('test.rh', (select id::text from public.profiles where approved and role = 'rh' limit 1), true);
  perform set_config('test.assistant', (select id::text from public.profiles where approved and role = 'assistente_financeiro' limit 1), true);
  if nullif(current_setting('test.admin'), '') is null or nullif(current_setting('test.rh'), '') is null
    or nullif(current_setting('test.assistant'), '') is null then
    raise exception 'Tests require approved Admin, RH and Assistente Financeiro profiles.';
  end if;
  insert into public.registros_dados(nome, cpf, unidade_codigo, setor_codigo)
  values ('DECIMO_TEST', '00000000523',
    (select codigo from public.unidades where unidade is not null order by codigo limit 1),
    (select codigo from public.setor where setor is not null order by codigo limit 1)
  );
  perform set_config('test.payment_count', (select count(*)::text from public.lancamentos_pix where data_lancamento in ('2100-12-01', '2100-12-20')), true);
end $$;

set local role authenticated;
do $$
declare
  payload jsonb := '[{"data":"2100-12-01","cpf":"00000000523","valor":123.45}]';
  request_id uuid;
  blocked boolean;
  changed integer;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub',current_setting('test.admin'),'role','authenticated')::text,true);
  insert into public.dados_financeiro(data, nome, cpf, salario_liquido)
  values ('2100-12-01', 'DECIMO_TEST', '00000000523', 456.78);

  perform set_config('request.jwt.claims', jsonb_build_object('sub',current_setting('test.rh'),'role','authenticated')::text,true);
  blocked := false;
  begin
    insert into public.folha_decimo_terceiro(data,cpf,valor) values ('2100-12-01','00000000523',123.45);
  exception when insufficient_privilege then blocked := true; end;
  if not blocked then raise exception 'RH bypassed approval'; end if;
  blocked := false;
  begin
    perform public.submit_financial_approval('folha_decimo_terceiro', '[{"data":"2100-12-01","cpf":"00000000000","valor":1}]', null);
  exception when raise_exception then blocked := true; end;
  if not blocked then raise exception 'Unknown CPF was accepted'; end if;

  request_id := public.submit_financial_approval('folha_decimo_terceiro', payload, 'decimo-teste.xlsx');
  if request_id <> public.submit_financial_approval('folha_decimo_terceiro', payload, 'decimo-teste.xlsx') then
    raise exception 'Resubmission duplicated a pending import';
  end if;
  if not exists (
    select 1 from public.financial_approval_requests where id = request_id and status = 'pending'
      and total_amount = 123.45 and records->0->>'nome' = 'DECIMO_TEST'
      and records->0->>'unidade_nome' is not null and records->0->>'setor_nome' is not null
  ) then raise exception 'Pending request is missing employee data'; end if;
  if exists(select 1 from public.folha_decimo_terceiro where cpf = '00000000523') then
    raise exception 'Pending records appeared before approval';
  end if;

  perform set_config('request.jwt.claims', jsonb_build_object('sub',current_setting('test.admin'),'role','authenticated')::text,true);
  if public.review_financial_approval(request_id,true,null) <> 1 then raise exception 'Import was not approved'; end if;
  if not exists (
    select 1 from public.folha_decimo_terceiro where cpf = '00000000523' and data = '2100-12-01'
      and valor = 123.45 and created_by = current_setting('test.rh')::uuid
  ) then raise exception 'Approved row or original author missing'; end if;

  insert into public.folha_decimo_terceiro(data,cpf,valor)
  values ('2100-12-01','00000000523',123.45) on conflict(data,cpf) do nothing;
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Duplicate 13th salary was written'; end if;
  insert into public.folha_decimo_terceiro(data,cpf,valor) values ('2100-12-20','00000000523',100);
  if (select count(*) from public.folha_decimo_terceiro where cpf = '00000000523') <> 2 then
    raise exception 'Distinct payment dates must coexist';
  end if;
  if (select count(*) from public.dados_financeiro where cpf = '00000000523') <> 1
    or not exists(select 1 from public.dados_financeiro where cpf = '00000000523' and salario_liquido = 456.78) then
    raise exception 'Normal payroll was changed';
  end if;
  if (select count(*) from public.lancamentos_pix where data_lancamento in ('2100-12-01','2100-12-20')) <> current_setting('test.payment_count')::integer then
    raise exception 'Payroll import must never create payments directly';
  end if;

  perform set_config('request.jwt.claims', jsonb_build_object('sub',current_setting('test.assistant'),'role','authenticated')::text,true);
  if not exists (select 1 from public.folha_decimo_terceiro where cpf = '00000000523') then raise exception 'Assistant cannot read approved payroll'; end if;
  blocked := false;
  begin
    insert into public.folha_decimo_terceiro(data,cpf,valor) values ('2100-12-02','00000000523',123.45);
  exception when insufficient_privilege then blocked := true; end;
  if not blocked then raise exception 'Assistant was allowed to import payroll'; end if;
end $$;

reset role;
set local role anon;
do $$
begin
  if has_table_privilege(current_user, 'public.folha_decimo_terceiro', 'select,insert,update,delete') then
    raise exception 'Anonymous access to payroll table';
  end if;
end $$;
reset role;
rollback;
