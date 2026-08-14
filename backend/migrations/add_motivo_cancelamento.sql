-- Migração: registra o motivo do cancelamento de um agendamento (exigido pelo TCC).
ALTER TABLE agendamentos ADD COLUMN IF NOT EXISTS motivo_cancelamento TEXT;
