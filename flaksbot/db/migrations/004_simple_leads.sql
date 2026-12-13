-- FlaksBot 004: se abandona el chat en vivo. El widget solo capta 3 datos (nombre, rubro, WhatsApp) y deriva a WhatsApp;
-- el panel es una lista de prospectos. Se eliminan las tablas y columnas que solo servían a la conversación en vivo.
-- (Nada de esto estuvo nunca en producción.)

DROP TABLE IF EXISTS whatsapp_handoffs;
DROP TABLE IF EXISTS messages;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS conversation_notes;
DROP TABLE IF EXISTS quick_replies;
DROP TABLE IF EXISTS conversations;
DROP TABLE IF EXISTS flow_nodes;
DROP TABLE IF EXISTS flows;
DROP TABLE IF EXISTS visitors;

ALTER TABLE users DROP COLUMN last_seen_at;
ALTER TABLE users DROP COLUMN available;
