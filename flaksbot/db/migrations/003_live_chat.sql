-- FlaksBot 003: chat en vivo. Presencia real de los operadores y trazabilidad de la toma de conversación.

ALTER TABLE users ADD COLUMN last_seen_at DATETIME NULL AFTER available;     -- latido del panel abierto
ALTER TABLE conversations ADD COLUMN taken_at DATETIME NULL AFTER assigned_user_id;
