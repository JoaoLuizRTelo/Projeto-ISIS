-- Migração: auditoria com autoria e controles de LGPD
-- Aplicar com: python scripts/aplicar_migracao.py migrations/add_auditoria_lgpd.sql [--teste]
--
-- Antes: os triggers gravavam O QUE mudou, nunca QUEM (usuario_id e
-- endereco_ip sempre NULL). Agora o backend publica o usuário autenticado e o
-- IP na transação (`set_config('app.usuario_id', ..., true)` em app/db.py) e o
-- trigger os lê com current_setting(..., true).

-- 1. Função de auditoria: autoria, IP, antes/depois no UPDATE e sem senha.
CREATE OR REPLACE FUNCTION registrar_log_auditoria()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
    v_usuario_id INTEGER := NULLIF(current_setting('app.usuario_id', true), '')::INTEGER;
    v_ip VARCHAR := NULLIF(current_setting('app.endereco_ip', true), '');
    v_antes JSONB;
    v_depois JSONB;
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        v_antes := to_jsonb(OLD) - 'senha_hash';
    END IF;
    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        v_depois := to_jsonb(NEW) - 'senha_hash';
    END IF;

    -- UPDATE que não mudou nada (ex.: só data_atualizacao) não vira ruído.
    IF TG_OP = 'UPDATE'
       AND (v_antes - 'data_atualizacao' - 'updated_at')
         = (v_depois - 'data_atualizacao' - 'updated_at') THEN
        RETURN NEW;
    END IF;

    INSERT INTO log_atividades (
        usuario_id, tabela_afetada, registro_id, tipo_operacao,
        dados_anteriores, dados_novos, descricao, endereco_ip
    ) VALUES (
        v_usuario_id,
        TG_TABLE_NAME,
        COALESCE(NEW.id, OLD.id),
        TG_OP,
        v_antes,
        v_depois,
        TG_OP || ' em ' || TG_TABLE_NAME,
        v_ip
    );
    RETURN COALESCE(NEW, OLD);
END;
$function$;

-- 2. Tabelas auditadas: além de pacientes, débitos e pagamentos, agora o
--    prontuário (dado sensível — art. 11 da LGPD), a agenda, os acordos e as
--    contas de usuário.
DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'pacientes', 'debitos', 'pagamentos', 'historico_clinico', 'agendamentos',
        'parcelamentos', 'parcelas', 'usuarios', 'procedimentos'
    ] LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trigger_log_%1$s ON %1$I', t);
        EXECUTE format(
            'CREATE TRIGGER trigger_log_%1$s AFTER INSERT OR UPDATE OR DELETE ON %1$I '
            'FOR EACH ROW EXECUTE FUNCTION registrar_log_auditoria()', t
        );
    END LOOP;
END $$;

-- log_atividades.usuario_id não pode travar a remoção de um usuário: o
-- histórico fica, sem o vínculo.
ALTER TABLE log_atividades DROP CONSTRAINT IF EXISTS log_atividades_usuario_id_fkey;
ALTER TABLE log_atividades
    ADD CONSTRAINT log_atividades_usuario_id_fkey
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_log_atividades_registro
    ON log_atividades (tabela_afetada, registro_id);

-- 3. Inativação e anonimização do paciente.
ALTER TABLE pacientes
    ADD COLUMN IF NOT EXISTS data_inativacao TIMESTAMP,
    ADD COLUMN IF NOT EXISTS motivo_inativacao TEXT,
    ADD COLUMN IF NOT EXISTS data_anonimizacao TIMESTAMP;

COMMENT ON COLUMN pacientes.data_anonimizacao IS
    'Dados identificadores apagados a pedido do titular (art. 18, IV e VI, da LGPD). Só é permitido sem prontuário e sem pendência financeira — ver pacientes_service.anonimizar_paciente.';

-- 4. Consentimentos: cada linha é um evento (concessão ou revogação); o estado
--    atual de uma finalidade é o evento mais recente.
CREATE TABLE IF NOT EXISTS consentimentos_lgpd (
    id SERIAL PRIMARY KEY,
    paciente_id INTEGER NOT NULL REFERENCES pacientes(id) ON DELETE CASCADE,
    finalidade VARCHAR(40) NOT NULL,
    concedido BOOLEAN NOT NULL,
    versao_termo VARCHAR(20) NOT NULL,
    observacao TEXT,
    registrado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    endereco_ip VARCHAR(45),
    data_registro TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_consentimentos_paciente
    ON consentimentos_lgpd (paciente_id, finalidade, data_registro DESC);

COMMENT ON TABLE consentimentos_lgpd IS
    'Histórico de consentimentos do paciente por finalidade (LGPD, art. 8º). O tratamento dos dados de saúde para o atendimento não depende de consentimento (art. 11, II, f — tutela da saúde).';
