-- Legacy records lack a kind and count as confirmations.
create unique index one_initial_confirmation on operations_demo.communications(property_id, reference)
  where record->>'origin' = 'automatic' and record->>'kind' is distinct from 'update';
drop index operations_demo.one_automatic_confirmation;
