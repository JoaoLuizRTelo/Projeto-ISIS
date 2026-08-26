-- Migração: liga o débito ao procedimento do catálogo.
--
-- Atende a relação `Debito ↔ Procedimento` e o método `associarProcedimento`
-- da Fig. 4 do TCC. Até aqui o procedimento do débito era texto livre em
-- `debitos.descricao`.
--
-- `descricao` continua NOT NULL de propósito: os 13 débitos anteriores a esta
-- migração não têm procedimento, e nem todo débito corresponde a um item do
-- catálogo (acordos, materiais, reembolsos). Quando há procedimento, a
-- aplicação preenche a descrição com o nome dele.

ALTER TABLE debitos
    ADD COLUMN IF NOT EXISTS procedimento_id INTEGER REFERENCES procedimentos(id);

CREATE INDEX IF NOT EXISTS idx_debitos_procedimento_id
    ON debitos (procedimento_id);
