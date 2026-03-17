-- Migração: cria tabela FormasPagamentos e vincula à tabela Pagamentos
-- Execute este script uma vez no banco de dados

-- 1. Criar a tabela FormasPagamentos
CREATE TABLE IF NOT EXISTS FormasPagamentos (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(25) NOT NULL UNIQUE
);

-- 2. Inserir formas de pagamento comuns (opcional - ajuste conforme necessário)
INSERT INTO FormasPagamentos (nome) VALUES 
    ('Dinheiro'),
    ('Cartão de Crédito'),
    ('Cartão de Débito'),
    ('PIX'),
    ('Boleto'),
    ('Transferência'),
    ('Permuta')
ON CONFLICT (nome) DO NOTHING;

-- 3. Adicionar coluna de foreign key na tabela Pagamentos
ALTER TABLE pagamentos 
    ADD COLUMN IF NOT EXISTS forma_pagamento_id INTEGER REFERENCES FormasPagamentos(id);

-- 4. (Opcional) Migrar dados existentes do campo tipo_pagamento para forma_pagamento_id
-- Descomente e ajuste conforme os valores existentes no seu banco:
-- UPDATE pagamentos p
-- SET forma_pagamento_id = fp.id
-- FROM FormasPagamentos fp
-- WHERE LOWER(p.tipo_pagamento) = LOWER(fp.nome)
-- AND p.forma_pagamento_id IS NULL;

-- 5. (Opcional) Após migração, tornar a coluna NOT NULL:
-- ALTER TABLE pagamentos 
--     ALTER COLUMN forma_pagamento_id SET NOT NULL;

-- 6. Criar índice para melhor performance nas consultas
CREATE INDEX IF NOT EXISTS idx_pagamentos_forma_pagamento_id 
    ON pagamentos(forma_pagamento_id);
