set local lock_timeout = '5s';

create table public.folha_decimo_terceiro (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  cpf text not null check (cpf ~ '^[0-9]{11}$'),
  valor numeric(14,2) not null check (valor > 0 and valor <> 'NaN'::numeric),
  nome text not null,
  unidade_codigo text not null,
  unidade_nome text not null,
  setor_codigo text not null,
  setor_nome text not null,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (data, cpf)
);
create index folha_decimo_terceiro_created_at_idx on public.folha_decimo_terceiro(created_at);
create index folha_decimo_terceiro_created_by_idx on public.folha_decimo_terceiro(created_by);
alter table public.folha_decimo_terceiro enable row level security;
revoke all on public.folha_decimo_terceiro from public, anon, authenticated;
grant select, insert, delete on public.folha_decimo_terceiro to authenticated;

create policy "approved users read thirteenth salary"
on public.folha_decimo_terceiro for select to authenticated
using ((select public.is_approved_profile()));

create policy "admins insert thirteenth salary"
on public.folha_decimo_terceiro for insert to authenticated
with check ((select public.has_profile_role(array['admin'])) and created_by = (select auth.uid()));

create policy "admins delete thirteenth salary"
on public.folha_decimo_terceiro for delete to authenticated
using ((select public.has_profile_role(array['admin'])));

create trigger enforce_financial_approval
before insert or update or delete on public.folha_decimo_terceiro
for each row execute function private.guard_approved_financial_writes();

create function private.set_folha_decimo_cadastro()
returns trigger language plpgsql set search_path = '' as $$
declare
  cadastro record;
begin
  select nome, unidade_codigo, unidade_nome, setor_codigo, setor_nome into cadastro
  from public.vw_registros_dados_unidades where cpf = new.cpf;
  if not found or cadastro.unidade_codigo is null or cadastro.setor_codigo is null
    or nullif(btrim(cadastro.nome), '') is null
    or cadastro.unidade_nome is null or cadastro.setor_nome is null then
    raise exception 'O CPF do 13o precisa de um cadastro com nome, unidade e setor vinculados.';
  end if;
  if (new.unidade_codigo is not null and new.unidade_codigo <> cadastro.unidade_codigo)
    or (new.setor_codigo is not null and new.setor_codigo <> cadastro.setor_codigo) then
    raise exception 'A unidade ou o setor do colaborador mudou. Confira o cadastro e reenvie a planilha do 13o.';
  end if;
  new.nome := cadastro.nome;
  new.unidade_codigo := cadastro.unidade_codigo;
  new.unidade_nome := cadastro.unidade_nome;
  new.setor_codigo := cadastro.setor_codigo;
  new.setor_nome := cadastro.setor_nome;
  return new;
end $$;
revoke all on function private.set_folha_decimo_cadastro() from public, anon, authenticated;

create trigger set_folha_decimo_cadastro
before insert on public.folha_decimo_terceiro
for each row execute function private.set_folha_decimo_cadastro();

alter table public.financial_approval_requests
  drop constraint financial_approval_requests_source_check,
  add constraint financial_approval_requests_source_check check (
    source in ('lancamentos_pix', 'dados_financeiro', 'folha_decimo_terceiro', 'beneficios_combustivel', 'beneficios_agregamento', 'beneficios_flash')
  );

create or replace function private.submit_financial_approval(p_source text, p_records jsonb, p_file_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor public.profiles%rowtype;
  request_id uuid;
  fingerprint text;
  allowed_columns text[];
  amount numeric;
  enriched jsonb;
begin
  if auth.uid() is null or not public.has_profile_role(array['rh']) then
    raise exception 'Somente RH aprovado pode enviar para aprovacao.' using errcode = '42501';
  end if;
  if p_source not in ('lancamentos_pix', 'dados_financeiro', 'folha_decimo_terceiro', 'beneficios_combustivel', 'beneficios_agregamento', 'beneficios_flash') or p_source is null then
    raise exception 'Origem de envio invalida.';
  end if;
  if p_records is null or jsonb_typeof(p_records) <> 'array' then raise exception 'Dados de envio invalidos.'; end if;
  if jsonb_array_length(p_records) not between 1 and 20000 or octet_length(p_records::text) > 15000000 then
    raise exception 'Envie entre 1 e 20000 linhas, com ate 15 MB.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_records) r where jsonb_typeof(r) <> 'object') then
    raise exception 'Cada linha precisa ser um objeto.';
  end if;
  select array_agg(a.attname::text) into allowed_columns
  from pg_catalog.pg_attribute a
  where a.attrelid = pg_catalog.to_regclass('public.' || p_source) and a.attnum > 0 and not a.attisdropped
    and a.attname not in ('id', 'created_by', 'created_at', 'updated_at');
  if exists (select 1 from jsonb_array_elements(p_records) r cross join lateral jsonb_object_keys(r) k where not k = any(allowed_columns)) then
    raise exception 'O envio contem campos nao permitidos.';
  end if;
  -- Validate casts now; table constraints and references are checked atomically on approval.
  execute format('select count(*) from jsonb_populate_recordset(null::public.%I, $1)', p_source) using p_records;
  if p_source = 'dados_financeiro' then
    if exists (select 1 from jsonb_array_elements(p_records) r where nullif(r->>'data','') is null or nullif(btrim(r->>'cpf'),'') is null or nullif(btrim(r->>'nome'),'') is null) then
      raise exception 'Folha exige data, CPF e nome em cada linha.';
    end if;
  elsif p_source = 'folha_decimo_terceiro' then
    if exists (select 1 from jsonb_array_elements(p_records) r group by r->>'data', r->>'cpf' having count(*) > 1) then
      raise exception 'O envio do 13o contem mais de uma linha por CPF na mesma data.';
    end if;
    select jsonb_agg(jsonb_build_object(
      'data', r.data, 'cpf', c.cpf, 'valor', r.valor,
      'nome', c.nome, 'unidade_codigo', c.unidade_codigo, 'unidade_nome', c.unidade_nome,
      'setor_codigo', c.setor_codigo, 'setor_nome', c.setor_nome
    ) order by r.data, c.cpf)
    into enriched
    from jsonb_to_recordset(p_records) r(data date, cpf text, valor numeric, unidade_codigo text, setor_codigo text)
    join public.vw_registros_dados_unidades c on c.cpf = r.cpf
    where r.data is not null and r.cpf ~ '^[0-9]{11}$'
      and r.valor between 0.01 and 999999999999.99 and r.valor = round(r.valor, 2)
      and nullif(btrim(c.nome), '') is not null
      and c.unidade_codigo is not null and c.unidade_nome is not null
      and c.setor_codigo is not null and c.setor_nome is not null
      and (r.unidade_codigo is null or r.unidade_codigo = c.unidade_codigo)
      and (r.setor_codigo is null or r.setor_codigo = c.setor_codigo);
    if coalesce(jsonb_array_length(enriched), 0) <> jsonb_array_length(p_records) then
      raise exception 'Confira os valores do 13o e o vinculo de unidade e setor de todos os CPFs no cadastro.';
    end if;
    p_records := enriched;
  elsif p_source like 'beneficios_%' then
    if exists (select 1 from jsonb_array_elements(p_records) r where nullif(r->>'data_beneficio','') is null or nullif(btrim(r->>'cpf'),'') is null or nullif(btrim(r->>'nome'),'') is null or coalesce((r->>'valor')::numeric,0) <= 0) then
      raise exception 'Beneficios exigem data, CPF, nome e valor positivo.';
    end if;
  else
    if exists (select 1 from jsonb_array_elements(p_records) r where nullif(r->>'data_lancamento','') is null or r->>'valor' is null) then
      raise exception 'Pagamentos exigem data e valor.';
    end if;
  end if;
  select * into strict actor from public.profiles where id = auth.uid();
  select coalesce(sum((r->>case when p_source = 'dados_financeiro' then 'salario_liquido' else 'valor' end)::numeric),0)
    into amount from jsonb_array_elements(p_records) r;
  fingerprint := encode(sha256(convert_to(p_source || p_records::text, 'UTF8')), 'hex');
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || fingerprint,0));
  select id into request_id from public.financial_approval_requests
    where requester_id = auth.uid() and payload_hash = fingerprint and status = 'pending';
  if request_id is not null then return request_id; end if;
  insert into public.financial_approval_requests(source, requester_id, requester_name, requester_email, file_name, records, payload_hash, row_count, total_amount)
  values(p_source, auth.uid(), coalesce(nullif(actor.display_name,''),actor.email,''), coalesce(actor.email,''), left(nullif(btrim(p_file_name),''),255), p_records, fingerprint, jsonb_array_length(p_records), amount)
  returning id into request_id;
  return request_id;
end $$;

notify pgrst, 'reload schema';
