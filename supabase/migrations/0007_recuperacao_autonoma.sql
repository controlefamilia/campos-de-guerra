-- Recuperação de senha pelo próprio cliente (e-mail + telefone + data de nascimento) e idade conferida no cadastro
alter table public.profiles add column data_nascimento date;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_nasc date;
begin
  begin
    v_nasc := nullif(new.raw_user_meta_data ->> 'data_nascimento', '')::date;
  exception when others then v_nasc := null;
  end;
  if v_nasc is not null and v_nasc > (current_date - interval '18 years') then
    raise exception 'É preciso ter 18 anos ou mais para criar conta.';
  end if;
  insert into public.profiles (id, nome, telefone, email, aceite_termos_em, data_nascimento)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nome', ''), new.raw_user_meta_data ->> 'telefone', new.email,
          case when (new.raw_user_meta_data ->> 'aceite_termos') = 'true' then now() end, v_nasc);
  return new;
end $$;

-- Tentativas erradas de recuperação (só o servidor lê e grava)
create table public.recuperacao_tentativas (
  id bigint generated always as identity primary key,
  email text not null,
  quando timestamptz not null default now()
);
create index recuperacao_tentativas_idx on public.recuperacao_tentativas (email, quando desc);
revoke all on public.recuperacao_tentativas from anon, authenticated;
alter table public.recuperacao_tentativas enable row level security;
