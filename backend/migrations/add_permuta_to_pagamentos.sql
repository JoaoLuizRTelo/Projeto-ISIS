-- Migração: adiciona suporte a pagamento por permuta na tabela pagamentos
-- Execute este script uma vez no banco de dados antes de iniciar a aplicação.

-- ALTER TABLE pagamentos
--     ADD COLUMN IF NOT EXISTS is_permuta     BOOLEAN NOT NULL DEFAULT FALSE,
--     ADD COLUMN IF NOT EXISTS descricao_permuta TEXT;
