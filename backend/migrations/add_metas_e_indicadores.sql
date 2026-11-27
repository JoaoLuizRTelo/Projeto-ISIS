-- Migração: painel de indicadores e metas financeiras (objetivo secundário 1.2.3)
-- Aplicar com: python scripts/aplicar_migracao.py migrations/add_metas_e_indicadores.sql [--teste]
-- Depende de add_parcela_ao_pagamento.sql (a receita das parcelas precisa estar em pagamentos).

-- 1. Meta de receita por mês. `mes` é sempre o dia 1 do mês.
CREATE TABLE IF NOT EXISTS metas_financeiras (
    id SERIAL PRIMARY KEY,
    mes DATE NOT NULL UNIQUE,
    valor_meta NUMERIC(12, 2) NOT NULL,
    observacao TEXT,
    definido_por INTEGER REFERENCES usuarios(id),
    data_criacao TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    data_atualizacao TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT metas_financeiras_valor_check CHECK (valor_meta > 0),
    CONSTRAINT metas_financeiras_mes_check CHECK (EXTRACT(DAY FROM mes) = 1)
);

DROP TRIGGER IF EXISTS trigger_atualizar_metas_financeiras ON metas_financeiras;
CREATE TRIGGER trigger_atualizar_metas_financeiras
    BEFORE UPDATE ON metas_financeiras
    FOR EACH ROW EXECUTE FUNCTION atualizar_data_atualizacao();

COMMENT ON TABLE metas_financeiras IS
    'Meta de receita mensal. O realizado vem de SUM(pagamentos.valor_pagamento) no mês.';

-- 2. vw_resumo_financeiro_diario fazia FULL JOIN pagamentos × agendamentos
--    ON 1=1: a receita saía multiplicada pelo número de agendamentos (no
--    banco de teste, R$ 3.800 viravam R$ 102.600). Mesmas colunas, agora com
--    subconsultas independentes.
CREATE OR REPLACE VIEW vw_resumo_financeiro_diario AS
SELECT
    CURRENT_DATE AS data,
    (SELECT COUNT(*) FROM pagamentos
      WHERE data_pagamento = CURRENT_DATE) AS total_pagamentos,
    (SELECT COALESCE(SUM(valor_pagamento), 0) FROM pagamentos
      WHERE data_pagamento = CURRENT_DATE) AS receita_dia,
    (SELECT COUNT(*) FROM agendamentos
      WHERE data_agendamento = CURRENT_DATE) AS agendamentos_dia,
    (SELECT COUNT(*) FROM agendamentos
      WHERE data_agendamento = CURRENT_DATE
        AND status = 'confirmado') AS confirmados_dia;

-- 3. vw_pendencias_por_paciente ignorava o que foi parcelado: o débito vira
--    `parcelado` com saldo zero e a dívida passa para as parcelas, que a view
--    não lia. Mesmas colunas; agora cada débito em aberto e cada parcela em
--    aberto contam como pendência.
CREATE OR REPLACE VIEW vw_pendencias_por_paciente AS
WITH pendencias AS (
    SELECT d.paciente_id,
           d.saldo_devedor AS valor,
           (d.status = 'vencido' OR d.data_vencimento < CURRENT_DATE) AS vencida
    FROM debitos d
    WHERE d.status IN ('aberto', 'parcialmente_pago', 'vencido')
      AND d.saldo_devedor > 0
    UNION ALL
    SELECT pm.paciente_id,
           pa.valor,
           (pa.status = 'vencido' OR pa.data_vencimento < CURRENT_DATE)
    FROM parcelas pa
    JOIN parcelamentos pm ON pm.id = pa.parcelamento_id
    WHERE pa.status IN ('pendente', 'vencido')
      AND pm.status IN ('ativo', 'inadimplente')
)
SELECT
    p.id,
    p.nome,
    p.email,
    p.telefone,
    COUNT(pe.valor) AS total_debitos,
    COALESCE(SUM(pe.valor), 0) AS total_devido,
    COUNT(pe.valor) FILTER (WHERE pe.vencida) AS debitos_vencidos,
    COALESCE(SUM(pe.valor) FILTER (WHERE pe.vencida), 0) AS total_vencido
FROM pacientes p
LEFT JOIN pendencias pe ON pe.paciente_id = p.id
GROUP BY p.id, p.nome, p.email, p.telefone;

COMMENT ON VIEW vw_pendencias_por_paciente IS
    'Pendências por paciente: débitos com saldo e parcelas em aberto. total_debitos conta itens (débitos + parcelas).';
