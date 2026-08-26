-- Migração: remove o andaime da integração com o Google Calendar.
--
-- A integração era objetivo secundário (seção 1.2.3 do TCC) e foi
-- descontinuada. As colunas abaixo nunca foram lidas nem escritas por nenhuma
-- linha de código: em 26/08/2026, os 27 agendamentos tinham `event_id_google`
-- nulo e `enviado_google_calendar` falso em 100% dos casos.
--
-- Mantê-las seria deixar esquema morto no banco sugerindo um recurso que não
-- existe. Se a integração for retomada, recriar estas colunas é trivial.

ALTER TABLE agendamentos DROP COLUMN IF EXISTS event_id_google;
ALTER TABLE agendamentos DROP COLUMN IF EXISTS enviado_google_calendar;
