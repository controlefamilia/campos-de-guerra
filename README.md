# Airsoft Base Brasil

Plataforma de ingressos para eventos de airsoft.

- Banco, login e regras de acesso: Supabase (projeto `campos-de-guerra`).
- `supabase/migrations/`: estrutura do banco (campos, eventos, ingressos, gerentes).

Papéis: cliente, gerente (só os campos liberados para ele) e admin (Admin Master).
Pagamento: Pix ou dinheiro, confirmado manualmente pelo gerente. Ingresso com QR Code validado na portaria.
