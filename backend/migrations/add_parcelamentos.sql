-- Migração: cria tabelas de parcelamentos "boca a boca"
-- Execute este script uma vez no banco de dados

-- 1. Tabela de parcelamentos (representa um acordo de parcelamento)
CREATE TABLE IF NOT EXISTS parcelamentos (
    id SERIAL PRIMARY KEY,
    paciente_id INTEGER NOT NULL REFERENCES pacientes(id),
    debito_id INTEGER REFERENCES debitos(id),
    valor_total NUMERIC(10, 2) NOT NULL,
    quantidade_parcelas INTEGER NOT NULL CHECK (quantidade_parcelas > 0),
    taxa_juros NUMERIC(5, 2) DEFAULT 0.00,  -- Juros simples (%), aplicados uma única vez sobre o valor financiado (total − entrada), não por parcela
    valor_parcela NUMERIC(10, 2) NOT NULL,
    valor_total_com_juros NUMERIC(10, 2) NOT NULL,
    data_primeiro_vencimento DATE NOT NULL,
    observacoes TEXT,
    status VARCHAR(20) DEFAULT 'ativo' CHECK (status IN ('ativo', 'quitado', 'cancelado', 'inadimplente')),
    criado_por INTEGER REFERENCES usuarios(id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Tabela de parcelas individuais
CREATE TABLE IF NOT EXISTS parcelas (
    id SERIAL PRIMARY KEY,
    parcelamento_id INTEGER NOT NULL REFERENCES parcelamentos(id) ON DELETE CASCADE,
    numero_parcela INTEGER NOT NULL,
    valor NUMERIC(10, 2) NOT NULL,
    data_vencimento DATE NOT NULL,
    data_pagamento DATE,
    valor_pago NUMERIC(10, 2),
    status VARCHAR(20) DEFAULT 'pendente' CHECK (status IN ('pendente', 'pago', 'vencido', 'cancelado')),
    forma_pagamento_id INTEGER REFERENCES FormasPagamentos(id),
    recebido_por INTEGER REFERENCES usuarios(id),
    observacao TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(parcelamento_id, numero_parcela)
);

-- 3. Índices para melhor performance
CREATE INDEX IF NOT EXISTS idx_parcelamentos_paciente_id ON parcelamentos(paciente_id);
CREATE INDEX IF NOT EXISTS idx_parcelamentos_debito_id ON parcelamentos(debito_id);
CREATE INDEX IF NOT EXISTS idx_parcelamentos_status ON parcelamentos(status);
CREATE INDEX IF NOT EXISTS idx_parcelas_parcelamento_id ON parcelas(parcelamento_id);
CREATE INDEX IF NOT EXISTS idx_parcelas_data_vencimento ON parcelas(data_vencimento);
CREATE INDEX IF NOT EXISTS idx_parcelas_status ON parcelas(status);

-- 4. Trigger para atualizar updated_at automaticamente
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS update_parcelamentos_updated_at ON parcelamentos;
CREATE TRIGGER update_parcelamentos_updated_at 
    BEFORE UPDATE ON parcelamentos 
    FOR EACH ROW 
    EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_parcelas_updated_at ON parcelas;
CREATE TRIGGER update_parcelas_updated_at 
    BEFORE UPDATE ON parcelas 
    FOR EACH ROW 
    EXECUTE FUNCTION update_updated_at_column();

-- 5. Comentários para documentação
COMMENT ON TABLE parcelamentos IS 'Acordos de parcelamento boca a boca com pacientes';
COMMENT ON TABLE parcelas IS 'Parcelas individuais de cada parcelamento';
COMMENT ON COLUMN parcelamentos.taxa_juros IS 'Taxa de juros percentual aplicada sobre o valor total';
COMMENT ON COLUMN parcelamentos.status IS 'Status do parcelamento: ativo, quitado, cancelado ou inadimplente';
COMMENT ON COLUMN parcelas.status IS 'Status da parcela: pendente, pago, vencido ou cancelado';
