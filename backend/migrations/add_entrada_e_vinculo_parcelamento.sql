-- Migração: entrada, forma de pagamento e vínculo débito → parcelamento
-- (gerador de contratos — objetivo específico 1.2.2 do TCC; caso de teste CT-002)
-- Aplicar com: python scripts/aplicar_migracao.py migrations/add_entrada_e_vinculo_parcelamento.sql [--teste]

-- 1. Novo estado do débito: o saldo foi transferido para um parcelamento.
--    (Em PG 12+ o ADD VALUE pode rodar dentro de transação; o valor novo só
--    não pode ser usado nela — esta migração não o usa.)
ALTER TYPE status_debito ADD VALUE IF NOT EXISTS 'parcelado';

-- 2. Entrada paga no ato e forma de pagamento combinada para as parcelas.
ALTER TABLE parcelamentos
    ADD COLUMN IF NOT EXISTS valor_entrada NUMERIC(10, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS forma_pagamento_id INTEGER REFERENCES formaspagamentos(id);

ALTER TABLE parcelamentos DROP CONSTRAINT IF EXISTS parcelamentos_valor_entrada_check;
ALTER TABLE parcelamentos
    ADD CONSTRAINT parcelamentos_valor_entrada_check CHECK (valor_entrada >= 0);

COMMENT ON COLUMN parcelamentos.valor_entrada IS
    'Entrada paga no ato do acordo. Os juros incidem sobre valor_total - valor_entrada; a entrada é registrada em pagamentos (parcelamento_id).';
COMMENT ON COLUMN parcelamentos.forma_pagamento_id IS
    'Forma de pagamento combinada para as parcelas (impressa no contrato).';
COMMENT ON COLUMN parcelamentos.valor_total_com_juros IS
    'Soma das parcelas (saldo financiado com juros), sem a entrada.';

-- 3. Um débito tem no máximo um parcelamento em andamento.
CREATE UNIQUE INDEX IF NOT EXISTS uq_parcelamentos_debito_em_andamento
    ON parcelamentos (debito_id)
    WHERE debito_id IS NOT NULL AND status IN ('ativo', 'inadimplente');

-- 4. pagamentos.parcelamento_id existia sem chave estrangeira.
ALTER TABLE pagamentos DROP CONSTRAINT IF EXISTS pagamentos_parcelamento_id_fkey;
ALTER TABLE pagamentos
    ADD CONSTRAINT pagamentos_parcelamento_id_fkey
    FOREIGN KEY (parcelamento_id) REFERENCES parcelamentos(id) ON DELETE SET NULL;
