-- Migração: achados 1 e 3 dos testes de integração (agendamentos)
-- Aplicar com: python scripts/aplicar_migracao.py migrations/fix_agendamento_horario_e_confirmacao.sql [--teste]

-- Achado 1: o UNIQUE (dentista, data, hora) valia também para consultas
-- canceladas, então o horário de uma consulta cancelada nunca mais podia ser
-- usado ("Horário já agendado"). Passa a valer só para as não canceladas.
ALTER TABLE agendamentos
    DROP CONSTRAINT IF EXISTS agendamentos_dentista_id_data_agendamento_hora_agendamento_key;
DROP INDEX IF EXISTS agendamentos_dentista_id_data_agendamento_hora_agendamento_key;

CREATE UNIQUE INDEX IF NOT EXISTS uq_agendamentos_horario_ocupado
    ON agendamentos (dentista_id, data_agendamento, hora_agendamento)
    WHERE status <> 'cancelado';

-- Achado 3: `confirmado` e `data_confirmacao` existiam (Fig. 4) mas ninguém
-- escrevia nelas. A confirmação passa a gravá-las; aqui, o que já estava
-- confirmado ou realizado ganha o valor que faltava.
UPDATE agendamentos
SET confirmado = TRUE,
    data_confirmacao = COALESCE(data_confirmacao, data_atualizacao)
WHERE status IN ('confirmado', 'realizado') AND confirmado IS DISTINCT FROM TRUE;

COMMENT ON COLUMN agendamentos.confirmado IS
    'O paciente confirmou presença (gravado por confirm_agendamento). Continua TRUE se a consulta depois for realizada; o estado corrente mora em status.';
