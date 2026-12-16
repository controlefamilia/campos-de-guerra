-- Locações também registram pagamento em crédito e débito (só registro, sem maquininha integrada).
alter type public.forma_pagamento add value if not exists 'credito';
alter type public.forma_pagamento add value if not exists 'debito';
