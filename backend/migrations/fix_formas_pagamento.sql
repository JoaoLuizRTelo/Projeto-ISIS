-- Migração: conserta as formas de pagamento quebradas
--
-- Problema: debitos_service.registrar_pagamento grava forma_pagamento.nome.lower()
-- na coluna pagamentos.tipo_pagamento, que é um enum PostgreSQL aceitando apenas
-- dinheiro | cartao_credito | cartao_debito | pix | cheque | permuta.
-- "Cartão de Crédito", "Cartão de Débito", "Boleto" e "Transferência" não batem
-- com nenhum valor do enum e falham com erro 500.
--
-- Cada ALTER TYPE ... ADD VALUE precisa rodar em statement/transação separado
-- (limitação do PostgreSQL). Execute este arquivo com psql ou rode os blocos
-- um de cada vez se o driver não suportar múltiplos statements.

-- 1. Adicionar os valores que faltam no enum tipo_pagamento
ALTER TYPE tipo_pagamento ADD VALUE IF NOT EXISTS 'boleto';

ALTER TYPE tipo_pagamento ADD VALUE IF NOT EXISTS 'transferencia';

-- 2. Coluna codigo em FormasPagamentos: o valor estável que bate com o enum
-- tipo_pagamento, independente do rótulo de UI em "nome" (que pode mudar).
ALTER TABLE FormasPagamentos ADD COLUMN IF NOT EXISTS codigo VARCHAR(20);

-- Preenchimento por id (dados atuais de produção, conferidos antes da migração):
-- 1 Dinheiro | 2 PIX | 3 Cartão de Crédito | 4 Cartão de Débito
-- 5 Boleto | 6 Transferência | 7 Permuta
UPDATE FormasPagamentos SET codigo = 'dinheiro'       WHERE id = 1 AND codigo IS NULL;
UPDATE FormasPagamentos SET codigo = 'pix'            WHERE id = 2 AND codigo IS NULL;
UPDATE FormasPagamentos SET codigo = 'cartao_credito' WHERE id = 3 AND codigo IS NULL;
UPDATE FormasPagamentos SET codigo = 'cartao_debito'  WHERE id = 4 AND codigo IS NULL;
UPDATE FormasPagamentos SET codigo = 'boleto'         WHERE id = 5 AND codigo IS NULL;
UPDATE FormasPagamentos SET codigo = 'transferencia'  WHERE id = 6 AND codigo IS NULL;
UPDATE FormasPagamentos SET codigo = 'permuta'        WHERE id = 7 AND codigo IS NULL;

-- 3. A forma "Cheque" existe no enum e nunca existiu na tabela.
INSERT INTO FormasPagamentos (nome, codigo)
VALUES ('Cheque', 'cheque')
ON CONFLICT (nome) DO NOTHING;

-- 4. Garantir que nenhuma linha ficou sem codigo (pega formas cadastradas
-- depois do levantamento acima, casando pelo nome).
UPDATE FormasPagamentos SET codigo = 'dinheiro'       WHERE codigo IS NULL AND nome = 'Dinheiro';
UPDATE FormasPagamentos SET codigo = 'pix'            WHERE codigo IS NULL AND nome = 'PIX';
UPDATE FormasPagamentos SET codigo = 'cartao_credito' WHERE codigo IS NULL AND nome = 'Cartão de Crédito';
UPDATE FormasPagamentos SET codigo = 'cartao_debito'  WHERE codigo IS NULL AND nome = 'Cartão de Débito';
UPDATE FormasPagamentos SET codigo = 'boleto'         WHERE codigo IS NULL AND nome = 'Boleto';
UPDATE FormasPagamentos SET codigo = 'transferencia'  WHERE codigo IS NULL AND nome = 'Transferência';
UPDATE FormasPagamentos SET codigo = 'permuta'        WHERE codigo IS NULL AND nome = 'Permuta';
UPDATE FormasPagamentos SET codigo = 'cheque'         WHERE codigo IS NULL AND nome = 'Cheque';

-- 5. A partir daqui todo cadastro de forma de pagamento deve vir com um
-- codigo válido do enum tipo_pagamento.
ALTER TABLE FormasPagamentos ALTER COLUMN codigo SET NOT NULL;

-- 6. Bug encontrado à parte, no mesmo fluxo: a trigger trigger_atualizar_saldo_debito
-- (função atualizar_saldo_debito, ON INSERT em pagamentos) já desconta o pagamento de
-- debitos.saldo_devedor. debitos_service.registrar_pagamento fazia esse UPDATE também,
-- em código Python, ANTES do INSERT — descontando cada pagamento em dobro.
-- Corrigido no código (o Python não escreve mais em saldo_devedor). Aqui, conserta os
-- débitos que já foram corrompidos por esse caminho (saldo_devedor menor do que
-- deveria, com pagamentos reais registrados). Reconciliação plena, não um palpite:
-- soma real de pagamentos por débito comparada ao valor_total.
UPDATE debitos d
SET saldo_devedor = GREATEST(d.valor_total - sub.total_pago, 0),
    status = CASE
        WHEN GREATEST(d.valor_total - sub.total_pago, 0) = 0 THEN 'pago'::status_debito
        ELSE d.status
    END
FROM (
    SELECT debito_id, SUM(valor_pagamento) AS total_pago
    FROM pagamentos
    GROUP BY debito_id
) sub
WHERE d.id = sub.debito_id
  AND d.saldo_devedor <> GREATEST(d.valor_total - sub.total_pago, 0);
