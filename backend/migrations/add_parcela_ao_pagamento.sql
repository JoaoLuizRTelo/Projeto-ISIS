-- Migração: pagamento de parcela passa a entrar em `pagamentos` (achado 4)
-- Aplicar com: python scripts/aplicar_migracao.py migrations/add_parcela_ao_pagamento.sql [--teste]
--
-- Antes, pagar ou quitar parcela só atualizava `parcelas`; como a receita é
-- calculada sobre `pagamentos`, todo recebimento de parcela sumia do painel.
-- A partir daqui `pagamentos` é a fonte única da receita:
--   parcelamento_id NULL                    → pagamento de débito ou avulso
--   parcelamento_id preenchido, parcela_id NULL → entrada do parcelamento
--   parcela_id preenchido                   → pagamento de parcela

ALTER TABLE pagamentos
    ADD COLUMN IF NOT EXISTS parcela_id INTEGER;

ALTER TABLE pagamentos DROP CONSTRAINT IF EXISTS pagamentos_parcela_id_fkey;
ALTER TABLE pagamentos
    ADD CONSTRAINT pagamentos_parcela_id_fkey
    FOREIGN KEY (parcela_id) REFERENCES parcelas(id) ON DELETE SET NULL;

-- Uma parcela é paga uma vez só (pagar_parcela recusa parcela já paga).
CREATE UNIQUE INDEX IF NOT EXISTS uq_pagamentos_parcela
    ON pagamentos (parcela_id)
    WHERE parcela_id IS NOT NULL;

COMMENT ON COLUMN pagamentos.parcela_id IS
    'Parcela quitada por este pagamento. debito_id fica NULL nessas linhas: o saldo do débito já foi transferido para o parcelamento e o trigger atualizar_saldo_debito não pode descontá-lo de novo.';

-- Backfill: parcelas pagas antes desta migração ganham a linha de receita que
-- faltava, com a data, o valor, a forma e o recebedor gravados na parcela.
-- Idempotente: parcelas que já têm pagamento são ignoradas.
INSERT INTO pagamentos
    (debito_id, parcelamento_id, parcela_id, paciente_id, valor_pagamento,
     tipo_pagamento, data_pagamento, recebido_por, observacoes,
     is_permuta, descricao_permuta, forma_pagamento_id)
SELECT
    NULL,
    pm.id,
    pa.id,
    pm.paciente_id,
    pa.valor_pago,
    fp.codigo::tipo_pagamento,
    pa.data_pagamento,
    pa.recebido_por,
    'Parcela ' || pa.numero_parcela || '/' || pm.quantidade_parcelas
        || ' do parcelamento #' || pm.id || ' (registro retroativo)',
    fp.codigo = 'permuta',
    CASE WHEN fp.codigo = 'permuta'
         THEN 'Parcela ' || pa.numero_parcela || '/' || pm.quantidade_parcelas
              || ' do parcelamento #' || pm.id
    END,
    pa.forma_pagamento_id
FROM parcelas pa
JOIN parcelamentos pm ON pm.id = pa.parcelamento_id
JOIN formaspagamentos fp ON fp.id = pa.forma_pagamento_id
WHERE pa.status = 'pago'
  AND pa.valor_pago > 0
  AND pa.recebido_por IS NOT NULL
  AND pa.data_pagamento IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM pagamentos pg WHERE pg.parcela_id = pa.id);
