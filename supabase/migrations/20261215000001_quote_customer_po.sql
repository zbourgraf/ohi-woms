-- The customer's purchase order number on a quote. Customers often send it with their
-- approval, so it can be set at any stage (the draft-only edit guard doesn't cover it).
-- quotes is staff-only already, so field users never see it.

alter table public.quotes
  add column customer_po text check (customer_po is null or length(customer_po) <= 100);

comment on column public.quotes.customer_po is 'Customer''s PO number. Editable at any status; printed on the PDF.';

-- Revising a quote keeps its PO number.
create or replace function public.revise_quote(p_quote_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_new uuid;
begin
  if not private.is_staff() then
    raise exception 'Only the office can revise quotes' using errcode = '42501';
  end if;

  insert into public.quotes (service_call_id, scope, notes, valid_until, customer_po, revises_quote_id)
  select q.service_call_id, q.scope, q.notes, q.valid_until, q.customer_po, q.id
  from public.quotes q
  where q.id = p_quote_id and q.status in ('sent', 'approved', 'rejected')
  returning id into v_new;

  if v_new is null then
    raise exception 'Only sent, approved or declined quotes can be revised';
  end if;

  insert into public.quote_lines (quote_id, position, description, quantity, rate_cents)
  select v_new, l.position, l.description, l.quantity, l.rate_cents
  from public.quote_lines l
  where l.quote_id = p_quote_id;

  update public.quotes set status = 'revised' where id = p_quote_id;

  return v_new;
end;
$$;
